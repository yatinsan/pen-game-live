/**
 * Which classroom game is open. Each game is its own lazily loaded chunk, so the
 * launcher stays small and only the game you pick is downloaded.
 */
import { create } from 'zustand'

export type GameId = 'pen' | 'rc'

export interface GameInfo {
  id: GameId
  title: [string, string]
  blurb: string
  players: string
  modes: string
}

export const GAMES: GameInfo[] = [
  {
    id: 'pen',
    title: ['Pen', 'Fight'],
    blurb: 'Flick your pen and knock the others off the desk. Last pen standing wins.',
    players: '2–6 players',
    modes: 'Online · Local · CPU',
  },
  {
    id: 'rc',
    title: ['RC', 'Sumo'],
    blurb: 'Drive tiny RC cars on the desk, ram the others over the edge. Last car on the desk wins.',
    players: '2–6 players',
    modes: 'Local · CPU',
  },
]

const fromHash = (): GameId | null => {
  const h = location.hash.replace('#', '')
  return GAMES.some((g) => g.id === h) ? (h as GameId) : null
}

export const useArcade = create<{ game: GameId | null }>(() => ({ game: fromHash() }))

export function openGame(game: GameId) {
  history.replaceState(null, '', `#${game}`)
  useArcade.setState({ game })
}

export function toLauncher() {
  history.replaceState(null, '', location.pathname + location.search)
  useArcade.setState({ game: null })
}
