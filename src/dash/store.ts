/**
 * Desk Dash run state: pick a course and car, count down, drive through the gates in order,
 * finish against the clock. A fall (or Reset) puts you back at the last gate you passed.
 */
import { create } from 'zustand'
import { CAR_COLORS, CAR_ORDER, CAR_SPECS, type CarChoice, type CarType } from '../rc/cars'
import { COURSES, courseById, respawnPose, type Pose } from './course'

export type DashMode = 'menu' | 'countdown' | 'running' | 'finished'

export interface DashState {
  mode: DashMode
  courseId: string
  car: CarChoice
  countdown: number
  /** performance.now() when the clock started */
  startedAt: number
  /** seconds, once finished */
  time: number | null
  /** gates passed so far (the finish comes after all of them) */
  passed: number
  /** where the car (re)starts, and a counter that remounts it there */
  spawn: Pose
  life: number
  falls: number
  /** best time per course, seconds */
  best: Record<string, number>
  newBest: boolean
}

const CAR_KEY = 'deskdash.car'
const BEST_KEY = 'deskdash.best'

function loadCar(): CarChoice {
  for (const key of [CAR_KEY, 'rcsumo.car']) {
    try {
      const c = JSON.parse(localStorage.getItem(key) ?? '')
      if (CAR_SPECS[c.type as CarType] && CAR_COLORS.includes(c.color)) return c
    } catch {
      /* none saved */
    }
  }
  return { type: CAR_ORDER[0], color: CAR_COLORS[0] }
}

function loadBest(): Record<string, number> {
  try {
    const b = JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}')
    return b && typeof b === 'object' ? b : {}
  } catch {
    return {}
  }
}

export const useDash = create<DashState>(() => ({
  mode: 'menu',
  courseId: COURSES[0].id,
  car: loadCar(),
  countdown: 0,
  startedAt: 0,
  time: null,
  passed: 0,
  spawn: COURSES[0].start,
  life: 0,
  falls: 0,
  best: loadBest(),
  newBest: false,
}))

export function setDashCar(car: CarChoice) {
  localStorage.setItem(CAR_KEY, JSON.stringify(car))
  useDash.setState((s) => ({ car, life: s.life + 1 }))
}

export function setCourse(courseId: string) {
  useDash.setState((s) => ({ courseId, spawn: courseById(courseId).start, passed: 0, life: s.life + 1 }))
}

let timers: number[] = []
function clearTimers() {
  timers.forEach((t) => window.clearTimeout(t))
  timers = []
}

/** Back to the start line and count down 3, 2, 1, GO. */
export function startRun() {
  clearTimers()
  const c = courseById(useDash.getState().courseId)
  useDash.setState((s) => ({ mode: 'countdown', countdown: 3, passed: 0, time: null, falls: 0, newBest: false, spawn: c.start, life: s.life + 1 }))
  for (const n of [2, 1]) timers.push(window.setTimeout(() => useDash.setState({ countdown: n }), (3 - n) * 1000))
  timers.push(window.setTimeout(() => useDash.setState({ mode: 'running', countdown: 0, startedAt: performance.now() }), 3000))
}

/** Back to the last gate passed (the clock keeps running). */
export function respawn(fell: boolean) {
  const s = useDash.getState()
  if (s.mode !== 'running') return
  useDash.setState({ spawn: respawnPose(courseById(s.courseId), s.passed), life: s.life + 1, falls: s.falls + (fell ? 1 : 0) })
}

/** Through the next gate: a checkpoint, or the finish once every checkpoint is done. */
export function passGate() {
  const s = useDash.getState()
  const c = courseById(s.courseId)
  if (s.mode !== 'running') return
  if (s.passed < c.checkpoints.length) {
    useDash.setState({ passed: s.passed + 1 })
    return
  }
  const time = Math.round((performance.now() - s.startedAt) / 10) / 100
  const old = s.best[c.id]
  const newBest = old === undefined || time < old
  const best = newBest ? { ...s.best, [c.id]: time } : s.best
  localStorage.setItem(BEST_KEY, JSON.stringify(best))
  useDash.setState({ mode: 'finished', time, best, newBest })
}

export function toDashMenu() {
  clearTimers()
  const c = courseById(useDash.getState().courseId)
  useDash.setState((s) => ({ mode: 'menu', passed: 0, time: null, spawn: c.start, life: s.life + 1 }))
}

export function quitDash() {
  clearTimers()
  useDash.setState({ mode: 'menu', passed: 0, time: null })
}
