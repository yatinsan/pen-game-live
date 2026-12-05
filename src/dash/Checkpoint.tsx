/**
 * Checkpoint markers, racing-game style: a glowing see-through column standing on a ring of
 * light, with a floating arrow that always faces you and points toward the checkpoint after it.
 * The finish has a waving chequered flag instead of the arrow.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, CanvasTexture, Color, DoubleSide, ExtrudeGeometry, Shape, type Group, type Mesh, type ShaderMaterial } from 'three'
import type { Gate } from './course'

/** Column height, and how tall it fades out. */
const COL_H = 1.5

const columnVertex = /* glsl */ `
  varying float vY;
  void main() {
    vY = uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const columnFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying float vY;
  void main() {
    // bright at the bottom, fading to nothing at the top, with light bands drifting upward
    float fade = pow(1.0 - vY, 1.6);
    float bands = 0.82 + 0.18 * sin(vY * 18.0 - uTime * 3.0);
    gl_FragColor = vec4(uColor, fade * bands * uOpacity);
  }
`

/** The arrow: a fat chevron pointing along +x, a little thick so it catches the light. */
function useChevron() {
  return useMemo(() => {
    const s = new Shape()
    s.moveTo(-0.3, 0.42)
    s.lineTo(-0.05, 0.42)
    s.lineTo(0.32, 0)
    s.lineTo(-0.05, -0.42)
    s.lineTo(-0.3, -0.42)
    s.lineTo(0.07, 0)
    s.closePath()
    const g = new ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false })
    g.translate(0, 0, -0.03)
    return g
  }, [])
}

/** A chequered flag texture. */
function useChecker() {
  return useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 160
    c.height = 100
    const ctx = c.getContext('2d')!
    for (let x = 0; x < 8; x++)
      for (let y = 0; y < 5; y++) {
        ctx.fillStyle = (x + y) % 2 ? '#1b1b1f' : '#ffffff'
        ctx.fillRect(x * 20, y * 20, 20, 20)
      }
    return new CanvasTexture(c)
  }, [])
}

export type MarkerState = 'next' | 'after' | 'hidden'

/**
 * One checkpoint (or the finish). `toward`: the next point to aim for after this one, for the arrow.
 * 'next' is the one to drive into now; 'after' is shown faintly so you can see where the course goes.
 */
export function CheckpointMarker({ g, state, toward, finish }: { g: Gate; state: MarkerState; toward?: { x: number; z: number }; finish?: boolean }) {
  const r = g.w / 2
  const color = finish ? '#7cf0a0' : '#ffd23f'
  const next = state === 'next'
  const uniforms = useMemo(() => ({ uColor: { value: new Color(color) }, uOpacity: { value: 0.5 }, uTime: { value: 0 } }), [color])
  const column = useRef<ShaderMaterial>(null)
  const ring = useRef<Mesh>(null)
  const billboard = useRef<Group>(null)
  const arrow = useRef<Group>(null)
  const flag = useRef<Mesh>(null)
  const chevron = useChevron()
  const checker = useChecker()

  // Direction from this checkpoint to the one after it (world x/z).
  const dir = toward ? Math.atan2(toward.x - g.x, toward.z - g.z) : null

  useFrame(({ camera, clock }) => {
    const t = clock.elapsedTime
    if (column.current) {
      column.current.uniforms.uTime.value = t
      column.current.uniforms.uOpacity.value = next ? 0.5 + 0.08 * Math.sin(t * 4) : 0.16
    }
    if (ring.current) ring.current.scale.setScalar(next ? 1 + 0.04 * Math.sin(t * 4) : 1)
    const b = billboard.current
    if (!b) return
    // Turn to face the camera, bob up and down.
    const a = Math.atan2(camera.position.x - g.x, camera.position.z - g.z)
    b.rotation.y = a
    b.position.y = COL_H + 0.25 + 0.08 * Math.sin(t * 2.5)
    if (arrow.current && dir !== null) {
      // In the facing plane: right is the billboard's +x, "up" means straight ahead (away from the camera).
      const dx = Math.sin(dir)
      const dz = Math.cos(dir)
      const right = dx * Math.cos(a) - dz * Math.sin(a)
      const ahead = -(dx * Math.sin(a) + dz * Math.cos(a))
      arrow.current.rotation.z = Math.atan2(ahead, right)
    }
    if (flag.current) flag.current.rotation.y = 0.25 * Math.sin(t * 3)
  })

  if (state === 'hidden') return null
  return (
    <group position={[g.x, g.y, g.z]}>
      {/* the column of light */}
      <mesh position={[0, COL_H / 2, 0]} renderOrder={2}>
        <cylinderGeometry args={[r, r, COL_H, 48, 1, true]} />
        <shaderMaterial
          ref={column}
          uniforms={uniforms}
          vertexShader={columnVertex}
          fragmentShader={columnFragment}
          transparent
          depthWrite={false}
          side={DoubleSide}
          blending={AdditiveBlending}
        />
      </mesh>
      {/* the ring on the ground, and a faint disc inside it */}
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <ringGeometry args={[r * 0.9, r, 64]} />
        <meshBasicMaterial color={color} transparent opacity={next ? 0.9 : 0.35} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <circleGeometry args={[r * 0.9, 48]} />
        <meshBasicMaterial color={color} transparent opacity={next ? 0.12 : 0.05} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* the arrow (or the finish flag), floating above and facing you */}
      {next && (
        <group ref={billboard} position={[0, COL_H + 0.25, 0]}>
          {finish ? (
            <group>
              <mesh position={[-0.35, -0.15, 0]}>
                <cylinderGeometry args={[0.025, 0.025, 0.9, 8]} />
                <meshStandardMaterial color="#d9d9d9" metalness={0.6} roughness={0.3} />
              </mesh>
              <mesh ref={flag} position={[0, 0.12, 0]}>
                <planeGeometry args={[0.7, 0.44]} />
                <meshBasicMaterial map={checker} side={DoubleSide} toneMapped={false} />
              </mesh>
            </group>
          ) : (
            dir !== null && (
              <group ref={arrow}>
                <mesh geometry={chevron}>
                  <meshBasicMaterial color={color} toneMapped={false} />
                </mesh>
                <mesh geometry={chevron} position={[-0.32, 0, 0]}>
                  <meshBasicMaterial color={color} transparent opacity={0.55} toneMapped={false} />
                </mesh>
              </group>
            )
          )}
        </group>
      )}
    </group>
  )
}
