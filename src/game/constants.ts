// World units: the desk is 10 x 6, a pen is 2 long.
export const DESK_W = 10
export const DESK_D = 6
export const DESK_THICK = 0.3
export const FLOOR_Y = -4

export const PEN_LEN = 2
export const PEN_R = 0.09
export const PEN_TIP = 0.35

/** A pen whose centre drops below this height has fallen off the desk. */
export const FALL_Y = -0.4

/** Max drag distance (world units) that maps to full power. */
export const MAX_DRAG = 3
export const MIN_IMPULSE = 1.2
export const MAX_IMPULSE = 11

export const ROUNDS_TO_WIN = 2

export const MIN_PLAYERS = 2
export const MAX_PLAYERS = 6

export interface Spawn {
  position: [number, number, number]
  rotationY: number
}

/**
 * Starting spots for `n` pens: around an oval on the notebook page, each pen lying
 * along the oval so nobody starts pointing straight at someone. Player 0 is on the left.
 */
export function spawnsFor(n: number): Spawn[] {
  // A single pen (the "My pen" showcase) sits near the back so the picker below doesn't cover it.
  if (n === 1) return [{ position: [0, 0.15, -1.4], rotationY: 0.12 }]
  if (n <= 2) {
    return [
      { position: [-2.2, 0.15, 0], rotationY: Math.PI / 2 },
      { position: [2.2, 0.15, 0], rotationY: Math.PI / 2 },
    ]
  }
  const a = 3
  const b = 1.75
  return Array.from({ length: n }, (_, i) => {
    const t = Math.PI + (2 * Math.PI * i) / n
    // Tangent of the oval at t; a pen's long axis is local +x, so rotationY = atan2(-tz, tx).
    const tx = -a * Math.sin(t)
    const tz = b * Math.cos(t)
    return { position: [a * Math.cos(t), 0.15, b * Math.sin(t)], rotationY: Math.atan2(-tz, tx) }
  })
}
