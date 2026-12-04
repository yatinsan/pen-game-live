import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { DESK_D, DESK_THICK, DESK_W, FLOOR_Y } from '../game/constants'

const LEG = 0.35

export function Desk() {
  const legH = -FLOOR_Y - DESK_THICK
  const legY = FLOOR_Y + legH / 2
  const lx = DESK_W / 2 - 0.5
  const lz = DESK_D / 2 - 0.5

  return (
    <>
      {/* Desk top */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider
          args={[DESK_W / 2, DESK_THICK / 2, DESK_D / 2]}
          position={[0, -DESK_THICK / 2, 0]}
          friction={0.7}
          restitution={0.15}
        />
        <mesh position={[0, -DESK_THICK / 2, 0]} receiveShadow castShadow>
          <boxGeometry args={[DESK_W, DESK_THICK, DESK_D]} />
          <meshStandardMaterial color="#a0693a" roughness={0.6} />
        </mesh>
        {/* Darker edge trim so the edge reads clearly */}
        <mesh position={[0, -DESK_THICK - 0.02, 0]}>
          <boxGeometry args={[DESK_W + 0.04, 0.04, DESK_D + 0.04]} />
          <meshStandardMaterial color="#5a3518" />
        </mesh>
        {[-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <mesh key={`${sx}${sz}`} position={[sx * lx, legY, sz * lz]} castShadow>
              <boxGeometry args={[LEG, legH, LEG]} />
              <meshStandardMaterial color="#6b4423" roughness={0.7} />
            </mesh>
          )),
        )}
      </RigidBody>

      {/* Paper sheet + centre line (visual only) */}
      <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0.04]} receiveShadow>
        <planeGeometry args={[6.4, 4.4]} />
        <meshStandardMaterial color="#f4f1e8" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0.04]}>
        <planeGeometry args={[0.03, 4.2]} />
        <meshBasicMaterial color="#9aa7c7" />
      </mesh>

      {/* Floor */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[30, 0.5, 30]} position={[0, FLOOR_Y - 0.5, 0]} friction={0.9} />
        <mesh position={[0, FLOOR_Y, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[60, 60]} />
          <meshStandardMaterial color="#3a3f52" roughness={1} />
        </mesh>
      </RigidBody>
    </>
  )
}
