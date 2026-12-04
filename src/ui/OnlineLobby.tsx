import { useEffect, useState } from 'react'
import { PLAYERS } from '../game/constants'
import { useGame } from '../game/store'
import { usingEmulator } from '../net/firebase'
import { createRoom, joinRoom, leaveRoom, startOnlineMatch, useOnline } from '../net/online'

const NAME_KEY = 'penfight.name'
const urlRoom = () => new URLSearchParams(location.search).get('room')?.toUpperCase() ?? ''

/** Opens the lobby straight away when the page was opened from an invite link. */
export function useInviteLink() {
  useEffect(() => {
    if (urlRoom()) useGame.getState().toLobby()
  }, [])
}

export function OnlineLobby() {
  const mode = useGame((s) => s.mode)
  const { code, uid, hostId, players, error, busy } = useOnline()
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '')
  const [joinCode, setJoinCode] = useState(urlRoom)
  const [copied, setCopied] = useState(false)

  if (mode !== 'lobby') return null

  const cleanName = name.trim().slice(0, 16) || 'Player'
  const remember = () => localStorage.setItem(NAME_KEY, cleanName)
  const back = () => {
    leaveRoom()
    useGame.getState().toMenu()
  }

  // ---- Not in a room yet: create or join ----
  if (!code) {
    return (
      <div className="overlay">
        <div className="card lobby">
          <h2>Play online</h2>
          <label>
            Your name
            <input value={name} maxLength={16} placeholder="Player" onChange={(e) => setName(e.target.value)} />
          </label>

          <button
            className="wide"
            disabled={busy}
            onClick={() => {
              remember()
              createRoom(cleanName)
            }}
          >
            Create a room
          </button>

          <div className="divider">or join a friend</div>
          <form
            className="row tight"
            onSubmit={(e) => {
              e.preventDefault()
              remember()
              if (joinCode.trim()) joinRoom(joinCode, cleanName)
            }}
          >
            <input
              className="code-input"
              value={joinCode}
              placeholder="CODE"
              maxLength={5}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            />
            <button disabled={busy || joinCode.trim().length < 5}>Join</button>
          </form>

          {error && <p className="error">{error}</p>}
          {usingEmulator && <p className="muted small">Using the local Firebase emulator.</p>}
          <button className="ghost wide" onClick={back}>
            Back
          </button>
        </div>
      </div>
    )
  }

  // ---- In a room: wait for players ----
  const list = Object.entries(players).sort((a, b) => a[1].slot - b[1].slot)
  const isHost = uid === hostId
  const ready = list.length === 2 && list.every(([, p]) => p.connected)
  const link = `${location.origin}${location.pathname}?room=${code}`

  return (
    <div className="overlay">
      <div className="card lobby">
        <p className="muted">Room code</p>
        <div className="room-code">{code}</div>
        <button
          className="ghost wide"
          onClick={() => {
            navigator.clipboard?.writeText(link)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? 'Link copied!' : 'Copy invite link'}
        </button>

        <ul className="players">
          {[0, 1].map((slot) => {
            const entry = list.find(([, p]) => p.slot === slot)
            return (
              <li key={slot}>
                <span className="dot" style={{ background: PLAYERS[slot].color }} />
                {entry ? (
                  <>
                    <b>{entry[1].name}</b>
                    {entry[0] === uid && <span className="muted"> (you)</span>}
                    {entry[0] === hostId && <span className="tag">host</span>}
                    {!entry[1].connected && <span className="tag warn">offline</span>}
                  </>
                ) : (
                  <span className="muted">Waiting for a friend to join…</span>
                )}
              </li>
            )
          })}
        </ul>

        {isHost ? (
          <button className="wide" disabled={!ready || busy} onClick={startOnlineMatch}>
            {ready ? 'Start match' : 'Waiting for player 2…'}
          </button>
        ) : (
          <p>Waiting for the host to start…</p>
        )}
        {error && <p className="error">{error}</p>}
        <button className="ghost wide" onClick={back}>
          Leave room
        </button>
      </div>
    </div>
  )
}
