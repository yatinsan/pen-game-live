import { ROUNDS_TO_WIN } from '../game/constants'
import { PEN_SPECS } from '../game/pens'
import { controls, useGame, type PlayerId } from '../game/store'
import { leaveRoom, requestNextRound, requestRematch } from '../net/online'

const SEGMENTS = 16

function PlayerPanel({ p }: { p: PlayerId }) {
  const { names, pens, scores, turn, mode, kind, mySlot } = useGame()
  const active = turn === p && mode === 'playing'
  const color = pens[p].color
  return (
    <div className={`pp ${p === 0 ? 'left' : 'right'} ${active ? 'active' : ''}`} style={{ ['--pc' as string]: color }}>
      <div className="pp-top">
        <span className="pp-name">
          {names[p]}
          {kind === 'online' && p === mySlot ? ' (YOU)' : ''}
        </span>
      </div>
      <div className="pp-pen">{PEN_SPECS[pens[p].type].name}</div>
      <div className="pp-wins">
        {Array.from({ length: ROUNDS_TO_WIN }, (_, i) => (
          <i key={i} className={i < scores[p] ? 'won' : ''} />
        ))}
      </div>
      {active && <div className="pp-turn">▶ TURN</div>}
    </div>
  )
}

export function Hud() {
  const g = useGame()
  const { mode, kind, names, mySlot, turn, phase, scores, round, aim, dragging, message, roundWinner, notice, pens } = g
  if (mode === 'menu' || mode === 'lobby') return null

  const online = kind === 'online'
  const myControl = controls(g, turn)
  const remoteAiming = !myControl

  const quit = () => {
    if (online) leaveRoom()
    g.toMenu()
  }
  const next = () => (online ? requestNextRound() : g.nextRound())
  const rematch = () => (online ? requestRematch() : g.startMatch({ kind, names, mySlot }))

  let banner: string
  if (phase === 'sim') banner = '...'
  else if (kind === 'cpu' && turn === 1) banner = 'CPU IS AIMING'
  else if (remoteAiming) banner = `${names[turn]} IS AIMING`
  else banner = 'YOUR TURN! DRAG BACK & RELEASE'

  const lit = aim ? Math.round(aim.power * SEGMENTS) : 0

  return (
    <div className="hud">
      <PlayerPanel p={0} />
      <div className="round-badge">
        <div className="round-no">ROUND {round}</div>
        <div className="vs">VS</div>
      </div>
      <PlayerPanel p={1} />

      {notice && <div className="notice">{notice}</div>}

      {mode === 'playing' && (
        <div className="banner" style={{ color: pens[turn].color }}>
          {banner}
        </div>
      )}

      {aim && (dragging || remoteAiming) && (
        <div className="power">
          <span className="power-label">POWER</span>
          <span className="segs">
            {Array.from({ length: SEGMENTS }, (_, i) => (
              <i key={i} className={i < lit ? `on s${Math.floor((i / SEGMENTS) * 3)}` : ''} />
            ))}
          </span>
        </div>
      )}

      {(mode === 'roundOver' || mode === 'matchOver') && roundWinner !== null && (
        <div className="overlay">
          <div className="card result">
            <div className="pixel ko">{mode === 'matchOver' ? 'GAME!' : 'K.O.!'}</div>
            <h2 className="pixel" style={{ color: pens[roundWinner].color }}>
              {mode === 'matchOver' ? `${names[roundWinner]} WINS!` : `${names[roundWinner]} TAKES ROUND ${round}`}
            </h2>
            <p>{message}</p>
            <p className="big pixel">
              {scores[0]} - {scores[1]}
            </p>
            {mode === 'roundOver' ? (
              <button onClick={next}>NEXT ROUND</button>
            ) : (
              <div className="row">
                <button onClick={rematch}>REMATCH</button>
                <button className="ghost" onClick={quit}>
                  {online ? 'PLAYERS' : 'MENU'}
                </button>
              </div>
            )}
            {online && <p className="muted small">Either player can continue.</p>}
          </div>
        </div>
      )}

      {mode === 'playing' && (
        <button className="menu-btn ghost" onClick={quit}>
          {online ? 'QUIT' : 'MENU'}
        </button>
      )}
    </div>
  )
}
