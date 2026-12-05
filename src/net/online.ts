/**
 * Online play over Firebase Realtime Database.
 *
 * rooms/{code}
 *   hostId, title, maxPlayers (2–6), winsNeeded (1–5), createdAt, status: 'lobby' | 'playing'
 *   seats/{slot}: uid                         ← one write claims a seat; the rules stop two people taking the same one
 *   players/{uid}: { name, slot, connected, droppedAt?, pen, color, ready, joinAt? }
 *     droppedAt: server time the connection dropped; after KICK_MS anyone in the room removes them
 *     joinAt: { match, round } ← joined mid-game: sits out until that round starts
 *   control: { match, round, scores?, winner? } ← which match/round every screen should be on
 *     (scores/winner let someone who joins mid-match catch up)
 *   matches/{match}/moves/{key}: Move + round   ← the shooter's input
 *   matches/{match}/results/{moveKey}: { poses, fallen }  ← shooter's final positions
 *
 * lobbies/{code}: { title, host, count, max, status, updated }   ← the public room list, kept by the host
 *
 * The shooter is authoritative for their own turn: every screen simulates the same
 * move, then the others snap to the shooter's final pen positions.
 */
import { create } from 'zustand'
import {
  get,
  off,
  onChildAdded,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
  type DatabaseReference,
} from 'firebase/database'
import { MAX_PLAYERS, MIN_PLAYERS } from '../game/constants'
import { applyMove, netHooks, penBodies, type Move, type PenPose } from '../game/flick'
import { PEN_COLORS, isPenType, type PenChoice } from '../game/pens'
import { useGame, type PlayerId } from '../game/store'
import { db, ensureSignedIn } from './firebase'

export interface RoomPlayer {
  name: string
  slot: PlayerId
  connected: boolean
  droppedAt?: number
  pen?: string
  color?: string
  ready?: boolean
  joinAt?: { match: number; round: number }
}

export interface Control {
  match: number
  round: number
  scores?: Record<string, number>
  winner?: number
}

export interface TurnResult {
  poses: (PenPose | null)[]
  fallen: boolean[]
}

interface OnlineState {
  uid: string | null
  code: string | null
  hostId: string | null
  title: string
  maxPlayers: number
  winsNeeded: number
  status: 'lobby' | 'playing' | null
  players: Record<string, RoomPlayer>
  control: Control | null
  error: string
  busy: boolean
}

export const useOnline = create<OnlineState>(() => ({
  uid: null,
  code: null,
  hostId: null,
  title: '',
  maxPlayers: 2,
  winsNeeded: 2,
  status: null,
  players: {},
  control: null,
  error: '',
  busy: false,
}))

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const randomCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')

const roomRef = (code: string, path = '') => ref(db, `rooms/${code}${path ? '/' + path : ''}`)
const lobbyRef = (code: string) => ref(db, `lobbies/${code}`)

/** How long a dropped player keeps their seat before they are removed (matches database.rules.json). */
export const KICK_MS = 30_000

// ---- session state (module-level, one room at a time) ----
let unsubs: (() => void)[] = []
let matchUnsubs: (() => void)[] = []
let control: Control | null = null
let activeMatch = 0
let currentMoveKey: string | null = null
let heartbeat: number | undefined
let serverOffset = 0
const serverNow = () => Date.now() + serverOffset
const kickTimers = new Map<string, number>()
let noticeTicker: number | undefined
const results = new Map<string, TurnResult>()
const moveQueue: { key: string; move: Move & { round: number } }[] = []

const isHost = () => {
  const { uid, hostId } = useOnline.getState()
  return !!uid && uid === hostId
}

const mySlot = (): PlayerId | null => {
  const { uid, players } = useOnline.getState()
  return uid && players[uid] ? players[uid].slot : null
}

const choiceOf = (p: RoomPlayer): PenChoice => ({
  type: isPenType(p.pen) ? p.pen : 'ballpoint',
  color: p.color && PEN_COLORS.includes(p.color) ? p.color : PEN_COLORS[p.slot % PEN_COLORS.length],
})

/** Players in seat order. */
export const seated = (players: Record<string, RoomPlayer>) =>
  Object.entries(players)
    .map(([uid, p]) => ({ uid, ...p }))
    .sort((a, b) => a.slot - b.slot)

/** Firebase turns arrays with gaps into objects: rebuild a plain array of length n. */
function toArray<T>(v: unknown, n: number, fallback: T): T[] {
  const src = (v ?? {}) as Record<string, T>
  return Array.from({ length: n }, (_, i) => src[i] ?? fallback)
}

/** Is this player in the game at (match, round)? Mid-game joiners wait for their round. */
export const isActive = (p: RoomPlayer | undefined, match: number, round: number) =>
  !!p && (!p.joinAt || match > p.joinAt.match || (match === p.joinAt.match && round >= p.joinAt.round))

/** Seat-indexed names/pens of the players in (match, round); everyone else's seat is out. */
function matchSeats(match: number, round: number) {
  const list = seated(useOnline.getState().players).filter((p) => isActive(p, match, round))
  const n = Math.max(MIN_PLAYERS, ...list.map((p) => p.slot + 1))
  const names = Array.from({ length: n }, () => '—')
  const pens: PenChoice[] = Array.from({ length: n }, (_, i) => ({ type: 'ballpoint', color: PEN_COLORS[i % PEN_COLORS.length] }))
  const out = Array.from({ length: n }, () => true)
  for (const p of list) {
    names[p.slot] = p.name
    pens[p.slot] = choiceOf(p)
    out[p.slot] = false
  }
  return { names, pens, out }
}

/** Who was at the table when the current match started (to notice leavers). */
let matchRoster = new Map<PlayerId, string>()

async function withBusy<T>(fn: () => Promise<T>): Promise<T | undefined> {
  useOnline.setState({ busy: true, error: '' })
  try {
    return await fn()
  } catch (e) {
    console.error(e)
    useOnline.setState({ error: e instanceof Error ? e.message : String(e) })
  } finally {
    useOnline.setState({ busy: false })
  }
}

// ---------------- create / join ----------------

export function createRoom(name: string, choice: PenChoice, maxPlayers: number) {
  return withBusy(async () => {
    const uid = await ensureSignedIn()
    const max = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Math.round(maxPlayers)))
    for (let i = 0; i < 6; i++) {
      const code = randomCode()
      if ((await get(roomRef(code))).exists()) continue
      await set(roomRef(code), {
        hostId: uid,
        title: `${name}'s desk`.slice(0, 24),
        maxPlayers: max,
        winsNeeded: 2,
        createdAt: serverTimestamp(),
        status: 'lobby',
        seats: { 0: uid },
        players: { [uid]: { name, slot: 0, connected: true, pen: choice.type, color: choice.color, ready: false } },
      })
      enterRoom(code, uid)
      return code
    }
    throw new Error('Could not create a room, please try again.')
  })
}

export function joinRoom(rawCode: string, name: string, choice: PenChoice) {
  return withBusy(async () => {
    const code = rawCode.trim().toUpperCase()
    if (!code) throw new Error('Type a room code.')
    const uid = await ensureSignedIn()
    const snap = await get(roomRef(code))
    if (!snap.exists()) throw new Error(`Room ${code} not found.`)
    const room = snap.val()
    const players: Record<string, RoomPlayer> = room.players ?? {}
    if (players[uid]) {
      // Rejoining (e.g. after a refresh)
      await update(roomRef(code, `players/${uid}`), { connected: true, droppedAt: null })
    } else {
      const max: number = room.maxPlayers ?? 2
      const taken = new Set(Object.keys(room.seats ?? {}).map(Number))
      // Two different colours look better; take the first one nobody has.
      const used = new Set(Object.values(players).map((p) => p.color))
      const color = used.has(choice.color) ? (PEN_COLORS.find((c) => !used.has(c)) ?? choice.color) : choice.color
      // Game already running: take a seat now, play from the next round.
      const ctl: Control | null = room.status === 'playing' ? (room.control ?? null) : null
      const joinAt = ctl ? { match: ctl.match, round: ctl.round + 1 } : null
      let joined = false
      for (let slot = 0; slot < max && !joined; slot++) {
        if (taken.has(slot)) continue
        // Claim the seat and add ourselves in one atomic write;
        // the security rules reject it if someone else got the seat first.
        try {
          await update(roomRef(code), {
            [`seats/${slot}`]: uid,
            [`players/${uid}`]: { name, slot, connected: true, pen: choice.type, color, ready: false, ...(joinAt ? { joinAt } : {}) },
          })
          joined = true
        } catch {
          /* someone beat us to that seat: try the next */
        }
      }
      if (!joined) throw new Error('That room is full.')
      if (joinAt) {
        // If a round started while we were joining, wait for the one after it instead.
        const now = (await get(roomRef(code, 'control'))).val() as Control | null
        if (now && now.match === joinAt.match && now.round >= joinAt.round)
          await set(roomRef(code, `players/${uid}/joinAt`), { match: now.match, round: now.round + 1 })
      }
    }
    enterRoom(code, uid)
    return code
  })
}

function enterRoom(code: string, uid: string) {
  leaveListeners()
  useOnline.setState({ code, uid, error: '' })
  const me = roomRef(code, `players/${uid}`)

  netHooks.onLocalMove = sendMove

  unsubs.push(
    // Presence: on every (re)connect mark us connected and re-arm the drop marker
    // (onDisconnect handlers fire once, so they must be set again after each reconnect).
    onValue(ref(db, '.info/connected'), (s) => {
      if (s.val() !== true) return
      onDisconnect(me).update({ connected: false, droppedAt: serverTimestamp() })
      // Fails harmlessly if we were removed while away (the players listener handles that).
      update(me, { connected: true, droppedAt: null }).catch(() => {})
    }),
    onValue(ref(db, '.info/serverTimeOffset'), (s) => {
      serverOffset = Number(s.val()) || 0
    }),
    onValue(roomRef(code, 'players'), (s) => {
      const players: Record<string, RoomPlayer> = s.val() ?? {}
      const wasIn = !!useOnline.getState().players[uid]
      if (wasIn && !players[uid]) {
        // We are no longer in the room: removed after dropping out, or the room closed.
        leaveRoom()
        useGame.getState().toMenu()
        useOnline.setState({
          error: Object.keys(players).length
            ? 'You were removed from the room after being disconnected for too long.'
            : 'The room was closed.',
        })
        return
      }
      useOnline.setState({ players })
      // Show everyone's picks on the desk while choosing.
      if (useOnline.getState().status === 'lobby' || useGame.getState().mode === 'lobby') previewPens()
      else applyPenChanges()
      scheduleKicks()
      maybeClaimHost()
      checkPlayers()
      publishLobby()
    }),
    onValue(roomRef(code, 'hostId'), (s) => {
      if (!s.exists()) {
        // Host closed the room
        leaveRoom()
        useGame.getState().toMenu()
        useOnline.setState({ error: 'The host closed the room.' })
        return
      }
      useOnline.setState({ hostId: s.val() })
      maybeClaimHost()
      startHosting()
      checkPlayers()
    }),
    onValue(roomRef(code, 'title'), (s) => useOnline.setState({ title: s.val() ?? code })),
    onValue(roomRef(code, 'maxPlayers'), (s) => useOnline.setState({ maxPlayers: s.val() ?? 2 })),
    onValue(roomRef(code, 'winsNeeded'), (s) => useOnline.setState({ winsNeeded: s.val() ?? 2 })),
    onValue(roomRef(code, 'status'), (s) => {
      const prev = useOnline.getState().status
      useOnline.setState({ status: s.val() })
      if (s.val() === 'lobby' && prev === 'playing') backToRoom()
      syncControl()
      publishLobby()
    }),
    onValue(roomRef(code, 'control'), (s) => {
      control = s.val()
      useOnline.setState({ control })
      syncControl()
    }),
    // React to local game changes (round finished → maybe advance; turn changed → apply queued move)
    useGame.subscribe(() => {
      syncControl()
      drainMoves()
    }),
  )
  useGame.getState().toLobby()
}

function previewPens() {
  const list = seated(useOnline.getState().players)
  if (list.length) useGame.getState().setPens(list.map(choiceOf))
}

// ---------------- host duties ----------------

let hostingCode: string | null = null

/** The host keeps the room's entry in the public list fresh (and it vanishes if they drop). */
function startHosting() {
  const { code } = useOnline.getState()
  if (!code || !isHost() || hostingCode === code) return
  hostingCode = code
  onDisconnect(lobbyRef(code)).remove()
  publishLobby()
  heartbeat = window.setInterval(publishLobby, 25_000)
  unsubs.push(
    // Re-publish when the connection comes back.
    onValue(ref(db, '.info/connected'), (s) => {
      if (s.val() === true && hostingCode === code) {
        onDisconnect(lobbyRef(code)).remove()
        publishLobby()
      }
    }),
  )
}

function publishLobby() {
  const { code, title, maxPlayers, status, players, uid } = useOnline.getState()
  if (!code || !isHost() || hostingCode !== code || !status) return
  set(lobbyRef(code), {
    title: title || code,
    host: players[uid!]?.name ?? 'Host',
    count: Object.keys(players).length,
    max: maxPlayers,
    status,
    updated: serverTimestamp(),
  }).catch(() => {})
}

/** The host is gone (left, or removed after dropping): the first connected player in seat order takes over. */
function maybeClaimHost() {
  const { code, uid, hostId, players } = useOnline.getState()
  if (!code || !uid || !players[uid] || !hostId || players[hostId]) return
  const next = seated(players).find((p) => p.connected)
  if (next?.uid === uid) set(roomRef(code, 'hostId'), uid).catch(() => {})
}

/** Start a removal timer for every player whose connection dropped; cancel it if they come back. */
function scheduleKicks() {
  const { players, uid } = useOnline.getState()
  for (const [id, t] of kickTimers) {
    if (!players[id] || players[id].connected) {
      window.clearTimeout(t)
      kickTimers.delete(id)
    }
  }
  for (const [id, p] of Object.entries(players)) {
    if (id === uid || p.connected || kickTimers.has(id)) continue
    const at = (p.droppedAt ?? serverNow()) + KICK_MS + 500
    kickTimers.set(id, window.setTimeout(() => kick(id, 0), Math.max(0, at - serverNow())))
  }
  // Keep the countdown in the notice ticking while someone is away.
  if (kickTimers.size && noticeTicker === undefined) noticeTicker = window.setInterval(checkPlayers, 1000)
  if (!kickTimers.size && noticeTicker !== undefined) {
    window.clearInterval(noticeTicker)
    noticeTicker = undefined
  }
}

/** Remove a player who stayed disconnected past KICK_MS. Everyone still here tries; the first write wins. */
function kick(id: string, tries: number) {
  kickTimers.delete(id)
  const { code, players } = useOnline.getState()
  const p = players[id]
  if (!code || !p || p.connected) return
  update(roomRef(code), { [`players/${id}`]: null, [`seats/${p.slot}`]: null }).catch(() => {
    // Clocks may differ a little from the server's: try again shortly (unless someone else already did it).
    if (tries < 5 && !kickTimers.has(id)) kickTimers.set(id, window.setTimeout(() => kick(id, tries + 1), 2000))
  })
}

export function canStart() {
  const { status, players } = useOnline.getState()
  const list = Object.values(players)
  return isHost() && status === 'lobby' && list.length >= MIN_PLAYERS && list.every((p) => p.connected && p.ready)
}

// ---------------- keeping every screen in step ----------------

function checkPlayers() {
  const { players, status, uid } = useOnline.getState()
  const g = useGame.getState()
  if (status !== 'playing' || g.kind !== 'online' || g.mode === 'lobby') return

  // Someone who was in this match is gone → their pen is out.
  const present = new Set(Object.values(players).map((p) => p.slot))
  for (const [slot] of matchRoster) {
    if (!present.has(slot)) {
      matchRoster.delete(slot)
      useGame.getState().forfeit(slot)
    }
  }
  // Fewer than two left: the host takes the room back to pen select.
  if (present.size < MIN_PLAYERS && isHost()) {
    update(roomRef(useOnline.getState().code!), { status: 'lobby' }).catch(() => {})
    useOnline.setState({ error: 'Everyone else left — waiting for new players.' })
  }

  const dropped = Object.entries(players)
    .filter(([id, p]) => id !== uid && !p.connected)
    .map(([, p]) => {
      const left = p.droppedAt ? Math.max(0, Math.ceil((p.droppedAt + KICK_MS - serverNow()) / 1000)) : null
      return left === null ? `${p.name} disconnected — waiting…` : `${p.name} disconnected — removing in ${left}s`
    })
  const notice = dropped.join(' · ')
  if (useGame.getState().notice !== notice) useGame.getState().setNotice(notice)
}

/** Bring this screen to the match/round named by `control`. */
let syncing = false
function syncControl() {
  // Our own state changes below re-trigger this via the store subscription: don't re-enter.
  if (syncing) return
  syncing = true
  try {
    syncControlNow()
  } finally {
    syncing = false
  }
}

function syncControlNow() {
  const { status, uid, players, winsNeeded } = useOnline.getState()
  const slot = mySlot()
  if (status !== 'playing' || !control || slot === null) return
  // Joined mid-game: sit in the waiting room until our round comes.
  if (!isActive(players[uid!], control.match, control.round)) return
  const g = useGame.getState()

  if (control.match !== activeMatch) {
    activeMatch = control.match
    attachMatch(control.match)
    const { names, pens, out } = matchSeats(control.match, control.round)
    matchRoster = new Map(names.map((n, i) => [i, n] as const).filter(([i]) => !out[i]))
    g.startMatch({ kind: 'online', names, pens, out, mySlot: slot, roundsToWin: winsNeeded })
    if (control.round > 1) {
      // Catching up mid-match (we just joined, or refreshed): take the scores so far and
      // start this round exactly as everyone else did.
      const scores = names.map((_, i) => control!.scores?.[i] ?? 0)
      useGame.setState({ scores, round: control.round - 1, roundWinner: control.winner ?? null, mode: 'roundOver' })
      useGame.getState().nextRound()
    }
    return
  }
  if (g.kind === 'online' && g.mode === 'roundOver' && control.round > g.round) {
    applyPenChanges()
    seatJoiners(control.match, control.round)
    g.nextRound()
  }
}

/** Players whose waiting is over this round get a seat in the running match. */
function seatJoiners(match: number, round: number) {
  const g = useGame.getState()
  const fresh = seated(useOnline.getState().players).filter(
    (p) => p.joinAt && isActive(p, match, round) && (p.slot >= g.pens.length || g.out[p.slot]),
  )
  if (!fresh.length) return
  g.addSeats(fresh.map((p) => ({ slot: p.slot, name: p.name, pen: choiceOf(p) })))
  for (const p of fresh) matchRoster.set(p.slot, p.name)
}

/** Between rounds players may swap pens: copy their picks into the game (seen on the next spawn). */
function applyPenChanges() {
  const g = useGame.getState()
  if (g.kind !== 'online' || g.mode === 'playing' || g.mode === 'lobby') return
  for (const p of seated(useOnline.getState().players)) {
    if (p.slot >= g.pens.length || g.out[p.slot]) continue
    const c = choiceOf(p)
    const cur = g.pens[p.slot]
    if (cur.type !== c.type || cur.color !== c.color) useGame.getState().setPenFor(p.slot, c)
  }
}

/** Status went back to 'lobby': everyone returns to pen select, un-readied. */
function backToRoom() {
  const { code, uid } = useOnline.getState()
  if (code && uid) update(roomRef(code, `players/${uid}`), { ready: false }).catch(() => {})
  useGame.getState().toLobby()
  previewPens()
}

function attachMatch(match: number) {
  matchUnsubs.forEach((u) => u())
  matchUnsubs = []
  results.clear()
  moveQueue.length = 0
  currentMoveKey = null
  const code = useOnline.getState().code!

  matchUnsubs.push(
    onChildAdded(roomRef(code, `matches/${match}/moves`), (s) => {
      const move = s.val() as Move & { round: number }
      if (move.by === mySlot()) return // our own move echoing back
      moveQueue.push({ key: s.key!, move })
      drainMoves()
    }),
    onChildAdded(roomRef(code, `matches/${match}/results`), (s) => {
      const v = s.val() ?? {}
      const n = useGame.getState().pens.length
      results.set(s.key!, { poses: toArray<PenPose | null>(v.poses, n, null), fallen: toArray(v.fallen, n, false) })
    }),
  )
}

/** Apply someone else's next move once this screen is ready for it. */
function drainMoves() {
  const next = moveQueue[0]
  if (!next) return
  const g = useGame.getState()
  if (g.mode !== 'playing' || g.phase !== 'aim') return
  if (g.round > next.move.round || (g.round === next.move.round && g.out[next.move.by])) {
    moveQueue.shift() // stale (old round, or that player has left)
    return drainMoves()
  }
  if (g.round !== next.move.round || g.turn !== next.move.by) return
  // The pen may not be on the desk yet (e.g. this tab was in the background while the
  // round started): keep the move and try again shortly instead of losing it.
  if (!penBodies[next.move.by]) {
    window.setTimeout(drainMoves, 200)
    return
  }
  moveQueue.shift()
  currentMoveKey = next.key
  applyMove(next.move)
}

function sendMove(move: Move) {
  const { code } = useOnline.getState()
  if (!code) return
  const g = useGame.getState()
  const r: DatabaseReference = push(roomRef(code, `matches/${activeMatch}/moves`))
  currentMoveKey = r.key
  set(r, { ...move, round: g.round })
}

// ---------------- used by TurnMonitor ----------------

export function sendResult(result: TurnResult) {
  const { code } = useOnline.getState()
  if (!code || !currentMoveKey) return
  // Firebase can't store null array entries: send an index → pose map.
  const poses: Record<number, PenPose> = {}
  result.poses.forEach((p, i) => p && (poses[i] = p))
  set(roomRef(code, `matches/${activeMatch}/results/${currentMoveKey}`), { poses, fallen: result.fallen })
}

export function currentResult(): TurnResult | undefined {
  return currentMoveKey ? results.get(currentMoveKey) : undefined
}

// ---------------- actions from the UI ----------------

/** Pen select: change my pen/colour (un-readies me so the others see the change). */
export function setMyChoice(choice: PenChoice) {
  const { code, uid } = useOnline.getState()
  if (!code || !uid) return
  update(roomRef(code, `players/${uid}`), { pen: choice.type, color: choice.color, ready: false })
}

/** Between rounds: switch my pen for the next round (leaves the ready flag alone). */
export function changeMyPen(choice: PenChoice) {
  const { code, uid } = useOnline.getState()
  if (!code || !uid) return
  update(roomRef(code, `players/${uid}`), { pen: choice.type, color: choice.color })
}

/** Host: how many round wins take the match. */
export function setWinsNeeded(n: number) {
  const { code } = useOnline.getState()
  if (code && isHost()) set(roomRef(code, 'winsNeeded'), Math.min(5, Math.max(1, n))).catch(() => {})
}

export function setReady(ready: boolean) {
  const { code, uid } = useOnline.getState()
  if (!code || !uid) return
  update(roomRef(code, `players/${uid}`), { ready })
}

export function startOnlineMatch() {
  const { code } = useOnline.getState()
  if (!code || !isHost()) return
  return withBusy(() =>
    update(roomRef(code), { status: 'playing', control: { match: (control?.match ?? 0) + 1, round: 1 } }),
  )
}

export function requestNextRound() {
  const { code } = useOnline.getState()
  if (!code || !control) return
  const g = useGame.getState()
  const round = g.round + 1
  if (control.round >= round) return
  // Scores and last winner travel with the round, so people joining mid-match can catch up.
  const scores: Record<string, number> = {}
  g.scores.forEach((n, i) => !g.out[i] && (scores[i] = n))
  update(roomRef(code, 'control'), { round, scores, winner: g.roundWinner ?? 0 })
}

export function requestRematch() {
  const { code } = useOnline.getState()
  if (!code || !control) return
  set(roomRef(code, 'control'), { match: control.match + 1, round: 1 })
}

/** Host: end the match and go back to pen select, so new players can join. */
export function requestBackToRoom() {
  const { code } = useOnline.getState()
  if (code && isHost()) update(roomRef(code), { status: 'lobby' }).catch(() => {})
}

function leaveListeners() {
  unsubs.forEach((u) => u())
  matchUnsubs.forEach((u) => u())
  unsubs = []
  matchUnsubs = []
  window.clearInterval(heartbeat)
  heartbeat = undefined
  window.clearInterval(noticeTicker)
  noticeTicker = undefined
  kickTimers.forEach((t) => window.clearTimeout(t))
  kickTimers.clear()
  hostingCode = null
  control = null
  activeMatch = 0
  currentMoveKey = null
  matchRoster = new Map()
  results.clear()
  moveQueue.length = 0
  netHooks.onLocalMove = undefined
}

export async function leaveRoom() {
  const { code, uid, hostId, players } = useOnline.getState()
  const slot = uid ? players[uid]?.slot : undefined
  leaveListeners()
  useOnline.setState({ code: null, hostId: null, status: null, players: {}, title: '' })
  if (!code || !uid) return
  const me = roomRef(code, `players/${uid}`)
  onDisconnect(me).cancel()
  off(me)
  // Anyone else still connected? Then the game goes on without us.
  const othersHere = Object.entries(players).some(([id, p]) => id !== uid && p.connected)
  try {
    if (uid === hostId) {
      onDisconnect(lobbyRef(code)).cancel()
      await remove(lobbyRef(code))
      // Alone: close the room. Otherwise just leave; the next player takes over as host.
      if (!othersHere) return await remove(roomRef(code))
    }
    await update(roomRef(code), { [`players/${uid}`]: null, ...(slot !== undefined ? { [`seats/${slot}`]: null } : {}) })
  } catch (e) {
    console.warn('leaveRoom', e)
  }
}
