import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { ConvexHullCollider, CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import { Mesh, Plane, Raycaster, Vector2, Vector3 } from 'three'
import { MAX_DRAG } from '../game/constants'
import { flick, penBodies } from '../game/flick'
import { PEN_SPECS, type PenChoice } from '../game/pens'
import { sfx } from '../game/sound'
import { controls, useGame, type PlayerId, type Vec3 } from '../game/store'
import { apothem, buildPen } from './penModel'

interface PenProps {
  player: PlayerId
  choice: PenChoice
  position: Vec3
  rotationY: number
}

export function Pen({ player, choice, position, rotationY }: PenProps) {
  const body = useRef<RapierRigidBody>(null)
  const ringRef = useRef<Mesh>(null)
  const spec = PEN_SPECS[choice.type]
  const color = choice.color
  const model = useMemo(() => buildPen(spec, color), [spec, color])
  // Spawn just above the desk so it settles onto a flat side.
  const spawn: Vec3 = [position[0], apothem(spec, spec.cap?.scale ?? 1) + (spec.clip ? 0.08 : 0.04), position[2]]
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
        position={spawn}
        rotation={[0, rotationY, 0]}
        linearDamping={spec.linearDamping}
        angularDamping={spec.angularDamping}
        ccd
        canSleep
        onCollisionEnter={({ other }) => {
          // Clack when two pens hit, louder for harder hits.
          const me = body.current
          const them = other.rigidBody
          if (!me || !them || !them.isDynamic()) return
          const a = me.linvel()
          const b = them.linvel()
          sfx.hit(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / 6)
        }}
      >
        <ConvexHullCollider
          args={[model.colliders.body.points]}
          mass={model.colliders.body.mass}
          friction={spec.friction}
          restitution={spec.restitution}
        />
        {model.colliders.cap && (
          <ConvexHullCollider
            args={[model.colliders.cap.points]}
            mass={model.colliders.cap.mass}
            friction={spec.friction}
            restitution={spec.restitution}
          />
        )}
        {model.colliders.clip && (
          <CuboidCollider
            args={model.colliders.clip.halfExtents}
            position={model.colliders.clip.position}
            mass={model.colliders.clip.mass}
            friction={0.4}
            restitution={0}
          />
        )}
        <group
          onPointerDown={onPointerDown}
          onPointerOver={() => canAim && (document.body.style.cursor = 'grab')}
          onPointerOut={() => (document.body.style.cursor = '')}
        >
          {model.parts.map((part, i) => (
            <mesh key={i} geometry={part.geometry} castShadow>
              <meshStandardMaterial
                color={part.color}
                metalness={part.metal ? 0.85 : 0.05}
                roughness={part.rough ?? (part.metal ? 0.28 : 0.38)}
                flatShading
              />
            </mesh>
          ))}
          {/* Invisible, fatter hit area so the pen is easy to grab (esp. on touch) */}
          <mesh visible={false}>
            <boxGeometry args={[spec.length, 0.4, 0.5]} />
          </mesh>
        </group>
      </RigidBody>

      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[spec.length / 2 + 0.1, spec.length / 2 + 0.2, 64]} />
        <meshBasicMaterial color={color} transparent opacity={0.55} depthWrite={false} />
      </mesh>
    </>
  )
}
