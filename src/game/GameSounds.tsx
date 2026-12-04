import { useEffect } from 'react'
import { buzz } from './settings'
import { sfx } from './sound'
import { controls, useGame } from './store'

/** Plays sounds for game events (turns, round and match wins) and UI button clicks. */
export function GameSounds() {
  useEffect(() => {
    const unsub = useGame.subscribe((s, prev) => {
      if (s.mode === 'roundOver' && prev.mode !== 'roundOver') sfx.roundWin()
      if (s.mode === 'matchOver' && prev.mode !== 'matchOver') {
        sfx.matchWin()
        buzz([60, 60, 120])
      }
      // A new aim phase for a pen someone at this screen controls (not the CPU).
      const aimNow = s.mode === 'playing' && s.phase === 'aim'
      const aimBefore = prev.mode === 'playing' && prev.phase === 'aim' && prev.turn === s.turn && prev.round === s.round
      if (aimNow && !aimBefore && controls(s, s.turn)) {
        sfx.turn()
        buzz(30)
      }
    })
    const onClick = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest?.('button')
      if (b && !b.disabled) sfx.click()
    }
    window.addEventListener('click', onClick, true)
    return () => {
      unsub()
      window.removeEventListener('click', onClick, true)
    }
  }, [])
  return null
}
