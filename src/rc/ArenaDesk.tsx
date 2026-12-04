import { useMemo } from 'react'
import { ConvexHullCollider, CuboidCollider, RigidBody } from '@react-three/rapier'
import { ExtrudeGeometry, Path, Shape, type Texture } from 'three'
import { FLOOR_Y } from '../game/constants'
import { Classroom } from '../scene/Classroom'
import { useClassroomTextures } from '../scene/textures'
import { solidPieces, type Block, type Ramp, type RcMap } from './maps'

const THICK = 0.3
const FRAME = '#55625a'

/** The desk top as one slab with the holes cut through it (wood texture laid across the whole top). */
function useTopGeometry(m: RcMap) {
  return useMemo(() => {
    const hw = m.w / 2
    const hd = m.d / 2
    // Shape space is (x, -z): it's laid flat by turning it -90° about x.
    const shape = new Shape()
    shape.moveTo(-hw, -hd)
    shape.lineTo(hw, -hd)
    shape.lineTo(hw, hd)
    shape.lineTo(-hw, hd)
    shape.closePath()
    for (const h of m.holes) {
      const p = new Path()
      const x0 = h.x - h.w / 2
      const x1 = h.x + h.w / 2
      const y0 = -h.z - h.d / 2
      const y1 = -h.z + h.d / 2
      p.moveTo(x0, y0)
      p.lineTo(x0, y1)
      p.lineTo(x1, y1)
      p.lineTo(x1, y0)
      p.closePath()
      shape.holes.push(p)
    }
    return new ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false })
  }, [m])
}

/** The wood texture stretched once over the whole top (shape UVs are in world units). */
function useTopTexture(wood: Texture | undefined, m: RcMap) {
  return useMemo(() => {
    if (!wood) return null
    const t = wood.clone()
    t.repeat.set(1 / m.w, 1 / m.d)
    t.offset.set(0.5, 0.5)
    t.needsUpdate = true
    return t
  }, [wood, m])
}

function RampModel({ r }: { r: Ramp }) {
  const { geo, hull } = useMemo(() => {
    const s = new Shape()
    s.moveTo(-r.len / 2, 0)
    s.lineTo(r.len / 2, 0)
    s.lineTo(r.len / 2, r.h)
    s.closePath()
    const g = new ExtrudeGeometry(s, { depth: r.w, bevelEnabled: false })
    // shape x → along the ramp (local +z), shape z → across it, centred
    g.rotateY(-Math.PI / 2)
    g.translate(r.w / 2, 0, 0)
    const pts: number[] = []
    for (const sx of [-1, 1]) pts.push(sx * (r.w / 2), 0, -r.len / 2, sx * (r.w / 2), 0, r.len / 2, sx * (r.w / 2), r.h, r.len / 2)
    return { geo: g, hull: new Float32Array(pts) }
  }, [r])
  // chevrons painted up the slope
  const slope = Math.atan2(r.h, r.len)
  const hyp = Math.hypot(r.h, r.len)
  return (
    <RigidBody type="fixed" colliders={false} position={[r.x, 0, r.z]} rotation={[0, r.yaw, 0]}>
      <ConvexHullCollider args={[hull]} friction={0.4} restitution={0.05} />
      <mesh geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial color={r.color} roughness={0.55} />
      </mesh>
      {[-0.25, 0.1].map((t, i) => (
        <mesh key={i} position={[0, r.h / 2 + t * r.h + 0.006, t * r.len]} rotation={[-Math.PI / 2 - slope, 0, 0]}>
          <planeGeometry args={[r.w * 0.7, hyp * 0.08]} />
          <meshStandardMaterial color="#fff6d8" roughness={0.6} />
        </mesh>
      ))}
    </RigidBody>
  )
}

function BlockModel({ k }: { k: Block }) {
  return (
    <RigidBody type="fixed" colliders={false} position={[k.x, 0, k.z]}>
      <CuboidCollider args={[k.w / 2, k.h / 2, k.d / 2]} position={[0, k.h / 2, 0]} friction={0.3} restitution={0.4} />
      <mesh position={[0, k.h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[k.w, k.h, k.d]} />
        <meshStandardMaterial color={k.color} roughness={0.7} />
      </mesh>
      {k.trim && (
        <mesh position={[0, k.h + 0.004, 0]}>
          <boxGeometry args={[k.w * 0.92, 0.01, k.d * 0.25]} />
          <meshStandardMaterial color={k.trim} roughness={0.5} />
        </mesh>
      )}
    </RigidBody>
  )
}

/** A bigger play desk with holes, ramps and obstacles (any map that isn't the classic desk). */
export function ArenaDesk({ map: m }: { map: RcMap }) {
  const tex = useClassroomTextures(m.board)
  const geo = useTopGeometry(m)
  const top = useTopTexture(tex?.wood, m)
  const pieces = useMemo(() => solidPieces(m), [m])
  const legH = -FLOOR_Y - THICK
  const legY = FLOOR_Y + legH / 2
  const lx = m.w / 2 - 0.4
  const lz = m.d / 2 - 0.4

  return (
    <>
      <RigidBody type="fixed" colliders={false}>
        {pieces.map((p, i) => (
          <CuboidCollider key={i} args={[p.w / 2, THICK / 2, p.d / 2]} position={[p.x, -THICK / 2, p.z]} friction={0.7} restitution={0.15} />
        ))}
      </RigidBody>
      <mesh key={top ? 'top-tex' : 'top'} geometry={geo} rotation={[-Math.PI / 2, 0, 0]} position={[0, -THICK, 0]} castShadow receiveShadow>
        {/* groups: 0 = top/bottom faces, 1 = the sides (outer edge and the walls of the holes) */}
        <meshStandardMaterial attach="material-0" map={top} color={top ? '#ffffff' : '#c08347'} roughness={0.45} />
        <meshStandardMaterial attach="material-1" color="#8a5428" roughness={0.7} />
      </mesh>

      {/* legs: four corners and two in the middle of the long sides */}
      {[-1, 0, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * lx, legY, sz * lz]} castShadow>
            <cylinderGeometry args={[0.13, 0.13, legH, 12]} />
            <meshStandardMaterial color={FRAME} metalness={0.5} roughness={0.45} />
          </mesh>
        )),
      )}

      {m.ramps.map((r, i) => (
        <RampModel key={i} r={r} />
      ))}
      {m.blocks.map((k, i) => (
        <BlockModel key={i} k={k} />
      ))}

      <Classroom tex={tex} room={m.room} spread={m.spread} />
    </>
  )
}
