import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { FALL_Y } from '../game/constants'
import { applySnapshot, penBodies, snapshotPens } from '../game/flick'
import { useGame } from '../game/store'
import { currentResult, sendResult } from '../net/online'

const MAX_SIM_TIME = 8
const STILL_TIME = 0.4
/** Online, non-shooter: how long to keep simulating after the result arrives before snapping. */
const MAX_WAIT_AFTER_RESULT = 1.2

/** While a flick plays out, watches the pens and ends the turn when everything settles. */
export function TurnMonitor() {
  const m = useRef({
    active: false,
    elapsed: 0,
    still: 0,
    sinceResult: 0,
    fallen: [false, false] as [boolean, boolean],
  })

  useFrame((_, dt) => {
    const s = useGame.getState()
    const st = m.current
    if (s.mode !== 'playing' || s.phase !== 'sim') {
      st.active = false
      return
    }
    if (!st.active) {
      Object.assign(st, { active: true, elapsed: 0, still: 0, sinceResult: 0, fallen: [false, false] })
    }
    st.elapsed += dt

    let moving = false
    penBodies.forEach((b, i) => {
      if (!b) return
      const p = b.translation()
      if (p.y < FALL_Y) st.fallen[i] = true
      if (st.fallen[i]) return // don't wait for a pen tumbling to the floor
      const v = b.linvel()
      const w = b.angvel()
      if (Math.hypot(v.x, v.y, v.z) > 0.05 || Math.hypot(w.x, w.y, w.z) > 0.1) moving = true
    })
    st.still = moving ? 0 : st.still + dt

    // Online and it's the opponent's shot: their screen decides the outcome.
    if (s.kind === 'online' && s.turn !== s.mySlot) {
      const result = currentResult()
      if (!result) return
      st.sinceResult += dt
      if (st.still > 0.1 || st.sinceResult > MAX_WAIT_AFTER_RESULT) {
        st.active = false
        applySnapshot(result.poses)
        s.resolveTurn(result.fallen)
      }
      return
    }

    const someoneFell = st.fallen[0] || st.fallen[1]
    if ((st.elapsed > 0.3 && st.still > STILL_TIME) || st.elapsed > MAX_SIM_TIME || (someoneFell && st.still > 0.15)) {
      st.active = false
      const fallen: [boolean, boolean] = [st.fallen[0], st.fallen[1]]
      if (s.kind === 'online') {
        const poses = snapshotPens()
        if (poses) sendResult({ poses, fallen })
      }
      s.resolveTurn(fallen)
    }
  })

  return null
}
