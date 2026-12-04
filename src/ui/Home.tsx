import { useEffect, useState } from 'react'
import { ROUNDS_TO_WIN } from '../game/constants'
import { useGame } from '../game/store'
import { onlineAvailable, usingEmulator } from '../net/firebase'
import {
  acceptInvite,
  cancelInvite,
  declineInvite,
  dismissDeclined,
  hasSavedName,
  invite,
  MIN_NAME,
  setName,
  startLobby,
  useLobby,
} from '../net/lobby'
import { useOnline } from '../net/online'

/** Main screen: online players + invites. Shown whenever no match is running. */
export function Home() {
  const mode = useGame((s) => s.mode)
  const { name, connected, players, incoming, outgoing, error } = useLobby()
  const roomError = useOnline((s) => s.error)
  const busy = useOnline((s) => s.busy)
  const inRoomWithOpponent = useOnline((s) => !!s.code && Object.keys(s.players).length === 2)
  const [copied, setCopied] = useState(false)
  // Nobody shows up in class until they've written their own name.
  const [joined, setJoined] = useState(hasSavedName)
  const [draft, setDraft] = useState(name)

  useEffect(() => {
    if (onlineAvailable && joined) startLobby()
  }, [joined])

  if (mode !== 'menu' && mode !== 'lobby') return null
  if (mode === 'lobby' && inRoomWithOpponent) return null // pen select is showing

  if (!onlineAvailable) {
    return (
      <div className="overlay">
        <div className="card">
          <h1>
            Pen <span>Fight</span>
          </h1>
          <p className="error">Online play is not configured for this build.</p>
        </div>
      </div>
    )
  }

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
  const shareLink = location.origin + location.pathname
  const idle = players.filter((p) => p.state === 'idle').length

  return (
    <div className="overlay">
      <div className="card home">
        <h1>
          Pen <span>Fight</span>
        </h1>
        <p className="muted">
          Flick your pen, knock theirs off the desk. First to {ROUNDS_TO_WIN} wins.
        </p>

        <label className="name-field">
          Your name
          <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="your name" />
        </label>

        {!nameOk && <p className="error small">Write your name (at least {MIN_NAME} letters) to invite someone.</p>}

        <div className="list-head">
          <span>
            <i className={`live ${connected ? 'on' : ''}`} /> In class today
          </span>
          <span className="muted">{connected ? `${idle} available` : 'connecting…'}</span>
        </div>

        <ul className="players online-list">
          {players.length === 0 && (
            <li className="empty">
              <span className="muted">No one else is here yet.</span>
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
          {players.map((p) => (
            <li key={p.uid}>
              <span className={`avatar ${p.state}`}>{p.name.slice(0, 1).toUpperCase()}</span>
              <span className="pname">
                <b>{p.name}</b>
                <small className="muted">{p.state === 'idle' ? 'Available' : 'In a game'}</small>
              </span>
              <button
                className="small-btn"
                disabled={p.state !== 'idle' || !!outgoing || busy || !nameOk}
                onClick={() => invite(p)}
              >
                Pass a note
              </button>
            </li>
          ))}
        </ul>

        {(error || roomError) && <p className="error">{error || roomError}</p>}
        {usingEmulator && <p className="muted small">Using the local Firebase emulator.</p>}
      </div>

      {/* Waiting for the person we invited */}
      {outgoing && (
        <div className="overlay modal">
          <div className="card">
            {outgoing.declined ? (
              <>
                <h2>{outgoing.toName} said not now</h2>
                <p className="muted">Try inviting someone else.</p>
                <button className="wide" onClick={dismissDeclined}>
                  OK
                </button>
              </>
            ) : (
              <>
                <div className="spinner" />
                <h2>Passing a note to {outgoing.toName}…</h2>
                <p className="muted">The game starts as soon as they accept.</p>
                <button className="ghost wide" onClick={() => cancelInvite()}>
                  Cancel invite
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Invites we received */}
      {!outgoing && incoming.length > 0 && (
        <div className="overlay modal">
          <div className="card">
            {incoming.slice(0, 1).map((inv) => (
              <div key={inv.from}>
                <h2>
                  <span className="accent">{inv.name}</span> passed you a note:
                </h2>
                <p className="note-text">“Pen fight? ✎”</p>
                <div className="row">
                  <button disabled={busy || !nameOk} onClick={() => acceptInvite(inv)}>
                    Yes!
                  </button>
                  <button className="ghost" onClick={() => declineInvite(inv)}>
                    Not now
                  </button>
                </div>
                {incoming.length > 1 && <p className="muted small">+{incoming.length - 1} more invite(s)</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
