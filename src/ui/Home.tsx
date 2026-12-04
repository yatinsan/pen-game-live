import { useEffect, useState } from 'react'
import { MAX_PLAYERS } from '../game/constants'
import { loadChoice } from '../game/pens'
import { useGame } from '../game/store'
import { onlineAvailable, usingEmulator } from '../net/firebase'
import { enterRoom, hostRoom, isOpen, startLobby, useLobby } from '../net/lobby'
import { toLauncher } from '../arcade'
import { MIN_NAME, setName, useProfile } from '../profile'
import { useOnline } from '../net/online'
import { PEN_HOWTO, SettingsDialog } from './Settings'

/** Main screen: local play, host a room, or join one from the list. */
export function Home() {
  const mode = useGame((s) => s.mode)
  const { connected, rooms, error } = useLobby()
  const name = useProfile((p) => p.name)
  const roomError = useOnline((s) => s.error)
  const busy = useOnline((s) => s.busy)
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState(false)
  const [dialog, setDialog] = useState<'settings' | null>(null)
  const myPen = loadChoice()

  useEffect(() => {
    if (onlineAvailable) startLobby()
  }, [])

  if (mode !== 'menu') return null

  const nameOk = name.trim().length >= MIN_NAME
  const canOnline = onlineAvailable && nameOk && !busy
  const open = rooms.filter(isOpen).length
  const shareLink = location.origin + location.pathname

  return (
    <div className="overlay">
      <div className="card home">
        <h1>
          Pen <span>Fight</span>
        </h1>
        <p className="muted">
          Flick your pen, knock the others off the desk. Last pen standing takes the round. 2–{MAX_PLAYERS} players.
        </p>

        <label className="name-field">
          Your name
          <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="your name" />
        </label>

        <div className="row mode-row tools-row">
          <button className="ghost small-btn" onClick={toLauncher}>
            ← Games
          </button>
          <button className="ghost small-btn" onClick={() => useGame.getState().toMyPen()}>
            <span className="swatch mini" style={{ background: myPen.color }} /> My pen
          </button>
          <button className="ghost small-btn" onClick={() => setDialog('settings')}>
            ⚙ Settings
          </button>
        </div>

        <div className="row mode-row">
          <button onClick={() => useGame.getState().toLocalSetup()}>Local play</button>
          <button disabled={!canOnline} onClick={() => hostRoom(MAX_PLAYERS)}>
            Host a room
          </button>
        </div>

        {!onlineAvailable ? (
          <p className="muted small">Online play is not configured for this build — local play still works.</p>
        ) : (
          <>
            <form
              className="join-code"
              onSubmit={(e) => {
                e.preventDefault()
                if (code.trim()) enterRoom(code)
              }}
            >
              <input
                value={code}
                maxLength={5}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="room code"
                autoCapitalize="characters"
              />
              <button className="small-btn" disabled={!canOnline || code.trim().length < 5}>
                Join
              </button>
            </form>

            <div className="list-head">
              <span>
                <i className={`live ${connected ? 'on' : ''}`} /> Rooms
              </span>
              <span className="muted">{connected ? `${open} open` : 'connecting…'}</span>
            </div>

            <ul className="players online-list">
              {rooms.length === 0 && (
                <li className="empty">
                  <span className="muted">No rooms yet — host one!</span>
                  <button
                    className="ghost small-btn"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareLink)
                      setCopied(true)
                      setTimeout(() => setCopied(false), 1500)
                    }}
                  >
                    {copied ? 'Copied!' : 'Copy game link'}
                  </button>
                </li>
              )}
              {rooms.map((r) => (
                <li key={r.code}>
                  <span className={`avatar ${isOpen(r) ? 'idle' : 'playing'}`}>{r.count}</span>
                  <span className="pname">
                    <b>{r.title}</b>
                    <small className="muted">
                      {r.count} {r.count === 1 ? 'player' : 'players'} ·{' '}
                      {r.count >= r.max ? 'full' : r.status === 'playing' ? 'playing — join next round' : 'open — join in!'}
                    </small>
                  </span>
                  <button className="small-btn" disabled={!isOpen(r) || !canOnline} onClick={() => enterRoom(r.code)}>
                    Join
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {!nameOk && <p className="error small">Write your name (at least {MIN_NAME} letters) to play online.</p>}
        {(error || roomError) && <p className="error">{error || roomError}</p>}
        {usingEmulator && <p className="muted small">Using the local Firebase emulator.</p>}
      </div>

      {dialog === 'settings' && <SettingsDialog howTo={PEN_HOWTO} onClose={() => setDialog(null)} />}

    </div>
  )
}
