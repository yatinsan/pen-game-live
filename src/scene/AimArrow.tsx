import { Color } from 'three'
import { useGame } from '../game/store'

const green = new Color('#22c55e')
const yellow = new Color('#facc15')
const red = new Color('#ef4444')

function powerColor(p: number) {
  return p < 0.5 ? green.clone().lerp(yellow, p * 2) : yellow.clone().lerp(red, (p - 0.5) * 2)
}

export function AimArrow() {
  const aim = useGame((s) => s.aim)
  if (!aim) return null

  const len = 0.4 + aim.power * 2.6
  const angle = Math.atan2(-aim.dir[2], aim.dir[0])
  const color = powerColor(aim.power)

  return (
    <group position={[aim.origin[0], 0.25, aim.origin[2]]} rotation={[0, angle, 0]}>
      <mesh position={[len / 2, 0, 0]}>
        <boxGeometry args={[len, 0.04, 0.09]} />
        <meshBasicMaterial color={color} transparent opacity={0.9} />
      </mesh>
      <mesh position={[len + 0.15, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <coneGeometry args={[0.18, 0.32, 16]} />
        <meshBasicMaterial color={color} />
      </mesh>
      {/* grab-point marker */}
      <mesh>
        <sphereGeometry args={[0.07, 16, 16]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </group>
  )
}
