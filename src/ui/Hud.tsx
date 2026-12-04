import { PLAYERS, ROUNDS_TO_WIN } from '../game/constants'
import { controls, useGame } from '../game/store'
import { onlineAvailable } from '../net/firebase'
import { leaveRoom, requestNextRound, requestRematch, useOnline } from '../net/online'

function Pips({ n, color }: { n: number; color: string }) {
  return (
    <span className="pips">
      {Array.from({ length: ROUNDS_TO_WIN }, (_, i) => (
        <i key={i} style={{ background: i < n ? color : 'transparent', borderColor: color }} />
      ))}
    </span>
  )
}

export function Hud() {
  const g = useGame()
  const { mode, kind, names, mySlot, turn, phase, scores, round, aim, dragging, message, roundWinner, notice } = g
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
  if (phase === 'sim') banner = '…'
  else if (kind === 'cpu' && turn === 1) banner = 'CPU is aiming…'
  else if (remoteAiming) banner = `Waiting for ${names[turn]} to shoot…`
  else banner = `${online ? 'Your' : names[turn] + "'s"} turn — drag back from your pen & release`

  return (
    <div className="hud">
      <div className="scorebar">
        {([0, 1] as const).map((p) => (
          <div key={p} className={`score ${turn === p && mode === 'playing' ? 'active' : ''}`}>
            <span className="dot" style={{ background: PLAYERS[p].color }} />
            <b>
              {names[p]}
              {online && p === mySlot ? ' (you)' : ''}
            </b>
            <Pips n={scores[p]} color={PLAYERS[p].color} />
          </div>
        ))}
      </div>
      <div className="round">Round {round}</div>

      {notice && <div className="notice">{notice}</div>}

      {mode === 'playing' && (
        <div className="banner" style={{ color: PLAYERS[turn].color }}>
          {banner}
        </div>
      )}

      {aim && (dragging || remoteAiming) && (
        <div className="power">
          <div className="power-fill" style={{ width: `${Math.round(aim.power * 100)}%` }} />
          <span>Power {Math.round(aim.power * 100)}%</span>
        </div>
      )}

      {(mode === 'roundOver' || mode === 'matchOver') && roundWinner !== null && (
        <div className="overlay">
          <div className="card">
            <h2 style={{ color: PLAYERS[roundWinner].color }}>
              {mode === 'matchOver' ? `${names[roundWinner]} wins the match!` : `${names[roundWinner]} wins round ${round}`}
            </h2>
            <p>{message}</p>
            <p className="big">
              {scores[0]} – {scores[1]}
            </p>
            {mode === 'roundOver' ? (
              <button onClick={next}>Next round</button>
            ) : (
              <div className="row">
                <button onClick={rematch}>Rematch</button>
                <button className="ghost" onClick={quit}>
                  {online ? 'Leave room' : 'Menu'}
                </button>
              </div>
            )}
            {online && <p className="muted">Either player can continue.</p>}
          </div>
        </div>
      )}

      {mode === 'playing' && (
        <button className="menu-btn ghost" onClick={quit}>
          {online ? 'Leave' : 'Menu'}
        </button>
      )}
    </div>
  )
}

export function Menu() {
  const mode = useGame((s) => s.mode)
  const { startMatch, toLobby } = useGame.getState()
  const error = useOnline((s) => s.error)
  if (mode !== 'menu') return null
  return (
    <div className="overlay">
      <div className="card menu">
        <h1>
          Pen <span>Fight</span>
        </h1>
        <p>Take turns flicking your pen. Knock the other pen off the desk — but don't fall off yourself!</p>
        <p className="muted">
          Drag back from your pen like a slingshot. Grab near an end to spin it. First to {ROUNDS_TO_WIN} rounds wins.
          Drag empty space to rotate the camera.
        </p>
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button onClick={() => startMatch({ kind: 'cpu', names: ['You', 'CPU'] })}>Play vs CPU</button>
          <button onClick={() => startMatch({ kind: 'local', names: ['Blue', 'Red'] })}>2 Players (same screen)</button>
        </div>
        <button className="wide" onClick={toLobby} disabled={!onlineAvailable}>
          {onlineAvailable ? 'Play online with a friend' : 'Online play is not configured'}
        </button>
      </div>
    </div>
  )
}
