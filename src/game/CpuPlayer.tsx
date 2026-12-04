import { useEffect } from 'react'
import { Quaternion, Vector3 } from 'three'
import { flick, penBodies } from './flick'
import { useGame, type Vec3 } from './store'

const THINK_MS = 900
const SHOW_AIM_MS = 700

/** Simple CPU for player 2: aims at your pen with a bit of error. */
export function CpuPlayer() {
  const myTurn = useGame((s) => s.mode === 'playing' && s.kind === 'cpu' && s.turn === 1 && s.phase === 'aim')
  const round = useGame((s) => s.round)

  useEffect(() => {
    if (!myTurn) return
    let fire: number | undefined
    const think = window.setTimeout(() => {
      const me = penBodies[1]
      const foe = penBodies[0]
      if (!me || !foe) return
      const mp = me.translation()
      const fp = foe.translation()
      const q = me.rotation()
      const axis = new Vector3(1, 0, 0).applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w))
      axis.y = 0
      axis.normalize()

      // Grab somewhere along the pen, slightly off-centre for some spin.
      const off = (Math.random() - 0.5) * 0.7
      const origin = new Vector3(mp.x + axis.x * off, mp.y, mp.z + axis.z * off)
      const dir = new Vector3(fp.x - origin.x, 0, fp.z - origin.z)
      const dist = dir.length()
      dir.normalize().applyAxisAngle(new Vector3(0, 1, 0), (Math.random() - 0.5) * 0.24)
      const power = Math.min(1, Math.max(0.3, 0.4 + dist * 0.07 + (Math.random() - 0.5) * 0.25))

      const aim = { origin: origin.toArray() as Vec3, dir: dir.toArray() as Vec3, power }
      useGame.getState().setAim(aim)
      fire = window.setTimeout(() => {
        const s = useGame.getState()
        if (s.mode === 'playing' && s.turn === 1 && s.phase === 'aim') flick(1, aim.origin, aim.dir, aim.power)
      }, SHOW_AIM_MS)
    }, THINK_MS)

    return () => {
      window.clearTimeout(think)
      window.clearTimeout(fire)
    }
  }, [myTurn, round])

  return null
}
