import { create } from 'zustand'
import { ROUNDS_TO_WIN } from './constants'
import { PEN_COLORS, type PenChoice } from './pens'

export type Mode = 'menu' | 'localSetup' | 'lobby' | 'playing' | 'roundOver' | 'matchOver'
export type Phase = 'aim' | 'sim'
/** Seat number, 0…5. */
export type PlayerId = number
export type Vec3 = [number, number, number]
export type MatchKind = 'local' | 'online'

export interface Aim {
  origin: Vec3
  dir: Vec3
  power: number
}

export interface MatchOptions {
  kind: MatchKind
  names: string[]
  pens: PenChoice[]
  /** Local only: seats played by the computer. */
  cpu?: boolean[]
  /** Seats with nobody in them (online: a player left). Their pens aren't on the desk. */
  out?: boolean[]
  /** Online only: which pen this browser controls. */
  mySlot?: PlayerId
}

interface GameState {
  mode: Mode
  kind: MatchKind
  names: string[]
  /** Pen type + colour for each seat (shown live during selection, too). */
  pens: PenChoice[]
  cpu: boolean[]
  /** Seats that left the match for good. */
  out: boolean[]
  /** Pens still on the desk this round. */
  alive: boolean[]
  mySlot: PlayerId
  matchId: number
  round: number
  turn: PlayerId
  phase: Phase
  scores: number[]
  roundWinner: PlayerId | null
  message: string
  /** Who fell on the last turn, for the "X knocked Y off!" toast. */
  lastKO: string
  aim: Aim | null
  dragging: boolean
  /** Online: shown when someone's connection drops. */
  notice: string

  startMatch: (opts: MatchOptions) => void
  setAim: (aim: Aim | null) => void
  setDragging: (d: boolean) => void
  beginSim: () => void
  resolveTurn: (fallen: boolean[]) => void
  /** A player left mid-match (online). Their pen is out for the rest of the match. */
  forfeit: (p: PlayerId) => void
  nextRound: () => void
  toMenu: () => void
  toLobby: () => void
  toLocalSetup: () => void
  setNotice: (n: string) => void
  setPens: (pens: PenChoice[]) => void
}

/** Can the person at this screen flick pen `p`? */
export const controls = (s: Pick<GameState, 'kind' | 'mySlot' | 'cpu'>, p: PlayerId) =>
  s.kind === 'online' ? p === s.mySlot : !s.cpu[p]

const fill = <T,>(n: number, v: T) => Array.from({ length: n }, () => v)

/** Next seat after `from` (wrapping) whose pen is still on the desk. */
function nextAlive(alive: boolean[], from: PlayerId): PlayerId {
  const n = alive.length
  for (let k = 1; k <= n; k++) {
    const p = (from + k) % n
    if (alive[p]) return p
  }
  return from
}

const firstIn = (out: boolean[]) => Math.max(0, out.findIndex((o) => !o))

export const useGame = create<GameState>((set, get) => ({
  mode: 'menu',
  kind: 'local',
  names: ['Blue', 'Red'],
  pens: [
    { type: 'ballpoint', color: PEN_COLORS[0] },
    { type: 'ballpoint', color: PEN_COLORS[1] },
  ],
  cpu: [false, false],
  out: [false, false],
  alive: [true, true],
  mySlot: 0,
  matchId: 0,
  round: 1,
  turn: 0,
  phase: 'aim',
  scores: [0, 0],
  roundWinner: null,
  message: '',
  lastKO: '',
  aim: null,
  dragging: false,
  notice: '',

  startMatch: ({ kind, names, pens, cpu, out, mySlot = 0 }) =>
    set((s) => {
      const n = pens.length
      const o = out ?? fill(n, false)
      return {
        mode: 'playing',
        kind,
        names,
        pens,
        cpu: cpu ?? fill(n, false),
        out: o,
        alive: o.map((x) => !x),
        mySlot,
        matchId: s.matchId + 1,
        round: 1,
        turn: firstIn(o),
        phase: 'aim',
        scores: fill(n, 0),
        roundWinner: null,
        message: '',
        lastKO: '',
        aim: null,
        dragging: false,
      }
    }),

  setAim: (aim) => set({ aim }),
  setDragging: (dragging) => set({ dragging }),
  beginSim: () => set({ phase: 'sim', aim: null }),

  resolveTurn: (fallen) => {
    const s = get()
    if (s.mode !== 'playing' || s.phase !== 'sim') return
    const shooter = s.turn
    const name = (p: PlayerId) => s.names[p]
    const fell = s.alive.map((a, p) => a && !!fallen[p])
    const victims = fell.map((f, p) => (f && p !== shooter ? p : -1)).filter((p) => p >= 0)
    const alive = s.alive.map((a, p) => a && !fell[p])
    const left = alive.filter(Boolean).length

    let lastKO = ''
    if (victims.length) lastKO = `${name(shooter)} knocked ${victims.map(name).join(' & ')} off!`
    if (fell[shooter]) lastKO = lastKO ? `${lastKO} …and fell off too!` : `${name(shooter)} flew off the desk!`

    if (left >= 2) {
      // Round goes on with whoever's left.
      set({ alive, lastKO, turn: nextAlive(alive, shooter), phase: 'aim' })
      return
    }

    // One pen left → it wins. None left → everyone remaining fell at once:
    // the shooter loses, so it goes to the last pen they knocked off.
    let winner: PlayerId
    if (left === 1) winner = alive.indexOf(true)
    else winner = victims.length ? victims[victims.length - 1] : shooter
    const message =
      left === 0 && fell[shooter] && victims.length
        ? `Everyone fell — ${name(shooter)} fell too, so ${name(winner)} takes it!`
        : lastKO || `${name(winner)} is the last pen standing!`
    finishRound(set, get, alive, winner, message)
  },

  forfeit: (p) => {
    const s = get()
    if (s.out[p]) return
    const out = s.out.map((o, i) => o || i === p)
    const alive = s.alive.map((a, i) => a && i !== p)
    const left = alive.filter(Boolean).length
    if (s.mode !== 'playing') {
      set({ out, alive })
      return
    }
    if (left <= 1) {
      const winner = alive.indexOf(true)
      if (winner >= 0) return finishRound(set, get, alive, winner, `${s.names[p]} left — ${s.names[winner]} wins the round.`, out)
      set({ out, alive })
      return
    }
    const turn = s.turn === p && s.phase === 'aim' ? nextAlive(alive, p) : s.turn
    set({ out, alive, turn, aim: s.turn === p ? null : s.aim })
  },

  nextRound: () => {
    const s = get()
    const alive = s.out.map((o) => !o)
    // The seat after last round's winner shoots first (with 2 players, the loser).
    const from = s.roundWinner ?? s.turn
    set({
      mode: 'playing',
      round: s.round + 1,
      alive,
      turn: nextAlive(alive, from),
      phase: 'aim',
      roundWinner: null,
      message: '',
      lastKO: '',
    })
  },

  toMenu: () => set({ mode: 'menu', aim: null, dragging: false, notice: '' }),
  toLobby: () => set({ mode: 'lobby', aim: null, dragging: false, notice: '' }),
  toLocalSetup: () => set({ mode: 'localSetup', aim: null, dragging: false, notice: '' }),
  setNotice: (notice) => set({ notice }),
  setPens: (pens) => set({ pens, out: pens.map(() => false), alive: pens.map(() => true), cpu: pens.map(() => false) }),
}))

function finishRound(
  set: (p: Partial<GameState>) => void,
  get: () => GameState,
  alive: boolean[],
  winner: PlayerId,
  message: string,
  out?: boolean[],
) {
  const s = get()
  const scores = [...s.scores]
  scores[winner]++
  set({
    ...(out ? { out } : {}),
    alive,
    scores,
    roundWinner: winner,
    message,
    lastKO: '',
    mode: scores[winner] >= ROUNDS_TO_WIN ? 'matchOver' : 'roundOver',
  })
}
