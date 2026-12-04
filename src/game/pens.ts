/** The pens players can choose from. Each one plays differently. */

export type PenType = 'ballpoint' | 'pencil' | 'marker' | 'fountain' | 'gel'

export interface PenSpec {
  id: PenType
  name: string
  blurb: string
  length: number
  radius: number
  /** 6 = hexagonal (rolls little), 12+ = round (rolls more). */
  sides: number
  tipLength: number
  tip: 'ballpoint' | 'pencil' | 'marker' | 'nib'
  /** Thicker section at the back end. The clip sits on it. */
  cap: { length: number; scale: number; color: 'shade' | string } | null
  /** Pocket clip: a real collider that sticks out and stops the pen rolling. */
  clip: { length: number; color: string } | null
  /** Pink eraser at the back (pencil). */
  eraser: boolean
  /** Total mass. Heavier pens are harder to push off but move less per flick. */
  mass: number
  friction: number
  restitution: number
  linearDamping: number
  angularDamping: number
  metal: boolean
  /** 1–5 bars shown on the selection screen. */
  stats: { weight: number; speed: number; grip: number }
}

export const PEN_SPECS: Record<PenType, PenSpec> = {
  ballpoint: {
    id: 'ballpoint',
    name: 'Ballpoint',
    blurb: 'All-rounder. Hex body, clip stops it rolling.',
    length: 2,
    radius: 0.09,
    sides: 6,
    tipLength: 0.35,
    tip: 'ballpoint',
    cap: { length: 0.16, scale: 1.06, color: '#1d1d22' },
    clip: { length: 0.5, color: '#c9ccd4' },
    eraser: false,
    mass: 1,
    friction: 0.55,
    restitution: 0.35,
    linearDamping: 0.6,
    angularDamping: 1.6,
    metal: false,
    stats: { weight: 3, speed: 3, grip: 3 },
  },
  pencil: {
    id: 'pencil',
    name: 'Pencil',
    blurb: 'Light and fast. Flies far — and off the desk.',
    length: 2.2,
    radius: 0.085,
    sides: 6,
    tipLength: 0.4,
    tip: 'pencil',
    cap: null,
    clip: null,
    eraser: true,
    mass: 0.65,
    friction: 0.45,
    restitution: 0.3,
    linearDamping: 0.55,
    angularDamping: 1.4,
    metal: false,
    stats: { weight: 1, speed: 5, grip: 2 },
  },
  marker: {
    id: 'marker',
    name: 'Marker',
    blurb: 'Fat and heavy. Hard to knock off, slow to move.',
    length: 1.8,
    radius: 0.14,
    sides: 16,
    tipLength: 0.25,
    tip: 'marker',
    cap: { length: 0.55, scale: 1.08, color: 'shade' },
    clip: { length: 0.42, color: 'shade' },
    eraser: false,
    mass: 1.7,
    friction: 0.75,
    restitution: 0.2,
    linearDamping: 0.75,
    angularDamping: 2.2,
    metal: false,
    stats: { weight: 5, speed: 1, grip: 5 },
  },
  fountain: {
    id: 'fountain',
    name: 'Fountain',
    blurb: 'Heavy metal body. Bouncy, hits hard.',
    length: 2.05,
    radius: 0.1,
    sides: 12,
    tipLength: 0.32,
    tip: 'nib',
    cap: { length: 0.5, scale: 1.07, color: 'shade' },
    clip: { length: 0.45, color: '#d9b24a' },
    eraser: false,
    mass: 1.35,
    friction: 0.5,
    restitution: 0.45,
    linearDamping: 0.6,
    angularDamping: 1.8,
    metal: true,
    stats: { weight: 4, speed: 2, grip: 3 },
  },
  gel: {
    id: 'gel',
    name: 'Gel Pen',
    blurb: 'Light with a rubber grip. Quick and sticky.',
    length: 1.95,
    radius: 0.095,
    sides: 12,
    tipLength: 0.33,
    tip: 'ballpoint',
    cap: { length: 0.35, scale: 1.06, color: 'shade' },
    clip: { length: 0.4, color: '#e8e8ee' },
    eraser: false,
    mass: 0.85,
    friction: 0.68,
    restitution: 0.3,
    linearDamping: 0.65,
    angularDamping: 1.7,
    metal: false,
    stats: { weight: 2, speed: 4, grip: 4 },
  },
}

export const PEN_ORDER: PenType[] = ['ballpoint', 'pencil', 'marker', 'fountain', 'gel']

export const PEN_COLORS = ['#2f7cf6', '#ef4444', '#22c55e', '#f5b833', '#a855f7', '#ec4899', '#14b8a6', '#f97316']

export interface PenChoice {
  type: PenType
  color: string
}

export const isPenType = (t: unknown): t is PenType => typeof t === 'string' && t in PEN_SPECS

/** Darker version of a colour, for caps and clips. */
export function shade(hex: string, amount = 0.35) {
  const n = parseInt(hex.slice(1), 16)
  const f = (c: number) => Math.round(c * (1 - amount))
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`
}

const CHOICE_KEY = 'penfight.pen'

export function loadChoice(fallbackColor = PEN_COLORS[0]): PenChoice {
  try {
    const c = JSON.parse(localStorage.getItem(CHOICE_KEY) ?? '')
    if (isPenType(c.type) && PEN_COLORS.includes(c.color)) return c
  } catch {
    /* no saved choice */
  }
  return { type: 'ballpoint', color: fallbackColor }
}

export function saveChoice(c: PenChoice) {
  localStorage.setItem(CHOICE_KEY, JSON.stringify(c))
}
