/**
 * Arcade RC-car physics on top of Rapier. The chassis slides without friction;
 * this code is the "tyres": engine force along the car, a sideways grip with a
 * limit (so a hard ram still shoves a car sideways), rolling drag and steering.
 */
import type { RapierRigidBody } from '@react-three/rapier'
import { BOOST_COOLDOWN, type CarSpec } from './cars'
import type { DriveInput } from './input'
import { arena, groundHeight, mapSpawns, nearRamp, onSurface, safety } from './maps'

export interface CarRuntime {
  body: RapierRigidBody
  spec: CarSpec
  /** performance.now() when boost is ready again */
  boostReady: number
  /** rotations unlocked once the car leaves the desk, so it tumbles over the edge */
  loose: boolean
  /** rotations unlocked on a ramp or in the air, so the car pitches and rolls; levelled again on landing */
  air: boolean
  lastHit: { by: number; at: number } | null
  /** how many other cars this one is touching right now */
  touching: number
  /** last input, for the wheel animation */
  input: DriveInput
  /** forward speed, for the wheel animation and engine */
  speed: number
  /** where the front wheels point now, -1…1 (eases toward the stick instead of snapping) */
  steer: number
  /**
   * Online guest: how far the drawn car is from the physics body, so a correction from the host
   * slides on screen instead of jumping. World-space offset, and a rotation: drawn = q × body.
   * Shrinks to nothing over ~0.1 s (Car.tsx).
   */
  vis: { x: number; y: number; z: number; q: { x: number; y: number; z: number; w: number } }
}

/** How fast the front wheels turn toward the stick, and back to centre (per second, full lock = 1). */
const STEER_IN = 5
const STEER_OUT = 8
/** Below this forward speed the turn rate scales down with speed (a stopped car can't turn). */
const FULL_TURN_SPEED = 2
/** How quickly the tyres bring the car's spin back in line after a knock (per second). */
const YAW_GRIP = 10
/** Handbrake (drift): engine pull kept, braking (units/s²), sideways grip kept, extra turn, spin grip. */
const HB_ENGINE = 0.4
const HB_BRAKE = 2.5
const HB_GRIP = 0.2
const HB_TURN = 1.6
const HB_YAW_GRIP = 6

export const cars: (CarRuntime | null)[] = []

/** A hit counts as "who knocked you off" for this long. */
export const BLAME_MS = 3000
export const FALL_Y = -0.6

/** The car's facing direction on the desk (model front is local +z). */
export function heading(b: RapierRigidBody) {
  const q = b.rotation()
  const fx = 2 * (q.x * q.z + q.w * q.y)
  const fz = 1 - 2 * (q.x * q.x + q.y * q.y)
  const l = Math.hypot(fx, fz) || 1
  return { fx: fx / l, fz: fz / l, yaw: Math.atan2(fx, fz) }
}

/**
 * What's under the cars. RC Sumo's desk (the current map) by default; another game can swap in
 * its own course with setTerrain, e.g. desks and books at different heights.
 */
export interface Terrain {
  /** height of the surface under (x, z), ignoring anything above height y (a car can't stand on what's over it) */
  ground(x: number, z: number, y: number): number
  /** is there something to stand on under (x, z)? false = over an edge or a hole */
  solid(x: number, z: number, y: number): boolean
  /** how far (x, z) is from the nearest edge or hole (negative = over one) */
  safety(x: number, z: number, y: number): number
  /** on or close to a ramp (cars may pitch and roll here) */
  nearRamp(x: number, z: number, y: number): boolean
}

const sumoTerrain: Terrain = {
  ground: (x, z) => groundHeight(x, z),
  solid: (x, z) => onSurface(x, z),
  safety: (x, z) => safety(x, z),
  nearRamp: (x, z) => nearRamp(x, z),
}
let terrain = sumoTerrain
/** Drive on another game's course (null: back to RC Sumo's desk). */
export function setTerrain(t: Terrain | null) {
  terrain = t ?? sumoTerrain
}

/** A car marked as falling must be at least this far back inside the desk (from the edge or a hole) to drive again. */
const RECOVER_MARGIN = 0.2

/**
 * A car marked as falling (its centre went over an edge or a hole) that didn't fall after all,
 * e.g. it slid back onto the desk: set it back on its wheels and give the tyres back.
 * Without this it would glide on with no grip (the body itself has no friction) until pushed off.
 */
function recover(car: CarRuntime) {
  const b = car.body
  const p = b.translation()
  const ground = terrain.ground(p.x, p.z, p.y)
  const back = terrain.solid(p.x, p.z, p.y) && terrain.safety(p.x, p.z, p.y) > RECOVER_MARGIN && p.y > ground - 0.05 && p.y < ground + 0.3 && Math.abs(b.linvel().y) < 1
  if (!back) return false
  car.loose = false
  car.air = false
  const { yaw } = heading(b)
  if (p.y > ground + 0.02) b.setTranslation({ x: p.x, y: ground + 0.02, z: p.z }, true)
  b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true)
  b.setAngvel({ x: 0, y: b.angvel().y, z: 0 }, true)
  b.setEnabledRotations(false, true, false, true)
  return true
}

/** One physics step of driving for one car. */
export function driveCar(car: CarRuntime, input: DriveInput, dt: number, now: number) {
  const { body: b, spec } = car
  const p = b.translation()
  car.input = input
  if (car.loose && !recover(car)) return

  const ground = terrain.ground(p.x, p.z, p.y)
  if (!terrain.solid(p.x, p.z, p.y) && p.y < ground + 0.12) {
    // Over the edge or down a hole: let it tip and tumble.
    car.loose = true
    car.air = false
    b.setEnabledRotations(true, true, true, true)
    const av = b.angvel()
    b.setAngvel({ x: av.x + (Math.random() - 0.5) * 3, y: av.y, z: av.z + (Math.random() - 0.5) * 3 }, true)
    return
  }

  // Ramps and jumps: free the car to pitch and roll, and set it level again once it's back on the flat.
  const ramp = terrain.nearRamp(p.x, p.z, p.y)
  const v0 = b.linvel()
  if (!car.air && (ramp || p.y > ground + 0.15)) {
    car.air = true
    b.setEnabledRotations(true, true, true, true)
  } else if (
    car.air &&
    !ramp &&
    Math.abs(v0.y) < 1.2 &&
    // landed on its wheels, or came to rest on its side / roof: set it back on its wheels
    (p.y < ground + 0.1 || (Math.hypot(v0.x, v0.y, v0.z) < 0.3 && p.y < ground + 0.7))
  ) {
    car.air = false
    const { yaw } = heading(b)
    if (p.y > ground + 0.1) b.setTranslation({ x: p.x, y: ground + 0.02, z: p.z }, true)
    b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true)
    b.setAngvel({ x: 0, y: b.angvel().y, z: 0 }, true)
    b.setEnabledRotations(false, true, false, true)
  }

  // In the air (off a ramp, or bounced up in a crash): no traction.
  if (p.y > ground + 0.25 || p.y < ground - 0.25) return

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
  // Coasting: rolling drag.
  if (t === 0) along = -Math.sign(vf) * Math.min(Math.abs(vf) / dt, 3)
  // Handbrake: the back wheels lock, so the car scrubs off speed and the engine only half pulls.
  const hb = !!input.handbrake
  if (hb) along = along * HB_ENGINE - Math.sign(vf) * Math.min(Math.abs(vf) / dt, HB_BRAKE)

  // Tyres resist sliding sideways, up to their grip (on the handbrake they barely hold: the car slides).
  const lat = Math.hypot(lx, lz)
  const latA = lat > 0 ? Math.min(lat / dt, spec.grip * (hb ? HB_GRIP : 1)) / lat : 0

  const m = b.mass()
  b.applyImpulse({ x: m * dt * (fx * along - lx * latA), y: 0, z: m * dt * (fz * along - lz * latA) }, true)

  // Steering: ease the front wheels toward the stick...
  const target = input.steer
  const rate = (Math.abs(target) < Math.abs(car.steer) || Math.sign(target) !== Math.sign(car.steer) ? STEER_OUT : STEER_IN) * dt
  car.steer += Math.max(-rate, Math.min(rate, target - car.steer))
  // ...and turn like a real car: the turn rate follows the speed (no spinning on the spot), and flips in reverse.
  // On the handbrake the nose swings round harder, and keeps swinging while the car slides sideways.
  const turnSpeed = hb ? (vf < 0 ? -1 : 1) * Math.hypot(v.x, v.z) : vf
  const turn = car.steer * spec.turn * (hb ? HB_TURN : 1) * Math.max(-1, Math.min(1, turnSpeed / FULL_TURN_SPEED))
  // The tyres pull the car's spin toward that turn; a hard knock can still swing the nose round for a moment.
  const av = b.angvel()
  b.setAngvel({ x: av.x, y: av.y + (turn - av.y) * Math.min(1, (hb ? HB_YAW_GRIP : YAW_GRIP) * dt), z: av.z }, true)

  if (input.boost && now >= car.boostReady) {
    car.boostReady = now + BOOST_COOLDOWN * 1000
    b.applyImpulse({ x: m * fx * spec.boost, y: 0, z: m * fz * spec.boost }, true)
    return 'boost' as const
  }
}

/** Starting spots for the current map, every car facing the middle. */
export const carSpawns = (n: number) => mapSpawns(arena.map, n)

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Is the way ahead along this heading free of edges and holes for `len` units? */
function clearPath(x: number, z: number, ang: number, len: number) {
  for (let t = 0.6; t <= Math.max(0.6, len); t += 0.6) if (safety(x + Math.sin(ang) * t, z + Math.cos(ang) * t) < 0.35) return false
  return true
}

/** The safest direction to head from here (away from edges and holes), preferring the way we're facing. */
function escapeHeading(x: number, z: number, yaw: number) {
  let best = yaw
  let bestScore = -Infinity
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    const score =
      Math.min(safety(x + Math.sin(a) * 0.6, z + Math.cos(a) * 0.6), safety(x + Math.sin(a) * 1.2, z + Math.cos(a) * 1.2)) -
      Math.abs(wrap(a - yaw)) * 0.15
    if (score > bestScore) {
      bestScore = score
      best = a
    }
  }
  return best
}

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
    if (safety(p.x + Math.sin(yaw) * k, p.z + Math.cos(yaw) * k) > 0.4) return mind.escape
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
  if (safety(ax, az) < 0.7) {
    const d = wrap(escapeHeading(p.x, p.z, yaw) - yaw)
    // Facing the danger: brake and swing round.
    if (Math.abs(d) > 1.3) return { throttle: -1, steer: -Math.sign(d), boost: false }
    return { throttle: 1, steer: Math.max(-1, Math.min(1, d * 3)), boost: false }
  }

  let best = -1
  let bestScore = Infinity
  for (let i = 0; i < cars.length; i++) {
    const o = cars[i]
    if (i === me || !o || !alive[i]) continue
    const q = o.body.translation()
    const score = Math.hypot(q.x - p.x, q.z - p.z) + Math.max(0, safety(q.x, q.z)) * 1.5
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
  // Head straight for it, or swing a little either way to go round a hole.
  const direct = Math.atan2(tx - p.x, tz - p.z)
  let ang = direct
  for (const off of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4]) {
    if (clearPath(p.x, p.z, direct + off, Math.min(dist, 1.8))) {
      ang = direct + off
      break
    }
  }
  const d = wrap(ang - yaw)

  if (Math.abs(d) > 2.3 && dist < 1.6) return { throttle: -0.8, steer: -Math.sign(d), boost: false }
  const steer = Math.max(-1, Math.min(1, d * 2.5))
  const throttle = Math.abs(d) < 1.1 ? 1 : 0.4

  const safeAhead = [1, 2].every((t) => safety(p.x + Math.sin(yaw) * t, p.z + Math.cos(yaw) * t) > 0)
  const charging = now < mind.chargeUntil
  const boost =
    Math.abs(d) < 0.25 && dist < 2.8 && dist > 0.5 && safeAhead && now >= car.boostReady && (charging || Math.random() < 0.05)
  return { throttle, steer, boost }
}
