import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { ConvexHullCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import { Mesh, Plane, Raycaster, Vector2, Vector3 } from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'
import { MAX_DRAG, PEN_LEN, PEN_R, PEN_TIP } from '../game/constants'
import { flick, penBodies } from '../game/flick'
import { controls, useGame, type PlayerId, type Vec3 } from '../game/store'

/** Hexagon ring of points around the pen's local X axis, flat side down. */
function ring(x: number, r: number) {
  const pts: Vector3[] = []
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3
    pts.push(new Vector3(x, r * Math.cos(a), r * Math.sin(a)))
  }
  return pts
}

const HALF = PEN_LEN / 2
const BARREL_END = HALF - PEN_TIP
const CAP_LEN = 0.14
const METAL_LEN = 0.08

function usePenGeometry() {
  return useMemo(() => {
    const barrel = new ConvexGeometry([...ring(-HALF + CAP_LEN, PEN_R), ...ring(BARREL_END, PEN_R)])
    const cap = new ConvexGeometry([...ring(-HALF, PEN_R * 1.04), ...ring(-HALF + CAP_LEN, PEN_R * 1.04)])
    const wood = new ConvexGeometry([...ring(BARREL_END, PEN_R), ...ring(HALF - METAL_LEN, PEN_R * 0.28)])
    const metal = new ConvexGeometry([...ring(HALF - METAL_LEN, PEN_R * 0.28), new Vector3(HALF, 0, 0)])
    // Physics hull: whole pen incl. the tip point.
    const hull = new Float32Array(
      [...ring(-HALF, PEN_R), ...ring(BARREL_END, PEN_R), new Vector3(HALF, 0, 0)].flatMap((v) => [v.x, v.y, v.z]),
    )
    return { barrel, cap, wood, metal, hull }
  }, [])
}

interface PenProps {
  player: PlayerId
  color: string
  position: Vec3
  rotationY: number
}

export function Pen({ player, color, position, rotationY }: PenProps) {
  const body = useRef<RapierRigidBody>(null)
  const ringRef = useRef<Mesh>(null)
  const geo = usePenGeometry()
  const { camera, gl } = useThree()

  const isTurn = useGame((s) => s.mode === 'playing' && s.phase === 'aim' && s.turn === player)
  const isHuman = useGame((s) => controls(s, player))
  const canAim = isTurn && isHuman

  useEffect(() => {
    penBodies[player] = body.current
    return () => {
      if (penBodies[player] === body.current) penBodies[player] = null
    }
  }, [player])

  // Turn-indicator ring follows the pen on the desk.
  useFrame(({ clock }) => {
    const r = ringRef.current
    const b = body.current
    if (!r || !b) return
    r.visible = isTurn
    if (!isTurn) return
    const t = b.translation()
    r.position.set(t.x, 0.012, t.z)
    const s = 1 + Math.sin(clock.elapsedTime * 4) * 0.06
    r.scale.set(s, s, s)
  })

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!canAim || !body.current) return
    e.stopPropagation()
    const { setAim, setDragging } = useGame.getState()
    const c = body.current.translation()
    const origin = new Vector3(e.point.x, c.y, e.point.z)
    const plane = new Plane(new Vector3(0, 1, 0), -c.y)
    const ray = new Raycaster()
    const ndc = new Vector2()
    const hit = new Vector3()
    setDragging(true)

    // Slingshot: drag away from where you want the pen to go.
    const move = (ev: PointerEvent) => {
      const rect = gl.domElement.getBoundingClientRect()
      ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      if (!ray.ray.intersectPlane(plane, hit)) return
      const d = origin.clone().sub(hit)
      d.y = 0
      const len = d.length()
      if (len < 0.05) return setAim(null)
      d.normalize()
      setAim({ origin: origin.toArray() as Vec3, dir: d.toArray() as Vec3, power: Math.min(len / MAX_DRAG, 1) })
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      const { aim } = useGame.getState()
      setDragging(false)
      setAim(null)
      if (aim && aim.power > 0.06) flick(player, aim.origin, aim.dir, aim.power)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  return (
    <>
      <RigidBody
        ref={body}
        colliders={false}
        position={position}
        rotation={[0, rotationY, 0]}
        linearDamping={0.6}
        angularDamping={1.6}
        ccd
        canSleep
      >
        <ConvexHullCollider args={[geo.hull]} mass={1} friction={0.55} restitution={0.35} />
        <group
          onPointerDown={onPointerDown}
          onPointerOver={() => canAim && (document.body.style.cursor = 'grab')}
          onPointerOut={() => (document.body.style.cursor = '')}
        >
          <mesh geometry={geo.barrel} castShadow>
            <meshStandardMaterial color={color} roughness={0.35} flatShading />
          </mesh>
          <mesh geometry={geo.cap} castShadow>
            <meshStandardMaterial color="#222" roughness={0.4} flatShading />
          </mesh>
          <mesh geometry={geo.wood} castShadow>
            <meshStandardMaterial color="#e8c9a0" roughness={0.8} flatShading />
          </mesh>
          <mesh geometry={geo.metal}>
            <meshStandardMaterial color="#c9ccd4" metalness={0.9} roughness={0.25} />
          </mesh>
          {/* Pocket clip */}
          <mesh position={[-HALF + 0.42, PEN_R * 0.87 + 0.015, 0]} castShadow>
            <boxGeometry args={[0.5, 0.03, 0.045]} />
            <meshStandardMaterial color="#c9ccd4" metalness={0.9} roughness={0.25} />
          </mesh>
          {/* Invisible, fatter hit area so the pen is easy to grab (esp. on touch) */}
          <mesh visible={false}>
            <boxGeometry args={[PEN_LEN, 0.4, 0.5]} />
          </mesh>
        </group>
      </RigidBody>

      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[1.1, 1.2, 64]} />
        <meshBasicMaterial color={color} transparent opacity={0.55} depthWrite={false} />
      </mesh>
    </>
  )
}
