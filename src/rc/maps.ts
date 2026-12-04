/**
 * RC Sumo arenas. Each map is a desk top (centred on the origin, top at y = 0)
 * with optional holes to fall through, jump ramps and solid obstacles.
 */
import { DESK_D, DESK_W } from '../game/constants'

export type MapId = 'desk' | 'big'

/** An axis-aligned rectangle on the desk: centre x/z, width (x) and depth (z). */
export interface Rect {
  x: number
  z: number
  w: number
  d: number
}

/** A wedge that rises toward its heading (yaw, same convention as a car: 0 = +z). */
export interface Ramp {
  x: number
  z: number
  len: number
  w: number
  h: number
  yaw: number
  color: string
}

/** A solid block sitting on the desk (pencil case, eraser…). */
export interface Block extends Rect {
  h: number
  color: string
  trim?: string
}

export interface RcMap {
  id: MapId
  name: string
  blurb: string
  w: number
  d: number
  holes: Rect[]
  ramps: Ramp[]
  blocks: Block[]
  /** start oval: half-width, half-depth, and how far round the first car starts (radians) */
  spawn: (n: number) => { a: number; b: number; phase: number }
  camera: [number, number, number]
  /** orbit zoom limits */
  zoom: [number, number]
  /** can the camera ride behind your car? (small desks stay on the fixed overview) */
  followCam: boolean
  /** the classroom around it (bigger desks need a bigger room), where the other desks go, and the shadow area */
  room?: { left: number; right: number; back: number; front: number; ceiling: number }
  spread?: number
  shadowSpan?: number
  board: { title: string; line: string }
}

export const MAPS: Record<MapId, RcMap> = {
  desk: {
    id: 'desk',
    name: 'Classic desk',
    blurb: 'One school desk. Pure sumo: shove them off the edge.',
    w: DESK_W,
    d: DESK_D,
    holes: [],
    ramps: [],
    blocks: [],
    spawn: (n) => ({ a: n <= 2 ? 2.6 : 3.2, b: n <= 2 ? 0 : 1.8, phase: 0 }),
    camera: [0, 8, 9.5],
    zoom: [6, 13],
    followCam: false,
    board: { title: 'RC SUMO!', line: 'Today: ram the cars off the desk' },
  },
  big: {
    id: 'big',
    name: 'Giant desk',
    blurb: 'A giant desk, four times the size: holes to fall through, ramps to jump and things to hide behind.',
    w: 28,
    d: 18,
    holes: [
      // the pit in the middle: jump it from the ramps (boost helps!)
      { x: 0, z: 0, w: 2.2, d: 1.8 },
      // either side of the middle, with a ramp to jump each one
      { x: -6.5, z: 0, w: 1.4, d: 2.4 },
      { x: 6.5, z: 0, w: 1.4, d: 2.4 },
      // long slots at the front and back
      { x: 0, z: -6.2, w: 3.6, d: 1 },
      { x: 0, z: 6.2, w: 3.6, d: 1 },
      // the four corners
      { x: -10, z: -5.5, w: 2.2, d: 1.6 },
      { x: 10, z: -5.5, w: 2.2, d: 1.6 },
      { x: -10, z: 5.5, w: 2.2, d: 1.6 },
      { x: 10, z: 5.5, w: 2.2, d: 1.6 },
    ],
    ramps: [
      // over the middle pit, one each way
      { x: -2.05, z: -0.45, len: 1.3, w: 0.85, h: 0.4, yaw: Math.PI / 2, color: '#2e6db4' },
      { x: 2.05, z: 0.45, len: 1.3, w: 0.85, h: 0.4, yaw: -Math.PI / 2, color: '#c0392b' },
      // outward over the side holes
      { x: -4.85, z: 0, len: 1.3, w: 1, h: 0.4, yaw: -Math.PI / 2, color: '#8e44ad' },
      { x: 4.85, z: 0, len: 1.3, w: 1, h: 0.4, yaw: Math.PI / 2, color: '#e67e22' },
      // outward over the slots
      { x: 1.4, z: 4.75, len: 1.3, w: 1, h: 0.4, yaw: 0, color: '#3b8f4f' },
      { x: -1.4, z: -4.75, len: 1.3, w: 1, h: 0.4, yaw: Math.PI, color: '#e0a526' },
      // kickers out on the open desk
      { x: -9, z: 2.2, len: 1.1, w: 1, h: 0.3, yaw: Math.PI / 2, color: '#16a085' },
      { x: 9, z: -2.2, len: 1.1, w: 1, h: 0.3, yaw: -Math.PI / 2, color: '#d35400' },
    ],
    blocks: [
      { x: -6, z: 4.5, w: 1.7, d: 0.55, h: 0.45, color: '#2e6db4', trim: '#f6c445' },
      { x: 6, z: -4.5, w: 1, d: 0.6, h: 0.35, color: '#f4a6b8', trim: '#3b6fd1' },
      // stacks of books at the far ends
      { x: -10.5, z: -1, w: 1.6, d: 2.2, h: 0.5, color: '#c0392b', trim: '#fff6d8' },
      { x: 10.5, z: 1, w: 1.6, d: 2.2, h: 0.5, color: '#3b8f4f', trim: '#fff6d8' },
    ],
    spawn: () => ({ a: 8, b: 4.6, phase: 0.5 }),
    camera: [0, 15, 20],
    zoom: [10, 27],
    followCam: true,
    board: { title: 'RC SUMO!', line: 'Giant desk: mind the holes!' },
    room: { left: -26, right: 26, back: -15, front: 28, ceiling: 20 },
    spread: 19.5,
    shadowSpan: 16,
  },
}

export const MAP_ORDER: MapId[] = ['desk', 'big']
export const isMapId = (v: unknown): v is MapId => v === 'desk' || v === 'big'

/** The map the physics and CPU drivers use right now (set by the scene). */
export const arena = { map: MAPS.desk }

const inRect = (r: Rect, x: number, z: number, grow = 0) => Math.abs(x - r.x) < r.w / 2 + grow && Math.abs(z - r.z) < r.d / 2 + grow

/** Is there desk under this point? (inside the edges and not over a hole) */
export function onSurface(x: number, z: number) {
  const m = arena.map
  if (Math.abs(x) >= m.w / 2 || Math.abs(z) >= m.d / 2) return false
  return !m.holes.some((h) => inRect(h, x, z))
}

/** How far a point is from the nearest edge or hole (negative = over one). */
export function safety(x: number, z: number) {
  const m = arena.map
  let s = Math.min(m.w / 2 - Math.abs(x), m.d / 2 - Math.abs(z))
  for (const h of m.holes) {
    const dx = Math.abs(x - h.x) - h.w / 2
    const dz = Math.abs(z - h.z) - h.d / 2
    const d = dx > 0 || dz > 0 ? Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) : Math.max(dx, dz)
    s = Math.min(s, d)
  }
  return s
}

/** A ramp's local frame: `along` runs up the slope (−len/2 … len/2), `side` across it. */
function rampLocal(r: Ramp, x: number, z: number) {
  const dx = x - r.x
  const dz = z - r.z
  const s = Math.sin(r.yaw)
  const c = Math.cos(r.yaw)
  return { along: dx * s + dz * c, side: dx * c - dz * s }
}

/** Height of whatever the car would stand on here: a ramp, the top of a block, or the desk (0). */
export function groundHeight(x: number, z: number) {
  let g = 0
  for (const k of arena.map.blocks) if (inRect(k, x, z)) g = Math.max(g, k.h)
  for (const r of arena.map.ramps) {
    const { along, side } = rampLocal(r, x, z)
    if (Math.abs(side) < r.w / 2 && Math.abs(along) < r.len / 2) g = Math.max(g, (r.h * (along + r.len / 2)) / r.len)
  }
  return g
}

/** On or close to a ramp (cars may pitch and roll here). */
export function nearRamp(x: number, z: number, grow = 0.7) {
  return arena.map.ramps.some((r) => {
    const { along, side } = rampLocal(r, x, z)
    return Math.abs(side) < r.w / 2 + grow && Math.abs(along) < r.len / 2 + grow
  })
}

/**
 * The parts of the desk top left after cutting out the holes, as rectangles
 * (for colliders): split into strips at every hole edge, then cut each strip.
 */
export function solidPieces(m: RcMap): Rect[] {
  const hw = m.w / 2
  const hd = m.d / 2
  const xs = [...new Set([-hw, hw, ...m.holes.flatMap((h) => [h.x - h.w / 2, h.x + h.w / 2])])].sort((a, b) => a - b)
  const out: Rect[] = []
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i]
    const x1 = xs[i + 1]
    const mid = (x0 + x1) / 2
    const cuts = m.holes
      .filter((h) => Math.abs(mid - h.x) < h.w / 2)
      .map((h) => [h.z - h.d / 2, h.z + h.d / 2] as const)
      .sort((a, b) => a[0] - b[0])
    let z = -hd
    for (const [c0, c1] of [...cuts, [hd, hd] as const]) {
      if (c0 > z) out.push({ x: mid, z: (z + c0) / 2, w: x1 - x0, d: c0 - z })
      z = Math.max(z, c1)
    }
  }
  return out
}

/** Starting spots around the map's oval, every car facing the middle. */
export function mapSpawns(m: RcMap, n: number) {
  const { a, b, phase } = m.spawn(n)
  return Array.from({ length: n }, (_, i) => {
    const t = Math.PI + phase + (2 * Math.PI * i) / n
    const x = a * Math.cos(t)
    const z = b * Math.sin(t)
    return { position: [x, 0.03, z] as [number, number, number], yaw: Math.atan2(-x, -z) }
  })
}
