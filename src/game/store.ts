import { create } from 'zustand'
import { ROUNDS_TO_WIN } from './constants'
import type { PenChoice } from './pens'

export type Mode = 'menu' | 'lobby' | 'playing' | 'roundOver' | 'matchOver'
export type Phase = 'aim' | 'sim'
export type PlayerId = 0 | 1
export type Vec3 = [number, number, number]
export type MatchKind = 'local' | 'cpu' | 'online'

export interface Aim {
  origin: Vec3
  dir: Vec3
  power: number
}

export interface MatchOptions {
  kind: MatchKind
  names: [string, string]
  /** Online only: which pen this browser controls. */
  mySlot?: PlayerId
  pens?: [PenChoice, PenChoice]
}

interface GameState {
  mode: Mode
  kind: MatchKind
  names: [string, string]
  /** Pen type + colour for each player (shown live during selection, too). */
  pens: [PenChoice, PenChoice]
  mySlot: PlayerId
  matchId: number
  round: number
  turn: PlayerId
  phase: Phase
  scores: [number, number]
  roundWinner: PlayerId | null
  message: string
  aim: Aim | null
  dragging: boolean
  /** Online: shown when the opponent's connection drops. */
  notice: string

  startMatch: (opts: MatchOptions) => void
  setAim: (aim: Aim | null) => void
  setDragging: (d: boolean) => void
  beginSim: () => void
  resolveTurn: (fallen: [boolean, boolean]) => void
  nextRound: () => void
  toMenu: () => void
  toLobby: () => void
  setNotice: (n: string) => void
  setPens: (pens: [PenChoice, PenChoice]) => void
}

/** Can the person at this screen flick pen `p`? */
export const controls = (s: Pick<GameState, 'kind' | 'mySlot'>, p: PlayerId) =>
  s.kind === 'local' || (s.kind === 'cpu' ? p === 0 : p === s.mySlot)

export const useGame = create<GameState>((set, get) => ({
  mode: 'menu',
  kind: 'local',
  names: ['Blue', 'Red'],
  pens: [
    { type: 'ballpoint', color: '#2f7cf6' },
    { type: 'ballpoint', color: '#ef4444' },
  ],
  mySlot: 0,
  matchId: 0,
  round: 1,
  turn: 0,
  phase: 'aim',
  scores: [0, 0],
  roundWinner: null,
  message: '',
  aim: null,
  dragging: false,
  notice: '',

  startMatch: ({ kind, names, mySlot = 0, pens }) =>
    set((s) => ({
      mode: 'playing',
      kind,
      names,
      pens: pens ?? s.pens,
      mySlot,
      matchId: s.matchId + 1,
      round: 1,
      turn: 0,
      phase: 'aim',
      scores: [0, 0],
      roundWinner: null,
      message: '',
      aim: null,
      dragging: false,
    })),

  setAim: (aim) => set({ aim }),
  setDragging: (dragging) => set({ dragging }),
  beginSim: () => set({ phase: 'sim', aim: null }),

  resolveTurn: (fallen) => {
    const s = get()
    if (s.mode !== 'playing' || s.phase !== 'sim') return
    const shooter = s.turn
    const other = (1 - shooter) as PlayerId
    const name = (p: PlayerId) => s.names[p]

    let winner: PlayerId | null = null
    let message = ''
    if (fallen[shooter]) {
      winner = other
      message = fallen[other]
        ? `Both pens fell — ${name(shooter)} fell too, so ${name(other)} takes it!`
        : `${name(shooter)} flew off the desk!`
    } else if (fallen[other]) {
      winner = shooter
      message = `${name(shooter)} knocked ${name(other)} off!`
    }

    if (winner === null) {
      set({ turn: other, phase: 'aim' })
      return
    }

    const scores: [number, number] = [...s.scores]
    scores[winner]++
    set({
      scores,
      roundWinner: winner,
      message,
      mode: scores[winner] >= ROUNDS_TO_WIN ? 'matchOver' : 'roundOver',
    })
  },

  nextRound: () => {
    const s = get()
    const loser = (s.roundWinner === null ? 0 : 1 - s.roundWinner) as PlayerId
    set({
      mode: 'playing',
      round: s.round + 1,
      turn: loser, // loser of the last round shoots first
      phase: 'aim',
      roundWinner: null,
      message: '',
    })
  },

  toMenu: () => set({ mode: 'menu', aim: null, dragging: false, notice: '' }),
  toLobby: () => set({ mode: 'lobby', aim: null, dragging: false, notice: '' }),
  setNotice: (notice) => set({ notice }),
  setPens: (pens) => set({ pens }),
}))
