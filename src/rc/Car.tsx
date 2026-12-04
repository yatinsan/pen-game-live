import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CoefficientCombineRule, CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import type { Group } from 'three'
import { sfx } from '../game/sound'
import { CAR_SPECS, type CarChoice } from './cars'
import { cars } from './drive'

interface CarProps {
  index: number
  choice: CarChoice
  position: [number, number, number]
  yaw: number
}

const DARK = '#2b2b30'

/** A small RC car. Body sizes come from the car type; the collider is one box around body and wheels. */
export function Car({ index, choice, position, yaw }: CarProps) {
  const body = useRef<RapierRigidBody>(null)
  const wheels = useRef<Group[]>([])
  const fronts = useRef<Group[]>([])
  const spec = CAR_SPECS[choice.type]
  const [w, h, l] = spec.size
  const r = spec.wheel

  useEffect(() => {
    const b = body.current
    if (!b) return
    cars[index] = {
      body: b,
      spec,
      boostReady: 0,
      loose: false,
      lastHit: null,
      input: { throttle: 0, steer: 0, boost: false },
      speed: 0,
    }
    return () => {
      if (cars[index]?.body === b) cars[index] = null
    }
  }, [index, spec])

  // Spin the wheels with the car's speed and turn the front ones with the steering.
  useFrame((_, dt) => {
    const c = cars[index]
    if (!c) return
    for (const g of wheels.current) if (g) g.rotation.x += (c.speed * dt) / r
    for (const g of fronts.current) if (g) g.rotation.y = c.input.steer * 0.45
  })

  const wheelX = w / 2 + 0.02
  const wheelZ = l / 2 - r * 0.9
  const deckY = r * 1.1
  // One box from the desk up to the top of the chassis.
  const colliderH = (deckY + h) / 2
  const isTruck = choice.type === 'truck'
  const isBuggy = choice.type === 'buggy'

  return (
    <RigidBody
      ref={body}
      position={position}
      rotation={[0, yaw, 0]}
      colliders={false}
      enabledRotations={[false, true, false]}
      linearDamping={0.05}
      angularDamping={0.5}
      ccd
      userData={{ car: index }}
      onCollisionEnter={({ other }) => {
        const j = (other.rigidBodyObject?.userData as { car?: number } | undefined)?.car
        if (j === undefined) return
        const me = cars[index]
        const them = cars[j]
        if (!me || !them) return
        const now = performance.now()
        me.lastHit = { by: j, at: now }
        const a = me.body.linvel()
        const b = them.body.linvel()
        const rel = Math.hypot(a.x - b.x, a.z - b.z)
        if (index < j) sfx.crash(Math.min(1, rel / 6))
      }}
    >
      <CuboidCollider
        args={[w / 2 + 0.04, colliderH, l / 2]}
        position={[0, colliderH, 0]}
        mass={spec.mass}
        friction={0}
        frictionCombineRule={CoefficientCombineRule.Min}
        restitution={0.35}
      />

      {/* chassis */}
      <mesh position={[0, deckY + h / 2, 0]} castShadow>
        <boxGeometry args={[w, h, l]} />
        <meshStandardMaterial color={choice.color} roughness={0.35} metalness={0.15} />
      </mesh>
      {/* cabin */}
      {!isBuggy && (
        <mesh position={[0, deckY + h + h * 0.45, isTruck ? l * 0.12 : -l * 0.05]} castShadow>
          <boxGeometry args={[w * 0.78, h * 0.9, l * (isTruck ? 0.38 : 0.45)]} />
          <meshStandardMaterial color="#cfe8ff" roughness={0.1} metalness={0.3} />
        </mesh>
      )}
      {/* buggy roll cage */}
      {isBuggy &&
        [-1, 1].map((s) => (
          <mesh key={s} position={[(s * w) / 2.6, deckY + h + 0.09, -l * 0.05]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.12, 0.018, 6, 12, Math.PI]} />
            <meshStandardMaterial color={DARK} />
          </mesh>
        ))}
      {/* racer spoiler */}
      {choice.type === 'racer' && (
        <group position={[0, deckY + h + 0.1, -l / 2 + 0.06]}>
          <mesh>
            <boxGeometry args={[w * 0.95, 0.025, 0.12]} />
            <meshStandardMaterial color={DARK} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[(s * w) / 3, -0.05, 0]}>
              <boxGeometry args={[0.025, 0.1, 0.05]} />
              <meshStandardMaterial color={DARK} />
            </mesh>
          ))}
        </group>
      )}
      {/* front bumper (the ramming end) */}
      <mesh position={[0, deckY + h * 0.35, l / 2 + 0.02]} castShadow>
        <boxGeometry args={[w * 1.02, h * 0.55, 0.06]} />
        <meshStandardMaterial color={DARK} roughness={0.6} />
      </mesh>
      {/* headlights */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[(s * w) / 3, deckY + h * 0.7, l / 2 + 0.001]}>
          <circleGeometry args={[0.04, 12]} />
          <meshBasicMaterial color="#fff7c2" />
        </mesh>
      ))}
      {/* antenna with a tip in the car's colour */}
      <mesh position={[w / 2 - 0.06, deckY + h + 0.2, -l / 2 + 0.12]}>
        <cylinderGeometry args={[0.008, 0.008, 0.4, 5]} />
        <meshStandardMaterial color={DARK} />
      </mesh>
      <mesh position={[w / 2 - 0.06, deckY + h + 0.41, -l / 2 + 0.12]}>
        <sphereGeometry args={[0.03, 8, 6]} />
        <meshStandardMaterial color={choice.color} />
      </mesh>

      {/* wheels: the front pair steers */}
      {[-1, 1].flatMap((sz) =>
        [-1, 1].map((sx) => {
          const k = (sz + 1) / 2 * 2 + (sx + 1) / 2
          return (
            <group
              key={`${sx}${sz}`}
              position={[sx * wheelX, r, sz * wheelZ]}
              ref={(g) => {
                if (sz > 0 && g) fronts.current[(sx + 1) / 2] = g
              }}
            >
              <group
                ref={(g) => {
                  if (g) wheels.current[k] = g
                }}
              >
                <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
                  <cylinderGeometry args={[r, r, r * (isTruck ? 1.1 : 0.85), 14]} />
                  <meshStandardMaterial color={DARK} roughness={0.9} />
                </mesh>
                <mesh position={[sx * r * (isTruck ? 0.56 : 0.44), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[r * 0.5, r * 0.5, 0.01, 10]} />
                  <meshStandardMaterial color="#c9ced6" metalness={0.6} roughness={0.3} />
                </mesh>
              </group>
            </group>
          )
        }),
      )}
    </RigidBody>
  )
}
