/** RC car types. Engines scale with the car, so heavy cars are as quick but much harder to shove. */
export type CarType = 'buggy' | 'racer' | 'truck' | 'civic' | 'fk8' | 'future'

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
  /** Set for cars drawn from a downloaded .glb model instead of code (see glbCar.tsx). */
  model?: ModelDef
}

/** How to fit a downloaded .glb car into the game. */
export interface ModelDef {
  /** file under public/, prefixed with the base path (the game is served from a sub-path on GitHub Pages) */
  url: string
  /** which way the model's nose points, after the file's own transforms */
  forward: '+x' | '-x' | '+z' | '-z'
  /** Note: three.js drops dots from node names on load (Plane.004 → Plane004); material names keep them. */
  /** meshes (by node or material name) that are tyres: used to find the four wheel centres */
  tires: RegExp
  /** meshes (by node or material name) to leave out, e.g. a floor or display stand */
  drop?: RegExp
  /** materials (by name) repainted in the player's colour */
  paint?: RegExp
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
  // Downloaded models. size and wheel match the model once it is scaled to its length.
  civic: {
    name: "Type R '15",
    tag: 'Street classic',
    blurb: 'A hot hatch with a big wing. Steady and easy to drive.',
    mass: 1.2,
    accel: 8.8,
    maxSpeed: 5.7,
    turn: 3,
    grip: 13,
    boost: 6,
    size: [0.46, 0.36, 1.1],
    wheel: 0.085,
    model: { url: `${import.meta.env.BASE_URL}models/civic-2015.glb`, forward: '+z', tires: /tire/i, paint: /CarPaint_Max/i },
  },
  fk8: {
    name: 'Type R FK8',
    tag: 'Track weapon',
    blurb: 'Quick off the line and sharp in the corners.',
    mass: 1.25,
    accel: 9.2,
    maxSpeed: 5.9,
    turn: 3.1,
    grip: 14,
    boost: 6.2,
    size: [0.46, 0.36, 1.1],
    wheel: 0.084,
    model: { url: `${import.meta.env.BASE_URL}models/civic-fk8.glb`, forward: '+z', tires: /FK8\.Tire/i, paint: /FK8\.Paint$/i },
  },
  future: {
    name: 'Future',
    tag: 'Top speed',
    blurb: 'The fastest car here, but light: watch out for big hits.',
    mass: 0.95,
    accel: 9.6,
    maxSpeed: 6.3,
    turn: 2.8,
    grip: 12,
    boost: 6.8,
    size: [0.58, 0.35, 1.1],
    wheel: 0.12,
    model: { url: `${import.meta.env.BASE_URL}models/future.glb`, forward: '-x', tires: /Cube\.?044|Speed_car\.?000/, drop: /Plane\.?004/, paint: /Car_lack/ },
  },
}

export const CAR_ORDER: CarType[] = ['racer', 'buggy', 'truck', 'civic', 'fk8', 'future']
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
