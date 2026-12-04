import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useAfterPhysicsStep } from '@react-three/rapier'
import { DESK_D, DESK_W, FALL_Y } from '../game/constants'
import { applySnapshot, penBodies, snapshotPens } from '../game/flick'
import { buzz } from '../game/settings'
import { sfx } from '../game/sound'
import { useGame } from '../game/store'
import { currentResult, sendResult } from '../net/online'

const MAX_SIM_TIME = 8
const STILL_TIME = 0.4
/** Online, non-shooter: how long to keep simulating after the result arrives before snapping. */
const MAX_WAIT_AFTER_RESULT = 1.2

/** Fastest a pen over the desk may move upward: enough for a little hop (~7 cm), never a launch. */
const MAX_HOP_SPEED = 1.2

/** While a flick plays out, watches the pens and ends the turn when everything settles. */
export function TurnMonitor() {
  // Keep pens on the desk: a fast spin or roll over the cap/clip can otherwise bounce a pen
  // into the air. Runs every fixed physics step, so every screen does the same thing.
  useAfterPhysicsStep(() => {
    for (const b of penBodies) {
      if (!b) continue
      const p = b.translation()
      if (Math.abs(p.x) > DESK_W / 2 || Math.abs(p.z) > DESK_D / 2 || p.y < 0) continue
      const v = b.linvel()
      if (v.y > MAX_HOP_SPEED) b.setLinvel({ x: v.x, y: MAX_HOP_SPEED, z: v.z }, true)
    }
  })

  const m = useRef({
    active: false,
    elapsed: 0,
    still: 0,
    sinceResult: 0,
    fallen: [] as boolean[],
  })

  useFrame((_, dt) => {
    const s = useGame.getState()
    const st = m.current
    if (s.mode !== 'playing' || s.phase !== 'sim') {
      st.active = false
      return
    }
    if (!st.active) {
      Object.assign(st, { active: true, elapsed: 0, still: 0, sinceResult: 0, fallen: s.pens.map(() => false) })
    }
    st.elapsed += dt

    let moving = false
    s.alive.forEach((alive, i) => {
      const b = penBodies[i]
      if (!alive || !b) return // pens already off the desk don't count
      const p = b.translation()
      if (p.y < FALL_Y && !st.fallen[i]) {
        st.fallen[i] = true
        sfx.fall()
        buzz(80)
      }
      if (st.fallen[i]) return // don't wait for a pen tumbling to the floor
      const v = b.linvel()
      const w = b.angvel()
      if (Math.hypot(v.x, v.y, v.z) > 0.05 || Math.hypot(w.x, w.y, w.z) > 0.1) moving = true
    })
    st.still = moving ? 0 : st.still + dt

    // Online and someone else's shot: their screen decides the outcome
    // (unless they left mid-shot, then we decide it ourselves).
    if (s.kind === 'online' && s.turn !== s.mySlot && !s.out[s.turn]) {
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

    const someoneFell = st.fallen.some(Boolean)
    if ((st.elapsed > 0.3 && st.still > STILL_TIME) || st.elapsed > MAX_SIM_TIME || (someoneFell && st.still > 0.15)) {
      st.active = false
      const fallen = [...st.fallen]
      if (s.kind === 'online' && s.turn === s.mySlot) sendResult({ poses: snapshotPens(), fallen })
      s.resolveTurn(fallen)
    }
  })

  return null
}
