import { useEffect, useState } from 'react'
import { MAX_PLAYERS } from '../game/constants'
import { onlineAvailable, usingEmulator } from '../net/firebase'
import { NumberPick, WinsPicker } from '../ui/controls'
import { CAR_COLORS, CAR_ORDER, CAR_SPECS, type CarChoice } from './cars'
import {
  hostRcRoom,
  joinRcRoom,
  leaveRcRoom,
  loadCar,
  roomSeats,
  setMyCar,
  setRcCpus,
  setRcReady,
  setRcWins,
  startRcLobby,
  useRcNet,
} from './net/room'

/** The Online tab of the setup sheet: host a room, type a code, or pick one from the list. */
export function OnlineLobby() {
  const { rooms, listConnected, error, busy } = useRcNet()
  const [code, setCode] = useState('')

  useEffect(() => {
    if (onlineAvailable) startRcLobby()
  }, [])

  if (!onlineAvailable) return <p className="muted">Online play isn't set up for this build. Local play still works.</p>

  return (
    <>
      <div className="row mode-row">
        <button disabled={busy} onClick={() => hostRcRoom()}>
          Host a room
        </button>
      </div>
      <form
        className="join-code"
        onSubmit={(e) => {
          e.preventDefault()
          if (code.trim().length === 5) joinRcRoom(code)
        }}
      >
        <input value={code} maxLength={5} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="room code" autoCapitalize="characters" />
        <button className="small-btn" disabled={busy || code.trim().length < 5}>
          Join
        </button>
      </form>

      <div className="list-head">
        <span>
          <i className={`live ${listConnected ? 'on' : ''}`} /> Rooms
        </span>
        <span className="muted">{listConnected ? `${rooms.filter((r) => r.count < r.max).length} open` : 'connecting…'}</span>
      </div>
      <ul className="players online-list">
        {rooms.length === 0 && (
          <li className="empty">
            <span className="muted">No RC rooms yet: host one!</span>
          </li>
        )}
        {rooms.map((r) => (
          <li key={r.code}>
            <span className={`avatar ${r.count < r.max ? 'idle' : 'playing'}`}>{r.count}</span>
            <span className="pname">
              <b>{r.title}</b>
              <small className="muted">
                {r.count} {r.count === 1 ? 'driver' : 'drivers'} ·{' '}
                {r.count >= r.max ? 'full' : r.status === 'playing' ? 'racing: join next round' : 'open, join in!'}
              </small>
            </span>
            <button className="small-btn" disabled={busy || r.count >= r.max} onClick={() => joinRcRoom(r.code)}>
              Join
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="error">{error}</p>}
      {usingEmulator && <p className="muted small">Using the local Firebase emulator.</p>}
    </>
  )
}

/** Connection quality, for the room and the HUD. */
export function LinkBadge() {
  const { link, ping, links, uid, hostId } = useRcNet()
  if (uid && uid === hostId) {
    const all = Object.values(links)
    if (!all.length) return null
    const relayed = all.filter((l) => l === 'relay').length
    return <span className={`link-pill ${relayed ? 'slow' : ''}`}>{relayed ? `${relayed} relayed (slower)` : '⚡ all direct'}</span>
  }
  if (!link) return null
  if (link === 'connecting') return <span className="link-pill">connecting…</span>
  if (link === 'relay') return <span className="link-pill slow">relayed via server (slower)</span>
  return <span className="link-pill">⚡ direct{ping !== null ? ` · ${ping} ms` : ''}</span>
}

/** Inside an online room: pick your car, get ready; the host sets wins and CPUs. */
export function RoomPanel() {
  const { code, title, players, uid, hostId, lobbyId, winsNeeded, cpus, error } = useRcNet()
  const host = !!uid && uid === hostId
  const [copied, setCopied] = useState(false)
  const mine = uid ? players[uid] : undefined
  const myCar: CarChoice = mine ? { type: mine.car, color: mine.color } : loadCar()
  const ready = mine?.ready === lobbyId
  const seats = roomSeats()
  const humans = Object.keys(players).length
  const waiting = Object.entries(players).filter(([, p]) => p.ready !== lobbyId)
  const taken = new Set(Object.entries(players).filter(([u]) => u !== uid).map(([, p]) => p.color))

  const status =
    seats.length < 2
      ? host
        ? 'Add a CPU or share the code with a friend.'
        : 'Waiting for more drivers…'
      : waiting.length === 0
        ? 'Starting…'
        : `Starts when everyone is ready. Waiting for ${waiting.map(([, p]) => p.name).join(', ')}.`

  return (
    <div className="select-panel rc-setup">
      <div className="select-head">
        <h2>
          {title}
          <button
            className="ghost small-btn code-btn"
            title="Copy the room code"
            onClick={() => {
              navigator.clipboard?.writeText(code ?? '')
              setCopied(true)
              setTimeout(() => setCopied(false), 1200)
            }}
          >
            {copied ? 'copied!' : code}
          </button>
        </h2>
        <span className="row tight">
          <LinkBadge />
          <button className="ghost small-btn" onClick={() => leaveRcRoom()}>
            Leave
          </button>
        </span>
      </div>

      <ul className="seats rc-seats">
        {seats.map((s, i) => {
          const p = s.uid ? players[s.uid] : undefined
          return (
            <li key={s.uid ?? `cpu${i}`} className={`seat ${s.uid === uid ? 'me' : ''}`} style={{ ['--pc' as string]: s.car.color }}>
              <span className="swatch mini" style={{ background: s.car.color }} />
              <b>{s.name}</b>
              {s.uid === hostId && <small className="muted">host</small>}
              <small className="muted">{s.cpu ? 'CPU' : CAR_SPECS[s.car.type].name}</small>
              {!s.cpu && <span className={`ready-tag ${p?.ready === lobbyId ? 'on' : ''}`}>{p?.ready === lobbyId ? 'ready ✓' : 'not ready'}</span>}
            </li>
          )
        })}
      </ul>

      <div className="local-count">
        Wins needed: <WinsPicker value={winsNeeded} onChange={setRcWins} disabled={!host} />
      </div>
      {host && (
        <div className="local-count">
          CPU cars: <NumberPick from={0} to={Math.max(0, MAX_PLAYERS - humans)} value={Math.min(cpus, MAX_PLAYERS - humans)} onChange={setRcCpus} />
        </div>
      )}

      <div className="car-pick">
        <span className="pick-label">Your car:</span>
        {CAR_ORDER.map((t) => (
          <button
            key={t}
            type="button"
            className={`small-btn ${myCar.type === t ? '' : 'ghost'}`}
            title={CAR_SPECS[t].blurb}
            disabled={ready}
            onClick={() => setMyCar({ ...myCar, type: t })}
          >
            {CAR_SPECS[t].name}
          </button>
        ))}
        <span className="colors inline">
          {CAR_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`swatch ${myCar.color === c ? 'picked' : ''} ${taken.has(c) ? 'taken' : ''}`}
              style={{ background: c }}
              disabled={ready || taken.has(c)}
              onClick={() => setMyCar({ ...myCar, color: c })}
            />
          ))}
        </span>
      </div>
      <p className="muted small">{CAR_SPECS[myCar.type].blurb}</p>

      <div className="select-foot">
        <div className="opp-status muted">{status}</div>
        <button className={`ready-btn ${ready ? 'is-ready' : ''}`} onClick={() => setRcReady(!ready)}>
          {ready ? 'Not ready' : 'Ready!'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  )
}

