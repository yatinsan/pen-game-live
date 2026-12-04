/**
 * Arcade RC-car physics on top of Rapier. The chassis slides without friction;
 * this code is the "tyres": engine force along the car, a sideways grip with a
 * limit (so a hard ram still shoves a car sideways), rolling drag and steering.
 */
import type { RapierRigidBody } from '@react-three/rapier'
import { DESK_D, DESK_W } from '../game/constants'
import { BOOST_COOLDOWN, type CarSpec } from './cars'
import type { DriveInput } from './input'

export interface CarRuntime {
  body: RapierRigidBody
  spec: CarSpec
  /** performance.now() when boost is ready again */
  boostReady: number
  /** rotations unlocked once the car leaves the desk, so it tumbles over the edge */
  loose: boolean
  lastHit: { by: number; at: number } | null
  /** last input, for the wheel animation */
  input: DriveInput
  /** forward speed, for the wheel animation and engine */
  speed: number
  /** where the front wheels point now, -1…1 (eases toward the stick instead of snapping) */
  steer: number
}

/** How fast the front wheels turn toward the stick, and back to centre (per second, full lock = 1). */
const STEER_IN = 5
const STEER_OUT = 8
/** Below this forward speed the turn rate scales down with speed (a stopped car can't turn). */
const FULL_TURN_SPEED = 2
/** How quickly the tyres bring the car's spin back in line after a knock (per second). */
const YAW_GRIP = 10

export const cars: (CarRuntime | null)[] = []

/** A hit counts as "who knocked you off" for this long. */
export const BLAME_MS = 3000
export const FALL_Y = -0.6
const HALF_W = DESK_W / 2
const HALF_D = DESK_D / 2

export const onDesk = (x: number, z: number, margin = 0) => Math.abs(x) < HALF_W - margin && Math.abs(z) < HALF_D - margin

/** How far a point is from the nearest desk edge (negative = off the desk). */
export const edgeDistance = (x: number, z: number) => Math.min(HALF_W - Math.abs(x), HALF_D - Math.abs(z))

/** The car's facing direction on the desk (model front is local +z). */
export function heading(b: RapierRigidBody) {
  const q = b.rotation()
  const fx = 2 * (q.x * q.z + q.w * q.y)
  const fz = 1 - 2 * (q.x * q.x + q.y * q.y)
  const l = Math.hypot(fx, fz) || 1
  return { fx: fx / l, fz: fz / l, yaw: Math.atan2(fx, fz) }
}

/** One physics step of driving for one car. */
/** `outward` is the sudden-death strength, 0 (off) to 1 (full). */
export function driveCar(car: CarRuntime, input: DriveInput, dt: number, now: number, outward: number) {
  const { body: b, spec } = car
  const p = b.translation()
  car.input = input

  if (!onDesk(p.x, p.z)) {
    // Over the edge: let it tip and tumble.
    if (!car.loose) {
      car.loose = true
      b.setEnabledRotations(true, true, true, true)
      const av = b.angvel()
      b.setAngvel({ x: av.x + (Math.random() - 0.5) * 3, y: av.y, z: av.z + (Math.random() - 0.5) * 3 }, true)
    }
    return
  }
  // Airborne (bounced up after a crash): no traction.
  if (p.y > 0.3 || p.y < -0.25) return

  const { fx, fz } = heading(b)
  const v = b.linvel()
  const vf = v.x * fx + v.z * fz
  car.speed = vf
  const lx = v.x - fx * vf
  const lz = v.z - fz * vf

  // Engine, capped at top speed (a boost can still carry you past it).
  let along = 0
  const t = input.throttle
  const top = t >= 0 ? spec.maxSpeed : spec.maxSpeed * 0.55
  if (t !== 0 && (Math.sign(t) !== Math.sign(vf) || Math.abs(vf) < top)) along = t * spec.accel * (Math.sign(t) !== Math.sign(vf) && Math.abs(vf) > 0.3 ? 1.6 : 1)
  // Sudden death (outward 0–1): the desk gets slippery and tips everyone toward the nearest edge.
  const slip = 1 - outward * 0.75
  // Coasting: rolling drag.
  if (t === 0) along = -Math.sign(vf) * Math.min(Math.abs(vf) / dt, 3 * slip)

  // Tyres resist sliding sideways, up to their grip.
  const lat = Math.hypot(lx, lz)
  const latA = lat > 0 ? Math.min(lat / dt, spec.grip * slip) / lat : 0

  let ox = 0
  let oz = 0
  if (outward > 0) {
    const len = Math.hypot(p.x / HALF_W, p.z / HALF_D) || 1
    ox = (p.x / HALF_W / len) * outward * 5
    oz = (p.z / HALF_D / len) * outward * 5
  }

  const m = b.mass()
  b.applyImpulse({ x: m * dt * (fx * along - lx * latA + ox), y: 0, z: m * dt * (fz * along - lz * latA + oz) }, true)

  // Steering: ease the front wheels toward the stick...
  const target = input.steer
  const rate = (Math.abs(target) < Math.abs(car.steer) || Math.sign(target) !== Math.sign(car.steer) ? STEER_OUT : STEER_IN) * dt
  car.steer += Math.max(-rate, Math.min(rate, target - car.steer))
  // ...and turn like a real car: the turn rate follows the speed (no spinning on the spot), and flips in reverse.
  const turn = car.steer * spec.turn * Math.max(-1, Math.min(1, vf / FULL_TURN_SPEED))
  // The tyres pull the car's spin toward that turn; a hard knock can still swing the nose round for a moment.
  const av = b.angvel()
  b.setAngvel({ x: av.x, y: av.y + (turn - av.y) * Math.min(1, YAW_GRIP * dt), z: av.z }, true)

  if (input.boost && now >= car.boostReady) {
    car.boostReady = now + BOOST_COOLDOWN * 1000
    b.applyImpulse({ x: m * fx * spec.boost, y: 0, z: m * fz * spec.boost }, true)
    return 'boost' as const
  }
}

/** Starting spots around an oval, every car facing the middle. */
export function carSpawns(n: number) {
  const a = n <= 2 ? 2.6 : 3.2
  const b = n <= 2 ? 0 : 1.8
  return Array.from({ length: n }, (_, i) => {
    const t = Math.PI + (2 * Math.PI * i) / n
    const x = a * Math.cos(t)
    const z = b * Math.sin(t)
    return { position: [x, 0.03, z] as [number, number, number], yaw: Math.atan2(-x, -z) }
  })
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Per-CPU memory: when it got stuck in a shoving match, and when to stop backing off. */
const brain: { stuckSince: number; escapeUntil: number; escape: DriveInput; chargeUntil: number }[] = []

/** A CPU driver: hunt the easiest target (close, and near an edge), stay away from the edges yourself. */
export function cpuInput(me: number, alive: boolean[], now: number): DriveInput {
  const car = cars[me]
  if (!car) return { throttle: 0, steer: 0, boost: false }
  const p = car.body.translation()
  const v = car.body.linvel()
  const { yaw } = heading(car.body)
  const mind = (brain[me] ??= { stuckSince: 0, escapeUntil: 0, escape: { throttle: 0, steer: 0, boost: false }, chargeUntil: 0 })
  const speed = Math.hypot(v.x, v.z)

  // Wriggling out after getting stuck (then charging back in).
  if (now < mind.escapeUntil) {
    const k = Math.sign(mind.escape.throttle)
    // ...unless that would drive us off the desk.
    if (edgeDistance(p.x + Math.sin(yaw) * k, p.z + Math.cos(yaw) * k) > 0.4) return mind.escape
    mind.escapeUntil = 0
  }

  // Flooring it but going nowhere (a shoving match, or wedged against someone): back off or pull away, then charge.
  if (Math.abs(car.input.throttle) > 0.3 && speed < 0.5) {
    if (!mind.stuckSince) mind.stuckSince = now
    else if (now - mind.stuckSince > 900 + (me % 3) * 200) {
      mind.stuckSince = 0
      mind.escapeUntil = now + 450 + Math.random() * 350
      mind.chargeUntil = mind.escapeUntil + 1200
      mind.escape = { throttle: -Math.sign(car.input.throttle), steer: Math.random() < 0.5 ? 1 : -1, boost: false }
      return mind.escape
    }
  } else mind.stuckSince = 0

  // Danger check: where will I be in a moment?
  const ax = p.x + v.x * 0.45
  const az = p.z + v.z * 0.45
  if (edgeDistance(ax, az) < 0.7) {
    const toC = Math.atan2(-p.x, -p.z)
    const d = wrap(toC - yaw)
    // Facing away from the centre and fast: brake and swing round.
    if (Math.abs(d) > 1.3) return { throttle: -1, steer: -Math.sign(d), boost: false }
    return { throttle: 1, steer: Math.max(-1, Math.min(1, d * 3)), boost: false }
  }

  let best = -1
  let bestScore = Infinity
  for (let i = 0; i < cars.length; i++) {
    const o = cars[i]
    if (i === me || !o || !alive[i]) continue
    const q = o.body.translation()
    const score = Math.hypot(q.x - p.x, q.z - p.z) + edgeDistance(q.x, q.z) * 1.5
    if (score < bestScore) {
      bestScore = score
      best = i
    }
  }
  if (best < 0) return { throttle: 0, steer: 0, boost: false }

  const q = cars[best]!.body.translation()
  const qv = cars[best]!.body.linvel()
  // Aim where the target will be, and come at it from the centre side so the hit pushes it outward.
  let tx = q.x + qv.x * 0.3
  let tz = q.z + qv.z * 0.3
  const outLen = Math.hypot(tx, tz)
  if (outLen > 0.5) {
    const ux = tx / outLen
    const uz = tz / outLen
    const behind = (p.x - tx) * ux + (p.z - tz) * uz // > 0: I'm on the far (edge) side
    if (behind > -0.3) {
      tx -= ux * 1.4
      tz -= uz * 1.4
    }
  }
  const dist = Math.hypot(tx - p.x, tz - p.z)
  const d = wrap(Math.atan2(tx - p.x, tz - p.z) - yaw)

  if (Math.abs(d) > 2.3 && dist < 1.6) return { throttle: -0.8, steer: -Math.sign(d), boost: false }
  const steer = Math.max(-1, Math.min(1, d * 2.5))
  const throttle = Math.abs(d) < 1.1 ? 1 : 0.4

  const safeAhead = edgeDistance(p.x + Math.sin(yaw) * 2, p.z + Math.cos(yaw) * 2) > 0
  const charging = now < mind.chargeUntil
  const boost =
    Math.abs(d) < 0.25 && dist < 2.8 && dist > 0.5 && safeAhead && now >= car.boostReady && (charging || Math.random() < 0.05)
  return { throttle, steer, boost }
}
