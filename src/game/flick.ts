import type { RapierRigidBody } from '@react-three/rapier'
import { MAX_IMPULSE, MAX_PLAYERS, MIN_IMPULSE } from './constants'
import { PEN_SPECS } from './pens'
import { sfx } from './sound'
import { useGame, type PlayerId, type Vec3 } from './store'

/** Live physics bodies of every seat's pen, registered by <Pen> (null = no pen on the desk). */
export const penBodies: (RapierRigidBody | null)[] = Array.from({ length: MAX_PLAYERS }, () => null)

export interface Move {
  by: PlayerId
  origin: Vec3
  dir: Vec3
  power: number
}

/** Spin from an off-centre grab is limited to what a grab this far from the centre would give. */
const MAX_SPIN_ARM = 0.35

/** Set by the online layer to send moves made on this screen. */
export const netHooks: { onLocalMove?: (move: Move) => void } = {}

/** Apply a move to the physics world (used for local and remote moves alike). */
export function applyMove({ by, origin, dir, power }: Move) {
  const body = penBodies[by]
  if (!body) return
  // Scale by sqrt(mass): heavy pens still move, but slower; light pens zip.
  const mass = PEN_SPECS[useGame.getState().pens[by].type].mass
  const mag = (MIN_IMPULSE + power * (MAX_IMPULSE - MIN_IMPULSE)) * Math.sqrt(mass)
  const F = { x: dir[0] * mag, y: 0, z: dir[2] * mag }
  // Push through the centre of mass, so the flick itself never tips the pen up…
  body.applyImpulse(F, true)
  // …and turn the grab point into a flat spin (yaw only), capped. Applying the whole push at
  // the grab point spun pens grabbed near the end so fast that the cap and clip bounced them
  // off the desk like a wobbly wheel.
  const com = body.worldCom()
  const rx = origin[0] - com.x
  const rz = origin[2] - com.z
  const maxTwist = mag * MAX_SPIN_ARM
  const twist = Math.max(-maxTwist, Math.min(maxTwist, rz * F.x - rx * F.z))
  body.applyTorqueImpulse({ x: 0, y: twist, z: 0 }, true)
  sfx.flick(power)
  useGame.getState().beginSim()
}

/** A move made on this screen (by a human or the CPU). */
export function flick(by: PlayerId, origin: Vec3, dir: Vec3, power: number) {
  const move: Move = { by, origin, dir, power }
  applyMove(move)
  if (useGame.getState().kind === 'online') netHooks.onLocalMove?.(move)
}

export interface PenPose {
  p: Vec3
  q: [number, number, number, number]
}

/** Positions of every seat's pen (null for an empty seat). */
export function snapshotPens(): (PenPose | null)[] {
  const n = useGame.getState().pens.length
  return Array.from({ length: n }, (_, i) => {
    const b = penBodies[i]
    if (!b) return null
    const t = b.translation()
    const r = b.rotation()
    return { p: [t.x, t.y, t.z], q: [r.x, r.y, r.z, r.w] }
  })
}

/** Snap the pens to the authoritative poses sent by the shooter. */
export function applySnapshot(poses: (PenPose | null | undefined)[]) {
  poses.forEach((pose, i) => {
    const b = penBodies[i]
    if (!b || !pose) return
    b.setTranslation({ x: pose.p[0], y: pose.p[1], z: pose.p[2] }, true)
    b.setRotation({ x: pose.q[0], y: pose.q[1], z: pose.q[2], w: pose.q[3] }, true)
    b.setLinvel({ x: 0, y: 0, z: 0 }, true)
    b.setAngvel({ x: 0, y: 0, z: 0 }, true)
  })
}

if (import.meta.env.DEV) {
  ;(window as unknown as Record<string, unknown>).__pen = { penBodies, flick, useGame }
}
