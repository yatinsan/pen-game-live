/**
 * Your name, and the public list of rooms.
 *
 * lobbies/{code}: { title, host, count, max, status, updated }
 *   ← written by each room's host, removed when they leave or drop.
 */
import { create } from 'zustand'
import { onValue, ref } from 'firebase/database'
import { loadChoice } from '../game/pens'
import { useGame } from '../game/store'
import { db, ensureSignedIn } from './firebase'
import { createRoom, joinRoom, leaveRoom, useOnline } from './online'

export interface RoomInfo {
  code: string
  title: string
  host: string
  count: number
  max: number
  status: 'lobby' | 'playing'
}

interface LobbyState {
  me: string | null
  name: string
  connected: boolean
  rooms: RoomInfo[]
  error: string
}

const NAME_KEY = 'penfight.name'
export const MIN_NAME = 2
/** The saved name, unless it's one of the old auto-generated "Player123" names. */
function savedName() {
  const n = (localStorage.getItem(NAME_KEY) ?? '').trim()
  return n.length >= MIN_NAME && !/^Player\d{3}$/.test(n) ? n : ''
}
export const hasSavedName = () => savedName() !== ''

export const useLobby = create<LobbyState>(() => ({
  me: null,
  name: savedName(),
  connected: false,
  rooms: [],
  error: '',
}))

let started = false
/** Hosts refresh their entry every 25 s; anything older than STALE is a room whose host vanished. */
const STALE = 70_000
let serverOffset = 0
let rawRooms: Record<string, Omit<RoomInfo, 'code'> & { updated?: number }> = {}

/** Connect and start watching the room list. Safe to call more than once. */
export async function startLobby() {
  if (started) return
  started = true
  try {
    const uid = await ensureSignedIn()
    useLobby.setState({ me: uid })
    onValue(ref(db, '.info/connected'), (s) => useLobby.setState({ connected: s.val() === true }))
    onValue(ref(db, '.info/serverTimeOffset'), (s) => (serverOffset = s.val() ?? 0))
    onValue(ref(db, 'lobbies'), (s) => {
      rawRooms = s.val() ?? {}
      refreshRooms()
    })
    setInterval(refreshRooms, 10_000)
  } catch (e) {
    started = false
    useLobby.setState({ error: e instanceof Error ? e.message : String(e) })
  }
}

function refreshRooms() {
  const now = Date.now() + serverOffset
  const rooms = Object.entries(rawRooms)
    .filter(([, r]) => !r.updated || now - r.updated < STALE)
    .map(([code, r]) => ({ code, title: r.title, host: r.host, count: r.count, max: r.max, status: r.status }))
    // Open rooms with space first, then full / in-game ones.
    .sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)) || a.title.localeCompare(b.title))
  useLobby.setState({ rooms })
}

/** Has a free seat (joining a game in progress is fine: you play from the next round). */
export const isOpen = (r: RoomInfo) => r.count < r.max

export function setName(raw: string) {
  const name = raw.slice(0, 16)
  useLobby.setState({ name })
  const clean = name.trim()
  if (clean.length >= MIN_NAME) localStorage.setItem(NAME_KEY, clean)
}

export const myName = () => useLobby.getState().name.trim() || savedName() || 'Student'

export async function hostRoom(maxPlayers: number) {
  useLobby.setState({ error: '' })
  const code = await createRoom(myName(), loadChoice(), maxPlayers)
  if (!code) useLobby.setState({ error: useOnline.getState().error || 'Could not create a room.' })
}

export async function enterRoom(code: string) {
  useLobby.setState({ error: '' })
  const ok = await joinRoom(code, myName(), loadChoice())
  if (!ok) {
    useLobby.setState({ error: useOnline.getState().error || 'Could not join that room.' })
    await leaveRoom()
    useGame.getState().toMenu()
  }
}
