import { useEffect, useState } from 'react'
import { PEN_SPECS } from '../game/pens'
import { PenChangeDialog } from './PenChange'
import { PEN_HOWTO, SettingsDialog } from './Settings'
import { controls, useGame, type PlayerId } from '../game/store'
import { useSettings } from '../game/settings'
import { leaveRoom, requestBackToRoom, requestNextRound, requestRematch, useOnline } from '../net/online'

function PlayerPanel({ p, side }: { p: PlayerId; side: 'left' | 'right' | 'strip' }) {
  const { names, pens, scores, turn, mode, kind, mySlot, cpu, alive, out, roundsToWin } = useGame()
  const active = turn === p && mode === 'playing'
  const color = pens[p].color
  const gone = out[p] || (mode === 'playing' && !alive[p])
  const tag = kind === 'online' ? (p === mySlot ? ' (YOU)' : '') : cpu[p] ? ' (CPU)' : ''
  return (
    <div className={`pp ${side} ${active ? 'active' : ''} ${gone ? 'gone' : ''}`} style={{ ['--pc' as string]: color }}>
      <div className="pp-top">
        <span className="pp-name">
          {names[p]}
          {tag}
        </span>
      </div>
      <div className="pp-pen">{out[p] ? 'left the game' : gone ? 'off the desk!' : PEN_SPECS[pens[p].type].name}</div>
      <div className="pp-wins">
        {Array.from({ length: roundsToWin }, (_, i) => (
          <i key={i} className={i < scores[p] ? 'won' : ''} />
        ))}
      </div>
      {active && side !== 'strip' && <div className="pp-turn">✎ turn</div>}
    </div>
  )
}

export function Hud() {
  const g = useGame()
  const host = useOnline((o) => !!o.uid && o.uid === o.hostId)
  const koPopups = useSettings((s) => s.koPopups)
  const [dialog, setDialog] = useState<'pen' | 'settings' | null>(null)
  // The pen dialog only belongs between rounds: close it when play resumes.
  const playing = g.mode === 'playing'
  useEffect(() => {
    if (playing) setDialog((d) => (d === 'pen' ? null : d))
  }, [playing])
  const { mode, kind, names, turn, phase, scores, round, aim, dragging, message, roundWinner, notice, pens, cpu, out, lastKO, roundsToWin } = g
  if (mode === 'menu' || mode === 'lobby' || mode === 'localSetup' || mode === 'myPen') return null

  const online = kind === 'online'
  const myControl = controls(g, turn)
  const remoteAiming = !myControl
  const seats = pens.map((_, i) => i).filter((i) => !out[i])
  const humans = cpu.filter((c, i) => !c && !out[i]).length

  const quit = () => {
    if (online) leaveRoom()
    g.toMenu()
  }
  const next = () => (online ? requestNextRound() : g.nextRound())
  const rematch = () => (online ? requestRematch() : g.startMatch({ kind, names, pens, cpu, roundsToWin }))
  const canChangePen = online ? !out[g.mySlot] : cpu.some((c, i) => !c && !out[i])

  let banner: string
  if (phase === 'sim') banner = '...'
  else if (!online && cpu[turn]) banner = `${names[turn]} (CPU) is aiming…`
  else if (remoteAiming) banner = `${names[turn]} is aiming…`
  else if (!online && humans > 1) banner = `${names[turn]}'s turn! Drag back from your pen & let go`
  else banner = 'Your turn! Drag back from your pen & let go'

  const standings = [...seats].sort((a, b) => scores[b] - scores[a])

  return (
    <div className="hud">
      {pens.length === 2 ? (
        <>
          <PlayerPanel p={0} side="left" />
          <div className="round-badge">
            <div className="round-no">Round {round}</div>
            <div className="vs">VS</div>
          </div>
          <PlayerPanel p={1} side="right" />
        </>
      ) : (
        <>
          <div className="pp-strip">
            {pens.map((_, p) => (
              <PlayerPanel key={p} p={p} side="strip" />
            ))}
          </div>
          <div className="round-badge strip-badge">
            <div className="round-no">Round {round}</div>
          </div>
        </>
      )}

      {notice && <div className="notice">{notice}</div>}
      {koPopups && lastKO && mode === 'playing' && phase === 'aim' && <div className="ko-toast">{lastKO}</div>}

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
            {pens.length === 2 ? (
              <p className="big">
                {scores[0]} - {scores[1]}
              </p>
            ) : (
              <ol className="standings">
                {standings.map((p) => (
                  <li key={p} style={{ color: pens[p].color }}>
                    <span>{names[p]}</span>
                    <span className="stars">
                      {Array.from({ length: roundsToWin }, (_, i) => (i < scores[p] ? '★' : '☆')).join('')}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {mode === 'roundOver' ? (
              <div className="row">
                <button onClick={next}>Next round</button>
                {canChangePen && (
                  <button className="ghost" onClick={() => setDialog('pen')}>
                    Change pen
                  </button>
                )}
              </div>
            ) : (
              <div className="row">
                <button onClick={rematch}>Rematch</button>
                {canChangePen && (
                  <button className="ghost" onClick={() => setDialog('pen')}>
                    Change pen
                  </button>
                )}
                {online && host && (
                  <button className="ghost" onClick={requestBackToRoom}>
                    Back to room
                  </button>
                )}
                <button className="ghost" onClick={quit}>
                  {online ? 'Leave room' : 'Menu'}
                </button>
              </div>
            )}
            {online && <p className="muted small">Anyone in the room can continue.</p>}
          </div>
        </div>
      )}

      {mode === 'playing' && (
        <div className="menu-btn">
          <button className="ghost small-btn" title="Settings" onClick={() => setDialog('settings')}>
            ⚙
          </button>
          <button className="ghost small-btn" onClick={quit}>
            {online ? 'Quit' : 'Menu'}
          </button>
        </div>
      )}

      {dialog === 'pen' && <PenChangeDialog onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <SettingsDialog howTo={PEN_HOWTO} onClose={() => setDialog(null)} />}
    </div>
  )
}
