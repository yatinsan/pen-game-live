import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Physics } from '@react-three/rapier'
import { SPAWNS } from '../game/constants'
import { useGame } from '../game/store'
import { AimArrow } from './AimArrow'
import { Desk } from './Desk'
import { Pen } from './Pen'
import { TurnMonitor } from './TurnMonitor'

export function GameScene() {
  const round = useGame((s) => s.round)
  const matchId = useGame((s) => s.matchId)
  const dragging = useGame((s) => s.dragging)
  const pens = useGame((s) => s.pens)

  return (
    <Canvas shadows camera={{ position: [0, 7, 9.5], fov: 45 }} style={{ touchAction: 'none' }}>
      <color attach="background" args={['#eadfc4']} />
      <fog attach="fog" args={['#eadfc4', 30, 70]} />
      {/* warm afternoon light through the classroom window */}
      <hemisphereLight args={['#fff3dd', '#8a7a60', 0.9]} />
      {/* ceiling lights fill the room so the walls don't fall into shadow */}
      <ambientLight color="#fff6e6" intensity={0.55} />
      <pointLight position={[0, 10.5, 2]} color="#fffaf0" intensity={60} distance={40} decay={1.6} />
      <directionalLight
        position={[-6, 11, 5]}
        color="#ffe2b0"
        intensity={2.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-bias={-0.0005}
      />

      <Suspense fallback={null}>
        <Physics gravity={[0, -9.81, 0]}>
          <Desk />
          {/* key remounts both pens at their spawn points every round */}
          {([0, 1] as const).map((p) => (
            <Pen
              key={`${p}-${matchId}-${round}-${pens[p].type}`}
              player={p}
              choice={pens[p]}
              position={SPAWNS[p].position}
              rotationY={SPAWNS[p].rotationY}
            />
          ))}
          <TurnMonitor />
        </Physics>
      </Suspense>

      <AimArrow />
      <OrbitControls
        makeDefault
        enabled={!dragging}
        enablePan={false}
        minDistance={6}
        maxDistance={12.5}
        minPolarAngle={0.3}
        maxPolarAngle={1.35}
        target={[0, 0, -0.5]}
      />
    </Canvas>
  )
}
