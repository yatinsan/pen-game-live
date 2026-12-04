/** RC car types. Engines scale with the car, so heavy cars are as quick but much harder to shove. */
export type CarType = 'buggy' | 'racer' | 'truck'

export interface CarSpec {
  name: string
  /** two or three words for the car picker */
  tag: string
  blurb: string
  mass: number
  /** forward acceleration, units/s² */
  accel: number
  maxSpeed: number
  /** yaw rate at speed, rad/s */
  turn: number
  /** how hard the tyres resist sliding sideways, units/s² */
  grip: number
  /** instant speed added by a boost */
  boost: number
  /** body size: width, height, length */
  size: [number, number, number]
  wheel: number
}

export const CAR_SPECS: Record<CarType, CarSpec> = {
  buggy: {
    name: 'Buggy',
    tag: 'Quick & light',
    blurb: 'Light and twitchy. Turns on a coin, easy to shove.',
    mass: 0.8,
    accel: 9.5,
    maxSpeed: 6,
    turn: 3.6,
    grip: 11,
    boost: 6.5,
    size: [0.5, 0.18, 0.8],
    wheel: 0.14,
  },
  racer: {
    name: 'Racer',
    tag: 'All-rounder',
    blurb: 'Low and balanced. Good at everything.',
    mass: 1.1,
    accel: 8.5,
    maxSpeed: 5.6,
    turn: 3.1,
    grip: 13,
    boost: 6,
    size: [0.55, 0.16, 0.95],
    wheel: 0.12,
  },
  truck: {
    name: 'Truck',
    tag: 'Heavy hitter',
    blurb: 'Heavy and slow to turn. Very hard to push off.',
    mass: 1.8,
    accel: 7,
    maxSpeed: 4.7,
    turn: 2.5,
    grip: 16,
    boost: 5.2,
    size: [0.62, 0.24, 1],
    wheel: 0.16,
  },
}

export const CAR_ORDER: CarType[] = ['racer', 'buggy', 'truck']
export const CAR_COLORS = ['#ef4444', '#2f7cf6', '#22c55e', '#f59e0b', '#a855f7', '#ec4899']

/** Seconds between boosts. */
export const BOOST_COOLDOWN = 2.2

export interface CarChoice {
  type: CarType
  color: string
}

/** Wheel layout for each car type: where they sit and how wide/knobbly they are. */
export function wheelSetup(type: CarType, spec: CarSpec) {
  const [w, , l] = spec.size
  const r = spec.wheel
  const width = type === 'truck' ? r * 1.05 : type === 'buggy' ? r * 0.85 : r * 0.75
  return { r, width, knobby: type !== 'racer', x: w / 2 + width / 2 - 0.02, z: l / 2 - r * 0.95 }
}
