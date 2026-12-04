import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Physics } from '@react-three/rapier'
import { spawnsFor } from '../game/constants'
import { CpuPlayer } from '../game/CpuPlayer'
import { useSettings } from '../game/settings'
import { useGame } from '../game/store'
import { AimArrow } from './AimArrow'
import { Desk } from './Desk'
import { RoomLights } from './RoomLights'
import { Pen } from './Pen'
import { TurnMonitor } from './TurnMonitor'

export function GameScene() {
  const round = useGame((s) => s.round)
  const matchId = useGame((s) => s.matchId)
  const dragging = useGame((s) => s.dragging)
  const pens = useGame((s) => s.pens)
  const high = useSettings((s) => s.quality === 'high')
  const out = useGame((s) => s.out)
  const spawns = spawnsFor(pens.length)

  return (
    <Canvas shadows={high} dpr={high ? [1, 2] : 1} camera={{ position: [0, 7, 9.5], fov: 45 }} style={{ touchAction: 'none' }}>
      <RoomLights />

      <Suspense fallback={null}>
        <Physics gravity={[0, -9.81, 0]}>
          <Desk />
          {/* key remounts every pen at its spawn point each round */}
          {pens.map((choice, p) =>
            out[p] ? null : (
              <Pen
                key={`${p}-${pens.length}-${matchId}-${round}-${choice.type}`}
                player={p}
                choice={choice}
                position={spawns[p].position}
                rotationY={spawns[p].rotationY}
              />
            ),
          )}
          <TurnMonitor />
        </Physics>
      </Suspense>

      <AimArrow />
      <CpuPlayer />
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
