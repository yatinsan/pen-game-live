/**
 * Online play over Firebase Realtime Database.
 *
 * rooms/{code}
 *   hostId, guestId, createdAt, status: 'lobby' | 'playing'
 *   players/{uid}: { name, slot, connected }
 *   control: { match, round }               ← which match/round both screens should be on
 *   matches/{match}/moves/{key}: Move + round   ← the shooter's input
 *   matches/{match}/results/{moveKey}: { poses, fallen }  ← shooter's final positions
 *
 * The shooter is authoritative for their own turn: both screens simulate the same
 * move, then the other screen snaps to the shooter's final pen positions.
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
  poses: [PenPose, PenPose]
  fallen: [boolean, boolean]
}

interface OnlineState {
  uid: string | null
  code: string | null
  hostId: string | null
  status: 'lobby' | 'playing' | null
  players: Record<string, RoomPlayer>
  error: string
  busy: boolean
}

export const useOnline = create<OnlineState>(() => ({
  uid: null,
  code: null,
  hostId: null,
  status: null,
  players: {},
  error: '',
  busy: false,
}))

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const randomCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')

const roomRef = (code: string, path = '') => ref(db, `rooms/${code}${path ? '/' + path : ''}`)

// ---- session state (module-level, one room at a time) ----
let unsubs: (() => void)[] = []
let matchUnsubs: (() => void)[] = []
let control: { match: number; round: number } | null = null
let activeMatch = 0
let currentMoveKey: string | null = null
const results = new Map<string, TurnResult>()
const moveQueue: { key: string; move: Move & { round: number } }[] = []

const mySlot = (): PlayerId | null => {
  const { uid, players } = useOnline.getState()
  return uid && players[uid] ? players[uid].slot : null
}

function namesBySlot(): [string, string] {
  const names: [string, string] = ['Blue', 'Red']
  for (const p of Object.values(useOnline.getState().players)) names[p.slot] = p.name
  return names
}

function pensBySlot(): [PenChoice, PenChoice] {
  const pens: [PenChoice, PenChoice] = [...useGame.getState().pens]
  for (const p of Object.values(useOnline.getState().players)) {
    pens[p.slot] = {
      type: isPenType(p.pen) ? p.pen : 'ballpoint',
      color: p.color && PEN_COLORS.includes(p.color) ? p.color : PEN_COLORS[p.slot],
    }
  }
  return pens
}

/** Name of the other player, remembered so we can say who left. */
let opponentName = ''
let hadOpponent = false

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

// ---------------- lobby ----------------

export function createRoom(name: string, choice: PenChoice) {
  return withBusy(async () => {
    const uid = await ensureSignedIn()
    for (let i = 0; i < 6; i++) {
      const code = randomCode()
      if ((await get(roomRef(code))).exists()) continue
      await set(roomRef(code), {
        hostId: uid,
        createdAt: serverTimestamp(),
        status: 'lobby',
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
      if (room.guestId) throw new Error('That room is full.')
      // Claim the single guest seat and add ourselves in one atomic write;
      // the security rules reject it if someone else got the seat first.
      try {
        await update(roomRef(code), {
          guestId: uid,
          [`players/${uid}`]: { name, slot: 1, connected: true, pen: choice.type, color: choice.color, ready: false },
        })
      } catch {
        throw new Error('That room is full.')
      }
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
      // Show both players' picks on the desk while choosing.
      if (useOnline.getState().status === 'lobby') useGame.getState().setPens(pensBySlot())
      checkOpponent()
      autoStart()
    }),
    onValue(roomRef(code, 'hostId'), (s) => {
      if (!s.exists()) {
        // Host closed the room
        const who = opponentName
        leaveRoom()
        useGame.getState().toMenu()
        useOnline.setState({ error: who ? `${who} left the game.` : 'The game was closed.' })
        return
      }
      useOnline.setState({ hostId: s.val() })
      autoStart()
    }),
    onValue(roomRef(code, 'status'), (s) => {
      useOnline.setState({ status: s.val() })
      syncControl()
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

/** The host starts the match by itself once both players have picked a pen and pressed READY. */
function autoStart() {
  const { uid, hostId, status, players, busy } = useOnline.getState()
  const list = Object.values(players)
  if (
    uid &&
    uid === hostId &&
    status === 'lobby' &&
    !busy &&
    list.length === 2 &&
    list.every((p) => p.connected && p.ready)
  ) {
    startOnlineMatch()
  }
}

function checkOpponent() {
  const { uid, players, status } = useOnline.getState()
  const opp = Object.entries(players).find(([id]) => id !== uid)?.[1]
  if (opp) {
    opponentName = opp.name
    hadOpponent = true
  } else if (hadOpponent) {
    // They left (during pen select or mid-match): back to the player list.
    const who = opponentName
    leaveRoom()
    useGame.getState().toMenu()
    useOnline.setState({ error: `${who} left the game.` })
    return
  }
  const g = useGame.getState()
  if (status !== 'playing' || g.kind !== 'online') return
  const notice = opp && !opp.connected ? `${opp.name} disconnected — waiting…` : ''
  if (g.notice !== notice) g.setNotice(notice)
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
    g.startMatch({ kind: 'online', names: namesBySlot(), mySlot: slot, pens: pensBySlot() })
    return
  }
  if (g.kind === 'online' && g.mode === 'roundOver' && control.round > g.round) g.nextRound()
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
      results.set(s.key!, s.val() as TurnResult)
    }),
  )
}

/** Apply the opponent's next move once this screen is ready for it. */
function drainMoves() {
  const next = moveQueue[0]
  if (!next) return
  const g = useGame.getState()
  if (g.mode !== 'playing' || g.phase !== 'aim' || g.round !== next.move.round || g.turn !== next.move.by) return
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
  set(roomRef(code, `matches/${activeMatch}/results/${currentMoveKey}`), result)
}

export function currentResult(): TurnResult | undefined {
  return currentMoveKey ? results.get(currentMoveKey) : undefined
}

// ---------------- actions from the UI ----------------

/** Pen select: change my pen/colour (un-readies me so the other player sees the change). */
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
  if (!code) return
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

function leaveListeners() {
  opponentName = ''
  hadOpponent = false
  unsubs.forEach((u) => u())
  matchUnsubs.forEach((u) => u())
  unsubs = []
  matchUnsubs = []
  control = null
  activeMatch = 0
  currentMoveKey = null
  results.clear()
  moveQueue.length = 0
  netHooks.onLocalMove = undefined
}

export async function leaveRoom() {
  const { code, uid, hostId } = useOnline.getState()
  leaveListeners()
  useOnline.setState({ code: null, hostId: null, status: null, players: {} })
  if (!code || !uid) return
  const conn = roomRef(code, `players/${uid}/connected`)
  onDisconnect(conn).cancel()
  off(conn)
  try {
    if (uid === hostId) await remove(roomRef(code))
    else await update(roomRef(code), { guestId: null, [`players/${uid}`]: null })
  } catch (e) {
    console.warn('leaveRoom', e)
  }
}
