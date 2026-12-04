import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CoefficientCombineRule, CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import type { Group, MeshStandardMaterial } from 'three'
import { sfx } from '../game/sound'
import { CAR_SPECS, wheelSetup, type CarChoice } from './cars'
import { CarBody, WheelModel } from './carModel'
import { cars } from './drive'

interface CarProps {
  index: number
  choice: CarChoice
  position: [number, number, number]
  yaw: number
}


/** A small RC car. Body sizes come from the car type; the collider is one box around body and wheels. */
export function Car({ index, choice, position, yaw }: CarProps) {
  const body = useRef<RapierRigidBody>(null)
  const wheels = useRef<Group[]>([])
  const fronts = useRef<Group[]>([])
  const tail = useRef<MeshStandardMaterial | null>(null)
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
      air: false,
      lastHit: null,
      input: { throttle: 0, steer: 0, boost: false },
      speed: 0,
      steer: 0,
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
    for (const g of fronts.current) if (g) g.rotation.y = c.steer * 0.45
    // Tail-lights glow when braking or reversing.
    if (tail.current) tail.current.emissiveIntensity = c.input.throttle < 0 ? 3 : 0.6
  })

  const wheel = wheelSetup(choice.type, spec)
  const deckY = r * 1.1
  // One box from the desk to the top of the chassis, out to the tyres' edges and the bumpers.
  const colliderH = (deckY + h) / 2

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
        args={[wheel.x + wheel.width / 2, colliderH, l / 2 + 0.03]}
        position={[0, colliderH, 0]}
        mass={spec.mass}
        friction={0}
        frictionCombineRule={CoefficientCombineRule.Min}
        restitution={0.35}
      />

      <CarBody type={choice.type} spec={spec} color={choice.color} number={index + 1} onTail={(m) => (tail.current = m)} />

      {/* antenna with a tip in the car's colour */}
      <mesh position={[w / 2 - 0.08, deckY + h + 0.16, -l / 2 + 0.14]}>
        <cylinderGeometry args={[0.006, 0.006, 0.38, 5]} />
        <meshStandardMaterial color="#2a2a30" />
      </mesh>
      <mesh position={[w / 2 - 0.08, deckY + h + 0.36, -l / 2 + 0.14]}>
        <sphereGeometry args={[0.025, 10, 8]} />
        <meshStandardMaterial color={choice.color} emissive={choice.color} emissiveIntensity={0.4} />
      </mesh>

      {/* wheels: the front pair steers */}
      {[-1, 1].flatMap((sz) =>
        [-1, 1].map((sx) => {
          const k = ((sz + 1) / 2) * 2 + (sx + 1) / 2
          return (
            <group
              key={`${sx}${sz}`}
              position={[sx * wheel.x, r, sz * wheel.z]}
              ref={(g) => {
                if (sz > 0 && g) fronts.current[(sx + 1) / 2] = g
              }}
            >
              <group
                ref={(g) => {
                  if (g) wheels.current[k] = g
                }}
              >
                <WheelModel r={r} width={wheel.width} side={sx} knobby={wheel.knobby} color={choice.color} />
              </group>
            </group>
          )
        }),
      )}
    </RigidBody>
  )
}
