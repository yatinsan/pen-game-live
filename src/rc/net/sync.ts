/**
 * Online RC Sumo, the physics side. Every screen simulates every car; snapshots ~30 times a
 * second pull each screen's cars toward the truth. Who holds the truth depends on the room's
 * sync mode (the host picks it):
 *
 *   'host' (host decides): the host's screen is the truth for every car. Guests send their keys.
 *   'own'  (own car): each player's screen is the truth for their own car, and nothing ever pulls
 *          it back. Guests send their car's state; the host passes it on to everyone in its
 *          snapshots, and decides knock-outs from it. The host is the truth for its own car and the CPUs.
 */
import type { DriveInput } from '../input'
import { FLOOR_Y } from '../../game/constants'
import { cars, type CarRuntime } from '../drive'

export type Role = 'local' | 'host' | 'guest'
export type SyncMode = 'host' | 'own'
export const isSyncMode = (v: unknown): v is SyncMode => v === 'host' || v === 'own'

/**
 * What a guest sends the host: stick + a boost counter (a count can't be lost the way a single
 * "pressed" packet can). In 'own' mode also my car's state (cs) for round k, my one-way delay
 * to the host (l, seconds) and when I sent it (n, Date.now(), so it keeps counting up across a
 * page refresh): an old or repeated message is never used twice.
 */
export interface NetInput {
  th: number
  st: number
  bc: number
  /** handbrake held (1) or not (0); optional so older pages still work */
  hb?: number
  cs?: CarState
  k?: number
  l?: number
  n?: number
}

/** A guest's car as its owner last reported it ('own' mode, host side). */
export interface OwnedCar {
  cs: CarState
  k: number
  l: number
  n: number
  /** not yet applied to my copy of that car */
  fresh: boolean
}

/** Per car: position, rotation, velocity, spin, current throttle/steer, tumbling (0/1), handbrake (0/1; missing from older pages). */
export type CarState = [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number?]

export interface Snapshot {
  /** which match/round the cars belong to */
  k: number
  c: (CarState | null)[]
}

export const net = {
  role: 'local' as Role,
  me: '',
  /** host: the latest input from each guest */
  remote: new Map<string, NetInput & { used: number }>(),
  /** guest: the other cars' inputs from the last snapshot */
  snapInputs: [] as DriveInput[],
  /** guest: newest snapshot not yet applied */
  pending: null as Snapshot | null,
  /** guest: one-way delay to the host, seconds */
  latency: 0.05,
  /** guest: my boost presses so far */
  boostCount: 0,
  lastBoostHeld: false,
  /** guest: how much my car is "in a fight" right now, 0…1 (eases in and out; 'host' mode only) */
  fight: 0,
  /** the room's sync mode */
  sync: 'own' as SyncMode,
  /** host, 'own' mode: each guest's car as its owner last reported it */
  owned: new Map<string, OwnedCar>(),
}

export const roundKey = (matchId: number, round: number) => matchId * 100 + round

const r3 = (v: number) => Math.round(v * 1000) / 1000

/** One car's state, as sent over the network. */
export function carState(car: CarRuntime): CarState {
  const b = car.body
  const p = b.translation()
  const q = b.rotation()
  const v = b.linvel()
  const a = b.angvel()
  return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, v.x, v.y, v.z, a.x, a.y, a.z, car.input.throttle, car.input.steer, car.loose ? 1 : 0, car.input.handbrake ? 1 : 0].map(r3) as CarState
}

/**
 * Host: every car's state. owners[i] is the guest who owns car i in 'own' mode: their own
 * report of it is passed on instead of my copy (which is only my guess).
 */
export function makeSnapshot(key: number, owners: (string | undefined)[] = []): Snapshot {
  return {
    k: key,
    c: cars.map((car, i) => {
      if (!car) return null
      const owner = owners[i]
      const reported = owner ? net.owned.get(owner) : undefined
      return reported && reported.k === key ? reported.cs : carState(car)
    }),
  }
}

/** Own car, driving on its own: differences smaller than this are left alone (units / radians). */
const DEAD_ZONE = 0.25
const DEAD_ZONE_ROT = 0.15
/** Further off than this: jump the physics straight to the host's version (the drawn car still slides over). */
const SNAP_DIST = 1.5
/** Further off than this, don't hide the jump: the car really is somewhere else (new round, respawn). */
const VIS_MAX = 3
/** "In a fight": touching another car, or hit one this recently. The host decides fights, so follow it more. */
const FIGHT_MS = 500
/** How quickly fight mode eases in and out, per snapshot (~30 a second): ~0.15 s to get most of the way. */
const FIGHT_EASE = 0.2
/** Own car, in a full fight: a gentle position and turn fix. Speed and spin are left alone, since the
 *  host's speed and spin for my car haven't seen my latest keys and would bend my path back. */
const FIGHT_K = 0.15
const FIGHT_KR = 0.1
/** A car my screen thinks fell, but that's this far from where its truth says it is, gets put back. */
const UNLOOSE_DIST = 0.3
/** Never look further ahead than this (seconds), however slow the link. */
const MAX_AHEAD = 0.25

/**
 * Guest: pull every car toward the truth in a snapshot.
 *
 * Timing: a snapshot is one trip old when it arrives, and my keys take one more trip to reach
 * the host. So the cars I bump into now meet mine on the host about a round trip after the
 * snapshot was taken: every car is aimed at where it will be by then.
 *
 * My own car:
 *   'own' mode: never touched, my screen is its truth.
 *   'host' mode: it already reacts to my keys, and the host's copy of it is behind (it hasn't
 *   seen my latest keys), so it's left alone while I drive on my own and gets a gentle position
 *   fix while touching another car (eased in and out).
 *
 * Every correction moves the physics, but the drawn car keeps its spot and slides over (car.vis).
 */
export function applySnapshot(snap: Snapshot, myCar: number) {
  const ahead = Math.min(MAX_AHEAD, net.latency * 2)
  snap.c.forEach((st, i) => {
    const car = cars[i]
    if (!st || !car) return
    net.snapInputs[i] = { throttle: st[13], steer: st[14], boost: false, handbrake: st[16] === 1 }
    if (i !== myCar) followCar(car, st, ahead)
    else if (net.sync === 'host') followMine(car, st, ahead)
  })
}

/** Pull someone else's car toward its true state, carried on by `ahead` seconds. */
export function followCar(car: CarRuntime, st: CarState, ahead: number) {
  correct(car, st, ahead, () => [0.4, 0.4, 0.6, 1])
}

/** 'host' mode: my own car, see applySnapshot. */
function followMine(car: CarRuntime, st: CarState, ahead: number) {
  const now = performance.now()
  const fighting = car.touching > 0 || (car.lastHit !== null && now - car.lastHit.at < FIGHT_MS)
  net.fight += ((fighting ? 1 : 0) - net.fight) * FIGHT_EASE
  correct(car, st, ahead, (err, rotErr) => {
    // Driving on my own: trust my screen, only fix slow drift.
    const kFree = err > DEAD_ZONE ? 0.06 : 0
    const krFree = rotErr > DEAD_ZONE_ROT ? 0.04 : 0
    // In a fight: blend toward a gentle fix (no sudden switch, so saved-up error doesn't land all at once).
    const f = net.fight
    return [kFree + (FIGHT_K - kFree) * f, krFree + (FIGHT_KR - krFree) * f, (err > DEAD_ZONE ? 0.1 : 0) * (1 - f), 0]
  })
}

/**
 * Move a car part of the way toward a true state. gains(err, rotErr) gives
 * [position, rotation, velocity, spin], each 0…1 (1 = take the true value); far off or tumbling = take it all.
 */
function correct(car: CarRuntime, st: CarState, ahead: number, gains: (err: number, rotErr: number) => [number, number, number, number]) {
  const b = car.body
  const tumbling = st[15] === 1
  // Where that car will be by then: carried on by its speed and spin.
  const tx = st[0] + st[7] * ahead
  const ty = st[1] + st[8] * ahead
  const tz = st[2] + st[9] * ahead
  const trueQ = { x: st[3], y: st[4], z: st[5], w: st[6] }
  const tq = tumbling ? trueQ : mul(yawQ(st[11] * ahead), trueQ)

  // My guess dropped it through the floor (so it stopped being simulated), but it's still in play.
  if (!b.isEnabled() && st[1] > FLOOR_Y - 2) b.setEnabled(true)
  const p = b.translation()
  const q = b.rotation()
  const err = Math.hypot(tx - p.x, ty - p.y, tz - p.z)
  const rotErr = angle(q, tq)
  let hard = err > SNAP_DIST || tumbling
  if (tumbling && !car.loose) {
    car.loose = true
    car.air = false
    b.setEnabledRotations(true, true, true, true)
  } else if (!tumbling && car.loose && err > UNLOOSE_DIST) {
    // My screen guessed it went over the edge, but it didn't (and it's clearly elsewhere): put it back on its wheels.
    car.loose = false
    car.air = false
    b.setEnabledRotations(false, true, false, true)
    hard = true
  }

  const [k, kr, kv, ka] = hard ? [1, 1, 1, 1] : gains(err, rotErr)
  if (k > 0) b.setTranslation({ x: p.x + (tx - p.x) * k, y: p.y + (ty - p.y) * k, z: p.z + (tz - p.z) * k }, true)
  if (kr > 0) b.setRotation(slerp(q, tq, kr), true)
  if (kv > 0) {
    const v = b.linvel()
    b.setLinvel({ x: v.x + (st[7] - v.x) * kv, y: v.y + (st[8] - v.y) * kv, z: v.z + (st[9] - v.z) * kv }, true)
  }
  if (ka > 0) {
    const a = b.angvel()
    b.setAngvel({ x: a.x + (st[10] - a.x) * ka, y: a.y + (st[11] - a.y) * ka, z: a.z + (st[12] - a.z) * ka }, true)
  }

  // Keep the drawn car where it was; it slides to the new spot over the next few frames.
  const vis = car.vis
  if (err > VIS_MAX) {
    vis.x = vis.y = vis.z = 0
    vis.q = { x: 0, y: 0, z: 0, w: 1 }
  } else {
    const np = b.translation()
    vis.x += p.x - np.x
    vis.y += p.y - np.y
    vis.z += p.z - np.z
    // drawn rotation = vis.q × body rotation, so keep vis.q × q_old = vis.q' × q_new
    if (kr > 0) vis.q = normalize(mul(mul(vis.q, q), conj(b.rotation())))
  }
}

type Q = { x: number; y: number; z: number; w: number }
const yawQ = (a: number): Q => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) })
const conj = (q: Q): Q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w })
function mul(a: Q, b: Q): Q {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  }
}
function normalize(q: Q): Q {
  const l = Math.hypot(q.x, q.y, q.z, q.w) || 1
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l }
}
/** Angle between two rotations, radians. */
function angle(a: Q, b: Q) {
  const d = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w)
  return 2 * Math.acos(Math.min(1, d))
}
function slerp(a: Q, b: Q, t: number): Q {
  let d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w
  const s = d < 0 ? -1 : 1
  d *= s
  // Close enough: normalised lerp is fine for small steps.
  const x = a.x + (b.x * s - a.x) * t
  const y = a.y + (b.y * s - a.y) * t
  const z = a.z + (b.z * s - a.z) * t
  const w = a.w + (b.w * s - a.w) * t
  const l = Math.hypot(x, y, z, w) || 1
  return { x: x / l, y: y / l, z: z / l, w: w / l }
}

/** Host: a guest's input, turning a new boost press into a one-step "boost". */
export function remoteInput(uid: string | undefined): DriveInput {
  const r = uid ? net.remote.get(uid) : undefined
  if (!r) return { throttle: 0, steer: 0, boost: false }
  const boost = r.bc > r.used
  if (boost) r.used = r.bc
  return { throttle: clamp(r.th), steer: clamp(r.st), boost, handbrake: r.hb === 1 }
}

const clamp = (v: number) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0)
