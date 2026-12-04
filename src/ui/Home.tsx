import { useEffect, useState } from 'react'
import { MAX_PLAYERS } from '../game/constants'
import { loadChoice } from '../game/pens'
import { useGame } from '../game/store'
import { onlineAvailable, usingEmulator } from '../net/firebase'
import { enterRoom, hasSavedName, hostRoom, isOpen, MIN_NAME, setName, startLobby, useLobby } from '../net/lobby'
import { useOnline } from '../net/online'
import { SettingsDialog } from './Settings'

/** Main screen: local play, host a room, or join one from the list. */
export function Home() {
  const mode = useGame((s) => s.mode)
  const { name, connected, rooms, error } = useLobby()
  const roomError = useOnline((s) => s.error)
  const busy = useOnline((s) => s.busy)
  const [joined, setJoined] = useState(hasSavedName)
  const [draft, setDraft] = useState(name)
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState(false)
  const [dialog, setDialog] = useState<'settings' | null>(null)
  const myPen = loadChoice()

  useEffect(() => {
    if (onlineAvailable && joined) startLobby()
  }, [joined])

  if (mode !== 'menu') return null

  // Nobody shows up in class until they've written their own name.
  if (!joined) {
    const ok = draft.trim().length >= MIN_NAME
    return (
      <div className="overlay">
        <form
          className="card home name-gate"
          onSubmit={(e) => {
            e.preventDefault()
            if (!ok) return
            setName(draft.trim())
            setJoined(true)
          }}
        >
          <h1>
            Pen <span>Fight</span>
          </h1>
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
      </div>
    )
  }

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

      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}

    </div>
  )
}
