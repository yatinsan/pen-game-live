/**
 * The room around the play desk: four walls, ceiling, windows, door, boards,
 * a ticking clock and the other students' desks. Everything here is scenery,
 * apart from the floor and the desk tops (so flicked pens land on them).
 */
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import type { Group } from 'three'
import { FLOOR_Y } from '../game/constants'
import type { ClassroomTextures } from './textures'

// Room bounds (the play desk sits at the origin).
export const ROOM = { left: -16, right: 16, back: -9, front: 14, ceiling: 12 }
export type Room = typeof ROOM

const WALL = '#eadfc4'
const STRIP = '#9db59b'
const TRIM = '#7d6a4f'
const FRAME = '#55625a'
const STRIP_H = 2.4

/** A wall plane with the green lower strip and a skirting board. */
function Wall({ position, rotationY, width, ceiling }: { position: [number, number, number]; rotationY: number; width: number; ceiling: number }) {
  const ROOM_H = ceiling - FLOOR_Y
  const MID_Y = (ceiling + FLOOR_Y) / 2
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, MID_Y, 0]} receiveShadow>
        <planeGeometry args={[width, ROOM_H]} />
        <meshStandardMaterial color={WALL} roughness={1} />
      </mesh>
      <mesh position={[0, FLOOR_Y + STRIP_H / 2, 0.01]}>
        <planeGeometry args={[width, STRIP_H]} />
        <meshStandardMaterial color={STRIP} roughness={1} />
      </mesh>
      {/* chair rail + skirting */}
      <mesh position={[0, FLOOR_Y + STRIP_H, 0.05]}>
        <boxGeometry args={[width, 0.12, 0.1]} />
        <meshStandardMaterial color={TRIM} roughness={0.7} />
      </mesh>
      <mesh position={[0, FLOOR_Y + 0.15, 0.05]}>
        <boxGeometry args={[width, 0.3, 0.1]} />
        <meshStandardMaterial color={TRIM} roughness={0.7} />
      </mesh>
    </group>
  )
}

function Window({ z, tex, left }: { z: number; tex: ClassroomTextures | null; left: number }) {
  const W = 4
  const H = 5.2
  const y = 4.6
  return (
    <group position={[left + 0.02, y, z]} rotation={[0, Math.PI / 2, 0]}>
      {/* the view outside (unlit so it glows like daylight) */}
      <mesh key={tex ? 'win-tex' : 'win'}>
        <planeGeometry args={[W, H]} />
        <meshBasicMaterial map={tex?.window ?? null} color={tex ? '#ffffff' : '#bfe3ff'} toneMapped={false} />
      </mesh>
      {/* frame + glazing bars */}
      {[
        [0, H / 2, W + 0.3, 0.2],
        [0, -H / 2, W + 0.3, 0.2],
        [0, 0.6, W, 0.12],
      ].map(([x, yy, w, h], i) => (
        <mesh key={`h${i}`} position={[x, yy, 0.06]}>
          <boxGeometry args={[w, h, 0.12]} />
          <meshStandardMaterial color="#f5f0e2" roughness={0.6} />
        </mesh>
      ))}
      {[-W / 2, 0, W / 2].map((x, i) => (
        <mesh key={`v${i}`} position={[x, 0, 0.06]}>
          <boxGeometry args={[i === 1 ? 0.12 : 0.2, H, 0.12]} />
          <meshStandardMaterial color="#f5f0e2" roughness={0.6} />
        </mesh>
      ))}
      {/* sill with a little plant */}
      <mesh position={[0, -H / 2 - 0.1, 0.25]}>
        <boxGeometry args={[W + 0.6, 0.15, 0.55]} />
        <meshStandardMaterial color="#f5f0e2" roughness={0.6} />
      </mesh>
      <mesh position={[W / 2 - 0.6, -H / 2 + 0.2, 0.3]}>
        <cylinderGeometry args={[0.22, 0.16, 0.4, 12]} />
        <meshStandardMaterial color="#c0643b" roughness={0.8} />
      </mesh>
      <mesh position={[W / 2 - 0.6, -H / 2 + 0.6, 0.3]}>
        <sphereGeometry args={[0.32, 12, 10]} />
        <meshStandardMaterial color="#4f8b45" roughness={0.9} />
      </mesh>
    </group>
  )
}

/** Wall clock that shows the player's real time. */
function Clock({ position }: { position: [number, number, number] }) {
  const hour = useRef<Group>(null)
  const minute = useRef<Group>(null)
  const second = useRef<Group>(null)
  useFrame(() => {
    const d = new Date()
    const s = d.getSeconds() + d.getMilliseconds() / 1000
    const m = d.getMinutes() + s / 60
    const h = (d.getHours() % 12) + m / 60
    if (second.current) second.current.rotation.z = -(s / 60) * Math.PI * 2
    if (minute.current) minute.current.rotation.z = -(m / 60) * Math.PI * 2
    if (hour.current) hour.current.rotation.z = -(h / 12) * Math.PI * 2
  })
  const hand = (len: number, w: number, color: string) => (
    <mesh position={[0, len / 2, 0]}>
      <boxGeometry args={[w, len, 0.02]} />
      <meshStandardMaterial color={color} />
    </mesh>
  )
  return (
    <group position={position}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.95, 0.95, 0.14, 40]} />
        <meshStandardMaterial color="#2b2b2b" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0, 0.08]}>
        <circleGeometry args={[0.84, 40]} />
        <meshStandardMaterial color="#fbf8ee" roughness={0.8} />
      </mesh>
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2
        return (
          <mesh key={i} position={[Math.sin(a) * 0.7, Math.cos(a) * 0.7, 0.09]} rotation={[0, 0, -a]}>
            <boxGeometry args={[0.04, i % 3 === 0 ? 0.16 : 0.08, 0.01]} />
            <meshStandardMaterial color="#222" />
          </mesh>
        )
      })}
      <group ref={hour} position={[0, 0, 0.1]}>
        {hand(0.42, 0.07, '#222')}
      </group>
      <group ref={minute} position={[0, 0, 0.12]}>
        {hand(0.62, 0.045, '#222')}
      </group>
      <group ref={second} position={[0, 0, 0.14]}>
        {hand(0.68, 0.02, '#c0392b')}
      </group>
    </group>
  )
}

/** One of the other students' desks, with a chair. */
function StudentDesk({ position, rotationY = 0, seed }: { position: [number, number, number]; rotationY?: number; seed: number }) {
  const W = 6
  const D = 3.8
  const T = 0.25
  const legH = -FLOOR_Y - T
  const bag = ['#c0392b', '#2e6db4', '#e0a526', '#3b8f4f', '#8e44ad'][seed % 5]
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[W / 2, T / 2, D / 2]} position={[0, -T / 2, 0]} friction={0.7} />
      </RigidBody>
      <mesh position={[0, -T / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W, T, D]} />
        <meshStandardMaterial color="#b97c45" roughness={0.55} />
      </mesh>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * (W / 2 - 0.3), FLOOR_Y + legH / 2, sz * (D / 2 - 0.3)]}>
            <cylinderGeometry args={[0.1, 0.1, legH, 10]} />
            <meshStandardMaterial color={FRAME} metalness={0.5} roughness={0.45} />
          </mesh>
        )),
      )}
      {/* chair */}
      <group position={[0, 0, D / 2 + 1.4]}>
        <mesh position={[0, FLOOR_Y + 2.3, 0]} castShadow>
          <boxGeometry args={[2.4, 0.18, 2]} />
          <meshStandardMaterial color="#d08a3a" roughness={0.6} />
        </mesh>
        <mesh position={[0, FLOOR_Y + 3.6, 1]} castShadow>
          <boxGeometry args={[2.4, 1.4, 0.15]} />
          <meshStandardMaterial color="#d08a3a" roughness={0.6} />
        </mesh>
        {[-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <mesh key={`${sx}${sz}`} position={[sx * 1.05, FLOOR_Y + 1.15, sz * 0.85]}>
              <cylinderGeometry args={[0.07, 0.07, 2.3, 8]} />
              <meshStandardMaterial color={FRAME} metalness={0.5} roughness={0.45} />
            </mesh>
          )),
        )}
      </group>
      {/* school bag leaning on the desk + a book on top */}
      <mesh position={[W / 2 - 0.2, FLOOR_Y + 0.9, D / 2 + 0.2]} rotation={[0.15, 0.3, 0]} castShadow>
        <boxGeometry args={[1.3, 1.8, 0.6]} />
        <meshStandardMaterial color={bag} roughness={0.85} />
      </mesh>
      <mesh position={[-1.2 + (seed % 3) * 0.8, 0.12, -0.3]} rotation={[0, 0.2 * (seed % 2 ? 1 : -1), 0]} castShadow>
        <boxGeometry args={[1.6, 0.22, 2.1]} />
        <meshStandardMaterial color={['#2e6db4', '#c0392b', '#3b8f4f'][seed % 3]} roughness={0.8} />
      </mesh>
    </group>
  )
}

/**
 * `room` sets the walls (a bigger play desk needs a bigger room);
 * `spread` is how far left/right the other students' desks sit.
 */
export function Classroom({ tex, room = ROOM, spread = 10.5 }: { tex: ClassroomTextures | null; room?: Room; spread?: number }) {
  const ROOM_W = room.right - room.left
  const ROOM_D = room.front - room.back
  const MID_Z = (room.back + room.front) / 2
  return (
    <>
      {/* floor */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[ROOM_W / 2, 0.5, ROOM_D / 2]} position={[0, FLOOR_Y - 0.5, MID_Z]} friction={0.9} />
      </RigidBody>
      <mesh key={tex ? 'floor-tex' : 'floor'} position={[0, FLOOR_Y, MID_Z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[ROOM_W, ROOM_D]} />
        <meshStandardMaterial map={tex?.floor ?? null} color={tex ? '#ffffff' : '#cfc6ae'} roughness={0.9} />
      </mesh>

      {/* walls */}
      <Wall position={[0, 0, room.back]} rotationY={0} width={ROOM_W} ceiling={room.ceiling} />
      <Wall position={[0, 0, room.front]} rotationY={Math.PI} width={ROOM_W} ceiling={room.ceiling} />
      <Wall position={[room.left, 0, MID_Z]} rotationY={Math.PI / 2} width={ROOM_D} ceiling={room.ceiling} />
      <Wall position={[room.right, 0, MID_Z]} rotationY={-Math.PI / 2} width={ROOM_D} ceiling={room.ceiling} />

      {/* ceiling + strip lights */}
      <mesh position={[0, room.ceiling, MID_Z]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[ROOM_W, ROOM_D]} />
        <meshStandardMaterial color="#f3eee0" roughness={1} />
      </mesh>
      {[-7, 7].flatMap((x) =>
        [-3, 7].map((z) => (
          <mesh key={`${x}${z}`} position={[x, room.ceiling - 0.05, z]} rotation={[Math.PI / 2, 0, 0]}>
            <planeGeometry args={[1.2, 5]} />
            <meshBasicMaterial color="#fffdf2" toneMapped={false} />
          </mesh>
        )),
      )}

      {/* back wall: chalkboard + clock */}
      <mesh key={tex ? 'board-tex' : 'board'} position={[0, 0.35, room.back + 0.03]}>
        <planeGeometry args={[11, 4.8]} />
        <meshStandardMaterial map={tex?.board ?? null} color={tex ? '#ffffff' : '#2f4a3a'} roughness={0.9} />
      </mesh>
      <Clock position={[8.5, 4.6, room.back + 0.1]} />
      {/* flag-style alphabet banner above the board */}
      {Array.from({ length: 13 }, (_, i) => (
        <mesh key={i} position={[-6 + i, 4.1, room.back + 0.04]}>
          <planeGeometry args={[0.8, 0.8]} />
          <meshStandardMaterial color={['#f6c445', '#ef7b6b', '#7cc3e8', '#8fd18a'][i % 4]} roughness={1} />
        </mesh>
      ))}

      {/* left wall: windows */}
      {[-4, 2, 8].map((z) => (
        <Window key={z} z={z} tex={tex} left={room.left} />
      ))}

      {/* right wall: bulletin board + door */}
      <mesh key={tex ? 'cork-tex' : 'cork'} position={[room.right - 0.03, 3.2, -2]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[7, 4.4]} />
        <meshStandardMaterial map={tex?.cork ?? null} color={tex ? '#ffffff' : '#c89a62'} roughness={1} />
      </mesh>
      <group position={[room.right - 0.05, 0, 8.5]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh position={[0, FLOOR_Y + 3.6, 0]}>
          <boxGeometry args={[3.4, 7.4, 0.1]} />
          <meshStandardMaterial color="#f5f0e2" roughness={0.6} />
        </mesh>
        <mesh position={[0, FLOOR_Y + 3.5, 0.08]}>
          <boxGeometry args={[3, 7, 0.1]} />
          <meshStandardMaterial color="#8a5a2b" roughness={0.6} />
        </mesh>
        <mesh position={[0, FLOOR_Y + 5, 0.14]}>
          <planeGeometry args={[1.3, 1.6]} />
          <meshStandardMaterial color="#cfe6f2" roughness={0.2} />
        </mesh>
        <mesh position={[1.1, FLOOR_Y + 3.4, 0.2]}>
          <sphereGeometry args={[0.14, 12, 10]} />
          <meshStandardMaterial color="#d8b25a" metalness={0.8} roughness={0.3} />
        </mesh>
      </group>

      {/* front wall: low bookshelf */}
      <group position={[0, FLOOR_Y, room.front - 0.8]}>
        <mesh position={[0, 1.5, 0]}>
          <boxGeometry args={[14, 3, 1.4]} />
          <meshStandardMaterial color="#a86a36" roughness={0.7} />
        </mesh>
        {Array.from({ length: 22 }, (_, i) => (
          <mesh key={i} position={[-6.4 + i * 0.6, 3.5, 0]} rotation={[0, 0, (i % 5 === 0 ? 0.15 : 0)]}>
            <boxGeometry args={[0.45, 1 + (i % 3) * 0.2, 1]} />
            <meshStandardMaterial color={['#c0392b', '#2e6db4', '#e0a526', '#3b8f4f', '#8e44ad', '#e67e22'][i % 6]} roughness={0.8} />
          </mesh>
        ))}
      </group>

      {/* the rest of the class */}
      <StudentDesk position={[-spread, 0, -4.5]} seed={1} />
      <StudentDesk position={[spread, 0, -4.5]} seed={2} />
      <StudentDesk position={[-spread, 0, 4.5]} seed={3} />
      <StudentDesk position={[spread, 0, 4.5]} seed={4} />
    </>
  )
}
