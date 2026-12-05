import { useEffect } from 'react'

/**
 * Phones play the car games (RC Sumo, Desk Dash) sideways.
 *
 * Where the browser allows it (Android Chrome and most others), the first tap goes full screen
 * and locks the screen to landscape. Browsers that can't lock (iPhone Safari) get a
 * "turn your phone" card over the game while it's held upright (see .rotate-phone in index.css).
 */
export function LandscapeLock() {
  useEffect(() => {
    if (typeof matchMedia === 'undefined' || !matchMedia('(pointer: coarse)').matches) return
    let locked = false
    const lock = async () => {
      if (locked) return
      locked = true
      try {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
        await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape')
      } catch {
        // Not allowed here: the card asks to turn the phone instead.
      }
    }
    window.addEventListener('pointerdown', lock, { once: true })
    return () => {
      window.removeEventListener('pointerdown', lock)
      try {
        screen.orientation.unlock?.()
      } catch {
        /* never locked */
      }
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [])

  return (
    <div className="rotate-phone" aria-live="polite">
      <div className="card">
        <div className="rotate-icon">📱</div>
        <h2>Turn your phone sideways</h2>
        <p className="muted">This game is played in landscape.</p>
      </div>
    </div>
  )
}
