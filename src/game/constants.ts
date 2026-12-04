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

export const PLAYERS = [
  { name: 'Blue', color: '#2f7cf6' },
  { name: 'Red', color: '#ef4444' },
] as const

export const SPAWNS: { position: [number, number, number]; rotationY: number }[] = [
  { position: [-2.2, 0.15, 0], rotationY: Math.PI / 2 },
  { position: [2.2, 0.15, 0], rotationY: Math.PI / 2 },
]
