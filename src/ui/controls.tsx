import type { ReactNode } from 'react'
import { MAX_PLAYERS, MIN_PLAYERS } from '../game/constants'

export function NumberPick({ from, to, value, onChange, disabled }: { from: number; to: number; value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <span className="count-pick">
      {Array.from({ length: to - from + 1 }, (_, i) => i + from).map((n) => (
        <button
          key={n}
          type="button"
          className={`count ${value === n ? 'picked' : ''}`}
          disabled={disabled && value !== n}
          onClick={() => !disabled && onChange(n)}
        >
          {n}
        </button>
      ))}
    </span>
  )
}

export function PlayerCount(props: { value: number; onChange: (n: number) => void }) {
  return <NumberPick from={MIN_PLAYERS} to={MAX_PLAYERS} {...props} />
}

export const MIN_WINS = 1
export const MAX_WINS = 5

/** How many round wins take the match. */
export function WinsPicker(props: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return <NumberPick from={MIN_WINS} to={MAX_WINS} {...props} />
}

/** A notebook-page dialog over the game. */
export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="overlay modal" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card dialog">
        <h2>{title}</h2>
        {children}
        <button className="wide" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  )
}
