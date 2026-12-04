import { useEffect, useState } from 'react'
import { MAX_PLAYERS, MIN_PLAYERS, ROUNDS_TO_WIN } from '../game/constants'
import { useGame } from '../game/store'
import { onlineAvailable, usingEmulator } from '../net/firebase'
import { enterRoom, hasSavedName, hostRoom, isOpen, MIN_NAME, setName, startLobby, useLobby } from '../net/lobby'
import { useOnline } from '../net/online'

export function PlayerCount({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <span className="count-pick">
      {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => i + MIN_PLAYERS).map((n) => (
        <button key={n} type="button" className={`count ${value === n ? 'picked' : ''}`} onClick={() => onChange(n)}>
          {n}
        </button>
      ))}
    </span>
  )
}

/** Main screen: local play, host a room, or join one from the list. */
export function Home() {
  const mode = useGame((s) => s.mode)
  const { name, connected, rooms, error } = useLobby()
  const roomError = useOnline((s) => s.error)
  const busy = useOnline((s) => s.busy)
  const [joined, setJoined] = useState(hasSavedName)
  const [draft, setDraft] = useState(name)
  const [hosting, setHosting] = useState(false)
  const [size, setSize] = useState(4)
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState(false)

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
          Flick your pen, knock the others off the desk. Last pen standing takes the round — first to {ROUNDS_TO_WIN}{' '}
          wins. 2–{MAX_PLAYERS} players.
        </p>

        <label className="name-field">
          Your name
          <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="your name" />
        </label>

        <div className="row mode-row">
          <button onClick={() => useGame.getState().toLocalSetup()}>Local play</button>
          <button disabled={!canOnline} onClick={() => setHosting(true)}>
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
                      {r.count}/{r.max} players · {r.status === 'playing' ? 'in a game' : r.count >= r.max ? 'full' : 'waiting'}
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

      {hosting && (
        <div className="overlay modal">
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault()
              setHosting(false)
              hostRoom(size)
            }}
          >
            <h2>Host a room</h2>
            <p className="muted">How many players?</p>
            <PlayerCount value={size} onChange={setSize} />
            <p className="muted small">The game starts when everyone's ready (you can start early with 2+).</p>
            <div className="row">
              <button type="submit" disabled={busy}>
                Create room
              </button>
              <button type="button" className="ghost" onClick={() => setHosting(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
