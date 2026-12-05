import { useState } from 'react'
import { GAMES, openGame, type GameId } from '../arcade'
import { MIN_NAME, setName, useProfile } from '../profile'
import { SettingsDialog } from './Settings'

/** A doodle of each game for its card. */
function Art({ id }: { id: GameId }) {
  if (id === 'pen')
    return (
      <svg viewBox="0 0 200 90" className="game-art" aria-hidden>
        <g transform="rotate(-12 100 45)">
          <rect x="30" y="36" width="110" height="16" rx="5" fill="#2f7cf6" stroke="#233a78" strokeWidth="2.5" />
          <rect x="128" y="35" width="26" height="18" rx="4" fill="#233a78" />
          <path d="M30 36 L10 44 L30 52 Z" fill="#e9d7b0" stroke="#4a4a4f" strokeWidth="2" />
          <rect x="132" y="30" width="34" height="5" rx="2" fill="#c9ced6" stroke="#4a4a4f" strokeWidth="1.5" />
        </g>
        <g transform="rotate(16 150 60)">
          <rect x="120" y="58" width="70" height="12" rx="4" fill="#ef4444" stroke="#7a1f1f" strokeWidth="2" />
          <path d="M190 58 L204 64 L190 70 Z" fill="#e9d7b0" stroke="#4a4a4f" strokeWidth="2" />
        </g>
        <path d="M60 78 q10 -8 20 0 t20 0" fill="none" stroke="#d3283b" strokeWidth="2.5" strokeLinecap="round" />
        <text x="104" y="24" fontSize="18" fill="#d3283b" fontFamily="var(--marker)">
          flick!
        </text>
      </svg>
    )
  if (id === 'dash')
    return (
      <svg viewBox="0 0 200 90" className="game-art" aria-hidden>
        {/* a car flying off a ramp between two desks, a flag at the far side */}
        <rect x="4" y="60" width="66" height="10" fill="#c08347" stroke="#8a5428" strokeWidth="2" />
        <path d="M44 60 L70 48 L70 60 Z" fill="#c0392b" stroke="#7a1f1f" strokeWidth="2" />
        <rect x="128" y="52" width="68" height="10" fill="#c08347" stroke="#8a5428" strokeWidth="2" />
        <g transform="rotate(-14 100 32)">
          <rect x="80" y="26" width="44" height="13" rx="4" fill="#2f7cf6" stroke="#233a78" strokeWidth="2.5" />
          <circle cx="90" cy="41" r="6" fill="#333" />
          <circle cx="115" cy="41" r="6" fill="#333" />
        </g>
        <path d="M72 46 q12 -22 30 -22" fill="none" stroke="#d3283b" strokeWidth="2" strokeDasharray="4 4" />
        <line x1="180" y1="52" x2="180" y2="20" stroke="#4a4a4f" strokeWidth="2.5" />
        {[0, 1, 2].flatMap((i) => [0, 1].map((j) => <rect key={`${i}${j}`} x={180 + i * 6} y={20 + j * 6} width="6" height="6" fill={(i + j) % 2 ? '#fff' : '#1b1b1f'} />))}
      </svg>
    )
  return (
    <svg viewBox="0 0 200 90" className="game-art" aria-hidden>
      {/* two RC cars about to collide */}
      <g transform="translate(18 34)">
        <rect x="0" y="14" width="70" height="20" rx="6" fill="#22c55e" stroke="#14532d" strokeWidth="2.5" />
        <path d="M16 14 L24 2 H50 L58 14 Z" fill="#bbf7d0" stroke="#14532d" strokeWidth="2.5" />
        <circle cx="16" cy="36" r="9" fill="#333" />
        <circle cx="56" cy="36" r="9" fill="#333" />
        <line x1="8" y1="14" x2="2" y2="-6" stroke="#4a4a4f" strokeWidth="2" />
      </g>
      <g transform="translate(116 34)">
        <rect x="0" y="12" width="66" height="22" rx="6" fill="#f59e0b" stroke="#7c4a03" strokeWidth="2.5" />
        <path d="M8 12 L14 0 H40 L48 12 Z" fill="#fde68a" stroke="#7c4a03" strokeWidth="2.5" />
        <circle cx="14" cy="36" r="10" fill="#333" />
        <circle cx="52" cy="36" r="10" fill="#333" />
      </g>
      <path d="M96 30 l6 -14 l4 12 l8 -10 l-2 14" fill="none" stroke="#d3283b" strokeWidth="3" strokeLinejoin="round" />
      <path d="M2 82 H198" stroke="#9a6232" strokeWidth="3" strokeDasharray="10 6" />
    </svg>
  )
}

/** First screen: write your name, then pick a game. */
export function Launcher() {
  const name = useProfile((p) => p.name)
  const [draft, setDraft] = useState(name)
  const [editing, setEditing] = useState(name.trim().length < MIN_NAME)
  const [settings, setSettings] = useState(false)
  const ok = draft.trim().length >= MIN_NAME

  return (
    <div className="launcher">
      <div className="chalkboard">
        <h1>Classroom Games</h1>
        <p>pick a game · play on the desk</p>
      </div>

      {editing ? (
        <form
          className="card home name-gate"
          onSubmit={(e) => {
            e.preventDefault()
            if (!ok) return
            setName(draft.trim())
            setEditing(false)
          }}
        >
          <p className="muted">Before you come in, write your name on the paper.</p>
          <label className="name-field big-name">
            Name:
            <input
              autoFocus
              value={draft}
              maxLength={16}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="your name"
              autoComplete="nickname"
            />
          </label>
          <button type="submit" className="wide" disabled={!ok}>
            Enter class ✎
          </button>
          <p className="muted small">{ok ? 'Other players will see this name.' : `At least ${MIN_NAME} letters.`}</p>
        </form>
      ) : (
        <>
          <div className="hello">
            Hi <b>{name}</b>!
            <button className="ghost small-btn" onClick={() => setEditing(true)}>
              ✎ name
            </button>
            <button className="ghost small-btn" onClick={() => setSettings(true)}>
              ⚙ Settings
            </button>
          </div>
          <div className="game-grid">
            {GAMES.map((g) => (
              <button key={g.id} className="game-card" onClick={() => openGame(g.id)}>
                <Art id={g.id} />
                <h2>
                  {g.title[0]} <span>{g.title[1]}</span>
                </h2>
                <p>{g.blurb}</p>
                <small>
                  {g.players} · {g.modes}
                </small>
                <span className="play-tag">Play ▸</span>
              </button>
            ))}
          </div>
        </>
      )}

      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
    </div>
  )
}
