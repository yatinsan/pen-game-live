/**
 * Desk Dash courses: desks and stacks of books at different heights, ramps to jump the gaps,
 * checkpoint gates to pass in order, and a finish gate.
 *
 * Units and directions match RC Sumo: a car is about 1 long, y is up, and a heading (yaw) of 0
 * points along +z (yaw −π/2 points along −x, which is to your right when you face +z).
 */
import type { Terrain } from '../rc/drive'

/** A flat box to drive on. y = its top; it's `h` thick below that. */
export interface Platform {
  kind: 'desk' | 'books'
  x: number
  z: number
  w: number
  d: number
  y: number
  h: number
  color?: string
}

/** A wedge sitting on a surface at height y, rising `h` toward its heading. */
export interface CourseRamp {
  x: number
  z: number
  y: number
  len: number
  w: number
  h: number
  yaw: number
  color: string
}

/** A checkpoint (or the finish): a glowing ring w across to drive into. y = the surface it stands on; yaw = the way on (where you face after a restart here). */
export interface Gate {
  x: number
  z: number
  y: number
  yaw: number
  w: number
}

export interface Pose {
  x: number
  y: number
  z: number
  yaw: number
}

export interface Course {
  id: string
  name: string
  blurb: string
  start: Pose
  platforms: Platform[]
  ramps: CourseRamp[]
  checkpoints: Gate[]
  finish: Gate
  /** gold, silver, bronze: finish within this many seconds */
  medals: [number, number, number]
  /** below this you've fallen: back to the last checkpoint */
  killY: number
  /** the classroom around it, and where the other desks stand */
  room: { left: number; right: number; back: number; front: number; ceiling: number }
  spread: number
}

const DESK = 0.3

export const COURSES: Course[] = [
  {
    id: 'first-jumps',
    name: 'First Jumps',
    blurb: 'Jump to the next desk, drop down, turn right and jump again.',
    start: { x: 0, y: 0.05, z: -2.8, yaw: 0 },
    platforms: [
      // start desk
      { kind: 'desk', x: 0, z: 0, w: 4, d: 8, y: 0, h: DESK },
      // across the first gap (jump from the ramp)
      { kind: 'desk', x: 0, z: 9.4, w: 4, d: 7.2, y: 0, h: DESK },
      // a pile of books in the way
      { kind: 'books', x: 1.1, z: 10, w: 1.4, d: 1, y: 0.35, h: 0.35, color: '#2e6db4' },
      // a lower desk: drive off the end and drop onto it, then turn right
      { kind: 'desk', x: 0, z: 16, w: 8, d: 5, y: -0.6, h: DESK },
      // across the second gap, to the finish
      { kind: 'desk', x: -9, z: 16.5, w: 6, d: 4, y: -0.5, h: DESK },
    ],
    ramps: [
      { x: 0, z: 3.1, y: 0, len: 1.3, w: 1.6, h: 0.4, yaw: 0, color: '#c0392b' },
      { x: -3.1, z: 16.5, y: -0.6, len: 1.3, w: 1.6, h: 0.4, yaw: -Math.PI / 2, color: '#e67e22' },
    ],
    checkpoints: [
      { x: 0, z: 7.2, y: 0, yaw: 0, w: 2.2 },
      { x: 0, z: 14.4, y: -0.6, yaw: 0, w: 2.2 },
    ],
    finish: { x: -10.8, z: 16.5, y: -0.5, yaw: -Math.PI / 2, w: 2.2 },
    medals: [12, 16, 24],
    killY: -2.2,
    room: { left: -30, right: 30, back: -14, front: 34, ceiling: 20 },
    spread: 26,
  },
]

export const courseById = (id: string) => COURSES.find((c) => c.id === id) ?? COURSES[0]

/** How far above a surface's top the car may be and still count as standing on it (and not under it). */
const STEP = 0.3

const inRect = (p: Platform, x: number, z: number) => Math.abs(x - p.x) <= p.w / 2 && Math.abs(z - p.z) <= p.d / 2

/** A ramp's local frame: `along` runs up the slope (−len/2 … len/2), `side` across it. */
function rampLocal(r: CourseRamp, x: number, z: number) {
  const dx = x - r.x
  const dz = z - r.z
  const fx = Math.sin(r.yaw)
  const fz = Math.cos(r.yaw)
  return { along: dx * fx + dz * fz, side: dx * fz - dz * fx }
}

function rampTop(r: CourseRamp, x: number, z: number): number | null {
  const { along, side } = rampLocal(r, x, z)
  if (Math.abs(side) > r.w / 2 || Math.abs(along) > r.len / 2) return null
  return r.y + (r.h * (along + r.len / 2)) / r.len
}

/** The surfaces under (x, z) that a car at height y could be standing on: their tops. */
function topsUnder(c: Course, x: number, z: number, y: number) {
  const tops: number[] = []
  for (const p of c.platforms) if (inRect(p, x, z) && p.y <= y + STEP) tops.push(p.y)
  for (const r of c.ramps) {
    const t = rampTop(r, x, z)
    if (t !== null && t <= y + STEP) tops.push(t)
  }
  return tops
}

/** Physics view of a course for the car (see Terrain in rc/drive.ts). The floor is far below: falling there is out. */
export function courseTerrain(c: Course): Terrain {
  return {
    ground: (x, z, y) => {
      const tops = topsUnder(c, x, z, y)
      return tops.length ? Math.max(...tops) : c.killY - 10
    },
    solid: (x, z, y) => topsUnder(c, x, z, y).length > 0,
    safety: (x, z, y) => {
      let best = -1
      for (const p of c.platforms) if (inRect(p, x, z) && p.y <= y + STEP) best = Math.max(best, Math.min(p.w / 2 - Math.abs(x - p.x), p.d / 2 - Math.abs(z - p.z)))
      return best
    },
    nearRamp: (x, z, y) =>
      c.ramps.some((r) => {
        const { along, side } = rampLocal(r, x, z)
        return Math.abs(side) < r.w / 2 + 0.7 && Math.abs(along) < r.len / 2 + 0.7 && Math.abs(y - r.y) < r.h + 0.6
      }),
  }
}

/** Is a point inside a checkpoint's ring (and not far above or below it)? */
export function inGate(g: Gate, x: number, y: number, z: number) {
  return Math.hypot(x - g.x, z - g.z) < g.w / 2 && y > g.y - 0.5 && y < g.y + 1.5
}

/** Where you restart after a fall: the last gate you passed (or the start), facing on. */
export function respawnPose(c: Course, passed: number): Pose {
  if (passed <= 0) return c.start
  const g = c.checkpoints[passed - 1]
  return { x: g.x, y: g.y + 0.05, z: g.z, yaw: g.yaw }
}

/** The medal for a time: 0 gold, 1 silver, 2 bronze, -1 none. */
export const medalFor = (c: Course, seconds: number) => c.medals.findIndex((m) => seconds <= m)
