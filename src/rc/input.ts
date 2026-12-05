/**
 * Driver input. Up to two people can share a keyboard:
 *   driver 1: W A S D + X (boost) + Space (handbrake), or the phone buttons (steer, gas / brake, boost, drift)
 *   driver 2: arrow keys + Enter (boost) + Right Shift (handbrake)
 * With only one human, both key sets drive the same car.
 * C switches the camera (follow car / overview) on maps that have the follow camera.
 */
import { toggleCam } from './camera'

export interface DriveInput {
  /** -1 (reverse) … 1 (forward) */
  throttle: number
  /** -1 (right) … 1 (left) */
  steer: number
  boost: boolean
  /** held: the back wheels lock and let go sideways, so the car slides round turns (drift) */
  handbrake?: boolean
}

const down = new Set<string>()
/** Set by the phone buttons: x = steer (-1 left … 1 right), y = -1 gas … 1 brake / reverse. */
export const touch = { x: 0, y: 0, boost: false, handbrake: false }

const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter'])

export function startKeyboard() {
  const onDown = (e: KeyboardEvent) => {
    // Don't steal keys from text boxes (seat names on the setup screen).
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return
    down.add(e.code)
    if (e.code === 'KeyC' && !e.repeat) toggleCam()
    if (GAME_KEYS.has(e.code)) e.preventDefault()
  }
  const onUp = (e: KeyboardEvent) => down.delete(e.code)
  const clear = () => down.clear()
  window.addEventListener('keydown', onDown)
  window.addEventListener('keyup', onUp)
  window.addEventListener('blur', clear)
  return () => {
    window.removeEventListener('keydown', onDown)
    window.removeEventListener('keyup', onUp)
    window.removeEventListener('blur', clear)
    down.clear()
  }
}

const axis = (neg: string, pos: string) => (down.has(pos) ? 1 : 0) - (down.has(neg) ? 1 : 0)

function wasd(): DriveInput {
  return { throttle: axis('KeyS', 'KeyW'), steer: axis('KeyD', 'KeyA'), boost: down.has('KeyX'), handbrake: down.has('Space') }
}
function arrows(): DriveInput {
  return { throttle: axis('ArrowDown', 'ArrowUp'), steer: axis('ArrowRight', 'ArrowLeft'), boost: down.has('Enter'), handbrake: down.has('ShiftRight') }
}

/** Input for the `n`th human driver (0 or 1) when `humans` people are playing. */
export function humanInput(n: number, humans: number): DriveInput {
  if (n === 1) return arrows()
  const a = wasd()
  const t = { throttle: -touch.y, steer: -touch.x, boost: touch.boost, handbrake: touch.handbrake }
  const extra: DriveInput = humans === 1 ? arrows() : { throttle: 0, steer: 0, boost: false }
  const clamp = (v: number) => Math.max(-1, Math.min(1, v))
  return {
    throttle: clamp(a.throttle + t.throttle + extra.throttle),
    steer: clamp(a.steer + t.steer + extra.steer),
    boost: a.boost || t.boost || extra.boost,
    handbrake: !!(a.handbrake || t.handbrake || extra.handbrake),
  }
}

export const MAX_HUMANS = 2
