import { ROUNDS_TO_WIN } from '../game/constants'
import { PEN_SPECS } from '../game/pens'
import { controls, useGame, type PlayerId } from '../game/store'
import { leaveRoom, requestNextRound, requestRematch } from '../net/online'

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
      {active && <div className="pp-turn">✎ your turn</div>}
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
  else if (kind === 'cpu' && turn === 1) banner = 'CPU is aiming…'
  else if (remoteAiming) banner = `${names[turn]} is aiming…`
  else banner = 'Your turn! Drag back from your pen & let go'

  return (
    <div className="hud">
      <PlayerPanel p={0} />
      <div className="round-badge">
        <div className="round-no">Round {round}</div>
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
          <span className="power-label">power</span>
          <div className="ruler">
            <div className="highlight" style={{ width: `${Math.round(aim.power * 100)}%` }} />
            <div className="ticks" />
            <span className="ruler-num">{Math.round(aim.power * 30)} cm</span>
          </div>
        </div>
      )}

      {(mode === 'roundOver' || mode === 'matchOver') && roundWinner !== null && (
        <div className="overlay">
          <div className="card result">
            <div className="ko">{mode === 'matchOver' ? 'GAME!' : 'K.O.!'}</div>
            {mode === 'matchOver' && <div className="grade">A+</div>}
            <h2 style={{ color: pens[roundWinner].color }}>
              {mode === 'matchOver' ? `${names[roundWinner]} wins!` : `${names[roundWinner]} takes round ${round}`}
            </h2>
            <p>{message}</p>
            <p className="big">
              {scores[0]} - {scores[1]}
            </p>
            {mode === 'roundOver' ? (
              <button onClick={next}>Next round</button>
            ) : (
              <div className="row">
                <button onClick={rematch}>Rematch</button>
                <button className="ghost" onClick={quit}>
                  {online ? 'Back to class' : 'Menu'}
                </button>
              </div>
            )}
            {online && <p className="muted small">Either player can continue.</p>}
          </div>
        </div>
      )}

      {mode === 'playing' && (
        <button className="menu-btn ghost" onClick={quit}>
          {online ? 'Quit' : 'Menu'}
        </button>
      )}
    </div>
  )
}
