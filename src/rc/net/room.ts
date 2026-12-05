/**
 * Online RC Sumo rooms (Firebase Realtime Database).
 *
 * rcRooms/{code}
 *   hostId, title, createdAt, status: 'lobby' | 'playing', winsNeeded (1–5), cpus (0–5), map ('desk' | 'big'),
 *   sync: 'host' | 'own' (who decides where each car is, see sync.ts; missing = 'own'),
 *   lobbyId: bumps each time the host goes back to the room (so old "ready"s don't count)
 *   players/{uid}: { name, car, color, ready (= lobbyId when ready), joined }
 *   game: the host's match state (seats, scores, alive, round, …), mirrored by guests
 *   signal/…, relay/…: see link.ts
 * rcLobbies/{code}: { title, host, count, max, status, updated }   ← public room list, kept by the host
 *
 * The host runs the match (physics, knock-outs, scoring); guests send their controls
 * and follow the host's snapshots.
 */
import { create } from 'zustand'
import {
  get,
  off,
  onDisconnect,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
  type DatabaseReference,
} from 'firebase/database'
import { MAX_PLAYERS } from '../../game/constants'
import { db, ensureSignedIn } from '../../net/firebase'
import { myName } from '../../profile'
import { CAR_COLORS, CAR_ORDER, CAR_SPECS, type CarChoice, type CarType } from '../cars'
import { isMapId, type MapId } from '../maps'
import { roundHooks, seatLeft, setMap, showSeats, startMatch, toSetup, useRc, type RcSeat, type RcState } from '../store'
import { broadcast, dropPeer, startGuestLink, startHostLinks, stopLinks, type LinkState } from './link'
import { isSyncMode, net, type Snapshot, type SyncMode } from './sync'

export interface RcPlayer {
  name: string
  car: CarType
  color: string
  ready?: number
  joined?: number
}

export interface RcRoomInfo {
  code: string
  title: string
  host: string
  count: number
  max: number
  status: 'lobby' | 'playing'
}

interface RcNetState {
  uid: string | null
  code: string | null
  hostId: string | null
  title: string
  status: 'lobby' | 'playing' | null
  lobbyId: number
  winsNeeded: number
  cpus: number
  sync: SyncMode
  players: Record<string, RcPlayer>
  /** guest: my link to the host; host: each guest's link */
  link: LinkState | null
  ping: number | null
  links: Record<string, LinkState>
  rooms: RcRoomInfo[]
  listConnected: boolean
  error: string
  busy: boolean
}

export const useRcNet = create<RcNetState>(() => ({
  uid: null,
  code: null,
  hostId: null,
  title: '',
  status: null,
  lobbyId: 0,
  winsNeeded: 3,
  cpus: 0,
  sync: 'own',
  players: {},
  link: null,
  ping: null,
  links: {},
  rooms: [],
  listConnected: false,
  error: '',
  busy: false,
}))

export const isRcHost = () => {
  const { uid, hostId } = useRcNet.getState()
  return !!uid && uid === hostId
}

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const randomCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')
const roomRef = (code: string, p = '') => ref(db, `rcRooms/${code}${p ? '/' + p : ''}`)
const lobbyRef = (code: string) => ref(db, `rcLobbies/${code}`)

const CAR_KEY = 'rcsumo.car'
export function loadCar(): CarChoice {
  try {
    const c = JSON.parse(localStorage.getItem(CAR_KEY) ?? '')
    if (CAR_SPECS[c.type as CarType] && CAR_COLORS.includes(c.color)) return c
  } catch {
    /* none saved */
  }
  return { type: 'racer', color: CAR_COLORS[0] }
}

// ------------------------------------------------------------------ room list

let listStarted = false
const STALE = 70_000
export async function startRcLobby() {
  if (listStarted) return
  listStarted = true
  try {
    const uid = await ensureSignedIn()
    useRcNet.setState({ uid })
    onValue(ref(db, '.info/connected'), (s) => useRcNet.setState({ listConnected: s.val() === true }))
    let offset = 0
    onValue(ref(db, '.info/serverTimeOffset'), (s) => (offset = s.val() ?? 0))
    onValue(ref(db, 'rcLobbies'), (s) => {
      const now = Date.now() + offset
      const raw = (s.val() ?? {}) as Record<string, Omit<RcRoomInfo, 'code'> & { updated?: number }>
      const rooms = Object.entries(raw)
        .filter(([, r]) => !r.updated || now - r.updated < STALE)
        .map(([code, r]) => ({ code, title: r.title, host: r.host, count: r.count, max: r.max, status: r.status }))
        .sort((a, b) => Number(a.count >= a.max) - Number(b.count >= b.max) || a.title.localeCompare(b.title))
      useRcNet.setState({ rooms })
    })
  } catch (e) {
    listStarted = false
    useRcNet.setState({ error: e instanceof Error ? e.message : String(e) })
  }
}

// -------------------------------------------------------------- join / leave

let unsubs: (() => void)[] = []
let heartbeat: number | undefined

async function busy<T>(fn: () => Promise<T>): Promise<T | undefined> {
  useRcNet.setState({ busy: true, error: '' })
  try {
    return await fn()
  } catch (e) {
    useRcNet.setState({ error: e instanceof Error ? e.message : String(e) })
    return undefined
  } finally {
    useRcNet.setState({ busy: false })
  }
}

const me = (car: CarChoice): RcPlayer => ({ name: myName(), car: car.type, color: car.color, joined: Date.now() })

export function hostRcRoom() {
  return busy(async () => {
    const uid = await ensureSignedIn()
    const car = loadCar()
    let code = ''
    for (let i = 0; i < 5 && !code; i++) {
      const c = randomCode()
      if (!(await get(roomRef(c))).exists()) code = c
    }
    if (!code) throw new Error('Could not make a room code, try again.')
    await set(roomRef(code), {
      hostId: uid,
      title: `${myName()}'s desk`.slice(0, 24),
      createdAt: serverTimestamp(),
      status: 'lobby',
      winsNeeded: 3,
      cpus: 0,
      map: loadMap(),
      lobbyId: 1,
      players: { [uid]: me(car) },
    })
    // Written on its own, so hosting still works if the database rules don't know this setting yet.
    set(roomRef(code, 'sync'), loadSync()).catch(() => {})
    enter(code, uid)
    return code
  })
}

export function joinRcRoom(raw: string) {
  return busy(async () => {
    const uid = await ensureSignedIn()
    const code = raw.trim().toUpperCase()
    const snap = await get(roomRef(code))
    if (!snap.exists()) throw new Error(`No room called ${code}.`)
    const room = snap.val() as { players?: Record<string, RcPlayer>; cpus?: number }
    const players = room.players ?? {}
    if (!players[uid] && Object.keys(players).length >= MAX_PLAYERS) throw new Error('That room is full.')
    // Don't take a colour someone already has.
    let car = loadCar()
    const used = new Set(Object.entries(players).filter(([u]) => u !== uid).map(([, p]) => p.color))
    if (used.has(car.color)) car = { ...car, color: CAR_COLORS.find((c) => !used.has(c)) ?? car.color }
    await set(roomRef(code, `players/${uid}`), me(car))
    enter(code, uid)
    return code
  })
}

function enter(code: string, uid: string) {
  leaveListeners()
  useRcNet.setState({ code, uid, error: '', link: null, ping: null, links: {} })
  net.me = uid
  onDisconnect(roomRef(code, `players/${uid}`)).remove()

  const watch = (p: string, fn: (v: unknown) => void) => {
    const r: DatabaseReference = roomRef(code, p)
    onValue(r, (s) => fn(s.val()))
    unsubs.push(() => off(r))
  }

  let sawHost = false
  watch('hostId', (v) => {
    if (typeof v === 'string') {
      sawHost = true
      if (useRcNet.getState().hostId !== v) {
        useRcNet.setState({ hostId: v })
        startRole(code, uid, v)
      }
    } else if (sawHost) {
      // The room was deleted: the host left.
      leaveRcRoom().then(() => useRcNet.setState({ error: 'The host left, so the room closed.' }))
    }
  })
  watch('title', (v) => useRcNet.setState({ title: (v as string) ?? '' }))
  watch('status', (v) => useRcNet.setState({ status: (v as 'lobby' | 'playing') ?? null }))
  watch('winsNeeded', (v) => useRcNet.setState({ winsNeeded: (v as number) ?? 3 }))
  watch('cpus', (v) => useRcNet.setState({ cpus: (v as number) ?? 0 }))
  watch('map', (v) => setMap(isMapId(v) ? v : 'desk'))
  watch('sync', (v) => {
    const sync = isSyncMode(v) ? v : 'own'
    net.sync = sync
    useRcNet.setState({ sync })
  })
  watch('lobbyId', (v) => useRcNet.setState({ lobbyId: (v as number) ?? 1 }))
  watch('players', (v) => {
    const players = (v ?? {}) as Record<string, RcPlayer>
    const was = useRcNet.getState().players
    useRcNet.setState({ players })
    // I was removed (room full race, or kicked by a stale entry): leave.
    if (sawHost && !players[uid] && Object.keys(players).length) {
      leaveRcRoom().then(() => useRcNet.setState({ error: 'You are no longer in that room.' }))
      return
    }
    if (isRcHost()) {
      const left = Object.keys(was).filter((u) => !players[u])
      for (const gone of left) dropPeer(gone)
      if (left.length) {
        const links = { ...useRcNet.getState().links }
        left.forEach((u) => delete links[u])
        useRcNet.setState({ links })
      }
      hostPlayersChanged()
    }
  })
  watch('game', (v) => {
    if (isRcHost() || !v) return
    mirrorGame(v as Partial<RcState>)
  })

  // Show the room on the desk.
  const offPreview = useRcNet.subscribe((s, p) => {
    if (s.status === 'lobby' && (s.players !== p.players || s.cpus !== p.cpus || s.status !== p.status)) previewRoom()
  })
  unsubs.push(offPreview)
}

/** Seats as they'd be if the match started now: players in join order, then the CPUs. */
export function roomSeats(): RcSeat[] {
  const { players, cpus } = useRcNet.getState()
  const humans = Object.entries(players)
    .sort(([, a], [, b]) => (a.joined ?? 0) - (b.joined ?? 0))
    .slice(0, MAX_PLAYERS)
    .map(([uid, p]) => ({ name: p.name, cpu: false, uid, car: { type: p.car, color: p.color } }) as RcSeat)
  const used = new Set(humans.map((h) => h.car.color))
  const free = CAR_COLORS.filter((c) => !used.has(c))
  const bots = Array.from({ length: Math.min(cpus, MAX_PLAYERS - humans.length) }, (_, i) => ({
    name: `CPU ${i + 1}`,
    cpu: true,
    car: { type: CAR_ORDER[(i + 1) % CAR_ORDER.length], color: free[i % Math.max(1, free.length)] ?? CAR_COLORS[i] },
  }))
  return [...humans, ...bots]
}

function previewRoom() {
  if (useRcNet.getState().status !== 'lobby') return
  showSeats(roomSeats())
}

// ------------------------------------------------------------------ host side

let lastGame = ''
let publishQueued = false

function startRole(code: string, uid: string, host: string) {
  stopLinks()
  if (host === uid) {
    net.role = 'host'
    startHostLinks(code, uid, (who, state) => useRcNet.setState((s) => ({ links: { ...s.links, [who]: state } })))
    // Publish the match to the guests whenever it changes.
    unsubs.push(
      useRc.subscribe(() => {
        if (publishQueued) return
        publishQueued = true
        queueMicrotask(publishGame)
      }),
    )
    roundHooks.beforeRound = seatNewPlayers
    publishLobby()
    onDisconnect(lobbyRef(code)).remove()
    onDisconnect(roomRef(code)).remove()
    heartbeat = window.setInterval(publishLobby, 25_000)
    unsubs.push(
      useRcNet.subscribe((s, p) => {
        if (s.players !== p.players || s.status !== p.status) publishLobby()
        if (s.cpus !== p.cpus || s.lobbyId !== p.lobbyId) hostPlayersChanged()
      }),
    )
  } else {
    net.role = 'guest'
    startGuestLink(code, uid, host, (link, ping) => useRcNet.setState({ link, ...(ping !== undefined ? { ping } : {}) }))
  }
}

function publishGame() {
  publishQueued = false
  const { code } = useRcNet.getState()
  if (!code || !isRcHost() || useRcNet.getState().status !== 'playing') return
  const s = useRc.getState()
  const game = {
    mode: s.mode,
    seats: s.seats,
    winsNeeded: s.winsNeeded,
    map: s.map,
    round: s.round,
    matchId: s.matchId,
    alive: s.alive,
    scores: s.scores,
    countdown: s.countdown,
    roundWinner: s.roundWinner ?? -1,
    feed: s.feed,
  }
  // Firebase can't store undefined.
  const json = JSON.stringify(game)
  if (json === lastGame) return
  lastGame = json
  set(roomRef(code, 'game'), JSON.parse(json)).catch((e) => console.warn('publish game', e))
}

/** Host, every physics step: snapshots to the guests (~30 a second). */
let steps = 0
export function hostTick(snap: () => Snapshot) {
  const { code } = useRcNet.getState()
  if (!code || ++steps % 2) return
  broadcast(code, snap())
}

function publishLobby() {
  const { code, title, status, players, uid } = useRcNet.getState()
  if (!code || !isRcHost() || !status) return
  set(lobbyRef(code), {
    title: title || code,
    host: players[uid!]?.name ?? 'Host',
    count: Object.keys(players).length,
    max: MAX_PLAYERS,
    status,
    updated: serverTimestamp(),
  }).catch(() => {})
}

function hostPlayersChanged() {
  const { players, status, lobbyId } = useRcNet.getState()
  if (status === 'playing') {
    // Anyone who left sits out the rest of the match.
    useRc.getState().seats.forEach((seat, i) => seat.uid && !players[seat.uid] && seatLeft(i))
    return
  }
  // Everyone's ready (and there's someone to race): go!
  const humans = Object.values(players)
  const seats = roomSeats()
  if (status === 'lobby' && humans.length && humans.every((p) => p.ready === lobbyId) && seats.length >= 2) startRcMatch()
}

/** Host: new players waiting in the room get a car at the start of the next round. */
function seatNewPlayers() {
  const { players } = useRcNet.getState()
  const s = useRc.getState()
  const seated = new Set(s.seats.map((x) => x.uid).filter(Boolean))
  const used = new Set(s.seats.filter((x) => !x.gone).map((x) => x.car.color))
  const add = Object.entries(players)
    .filter(([uid]) => !seated.has(uid))
    .sort(([, a], [, b]) => (a.joined ?? 0) - (b.joined ?? 0))
    .slice(0, Math.max(0, MAX_PLAYERS - s.seats.filter((x) => !x.gone).length))
    .map(([uid, p]) => {
      const color = used.has(p.color) ? (CAR_COLORS.find((c) => !used.has(c)) ?? p.color) : p.color
      used.add(color)
      return { name: p.name, cpu: false, uid, car: { type: p.car, color } } as RcSeat
    })
  if (add.length) useRc.setState({ seats: [...s.seats, ...add], scores: [...s.scores, ...add.map(() => 0)] })
}

function startRcMatch() {
  const { code, winsNeeded } = useRcNet.getState()
  if (!code || !isRcHost()) return
  update(roomRef(code), { status: 'playing' })
  useRcNet.setState({ status: 'playing' })
  lastGame = ''
  startMatch(roomSeats(), winsNeeded)
}

export function rcRematch() {
  if (!isRcHost()) return
  const s = useRc.getState()
  startMatch(
    s.seats.filter((x) => !x.gone && (x.cpu || (x.uid && useRcNet.getState().players[x.uid]))),
    s.winsNeeded,
  )
}

/** Host: everyone back to the room to change cars / settings. */
export function rcBackToRoom() {
  const { code, lobbyId } = useRcNet.getState()
  if (!code || !isRcHost()) return
  toSetup()
  update(roomRef(code), { status: 'lobby', lobbyId: lobbyId + 1, game: null })
}

// ------------------------------------------------------------------ guest side

function mirrorGame(g: Partial<RcState> & { roundWinner?: number | null }) {
  const n = Object.keys(g.seats ?? {}).length
  const arr = <T,>(v: unknown, fill: T): T[] => Array.from({ length: n }, (_, i) => ((v ?? {}) as Record<number, T>)[i] ?? fill)
  const seats = arr<RcSeat | null>(g.seats, null).filter(Boolean) as RcSeat[]
  useRc.setState({
    mode: g.mode ?? 'setup',
    seats,
    winsNeeded: g.winsNeeded ?? 3,
    map: isMapId(g.map) ? g.map : 'desk',
    round: g.round ?? 1,
    matchId: g.matchId ?? 0,
    alive: arr(g.alive, false),
    scores: arr(g.scores, 0),
    countdown: g.countdown ?? 0,
    roundWinner: g.roundWinner === undefined || g.roundWinner === null || g.roundWinner < 0 ? null : g.roundWinner,
    feed: Object.values(g.feed ?? {}),
  })
}

// ------------------------------------------------------------------ settings

export function setMyCar(car: CarChoice) {
  const { code, uid } = useRcNet.getState()
  localStorage.setItem(CAR_KEY, JSON.stringify(car))
  if (code && uid) update(roomRef(code, `players/${uid}`), { car: car.type, color: car.color })
}

export function setRcReady(ready: boolean) {
  const { code, uid, lobbyId } = useRcNet.getState()
  if (code && uid) set(roomRef(code, `players/${uid}/ready`), ready ? lobbyId : 0)
}

export function setRcWins(n: number) {
  const { code } = useRcNet.getState()
  if (code && isRcHost()) set(roomRef(code, 'winsNeeded'), n)
}

const MAP_KEY = 'rcsumo.map'
const loadMap = (): MapId => {
  const m = localStorage.getItem(MAP_KEY)
  return isMapId(m) ? m : 'desk'
}

export function setRcMap(m: MapId) {
  const { code } = useRcNet.getState()
  if (!code || !isRcHost()) return
  localStorage.setItem(MAP_KEY, m)
  set(roomRef(code, 'map'), m)
}

const SYNC_KEY = 'rcsumo.sync'
const loadSync = (): SyncMode => {
  const m = localStorage.getItem(SYNC_KEY)
  return isSyncMode(m) ? m : 'own'
}

export function setRcSync(m: SyncMode) {
  const { code } = useRcNet.getState()
  if (!code || !isRcHost()) return
  localStorage.setItem(SYNC_KEY, m)
  set(roomRef(code, 'sync'), m).catch(() =>
    useRcNet.setState({ error: "Couldn't change the sync mode: the database rules need updating (firebase deploy --only database)." }),
  )
}

export function setRcCpus(n: number) {
  const { code } = useRcNet.getState()
  if (code && isRcHost()) set(roomRef(code, 'cpus'), n)
}

function leaveListeners() {
  unsubs.forEach((u) => u())
  unsubs = []
  stopLinks()
  window.clearInterval(heartbeat)
  heartbeat = undefined
  roundHooks.beforeRound = undefined
  net.role = 'local'
  net.remote.clear()
  net.owned.clear()
  net.sync = 'own'
  net.fight = 0
  net.pending = null
}

export async function leaveRcRoom() {
  const { code, uid, hostId } = useRcNet.getState()
  leaveListeners()
  useRcNet.setState({ code: null, hostId: null, status: null, players: {}, title: '', link: null, ping: null, links: {}, sync: 'own' })
  toSetup()
  if (!code || !uid) return
  try {
    onDisconnect(roomRef(code, `players/${uid}`)).cancel()
    if (uid === hostId) {
      onDisconnect(lobbyRef(code)).cancel()
      onDisconnect(roomRef(code)).cancel()
      await remove(lobbyRef(code))
      await remove(roomRef(code))
    } else {
      await remove(roomRef(code, `players/${uid}`))
    }
  } catch (e) {
    console.warn('leave rc room', e)
  }
}
