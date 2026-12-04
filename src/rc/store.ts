/**
 * RC Sumo match state: seats, who's still on the desk, scores and the round flow.
 *
 * The round flow (timers, knock-outs, scoring) runs on one screen only: the local
 * game, or the host of an online room. Online guests just mirror this state.
 * Sounds for state changes live in RcSounds so they play on every screen.
 */
import { create } from 'zustand'
import type { CarChoice } from './cars'

export type RcMode = 'setup' | 'countdown' | 'playing' | 'roundOver' | 'matchOver'

export interface RcSeat {
  name: string
  cpu: boolean
  car: CarChoice
  /** online: the player driving this car */
  uid?: string
  /** online: left the room; their car sits out the rest of the match */
  gone?: boolean
}

export interface Feed {
  id: number
  text: string
  color: string
}

export interface RcState {
  mode: RcMode
  seats: RcSeat[]
  winsNeeded: number
  round: number
  /** bumps on every new match so cars remount even when the round number repeats */
  matchId: number
  alive: boolean[]
  scores: number[]
  countdown: number
  roundWinner: number | null
  feed: Feed[]
}

export const COUNTDOWN = 3
/** A round with no winner after this long goes to sudden death (the desk tilts the cars outward). */
export const SUDDEN_DEATH_AFTER = 40

export const useRc = create<RcState>(() => ({
  mode: 'setup',
  seats: [],
  winsNeeded: 3,
  round: 1,
  matchId: 0,
  alive: [],
  scores: [],
  countdown: 0,
  roundWinner: null,
  feed: [],
}))

/** Online host: called before each round so new players can take a seat. */
export const roundHooks: { beforeRound?: () => void } = {}

let timers: ReturnType<typeof setTimeout>[] = []
const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms))
function clearTimers() {
  timers.forEach(clearTimeout)
  timers = []
}

let feedId = 0
function pushFeed(text: string, color: string) {
  const id = ++feedId + Math.floor(Math.random() * 1e6) * 100
  useRc.setState((s) => ({ feed: [...s.feed, { id, text, color }].slice(-4) }))
  later(2600, () => useRc.setState((s) => ({ feed: s.feed.filter((f) => f.id !== id) })))
}

/** performance.now() at the current round's "GO!" (for sudden death). */
export const roundClock = { start: 0 }
useRc.subscribe((s, prev) => {
  if (s.mode === 'playing' && prev.mode !== 'playing') roundClock.start = performance.now()
})

/** Show these cars on the desk (setup screen / online room). */
export function showSeats(seats: RcSeat[]) {
  clearTimers()
  useRc.setState({ seats, alive: seats.map(() => true), mode: 'setup', feed: [] })
}

export function startMatch(seats: RcSeat[], winsNeeded: number) {
  clearTimers()
  useRc.setState((s) => ({
    seats,
    winsNeeded,
    round: 1,
    matchId: s.matchId + 1,
    scores: seats.map(() => 0),
    roundWinner: null,
    feed: [],
  }))
  startRound()
}

function startRound() {
  roundHooks.beforeRound?.()
  const { seats } = useRc.getState()
  useRc.setState({ mode: 'countdown', countdown: COUNTDOWN, alive: seats.map((s) => !s.gone), roundWinner: null })
  for (let i = 1; i <= COUNTDOWN; i++) {
    later(i * 1000, () => {
      const left = COUNTDOWN - i
      useRc.setState({ countdown: left })
      if (left === 0) {
        useRc.setState({ mode: 'playing' })
        // Everyone else left: nothing to fight over.
        if (useRc.getState().alive.filter(Boolean).length <= 1) later(600, endRound)
      }
    })
  }
}

/** A car went over the edge. `by` is whoever hit it last (if recently). */
export function knockOut(car: number, by: number | null) {
  const s = useRc.getState()
  if (!s.alive[car] || (s.mode !== 'playing' && s.mode !== 'roundOver')) return
  const alive = s.alive.map((a, i) => (i === car ? false : a))
  useRc.setState({ alive })
  const victim = s.seats[car]
  if (by !== null && by !== car && s.seats[by]) pushFeed(`${s.seats[by].name} rammed ${victim.name} off!`, s.seats[by].car.color)
  else pushFeed(`${victim.name} drove off the desk!`, victim.car.color)
  settleSoon(alive)
}

/** Online: a player left the room. Their car sits out from now on. */
export function seatLeft(car: number) {
  const s = useRc.getState()
  const seat = s.seats[car]
  if (!seat || seat.gone) return
  const alive = s.alive.map((a, i) => (i === car ? false : a))
  useRc.setState({ seats: s.seats.map((x, i) => (i === car ? { ...x, gone: true } : x)), alive })
  pushFeed(`${seat.name} left the game`, seat.car.color)
  if (s.mode === 'playing') settleSoon(alive)
}

/** Give anyone else who's teetering a moment to fall too, then settle the round. */
function settleSoon(alive: boolean[]) {
  if (useRc.getState().mode === 'playing' && alive.filter(Boolean).length <= 1) later(1100, endRound)
}

function endRound() {
  const s = useRc.getState()
  if (s.mode !== 'playing') return
  const left = s.alive.flatMap((a, i) => (a ? [i] : []))
  const winner = left.length === 1 ? left[0] : null
  const scores = s.scores.map((v, i) => (i === winner ? v + 1 : v))
  const over = winner !== null && scores[winner] >= s.winsNeeded
  useRc.setState({ scores, roundWinner: winner, mode: over ? 'matchOver' : 'roundOver' })
  if (!over)
    later(2800, () => {
      useRc.setState((st) => ({ round: st.round + 1 }))
      startRound()
    })
}

export function rematch() {
  const s = useRc.getState()
  startMatch(
    s.seats.filter((x) => !x.gone),
    s.winsNeeded,
  )
}

export function toSetup() {
  clearTimers()
  useRc.setState((s) => ({ mode: 'setup', alive: s.seats.map(() => true), feed: [], matchId: s.matchId + 1 }))
}

export function quitRc() {
  clearTimers()
  useRc.setState({ mode: 'setup', feed: [] })
}
