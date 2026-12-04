import { BufferGeometry, Vector3 } from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'
import { shade, type PenSpec } from '../game/pens'

/**
 * Builds a pen from its spec: visual parts plus physics colliders.
 * The pen lies along local X: back end at -length/2, writing tip at +length/2.
 */

export interface PenPart {
  geometry: BufferGeometry
  color: string
  metal?: boolean
  rough?: number
}

export interface PenColliders {
  /** Barrel + tip (+ eraser) as one convex hull. */
  body: { points: Float32Array; mass: number }
  /** Thicker back cap. */
  cap?: { points: Float32Array; mass: number }
  /** Pocket clip: a thin box sticking out of the cap. */
  clip?: { position: [number, number, number]; halfExtents: [number, number, number]; mass: number }
}

/** Polygon ring around the X axis with a flat side facing down. */
function ring(x: number, r: number, sides: number) {
  const pts: Vector3[] = []
  for (let i = 0; i < sides; i++) {
    const a = Math.PI / sides + (i * 2 * Math.PI) / sides
    pts.push(new Vector3(x, r * Math.cos(a), r * Math.sin(a)))
  }
  return pts
}

const flat = (pts: Vector3[]) => new Float32Array(pts.flatMap((v) => [v.x, v.y, v.z]))
const hull = (...groups: Vector3[][]) => new ConvexGeometry(groups.flat())

/** Distance from the pen axis to a flat side (how high the pen's centre sits). */
export const apothem = (spec: PenSpec, scale = 1) => spec.radius * scale * Math.cos(Math.PI / spec.sides)

export function buildPen(spec: PenSpec, color: string) {
  const { length: L, radius: R, sides: S, tipLength } = spec
  const half = L / 2
  const back = -half
  const tipStart = half - tipLength
  const dark = shade(color)
  const parts: PenPart[] = []

  // ---- back end ----
  let barrelStart = back
  if (spec.cap) {
    const capEnd = back + spec.cap.length
    parts.push({
      geometry: hull(ring(back, R * spec.cap.scale, S), ring(capEnd, R * spec.cap.scale, S)),
      color: spec.cap.color === 'shade' ? dark : spec.cap.color,
      metal: spec.metal,
    })
    barrelStart = capEnd
  } else if (spec.eraser) {
    parts.push({ geometry: hull(ring(back, R * 0.92, S), ring(back + 0.14, R * 0.92, S)), color: '#f29bb0', rough: 0.9 })
    parts.push({ geometry: hull(ring(back + 0.14, R * 1.01, S), ring(back + 0.26, R * 1.01, S)), color: '#c9ccd4', metal: true })
    barrelStart = back + 0.26
  }

  // ---- barrel ----
  parts.push({ geometry: hull(ring(barrelStart, R, S), ring(tipStart, R, S)), color, metal: spec.metal })
  if (spec.id === 'gel') {
    // rubber grip
    parts.push({ geometry: hull(ring(tipStart - 0.4, R * 1.04, S), ring(tipStart, R * 1.04, S)), color: '#2a2a30', rough: 0.95 })
  }

  // ---- tip ----
  const point = new Vector3(half, 0, 0)
  switch (spec.tip) {
    case 'pencil':
      parts.push({ geometry: hull(ring(tipStart, R, S), ring(half - 0.09, R * 0.3, S)), color: '#e8c9a0', rough: 0.85 })
      parts.push({ geometry: hull(ring(half - 0.09, R * 0.3, S), [point]), color: '#2b2b2b' })
      break
    case 'marker':
      parts.push({ geometry: hull(ring(tipStart, R, S), ring(half - 0.09, R * 0.5, S)), color: dark })
      parts.push({ geometry: hull(ring(half - 0.09, R * 0.36, 8), ring(half, R * 0.3, 8)), color })
      break
    case 'nib':
      parts.push({ geometry: hull(ring(tipStart, R * 0.95, S), ring(half - 0.12, R * 0.55, S)), color: '#1d1d22' })
      parts.push({ geometry: hull(ring(half - 0.12, R * 0.5, 8), [point]), color: '#d9b24a', metal: true })
      break
    default:
      parts.push({ geometry: hull(ring(tipStart, R, S), ring(half - 0.07, R * 0.28, S)), color: '#3a3a40' })
      parts.push({ geometry: hull(ring(half - 0.07, R * 0.28, S), [point]), color: '#c9ccd4', metal: true })
  }

  // ---- physics ----
  const capShare = spec.cap ? 0.2 : 0
  const clipShare = spec.clip ? 0.04 : 0
  const colliders: PenColliders = {
    body: {
      points: flat([...ring(barrelStart, R, S), ...ring(tipStart, R, S), point]),
      mass: spec.mass * (1 - capShare - clipShare),
    },
  }
  if (spec.cap) {
    colliders.cap = {
      points: flat([...ring(back, R * spec.cap.scale, S), ...ring(back + spec.cap.length, R * spec.cap.scale, S)]),
      mass: spec.mass * capShare,
    }
  }
  if (spec.clip) {
    const cl = spec.clip.length
    const top = apothem(spec, spec.cap?.scale ?? 1)
    const position: [number, number, number] = [back + 0.06 + cl / 2, top + 0.02, 0]
    const halfExtents: [number, number, number] = [cl / 2, 0.016, 0.028]
    colliders.clip = { position, halfExtents, mass: spec.mass * clipShare }
    parts.push({
      geometry: hull(
        [-1, 1].flatMap((sx) =>
          [-1, 1].flatMap((sy) =>
            [-1, 1].map(
              (sz) =>
                new Vector3(position[0] + sx * halfExtents[0], position[1] + sy * halfExtents[1], position[2] + sz * halfExtents[2]),
            ),
          ),
        ),
      ),
      color: spec.clip.color === 'shade' ? dark : spec.clip.color,
      metal: spec.clip.color !== 'shade',
    })
  }

  return { parts, colliders }
}
