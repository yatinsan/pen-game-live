import { useEffect } from 'react'
import { buzz } from '../game/settings'
import { sfx } from '../game/sound'
import { useRc } from './store'

/** Sounds for match events. Driven by state changes, so online guests hear them too. */
export function RcSounds() {
  useEffect(
    () =>
      useRc.subscribe((s, prev) => {
        if (s.mode === 'countdown' && (prev.mode !== 'countdown' || s.countdown < prev.countdown) && s.countdown > 0) sfx.tick()
        if (s.mode === 'playing' && prev.mode !== 'playing') sfx.go()
        if (s.mode === 'playing' || s.mode === 'roundOver') {
          // Someone fell (not someone leaving: their seat turns "gone" at the same time).
          const fell = s.alive.some((a, i) => !a && prev.alive[i] && !s.seats[i]?.gone)
          if (fell) {
            sfx.fall()
            buzz(40)
          }
        }
        if (s.mode === 'roundOver' && prev.mode !== 'roundOver' && s.roundWinner !== null) sfx.roundWin()
        if (s.mode === 'matchOver' && prev.mode !== 'matchOver') {
          sfx.matchWin()
          buzz([60, 60, 120])
        }
      }),
    [],
  )
  return null
}
