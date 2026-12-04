/**
 * Who's online, and invites between players.
 *
 * presence/{uid}: { name, state: 'idle' | 'playing' }       ← removed automatically on disconnect
 * invites/{toUid}/{fromUid}: { name, room, status? }         ← "fromUid invites toUid to room"
 *
 * Inviting creates a room (you're the host) and writes an invite. When the other
 * player accepts they join that room and the match starts by itself.
 */
import { create } from 'zustand'
import { onDisconnect, onValue, ref, remove, serverTimestamp, set, update } from 'firebase/database'
import { loadChoice } from '../game/pens'
import { useGame } from '../game/store'
import { db, ensureSignedIn } from './firebase'
import { createRoom, joinRoom, leaveRoom, useOnline } from './online'

export interface OnlinePlayer {
  uid: string
  name: string
  state: 'idle' | 'playing'
}

export interface Invite {
  from: string
  name: string
  room: string
}

interface LobbyState {
  me: string | null
  name: string
  connected: boolean
  players: OnlinePlayer[]
  incoming: Invite[]
  outgoing: { to: string; toName: string; room: string; declined: boolean } | null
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
  players: [],
  incoming: [],
  outgoing: null,
  error: '',
}))

let started = false

/** Players check in every HEARTBEAT ms; anyone silent for longer than STALE is hidden (dropped connections). */
const HEARTBEAT = 25_000
const STALE = 70_000
let serverOffset = 0
let rawPresence: Record<string, { name: string; state: OnlinePlayer['state']; since?: number }> = {}
let unwatchOutgoing: (() => void) | null = null

const presenceRef = (uid: string) => ref(db, `presence/${uid}`)
const inviteRef = (to: string, from: string) => ref(db, `invites/${to}/${from}`)
const myState = () => (useOnline.getState().code ? 'playing' : 'idle')

/** Go online: publish presence and listen for players and invites. Safe to call more than once. */
export async function startLobby() {
  if (started) return
  started = true
  try {
    const uid = await ensureSignedIn()
    useLobby.setState({ me: uid })

    // (Re)publish presence every time the connection comes back.
    onValue(ref(db, '.info/connected'), (s) => {
      const connected = s.val() === true
      useLobby.setState({ connected })
      if (!connected) return
      onDisconnect(presenceRef(uid)).remove()
      set(presenceRef(uid), { name: useLobby.getState().name, state: myState(), since: serverTimestamp() })
    })

    onValue(ref(db, '.info/serverTimeOffset'), (s) => (serverOffset = s.val() ?? 0))
    onValue(ref(db, 'presence'), (s) => {
      rawPresence = s.val() ?? {}
      refreshPlayers()
    })
    setInterval(() => {
      if (useLobby.getState().connected) update(presenceRef(uid), { since: serverTimestamp() }).catch(() => {})
      refreshPlayers()
    }, HEARTBEAT)

    onValue(ref(db, `invites/${uid}`), (s) => {
      const all = (s.val() ?? {}) as Record<string, { name: string; room: string; status?: string }>
      const incoming = Object.entries(all)
        .filter(([, v]) => v.status !== 'declined')
        .map(([from, v]) => ({ from, name: v.name, room: v.room }))
      useLobby.setState({ incoming })
    })

    // Keep presence state in step with being in a room.
    let last = myState()
    useOnline.subscribe(() => {
      const now = myState()
      if (now === last) return
      last = now
      update(presenceRef(uid), { state: now }).catch(() => {})
    })

    // Our invite was accepted → they joined the room → on to pen select.
    useOnline.subscribe((o) => {
      const out = useLobby.getState().outgoing
      if (out && o.code && Object.keys(o.players).length === 2) finishOutgoing()
    })
  } catch (e) {
    started = false
    useLobby.setState({ error: e instanceof Error ? e.message : String(e) })
  }
}

function refreshPlayers() {
  const { me } = useLobby.getState()
  const now = Date.now() + serverOffset
  const players = Object.entries(rawPresence)
    .filter(([id, p]) => id !== me && (!p.since || now - p.since < STALE))
    .map(([id, p]) => ({ uid: id, name: p.name, state: p.state }))
    .sort((a, b) => (a.state === b.state ? a.name.localeCompare(b.name) : a.state === 'idle' ? -1 : 1))
  useLobby.setState({ players })
}

export function setName(raw: string) {
  const name = raw.slice(0, 16)
  useLobby.setState({ name })
  const clean = name.trim()
  if (clean.length < MIN_NAME) return
  localStorage.setItem(NAME_KEY, clean)
  const { me } = useLobby.getState()
  if (me) update(presenceRef(me), { name: clean }).catch(() => {})
}

const myName = () => useLobby.getState().name.trim() || savedName() || 'Student'

export async function invite(p: OnlinePlayer) {
  const { me, outgoing } = useLobby.getState()
  if (!me || outgoing) return
  useLobby.setState({ error: '', outgoing: { to: p.uid, toName: p.name, room: '', declined: false } })

  const room = await createRoom(myName(), loadChoice())
  if (!room) {
    useLobby.setState({ outgoing: null, error: useOnline.getState().error || 'Could not create a game.' })
    return
  }
  const inv = inviteRef(p.uid, me)
  await set(inv, { name: myName(), room })
  onDisconnect(inv).remove()
  useLobby.setState({ outgoing: { to: p.uid, toName: p.name, room, declined: false } })

  unwatchOutgoing = onValue(inv, (s) => {
    if (s.val()?.status === 'declined') {
      const out = useLobby.getState().outgoing
      if (out) useLobby.setState({ outgoing: { ...out, declined: true } })
      cancelInvite(false)
    }
  })
}

/** Withdraw our invite and close its room. */
export async function cancelInvite(clearMessage = true) {
  const { me, outgoing } = useLobby.getState()
  unwatchOutgoing?.()
  unwatchOutgoing = null
  if (clearMessage || !outgoing?.declined) useLobby.setState({ outgoing: null })
  if (me && outgoing) {
    const inv = inviteRef(outgoing.to, me)
    onDisconnect(inv).cancel()
    remove(inv).catch(() => {})
  }
  await leaveRoom()
  useGame.getState().toMenu()
}

function finishOutgoing() {
  const { me, outgoing } = useLobby.getState()
  unwatchOutgoing?.()
  unwatchOutgoing = null
  useLobby.setState({ outgoing: null })
  if (me && outgoing) {
    const inv = inviteRef(outgoing.to, me)
    onDisconnect(inv).cancel()
    remove(inv).catch(() => {})
  }
}

export async function acceptInvite(inv: Invite) {
  const { me, outgoing } = useLobby.getState()
  if (!me) return
  if (outgoing) await cancelInvite()
  remove(inviteRef(me, inv.from)).catch(() => {})
  const ok = await joinRoom(inv.room, myName(), loadChoice())
  if (!ok) {
    useLobby.setState({ error: `${inv.name}'s game is no longer available.` })
    await leaveRoom()
    useGame.getState().toMenu()
  }
}

export function declineInvite(inv: Invite) {
  const { me } = useLobby.getState()
  if (me) update(inviteRef(me, inv.from), { status: 'declined' }).catch(() => {})
}

export function dismissDeclined() {
  useLobby.setState({ outgoing: null })
}
