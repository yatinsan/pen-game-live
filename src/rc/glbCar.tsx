/**
 * Cars drawn from downloaded .glb models.
 *
 * Every model is turned to face +z, stood on y = 0, centred and scaled to the car's length.
 * The wheels are then cut out of the model: every triangle that lies inside a wheel's
 * cylinder (found from the tyre meshes) moves into that wheel's own group, so the wheels
 * spin and steer even when the model has them merged with the body or with each other.
 * Inside a wheel only the round pieces centred on the axle spin; off-centre pieces such as
 * brackets and calipers stay still and only turn with the steering.
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  Material,
  Matrix4,
  Mesh,
  Vector3,
  type Group,
  type Object3D,
} from 'three'
import type { CarSpec, ModelDef } from './cars'
import { cars } from './drive'

interface Part {
  geometry: BufferGeometry
  material: Material
}

interface WheelSpot {
  /** wheel centre in car space */
  at: [number, number, number]
  r: number
  front: boolean
  /** round parts centred on the axle (tyre, rim, hub, disc): these spin */
  parts: Part[]
  /** other parts inside the wheel (brackets, arms, calipers): these only steer */
  fixed: Part[]
}

interface Prepared {
  body: Part[]
  wheels: WheelSpot[]
  /** scaled size: width, height, length */
  size: [number, number, number]
}

const cache = new Map<string, Prepared>()

/** Rotation that turns the model's nose to +z. */
function facing(forward: ModelDef['forward']) {
  const m = new Matrix4()
  if (forward === '-z') m.makeRotationY(Math.PI)
  else if (forward === '+x') m.makeRotationY(-Math.PI / 2)
  else if (forward === '-x') m.makeRotationY(Math.PI / 2)
  return m
}

/** Names of an object and its parents, for matching config patterns. */
function names(o: Object3D) {
  const out: string[] = []
  for (let p: Object3D | null = o; p; p = p.parent) out.push(p.name)
  return out
}

const matName = (m: Material | Material[]) => (Array.isArray(m) ? m.map((x) => x.name).join(' ') : m.name)
const hits = (re: RegExp | undefined, mesh: Mesh) => !!re && (names(mesh).some((n) => re.test(n)) || re.test(matName(mesh.material)))

function prepare(scene: Object3D, length: number, def: ModelDef): Prepared {
  scene.updateMatrixWorld(true)
  const turn = facing(def.forward)

  // 1. every mesh we keep, with its vertices in turned model space
  const meshes: { mesh: Mesh; pos: Float32Array; m: Matrix4 }[] = []
  scene.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh || hits(def.drop, mesh)) return
    const m = turn.clone().multiply(mesh.matrixWorld)
    const src = mesh.geometry.getAttribute('position')
    const pos = new Float32Array(src.count * 3)
    const v = new Vector3()
    for (let i = 0; i < src.count; i++) v.fromBufferAttribute(src, i).applyMatrix4(m).toArray(pos, i * 3)
    meshes.push({ mesh, pos, m })
  })

  // 2. fit: centre on x/z, stand on y = 0, scale to the car's length
  const box = new Box3()
  const v = new Vector3()
  for (const { pos } of meshes) for (let i = 0; i < pos.length; i += 3) box.expandByPoint(v.fromArray(pos, i))
  const s = length / (box.max.z - box.min.z)
  const cx = (box.min.x + box.max.x) / 2
  const cz = (box.min.z + box.max.z) / 2
  const fit = new Matrix4().makeScale(s, s, s).multiply(new Matrix4().makeTranslation(-cx, -box.min.y, -cz))
  for (const e of meshes) {
    e.m.premultiply(fit)
    for (let i = 0; i < e.pos.length; i += 3) {
      v.fromArray(e.pos, i)
      v.set((v.x - cx) * s, (v.y - box.min.y) * s, (v.z - cz) * s).toArray(e.pos, i)
    }
  }

  // 3. wheel centres: the tyre vertices, split into the four corners
  const corners = [0, 1, 2, 3].map(() => new Box3())
  for (const { mesh, pos } of meshes) {
    if (!hits(def.tires, mesh)) continue
    for (let i = 0; i < pos.length; i += 3) {
      v.fromArray(pos, i)
      corners[(v.z > 0 ? 2 : 0) + (v.x > 0 ? 1 : 0)].expandByPoint(v)
    }
  }
  const spots = corners
    .filter((b) => !b.isEmpty())
    .map((b) => {
      const c = b.getCenter(new Vector3())
      const r = Math.max(b.max.y - b.min.y, b.max.z - b.min.z) / 2
      return { c, r, x0: b.min.x, x1: b.max.x }
    })

  /** Which wheel a point belongs to, or -1 for the body. */
  const inWheel = (x: number, y: number, z: number) => {
    for (let k = 0; k < spots.length; k++) {
      const w = spots[k]
      const pad = w.r * 0.06
      if (x < w.x0 - pad || x > w.x1 + pad) continue
      if (Math.hypot(y - w.c.y, z - w.c.z) <= w.r + pad) return k
    }
    return -1
  }

  // 4. cut each mesh's triangles into body and wheels
  const body: Part[] = []
  const wheels: WheelSpot[] = spots.map((w) => ({ at: [w.c.x, w.c.y, w.c.z], r: w.r, front: w.c.z > 0, parts: [], fixed: [] }))
  const W = spots.length
  for (const { mesh, pos, m } of meshes) {
    const g = mesh.geometry
    const n = g.getAttribute('position').count
    const index = g.index ? g.index.array : Array.from({ length: n }, (_, i) => i)
    const tris = index.length / 3
    const wheelOf = new Int8Array(tris)
    for (let t = 0; t < tris; t++) {
      const a = index[t * 3]
      const b = index[t * 3 + 1]
      const c = index[t * 3 + 2]
      const ka = inWheel(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2])
      wheelOf[t] = ka >= 0 && ka === inWheel(pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]) && ka === inWheel(pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2]) ? ka : -1
    }
    const spins = roundPieces(index, pos, wheelOf, spots)
    // groups: 0 body, 1..W spinning wheel parts, W+1..2W fixed wheel parts
    const groups: number[][] = Array.from({ length: 1 + 2 * W }, () => [])
    for (let t = 0; t < tris; t++) {
      const k = wheelOf[t]
      const gi = k < 0 ? 0 : spins[t] ? 1 + k : 1 + W + k
      groups[gi].push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2])
    }
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    groups.forEach((idx, gi) => {
      if (!idx.length) return
      const geo = g.clone()
      geo.clearGroups()
      geo.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1))
      geo.applyMatrix4(m)
      if (gi === 0) return void body.push({ geometry: geo, material })
      // wheel parts turn about the wheel's centre
      const w = wheels[(gi - 1) % W]
      geo.translate(-w.at[0], -w.at[1], -w.at[2])
      ;(gi <= W ? w.parts : w.fixed).push({ geometry: geo, material })
    })
  }

  const all = new Box3()
  for (const { pos } of meshes) for (let i = 0; i < pos.length; i += 3) all.expandByPoint(v.fromArray(pos, i))
  const size = all.getSize(new Vector3()).toArray() as [number, number, number]
  if (import.meta.env.DEV) console.info(`[glb car] ${def.url}: size`, size.map((x) => +x.toFixed(3)), 'wheels', wheels.map((w) => ({ at: w.at.map((x) => +x.toFixed(3)), r: +w.r.toFixed(3), spin: w.parts.length, fixed: w.fixed.length })))
  return { body, wheels, size }
}

/**
 * For each triangle inside a wheel: does it belong to a round piece centred on the axle?
 * Pieces are the triangles joined by shared corners (matched by position, as models often
 * split vertices along seams). A piece spins if, seen along the axle, it is centred on it
 * and about as tall as it is long.
 */
function roundPieces(
  index: ArrayLike<number>,
  pos: Float32Array,
  wheelOf: Int8Array,
  spots: { c: Vector3; r: number }[],
) {
  const tris = wheelOf.length
  const spins = new Uint8Array(tris)
  // weld corners by position, then join each triangle's corners
  const ids = new Map<string, number>()
  const parent: number[] = []
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  const idOf = (vi: number) => {
    const key = `${Math.round(pos[vi * 3] * 1e4)},${Math.round(pos[vi * 3 + 1] * 1e4)},${Math.round(pos[vi * 3 + 2] * 1e4)}`
    let id = ids.get(key)
    if (id === undefined) {
      id = parent.length
      parent.push(id)
      ids.set(key, id)
    }
    return id
  }
  const corner = new Int32Array(tris * 3).fill(-1)
  for (let t = 0; t < tris; t++) {
    if (wheelOf[t] < 0) continue
    for (let j = 0; j < 3; j++) corner[t * 3 + j] = idOf(index[t * 3 + j])
    const a = find(corner[t * 3])
    parent[find(corner[t * 3 + 1])] = a
    parent[find(corner[t * 3 + 2])] = a
  }
  // each piece's extent in the wheel's plane (y up, z along the car)
  const ext = new Map<number, [number, number, number, number]>()
  for (let t = 0; t < tris; t++) {
    if (wheelOf[t] < 0) continue
    const root = find(corner[t * 3])
    let e = ext.get(root)
    if (!e) ext.set(root, (e = [Infinity, -Infinity, Infinity, -Infinity]))
    for (let j = 0; j < 3; j++) {
      const vi = index[t * 3 + j]
      const y = pos[vi * 3 + 1]
      const z = pos[vi * 3 + 2]
      e[0] = Math.min(e[0], y)
      e[1] = Math.max(e[1], y)
      e[2] = Math.min(e[2], z)
      e[3] = Math.max(e[3], z)
    }
  }
  const round = ([y0, y1, z0, z1]: [number, number, number, number], { c, r }: { c: Vector3; r: number }) => {
    const off = Math.hypot((y0 + y1) / 2 - c.y, (z0 + z1) / 2 - c.z)
    const h = y1 - y0
    const l = z1 - z0
    return off <= r * 0.12 && Math.abs(h - l) <= Math.max(h, l) * 0.2
  }
  // A piece spins if it is round and centred by itself (tyre, rim, disc), or if it is one of a
  // ring of pieces that are round and centred together (wheel nuts). A lopsided set (a caliper,
  // a fork round the wheel) stays still.
  const pieceWheel = new Map<number, number>()
  for (let t = 0; t < tris; t++) if (wheelOf[t] >= 0) pieceWheel.set(find(corner[t * 3]), wheelOf[t])
  const spinning = new Set<number>()
  const rest = spots.map((): [number, number, number, number] => [Infinity, -Infinity, Infinity, -Infinity])
  for (const [root, k] of pieceWheel) {
    const e = ext.get(root)!
    if (round(e, spots[k])) {
      spinning.add(root)
      continue
    }
    const u = rest[k]
    u[0] = Math.min(u[0], e[0])
    u[1] = Math.max(u[1], e[1])
    u[2] = Math.min(u[2], e[2])
    u[3] = Math.max(u[3], e[3])
  }
  const ringSpins = rest.map((u, k) => u[0] < Infinity && round(u, spots[k]))
  for (let t = 0; t < tris; t++) {
    const k = wheelOf[t]
    if (k < 0) continue
    const root = find(corner[t * 3])
    spins[t] = spinning.has(root) || ringSpins[k] ? 1 : 0
  }
  return spins
}

function usePrepared(spec: CarSpec) {
  const def = spec.model!
  const { scene } = useGLTF(def.url)
  return useMemo(() => {
    let p = cache.get(def.url)
    if (!p) cache.set(def.url, (p = prepare(scene, spec.size[2], def)))
    return p
  }, [scene, def, spec.size])
}

/** A material per car: paint takes the player's colour, everything else is shared. */
function usePaint(def: ModelDef, color: string) {
  const [map] = useState(() => new Map<Material, Material>())
  return useMemo(() => {
    for (const m of map.values()) {
      const c = (m as Material & { color?: Color }).color
      c?.set(color)
    }
    return (m: Material) => {
      if (!def.paint || !def.paint.test(m.name)) return m
      let mine = map.get(m)
      if (!mine) {
        mine = m.clone()
        ;(mine as Material & { color?: Color }).color?.set(color)
        map.set(m, mine)
      }
      return mine
    }
  }, [map, def, color])
}

/**
 * A model car standing on y = 0. With `index` it follows that car's speed and
 * steering; without one (the garage) the front wheels are turned a little.
 */
export function GlbCar({ spec, color, index }: { spec: CarSpec; color: string; index?: number }) {
  const { body, wheels } = usePrepared(spec)
  const paint = usePaint(spec.model!, color)
  const spin = useRef<(Group | null)[]>([])
  const steer = useRef<(Group | null)[]>([])

  useFrame((_, dt) => {
    const c = index === undefined ? null : cars[index]
    wheels.forEach((w, k) => {
      const s = spin.current[k]
      if (s && c) s.rotation.x += (c.speed * dt) / w.r
      const t = steer.current[k]
      if (t && w.front) t.rotation.y = c ? c.steer * 0.45 : 0.3
    })
  })

  return (
    <group>
      {body.map((p, i) => (
        <mesh key={i} geometry={p.geometry} material={paint(p.material)} castShadow />
      ))}
      {wheels.map((w, k) => (
        <group key={k} position={w.at} ref={(g) => void (steer.current[k] = g)}>
          <group ref={(g) => void (spin.current[k] = g)}>
            {w.parts.map((p, i) => (
              <mesh key={i} geometry={p.geometry} material={paint(p.material)} castShadow />
            ))}
          </group>
          {w.fixed.map((p, i) => (
            <mesh key={`f${i}`} geometry={p.geometry} material={paint(p.material)} castShadow />
          ))}
        </group>
      ))}
    </group>
  )
}

/** Simple stand-in box while a model downloads. */
export function GlbCarPlaceholder({ spec, color }: { spec: CarSpec; color: string }) {
  const [w, h, l] = spec.size
  return (
    <mesh position={[0, h / 2, 0]}>
      <boxGeometry args={[w, h, l]} />
      <meshStandardMaterial color={color} transparent opacity={0.35} />
    </mesh>
  )
}
