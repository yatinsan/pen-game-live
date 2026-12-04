/**
 * Online RC Sumo, the physics side. The host simulates everything for real; guests
 * simulate too (so their own car reacts instantly) and are pulled toward the host's
 * snapshots ~20 times a second.
 */
import type { DriveInput } from '../input'
import { cars } from '../drive'

export type Role = 'local' | 'host' | 'guest'

/** What a guest sends the host: stick + a boost counter (a count can't be lost the way a single "pressed" packet can). */
export interface NetInput {
  th: number
  st: number
  bc: number
}

/** Per car: position, rotation, velocity, spin, current throttle/steer, tumbling (0/1). */
type CarState = [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]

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
}

export const roundKey = (matchId: number, round: number) => matchId * 100 + round

const r3 = (v: number) => Math.round(v * 1000) / 1000

export function makeSnapshot(key: number): Snapshot {
  return {
    k: key,
    c: cars.map((car) => {
      if (!car) return null
      const b = car.body
      const p = b.translation()
      const q = b.rotation()
      const v = b.linvel()
      const a = b.angvel()
      return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, v.x, v.y, v.z, a.x, a.y, a.z, car.input.throttle, car.input.steer, car.loose ? 1 : 0].map(r3) as CarState
    }),
  }
}

/** Guest: pull every car toward the host's version (snap if it's far off). */
export function applySnapshot(snap: Snapshot, myCar: number) {
  const age = net.latency
  snap.c.forEach((st, i) => {
    const car = cars[i]
    if (!st || !car) return
    net.snapInputs[i] = { throttle: st[13], steer: st[14], boost: false }
    const b = car.body
    // Where the host's car is by now, roughly.
    const tx = st[0] + st[7] * age
    const ty = st[1] + st[8] * age
    const tz = st[2] + st[9] * age
    const p = b.translation()
    const err = Math.hypot(tx - p.x, ty - p.y, tz - p.z)
    const tumbling = st[15] === 1
    if (tumbling && !car.loose) {
      car.loose = true
      car.air = false
      b.setEnabledRotations(true, true, true, true)
    }
    const hard = err > 0.9 || tumbling
    // Your own car only gets nudged (it already reacts to your input); others follow closely.
    const k = hard ? 1 : i === myCar ? 0.12 : 0.4
    b.setTranslation({ x: p.x + (tx - p.x) * k, y: p.y + (ty - p.y) * k, z: p.z + (tz - p.z) * k }, true)
    const q = b.rotation()
    b.setRotation(slerp(q, { x: st[3], y: st[4], z: st[5], w: st[6] }, k), true)
    const v = b.linvel()
    const kv = hard ? 1 : i === myCar ? 0.2 : 0.6
    b.setLinvel({ x: v.x + (st[7] - v.x) * kv, y: v.y + (st[8] - v.y) * kv, z: v.z + (st[9] - v.z) * kv }, true)
    if (hard || i !== myCar) b.setAngvel({ x: st[10], y: st[11], z: st[12] }, true)
  })
}

type Q = { x: number; y: number; z: number; w: number }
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
  return { throttle: clamp(r.th), steer: clamp(r.st), boost }
}

const clamp = (v: number) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0)
