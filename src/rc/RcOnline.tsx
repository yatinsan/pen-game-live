import { useEffect, useState } from 'react'
import { MAX_PLAYERS } from '../game/constants'
import { onlineAvailable } from '../net/firebase'
import { NumberPick, WinsPicker } from '../ui/controls'
import { CarShowroom } from './CarShowroom'
import { CAR_SPECS, type CarChoice } from './cars'
import { MapPicker } from './MapPicker'
import { MAPS } from './maps'
import { useRc } from './store'
import {
  hostRcRoom,
  joinRcRoom,
  leaveRcRoom,
  loadCar,
  roomSeats,
  setMyCar,
  setRcCpus,
  setRcMap,
  setRcReady,
  setRcSync,
  setRcWins,
  startRcLobby,
  useRcNet,
} from './net/room'
import type { SyncMode } from './net/sync'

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

const SYNC_MODES: { id: SyncMode; label: string; blurb: string }[] = [
  { id: 'own', label: 'Own car', blurb: 'Each player decides where their own car is. Smooth for everyone, but close edge fights can disagree.' },
  { id: 'host', label: 'Host decides', blurb: "The host's screen decides where every car is. Fair, but guests' cars can get corrected." },
]

/** Inside an online room: pick your car, get ready; the host sets wins, sync and CPUs. */
export function RoomPanel() {
  const { code, title, players, uid, hostId, lobbyId, winsNeeded, cpus, sync, error } = useRcNet()
  const host = !!uid && uid === hostId
  const map = useRc((s) => s.map)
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
    <div className="rc-room">
      <header className="rc-room-head">
        <h2>{title}</h2>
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
        <span className="grow" />
        <LinkBadge />
        <button className="ghost small-btn" onClick={() => leaveRcRoom()}>
          Leave
        </button>
      </header>

      <div className="rc-room-body">
        <section className="rc-room-garage">
          <h3>Your car</h3>
          <CarShowroom choice={myCar} onChange={setMyCar} taken={taken} disabled={ready} />
        </section>

        <section className="rc-room-side">
          <h3>
            Drivers <small>{seats.length} / {MAX_PLAYERS}</small>
          </h3>
          <ul className="driver-list">
            {seats.map((s, i) => {
              const p = s.uid ? players[s.uid] : undefined
              const isReady = !!p && p.ready === lobbyId
              return (
                <li key={s.uid ?? `cpu${i}`} className={s.uid === uid ? 'me' : ''} style={{ ['--pc' as string]: s.car.color }}>
                  <span className="chip" />
                  <span className="who">
                    <b>{s.name}</b>
                    <small>
                      {CAR_SPECS[s.car.type].name}
                      {s.uid === hostId ? ' · host' : ''}
                      {s.uid === uid ? ' · you' : ''}
                    </small>
                  </span>
                  {s.cpu ? <span className="pill cpu">CPU</span> : <span className={`pill ${isReady ? 'on' : ''}`}>{isReady ? 'Ready ✓' : 'Not ready'}</span>}
                </li>
              )
            })}
          </ul>

          <h3>Match</h3>
          <div className="match-settings">
            <div className="setting-row">
              <span>Wins needed</span>
              <WinsPicker value={winsNeeded} onChange={setRcWins} disabled={!host} />
            </div>
            <div className="setting-row map-setting">
              <span>Map</span>
              <MapPicker value={map} onChange={setRcMap} disabled={!host} />
            </div>
            <p className="muted small">{MAPS[map].blurb}</p>
            <div className="setting-row">
              <span>Sync</span>
              <span className="count-pick">
                {SYNC_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`count ${sync === m.id ? 'picked' : ''}`}
                    disabled={!host && sync !== m.id}
                    onClick={() => host && setRcSync(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </span>
            </div>
            <p className="muted small">{SYNC_MODES.find((m) => m.id === sync)!.blurb}</p>
            {host ? (
              <div className="setting-row">
                <span>CPU cars</span>
                <NumberPick from={0} to={Math.max(0, MAX_PLAYERS - humans)} value={Math.min(cpus, MAX_PLAYERS - humans)} onChange={setRcCpus} />
              </div>
            ) : (
              <p className="muted small">The host picks the map, wins needed, sync and CPU cars.</p>
            )}
          </div>
          {error && <p className="error">{error}</p>}
        </section>
      </div>

      <footer className="rc-room-foot">
        <div className="opp-status muted">{status}</div>
        <button className={`ready-btn ${ready ? 'is-ready' : ''}`} onClick={() => setRcReady(!ready)}>
          {ready ? 'Not ready' : 'Ready!'}
        </button>
      </footer>
    </div>
  )
}

