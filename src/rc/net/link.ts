/**
 * Getting game data between the host and each guest.
 *
 * 1. WebRTC data channel, straight between the two devices (fast; can drop late packets).
 *    Firebase carries the connection setup: rcRooms/{code}/signal/{to}/{from}/{key}.
 * 2. If that can't connect within a few seconds (strict mobile / school networks),
 *    fall back to relaying through Firebase: rcRooms/{code}/relay/in/{uid} and relay/state.
 *
 * Add ?relay to the page address to force the fallback (for testing).
 */
import { off, onChildAdded, onValue, push, ref, remove, set, type DatabaseReference } from 'firebase/database'
import { db } from '../../net/firebase'
import { net, type NetInput, type Snapshot } from './sync'

export type LinkState = 'connecting' | 'direct' | 'relay'

const ICE: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] }
/** How long to try a direct connection before relaying through Firebase. */
const DIRECT_TIMEOUT = 7000
const RELAY_HZ = 10
const forceRelay = typeof location !== 'undefined' && new URLSearchParams(location.search).has('relay')

type Signal = { kind: 'offer' | 'answer' | 'ice'; data: string }
type Msg = { t: 's'; s: Snapshot } | { t: 'i'; i: NetInput } | { t: 'p'; at: number } | { t: 'q'; at: number }

const path = (code: string, p: string) => ref(db, `rcRooms/${code}/${p}`)

let cleanups: (() => void)[] = []
function onCleanup(fn: () => void) {
  cleanups.push(fn)
}
export function stopLinks() {
  cleanups.forEach((f) => f())
  cleanups = []
}

function listen(r: DatabaseReference, fn: Parameters<typeof onValue>[1]) {
  onValue(r, fn)
  onCleanup(() => off(r))
}

// ===================================================================== host

interface Peer {
  pc: RTCPeerConnection
  ch: RTCDataChannel | null
}
const peers = new Map<string, Peer>()

/** Guests that aren't connected directly (so the host relays to them). */
let relayGuests = new Set<string>()

export function startHostLinks(code: string, me: string, onLink: (uid: string, state: LinkState) => void) {
  // Each guest calls us; answer every offer.
  const inbox = path(code, `signal/${me}`)
  const threads: DatabaseReference[] = []
  onChildAdded(inbox, (from) => {
    const uid = from.key!
    threads.push(from.ref)
    onChildAdded(from.ref, (m) => handleGuestSignal(code, me, uid, m.val() as Signal, onLink))
  })
  onCleanup(() => {
    off(inbox)
    threads.forEach((t) => off(t))
  })

  // Relayed inputs.
  listen(path(code, 'relay/in'), (s) => {
    const all = (s.val() ?? {}) as Record<string, NetInput>
    for (const [uid, i] of Object.entries(all)) {
      if (peers.get(uid)?.ch?.readyState === 'open') continue
      gotInput(uid, i)
      if (!relayGuests.has(uid)) {
        relayGuests = new Set(relayGuests).add(uid)
        onLink(uid, 'relay')
      }
    }
  })

  onCleanup(() => {
    peers.forEach((p) => p.pc.close())
    peers.clear()
    relayGuests = new Set()
  })
}

function gotInput(uid: string, i: NetInput) {
  const prev = net.remote.get(uid)
  // First input from someone: don't count presses made before we were listening.
  net.remote.set(uid, { th: i.th, st: i.st, bc: i.bc, hb: i.hb === 1 ? 1 : 0, used: prev ? prev.used : i.bc })
  // 'own' mode: the guest's own report of their car. Skip anything older than what we have
  // (the direct link doesn't keep order, and the relay repeats everyone's last message).
  if (i.cs && typeof i.k === 'number' && typeof i.n === 'number') {
    const had = net.owned.get(uid)
    if (!had || i.n > had.n) net.owned.set(uid, { cs: i.cs, k: i.k, l: Math.min(0.25, Math.max(0, i.l ?? 0.05)), n: i.n, fresh: true })
  }
}

async function handleGuestSignal(code: string, me: string, uid: string, sig: Signal, onLink: (uid: string, s: LinkState) => void) {
  if (forceRelay) return
  try {
    if (sig.kind === 'offer') {
      peers.get(uid)?.pc.close()
      const pc = new RTCPeerConnection(ICE)
      const peer: Peer = { pc, ch: null }
      peers.set(uid, peer)
      pc.onicecandidate = (e) => e.candidate && sendSignal(code, uid, me, { kind: 'ice', data: JSON.stringify(e.candidate) })
      pc.ondatachannel = (e) => {
        const ch = e.channel
        peer.ch = ch
        ch.onopen = () => {
          relayGuests.delete(uid)
          onLink(uid, 'direct')
        }
        ch.onclose = () => onLink(uid, 'relay')
        ch.onmessage = (ev) => {
          const m = JSON.parse(ev.data) as Msg
          if (m.t === 'i') gotInput(uid, m.i)
          else if (m.t === 'p') ch.send(JSON.stringify({ t: 'q', at: m.at }))
        }
      }
      await pc.setRemoteDescription(JSON.parse(sig.data))
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      sendSignal(code, uid, me, { kind: 'answer', data: JSON.stringify(answer) })
    } else if (sig.kind === 'ice') {
      await peers.get(uid)?.pc.addIceCandidate(JSON.parse(sig.data))
    }
  } catch (e) {
    console.warn('rc link (host)', e)
  }
}

function sendSignal(code: string, to: string, from: string, sig: Signal) {
  push(path(code, `signal/${to}/${from}`), sig).catch(() => {})
}

let lastRelay = 0
/** Host: send a snapshot to every guest (direct where possible, Firebase for the rest). */
export function broadcast(code: string, snap: Snapshot) {
  const data = JSON.stringify({ t: 's', s: snap })
  peers.forEach((p) => {
    if (p.ch?.readyState === 'open') {
      try {
        p.ch.send(data)
      } catch {
        /* closing */
      }
    }
  })
  const now = performance.now()
  if (relayGuests.size && now - lastRelay > 1000 / RELAY_HZ) {
    lastRelay = now
    set(path(code, 'relay/state'), snap).catch(() => {})
  }
}

/** Host: a guest left: drop their connection. */
export function dropPeer(uid: string) {
  peers.get(uid)?.pc.close()
  peers.delete(uid)
  relayGuests.delete(uid)
  net.remote.delete(uid)
  net.owned.delete(uid)
}

// ==================================================================== guest

let channel: RTCDataChannel | null = null

export function startGuestLink(code: string, me: string, host: string, onLink: (s: LinkState, pingMs?: number) => void) {
  let state: LinkState = 'connecting'
  const setState = (s: LinkState, ping?: number) => {
    state = s
    onLink(s, ping)
  }

  // Fall back to relaying if no direct link shows up in time.
  const relayTimer = window.setTimeout(() => state !== 'direct' && setState('relay'), forceRelay ? 0 : DIRECT_TIMEOUT)
  onCleanup(() => window.clearTimeout(relayTimer))

  if (!forceRelay) {
    const pc = new RTCPeerConnection(ICE)
    // Unordered, no retries: a late snapshot is useless, the next one is coming.
    const ch = pc.createDataChannel('game', { ordered: false, maxRetransmits: 0 })
    channel = ch
    ch.onopen = () => setState('direct')
    ch.onclose = () => state === 'direct' && setState('relay')
    ch.onmessage = (ev) => {
      const m = JSON.parse(ev.data) as Msg
      if (m.t === 's') net.pending = m.s
      else if (m.t === 'q') {
        const rtt = performance.now() - m.at
        net.latency = Math.min(0.25, rtt / 2000)
        onLink('direct', Math.round(rtt))
      }
    }
    pc.onicecandidate = (e) => e.candidate && sendSignal(code, host, me, { kind: 'ice', data: JSON.stringify(e.candidate) })
    const inbox = path(code, `signal/${me}/${host}`)
    // Clear out setup messages from an earlier visit (e.g. before a refresh), then call the host.
    Promise.all([remove(path(code, `signal/${me}/${host}`)), remove(path(code, `signal/${host}/${me}`))])
      .catch(() => {})
      .then(() => {
        if (pc.signalingState === 'closed') return
        onChildAdded(inbox, async (m) => {
          const sig = m.val() as Signal
          try {
            if (sig.kind === 'answer') await pc.setRemoteDescription(JSON.parse(sig.data))
            else if (sig.kind === 'ice') await pc.addIceCandidate(JSON.parse(sig.data))
          } catch (e) {
            console.warn('rc link (guest)', e)
          }
        })
        return pc.createOffer().then(async (offer) => {
          await pc.setLocalDescription(offer)
          sendSignal(code, host, me, { kind: 'offer', data: JSON.stringify(offer) })
        })
      })
      .catch((e) => console.warn('rc offer', e))

    const ping = window.setInterval(() => ch.readyState === 'open' && ch.send(JSON.stringify({ t: 'p', at: performance.now() })), 2000)
    onCleanup(() => {
      window.clearInterval(ping)
      off(inbox)
      pc.close()
      channel = null
      // Tidy up the setup messages.
      remove(path(code, `signal/${me}/${host}`)).catch(() => {})
      remove(path(code, `signal/${host}/${me}`)).catch(() => {})
    })
  }

  // Relayed snapshots (only used while there's no direct link).
  listen(path(code, 'relay/state'), (s) => {
    if (channel?.readyState === 'open') return
    const snap = s.val() as Snapshot | null
    if (snap) {
      // Firebase turns arrays with nulls into objects.
      snap.c = Array.from({ length: Math.max(0, ...Object.keys(snap.c ?? {}).map(Number)) + 1 }, (_, i) => (snap.c as unknown as Record<number, Snapshot['c'][0]>)?.[i] ?? null)
      net.latency = 0.15
      net.pending = snap
    }
  })
  onCleanup(() => remove(path(code, `relay/in/${me}`)).catch(() => {}))
}

let lastRelayInput = 0
/** Guest: send my controls to the host. */
export function sendInput(code: string, me: string, input: NetInput) {
  if (channel?.readyState === 'open') {
    try {
      channel.send(JSON.stringify({ t: 'i', i: input }))
    } catch {
      /* closing */
    }
    return
  }
  const now = performance.now()
  if (now - lastRelayInput > 1000 / RELAY_HZ) {
    lastRelayInput = now
    set(path(code, `relay/in/${me}`), input).catch(() => {})
  }
}
