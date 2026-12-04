import { useEffect } from 'react'
import { Quaternion, Vector3 } from 'three'
import { DESK_D, DESK_W } from './constants'
import { flick, penBodies } from './flick'
import { useGame, type Vec3 } from './store'

const THINK_MS = 900
const SHOW_AIM_MS = 700

/** How close a pen is to falling off (0 = at an edge). */
const edgeGap = (x: number, z: number) => Math.min(DESK_W / 2 - Math.abs(x), DESK_D / 2 - Math.abs(z))

/** Simple CPU for any local seat marked CPU: picks a target and aims at it with a bit of error. */
export function CpuPlayer() {
  const cpuTurn = useGame((s) =>
    s.mode === 'playing' && s.kind === 'local' && s.cpu[s.turn] && s.phase === 'aim' ? s.turn : -1,
  )
  const round = useGame((s) => s.round)

  useEffect(() => {
    if (cpuTurn < 0) return
    const seat = cpuTurn
    let fire: number | undefined
    const think = window.setTimeout(() => {
      const { alive } = useGame.getState()
      const me = penBodies[seat]
      if (!me) return
      const mp = me.translation()

      // Prefer pens that are close to us and close to an edge.
      let best: { x: number; z: number } | null = null
      let bestScore = Infinity
      alive.forEach((a, p) => {
        const b = penBodies[p]
        if (!a || p === seat || !b) return
        const t = b.translation()
        const score = Math.hypot(t.x - mp.x, t.z - mp.z) + edgeGap(t.x, t.z) * 1.5 + Math.random() * 0.8
        if (score < bestScore) {
          bestScore = score
          best = { x: t.x, z: t.z }
        }
      })
      const foe = best as { x: number; z: number } | null
      if (!foe) return

      const q = me.rotation()
      const axis = new Vector3(1, 0, 0).applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w))
      axis.y = 0
      axis.normalize()

      // Grab somewhere along the pen, slightly off-centre for some spin.
      const off = (Math.random() - 0.5) * 0.7
      const origin = new Vector3(mp.x + axis.x * off, mp.y, mp.z + axis.z * off)
      const dir = new Vector3(foe.x - origin.x, 0, foe.z - origin.z)
      const dist = dir.length()
      dir.normalize().applyAxisAngle(new Vector3(0, 1, 0), (Math.random() - 0.5) * 0.24)
      const power = Math.min(1, Math.max(0.3, 0.4 + dist * 0.07 + (Math.random() - 0.5) * 0.25))

      const aim = { origin: origin.toArray() as Vec3, dir: dir.toArray() as Vec3, power }
      useGame.getState().setAim(aim)
      fire = window.setTimeout(() => {
        const s = useGame.getState()
        if (s.mode === 'playing' && s.turn === seat && s.phase === 'aim') flick(seat, aim.origin, aim.dir, aim.power)
      }, SHOW_AIM_MS)
    }, THINK_MS)

    return () => {
      window.clearTimeout(think)
      window.clearTimeout(fire)
    }
  }, [cpuTurn, round])

  return null
}
