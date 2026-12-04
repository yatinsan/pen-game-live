import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { DESK_D, DESK_THICK, DESK_W, FLOOR_Y } from '../game/constants'
import { useClassroomTextures } from './textures'

const LEG = 0.12
const FRAME = '#55625a'
const SHELF_Y = -1.1
const WALL_Z = -9

export function Desk() {
  const tex = useClassroomTextures()
  const legH = -FLOOR_Y - DESK_THICK
  const legY = FLOOR_Y + legH / 2
  const lx = DESK_W / 2 - 0.35
  const lz = DESK_D / 2 - 0.35

  return (
    <>
      {/* ---- school desk ---- */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider
          args={[DESK_W / 2, DESK_THICK / 2, DESK_D / 2]}
          position={[0, -DESK_THICK / 2, 0]}
          friction={0.7}
          restitution={0.15}
        />
        <mesh key={tex ? 'top-tex' : 'top'} position={[0, -DESK_THICK / 2, 0]} receiveShadow castShadow>
          <boxGeometry args={[DESK_W, DESK_THICK, DESK_D]} />
          {/* face order: +x, -x, +y (top), -y, +z, -z */}
          <meshStandardMaterial attach="material-0" color="#9a6232" roughness={0.6} />
          <meshStandardMaterial attach="material-1" color="#9a6232" roughness={0.6} />
          <meshStandardMaterial attach="material-2" map={tex?.wood ?? null} color={tex ? '#ffffff' : '#c08347'} roughness={0.45} />
          <meshStandardMaterial attach="material-3" color="#7a4a22" roughness={0.8} />
          <meshStandardMaterial attach="material-4" color="#a86a36" roughness={0.6} />
          <meshStandardMaterial attach="material-5" color="#a86a36" roughness={0.6} />
        </mesh>

        {/* book shelf under the top (pens that land here are off the desk) */}
        <CuboidCollider args={[DESK_W / 2 - 0.6, 0.04, DESK_D / 2 - 0.7]} position={[0, SHELF_Y, -0.2]} />
        <mesh position={[0, SHELF_Y, -0.2]} receiveShadow>
          <boxGeometry args={[DESK_W - 1.2, 0.08, DESK_D - 1.4]} />
          <meshStandardMaterial color={FRAME} metalness={0.4} roughness={0.6} />
        </mesh>
        {[
          ['#c0392b', -2.6, 0.18, 1.6],
          ['#2e6db4', -1.7, 0.14, 1.5],
          ['#e0a526', -0.9, 0.22, 1.7],
          ['#3b8f4f', 2.4, 0.16, 1.4],
        ].map(([c, x, h, d], i) => (
          <mesh key={i} position={[x as number, SHELF_Y + 0.04 + (h as number) / 2, -0.4]} rotation={[0, (i - 1.5) * 0.08, 0]} castShadow>
            <boxGeometry args={[0.7, h as number, d as number]} />
            <meshStandardMaterial color={c as string} roughness={0.8} />
          </mesh>
        ))}

        {/* steel tube legs + foot rails */}
        {[-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <mesh key={`${sx}${sz}`} position={[sx * lx, legY, sz * lz]} castShadow>
              <cylinderGeometry args={[LEG, LEG, legH, 12]} />
              <meshStandardMaterial color={FRAME} metalness={0.5} roughness={0.45} />
            </mesh>
          )),
        )}
        {[-1, 1].map((sx) => (
          <mesh key={sx} position={[sx * lx, FLOOR_Y + 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.07, 0.07, lz * 2, 10]} />
            <meshStandardMaterial color={FRAME} metalness={0.5} roughness={0.45} />
          </mesh>
        ))}
      </RigidBody>

      {/* ---- notebook page (visual only) ---- */}
      <mesh key={tex ? 'paper-tex' : 'paper'} position={[0, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0.035]} receiveShadow>
        <planeGeometry args={[6.4, 4.4]} />
        <meshStandardMaterial map={tex?.paper ?? null} color={tex ? '#ffffff' : '#fbf8ee'} roughness={0.95} />
      </mesh>

      {/* ---- classroom ---- */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[30, 0.5, 30]} position={[0, FLOOR_Y - 0.5, 0]} friction={0.9} />
        <mesh key={tex ? 'floor-tex' : 'floor'} position={[0, FLOOR_Y, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[60, 60]} />
          <meshStandardMaterial map={tex?.floor ?? null} color={tex ? '#ffffff' : '#cfc6ae'} roughness={0.9} />
        </mesh>
      </RigidBody>

      <mesh position={[0, 4, WALL_Z]}>
        <planeGeometry args={[60, 20]} />
        <meshStandardMaterial color="#eadfc4" roughness={1} />
      </mesh>
      {/* green lower wall strip */}
      <mesh position={[0, FLOOR_Y + 1.2, WALL_Z + 0.01]}>
        <planeGeometry args={[60, 2.4]} />
        <meshStandardMaterial color="#9db59b" roughness={1} />
      </mesh>
      <mesh key={tex ? 'board-tex' : 'board'} position={[0, 0.35, WALL_Z + 0.02]}>
        <planeGeometry args={[11, 4.8]} />
        <meshStandardMaterial map={tex?.board ?? null} color={tex ? '#ffffff' : '#2f4a3a'} roughness={0.9} />
      </mesh>
    </>
  )
}
