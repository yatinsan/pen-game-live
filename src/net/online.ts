/**
 * Online play over Firebase Realtime Database.
 *
 * rooms/{code}
 *   hostId, title, maxPlayers (2–6), createdAt, status: 'lobby' | 'playing'
 *   seats/{slot}: uid                         ← one write claims a seat; the rules stop two people taking the same one
 *   players/{uid}: { name, slot, connected, pen, color, ready }
 *   control: { match, round }                 ← which match/round every screen should be on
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
import { applyMove, netHooks, type Move, type PenPose } from '../game/flick'
import { PEN_COLORS, isPenType, type PenChoice } from '../game/pens'
import { useGame, type PlayerId } from '../game/store'
import { db, ensureSignedIn } from './firebase'

export interface RoomPlayer {
  name: string
  slot: PlayerId
  connected: boolean
  pen?: string
  color?: string
  ready?: boolean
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
  status: 'lobby' | 'playing' | null
  players: Record<string, RoomPlayer>
  error: string
  busy: boolean
}

export const useOnline = create<OnlineState>(() => ({
  uid: null,
  code: null,
  hostId: null,
  title: '',
  maxPlayers: 2,
  status: null,
  players: {},
  error: '',
  busy: false,
}))

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const randomCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')

const roomRef = (code: string, path = '') => ref(db, `rooms/${code}${path ? '/' + path : ''}`)
const lobbyRef = (code: string) => ref(db, `lobbies/${code}`)

// ---- session state (module-level, one room at a time) ----
let unsubs: (() => void)[] = []
let matchUnsubs: (() => void)[] = []
let control: { match: number; round: number } | null = null
let activeMatch = 0
let currentMoveKey: string | null = null
let heartbeat: number | undefined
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

/** Seat-indexed names/pens for a match; empty seats are marked out. */
function matchSeats() {
  const list = seated(useOnline.getState().players)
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
      await update(roomRef(code, `players/${uid}`), { connected: true })
    } else {
      if (room.status !== 'lobby') throw new Error('That game has already started.')
      const max: number = room.maxPlayers ?? 2
      const taken = new Set(Object.keys(room.seats ?? {}).map(Number))
      // Two different colours look better; take the first one nobody has.
      const used = new Set(Object.values(players).map((p) => p.color))
      const color = used.has(choice.color) ? (PEN_COLORS.find((c) => !used.has(c)) ?? choice.color) : choice.color
      let joined = false
      for (let slot = 0; slot < max && !joined; slot++) {
        if (taken.has(slot)) continue
        // Claim the seat and add ourselves in one atomic write;
        // the security rules reject it if someone else got the seat first.
        try {
          await update(roomRef(code), {
            [`seats/${slot}`]: uid,
            [`players/${uid}`]: { name, slot, connected: true, pen: choice.type, color, ready: false },
          })
          joined = true
        } catch {
          /* someone beat us to that seat: try the next */
        }
      }
      if (!joined) throw new Error('That room is full.')
    }
    enterRoom(code, uid)
    return code
  })
}

function enterRoom(code: string, uid: string) {
  leaveListeners()
  useOnline.setState({ code, uid, error: '' })
  const conn = roomRef(code, `players/${uid}/connected`)
  onDisconnect(conn).set(false)
  set(conn, true)

  netHooks.onLocalMove = sendMove

  unsubs.push(
    onValue(roomRef(code, 'players'), (s) => {
      useOnline.setState({ players: s.val() ?? {} })
      // Show everyone's picks on the desk while choosing.
      if (useOnline.getState().status === 'lobby') previewPens()
      checkPlayers()
      publishLobby()
      autoStart()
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
      startHosting()
      autoStart()
    }),
    onValue(roomRef(code, 'title'), (s) => useOnline.setState({ title: s.val() ?? code })),
    onValue(roomRef(code, 'maxPlayers'), (s) => useOnline.setState({ maxPlayers: s.val() ?? 2 })),
    onValue(roomRef(code, 'status'), (s) => {
      const prev = useOnline.getState().status
      useOnline.setState({ status: s.val() })
      if (s.val() === 'lobby' && prev === 'playing') backToRoom()
      syncControl()
      publishLobby()
      autoStart()
    }),
    onValue(roomRef(code, 'control'), (s) => {
      control = s.val()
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

/** Room full and everyone ready → the host starts the match without waiting for the button. */
function autoStart() {
  const { status, players, busy, maxPlayers } = useOnline.getState()
  const list = Object.values(players)
  if (isHost() && status === 'lobby' && !busy && list.length === maxPlayers && list.every((p) => p.connected && p.ready)) {
    startOnlineMatch()
  }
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
    .map(([, p]) => p.name)
  const notice = dropped.length ? `${dropped.join(', ')} disconnected — waiting…` : ''
  if (useGame.getState().notice !== notice) useGame.getState().setNotice(notice)
}

/** Bring this screen to the match/round named by `control`. */
function syncControl() {
  const { status } = useOnline.getState()
  const slot = mySlot()
  if (status !== 'playing' || !control || slot === null) return
  const g = useGame.getState()

  if (control.match !== activeMatch) {
    activeMatch = control.match
    attachMatch(control.match)
    const { names, pens, out } = matchSeats()
    matchRoster = new Map(names.map((n, i) => [i, n] as const).filter(([i]) => !out[i]))
    g.startMatch({ kind: 'online', names, pens, out, mySlot: slot })
    return
  }
  if (g.kind === 'online' && g.mode === 'roundOver' && control.round > g.round) g.nextRound()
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
  const round = useGame.getState().round + 1
  if (control.round < round) set(roomRef(code, 'control/round'), round)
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
  const conn = roomRef(code, `players/${uid}/connected`)
  onDisconnect(conn).cancel()
  off(conn)
  try {
    if (uid === hostId) {
      onDisconnect(lobbyRef(code)).cancel()
      await remove(lobbyRef(code))
      await remove(roomRef(code))
    } else {
      await update(roomRef(code), { [`players/${uid}`]: null, ...(slot !== undefined ? { [`seats/${slot}`]: null } : {}) })
    }
  } catch (e) {
    console.warn('leaveRoom', e)
  }
}
