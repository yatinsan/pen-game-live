import { useEffect, useRef, useState } from 'react'
import { toLauncher } from '../arcade'
import { MAX_PLAYERS } from '../game/constants'
import { useSettings } from '../game/settings'
import { useProfile } from '../profile'
import { PlayerCount, WinsPicker } from '../ui/controls'
import { SettingsDialog } from '../ui/Settings'
import { BOOST_COOLDOWN, CAR_COLORS, CAR_ORDER, CAR_SPECS, type CarChoice } from './cars'
import { followIndex, toggleCam, useRcCam } from './camera'
import { cars } from './drive'
import { MAX_HUMANS, touch } from './input'
import { RC_HOWTO } from './howto'
import { LinkBadge, OnlineLobby, RoomPanel } from './RcOnline'
import { leaveRcRoom, rcBackToRoom, rcRematch, useRcNet } from './net/room'
import { net } from './net/sync'
import { isMapId, MAPS, type MapId } from './maps'
import { MapPicker } from './MapPicker'
import { quitRc, rematch, setMap, showSeats, startMatch, toSetup, useRc, type RcSeat } from './store'

const SETUP_KEY = 'rcsumo.setup'

interface Setup {
  count: number
  wins: number
  map: MapId
  seats: RcSeat[]
}

function defaultSetup(): Setup {
  const me = useProfile.getState().name.trim() || 'Player 1'
  return {
    count: 2,
    wins: 3,
    map: 'desk',
    seats: Array.from({ length: MAX_PLAYERS }, (_, i) => ({
      name: i === 0 ? me : `CPU ${i}`,
      cpu: i !== 0,
      car: { type: CAR_ORDER[i % CAR_ORDER.length], color: CAR_COLORS[i] },
    })),
  }
}

function loadSetup(): Setup {
  const d = defaultSetup()
  try {
    const s = JSON.parse(localStorage.getItem(SETUP_KEY) ?? '')
    if (s.count >= 2 && s.count <= MAX_PLAYERS && s.seats?.length === MAX_PLAYERS) {
      // Seat 1 always carries your current name.
      s.seats[0].name = d.seats[0].name
      return { ...d, ...s, map: isMapId(s.map) ? s.map : 'desk' }
    }
  } catch {
    /* nothing saved */
  }
  return d
}

const TAB_KEY = 'rcsumo.tab'

/** The setup sheet: play on this screen, or online. */
function SetupSheet() {
  const [tab, setTab] = useState<'local' | 'online'>(() => (localStorage.getItem(TAB_KEY) === 'online' ? 'online' : 'local'))
  const [dialog, setDialog] = useState(false)
  const pick = (t: 'local' | 'online') => {
    setTab(t)
    localStorage.setItem(TAB_KEY, t)
  }
  return (
    <div className="select-panel rc-setup">
      <div className="select-head">
        <h2>
          RC <span className="accent">Sumo</span>
        </h2>
        <span className="row tight">
          <button className="ghost small-btn" onClick={() => setDialog(true)}>
            ⚙
          </button>
          <button className="ghost small-btn" onClick={toLauncher}>
            ← Games
          </button>
        </span>
      </div>
      <div className="seg tabs">
        <button className={`small-btn ${tab === 'local' ? '' : 'ghost'}`} onClick={() => pick('local')}>
          Local
        </button>
        <button className={`small-btn ${tab === 'online' ? '' : 'ghost'}`} onClick={() => pick('online')}>
          Online
        </button>
      </div>
      {tab === 'local' ? <LocalSetupBody /> : <OnlineLobby />}
      {dialog && <SettingsDialog howTo={RC_HOWTO} onClose={() => setDialog(false)} />}
    </div>
  )
}

function LocalSetupBody() {
  const [setup, setSetup] = useState(loadSetup)
  const { count, wins, seats, map } = setup
  const active = seats.slice(0, count)
  const humans = active.filter((s) => !s.cpu).length

  useEffect(() => setMap(map), [map])

  useEffect(() => {
    showSeats(active)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(active)])

  const save = (next: Setup) => {
    setSetup(next)
    localStorage.setItem(SETUP_KEY, JSON.stringify(next))
  }
  const setSeat = (i: number, patch: Partial<RcSeat>) => save({ ...setup, seats: seats.map((s, j) => (j === i ? { ...s, ...patch } : s)) })
  const setCar = (i: number, patch: Partial<CarChoice>) => setSeat(i, { car: { ...seats[i].car, ...patch } })

  const nextColor = (i: number) => {
    const used = new Set(active.filter((_, j) => j !== i).map((s) => s.car.color))
    const k = CAR_COLORS.indexOf(seats[i].car.color)
    for (let step = 1; step <= CAR_COLORS.length; step++) {
      const c = CAR_COLORS[(k + step) % CAR_COLORS.length]
      if (!used.has(c)) return setCar(i, { color: c })
    }
  }
  const nextType = (i: number) => setCar(i, { type: CAR_ORDER[(CAR_ORDER.indexOf(seats[i].car.type) + 1) % CAR_ORDER.length] })

  const setCount = (n: number) => {
    // Newly added seats must not share a colour with anyone already in.
    const next = seats.map((s) => ({ ...s, car: { ...s.car } }))
    for (let i = count; i < n; i++) {
      const used = new Set(next.slice(0, i).map((s) => s.car.color))
      if (used.has(next[i].car.color)) next[i].car.color = CAR_COLORS.find((c) => !used.has(c))!
      // Only two people fit on one keyboard.
      if (!next[i].cpu && next.slice(0, i).filter((s) => !s.cpu).length >= MAX_HUMANS) next[i].cpu = true
    }
    save({ ...setup, count: n, seats: next })
  }

  return (
    <>
      <div className="local-count">
        Cars: <PlayerCount value={count} onChange={setCount} />
      </div>
      <div className="local-count">
        Wins needed: <WinsPicker value={wins} onChange={(w) => save({ ...setup, wins: w })} />
      </div>
      <div className="local-count map-row">
        Map: <MapPicker value={map} onChange={(m) => save({ ...setup, map: m })} />
      </div>
      <p className="muted small">{MAPS[map].blurb}</p>

      <ul className="seats local rc-seats">
        {active.map((s, i) => {
          const humanIdx = active.slice(0, i).filter((x) => !x.cpu).length
          const canBeHuman = !s.cpu || humans < MAX_HUMANS
          return (
            <li key={i} className="seat" style={{ ['--pc' as string]: s.car.color }}>
              <button
                type="button"
                className="swatch mini-btn"
                title="Change colour"
                style={{ background: s.car.color }}
                onClick={() => nextColor(i)}
              />
              <input className="seat-name" value={s.name} maxLength={16} onChange={(e) => setSeat(i, { name: e.target.value })} />
              <button
                type="button"
                className={`ghost small-btn who ${s.cpu ? 'cpu' : ''}`}
                disabled={!canBeHuman}
                title={canBeHuman ? '' : 'Two people per keyboard at most'}
                onClick={() => setSeat(i, { cpu: !s.cpu })}
              >
                {s.cpu ? 'CPU' : 'Human'}
              </button>
              <button type="button" className="ghost small-btn car-type" title={CAR_SPECS[s.car.type].blurb} onClick={() => nextType(i)}>
                {CAR_SPECS[s.car.type].name} ⟳
              </button>
              {!s.cpu && <small className="muted keys">{humans === 1 ? 'WASD / arrows' : humanIdx === 0 ? 'WASD + X' : 'Arrows + Enter'}</small>}
            </li>
          )
        })}
      </ul>

      <p className="muted small">
        Tap a colour dot to repaint, the car name to swap type. <b>Buggy</b> is quick and light, <b>Racer</b> is balanced,{' '}
        <b>Truck</b> is heavy and hard to shove.
      </p>

      <div className="select-foot">
        <div className="opp-status muted">
          {humans === 0 ? 'All CPUs: sit back and watch!' : humans > 1 ? 'Two drivers on one keyboard.' : 'You vs the CPU.'}
        </div>
        <button className="ready-btn" onClick={() => startMatch(active, wins)}>
          Start!
        </button>
      </div>
    </>
  )
}

/** Phone buttons, held down while pressed. Several can be held at once (one finger each). */
function HoldButton({ className, label, onHold }: { className: string; label: string; onHold: (held: boolean) => void }) {
  const [held, setHeld] = useState(false)
  const set = (v: boolean) => {
    setHeld(v)
    onHold(v)
  }
  return (
    <button
      type="button"
      className={`pad-btn ${className} ${held ? 'held' : ''}`}
      onPointerDown={(e) => {
        e.preventDefault()
        set(true)
      }}
      onPointerUp={() => set(false)}
      onPointerLeave={() => set(false)}
      onPointerCancel={() => set(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  )
}

/**
 * Touch screens, like most phone racing games. Left thumb: steer left / right.
 * Right thumb: gas and brake (hold brake to reverse), with boost and drift (handbrake) above them.
 */
function TouchControls() {
  const keys = useRef({ left: false, right: false, gas: false, brake: false })
  const update = (k: keyof typeof keys.current) => (held: boolean) => {
    keys.current[k] = held
    const { left, right, gas, brake } = keys.current
    touch.x = (right ? 1 : 0) - (left ? 1 : 0)
    touch.y = (brake ? 1 : 0) - (gas ? 1 : 0)
  }

  useEffect(
    () => () => {
      touch.x = 0
      touch.y = 0
      touch.boost = false
      touch.handbrake = false
    },
    [],
  )

  return (
    <>
      <div className="pad pad-left">
        <HoldButton className="steer" label="◀" onHold={update('left')} />
        <HoldButton className="steer" label="▶" onHold={update('right')} />
      </div>
      <div className="pad pad-right">
        <HoldButton className="drift" label="DRIFT" onHold={(h) => (touch.handbrake = h)} />
        <HoldButton className="boost" label="BOOST" onHold={(h) => (touch.boost = h)} />
        <HoldButton className="brake" label="BRAKE" onHold={update('brake')} />
        <HoldButton className="gas" label="GAS" onHold={update('gas')} />
      </div>
    </>
  )
}

const coarsePointer = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches

function BoostMeters() {
  const seats = useRc((s) => s.seats)
  const [now, setNow] = useState(0)
  useEffect(() => {
    let raf = 0
    const loop = (t: number) => {
      setNow(t)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div className={`boost-meters ${coarsePointer() ? 'top' : ''}`}>
      {seats.map((s, i) => {
        if (s.cpu || (net.role !== 'local' && s.uid !== net.me)) return null
        const c = cars[i]
        const left = c ? Math.max(0, c.boostReady - now) / (BOOST_COOLDOWN * 1000) : 0
        return (
          <div key={i} className="boost-meter" style={{ ['--pc' as string]: s.car.color }}>
            <span>{s.name}</span>
            <div className="bar">
              <i style={{ width: `${(1 - left) * 100}%` }} />
            </div>
            <b>{left === 0 ? 'TURBO' : ''}</b>
          </div>
        )
      })}
    </div>
  )
}

/** "GO!" for a moment when the countdown ends. */
function Go() {
  const [show, setShow] = useState(true)
  useEffect(() => {
    const t = setTimeout(() => setShow(false), 900)
    return () => clearTimeout(t)
  }, [])
  return show ? <div className="countdown go">GO!</div> : null
}

function Hud() {
  const s = useRc()
  const koPopups = useSettings((x) => x.koPopups)
  const [dialog, setDialog] = useState(false)
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  const { mode, seats, alive, scores, winsNeeded, round, countdown, roundWinner, feed } = s
  const online = useRcNet((n) => !!n.code)
  const host = useRcNet((n) => !!n.uid && n.uid === n.hostId)
  const me = useRcNet((n) => n.uid)
  const seated = !online || seats.some((x) => x.uid === me)
  // Drivers at this screen: everyone human locally, just me online.
  const humans = online ? (seated ? 1 : 0) : seats.filter((x) => !x.cpu).length
  const quit = () => (online ? leaveRcRoom() : toSetup())
  const standings = seats.map((_, i) => i).sort((a, b) => scores[b] - scores[a])
  const winner = roundWinner !== null ? seats[roundWinner] : null
  const follow = useRcCam((c) => c.follow)
  const canFollow = followIndex(s) >= 0

  return (
    <div className="hud">
      <div className="pp-strip">
        {seats.map((seat, i) => (
          <div key={i} className={`pp strip ${alive[i] ? '' : 'gone'}`} style={{ ['--pc' as string]: seat.car.color }}>
            <span className="pp-name">
              {seat.name}
              {seat.cpu ? ' (CPU)' : online && seat.uid === me ? ' (YOU)' : ''}
            </span>
            <div className="pp-pen">{seat.gone ? 'left' : alive[i] ? CAR_SPECS[seat.car.type].name : 'off the desk!'}</div>
            <div className="pp-wins">
              {Array.from({ length: winsNeeded }, (_, k) => (
                <i key={k} className={k < scores[i] ? 'won' : ''} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="round-badge rc-badge">
        <div className="round-no">Round {round}</div>
      </div>

      {mode === 'countdown' && (
        <>
          <div key={countdown} className="countdown">
            {countdown}
          </div>
          {!coarse && humans > 0 && (
            <div className="banner">{humans > 1 ? 'WASD, X boost, Space drift  ·  Arrows, Enter boost, R-Shift drift' : 'Drive: WASD or arrows  ·  Boost: X  ·  Drift: hold Space'}</div>
          )}
        </>
      )}
      {mode === 'playing' && <Go key={`go-${s.matchId}-${round}`} />}
      {!seated && <div className="notice">You're watching: you'll drive from the next round.</div>}

      {koPopups &&
        feed.map((f, i) => (
          <div key={f.id} className="ko-toast feed" style={{ top: `${38 + i * 8}%`, color: f.color }}>
            {f.text}
          </div>
        ))}

      {humans > 0 && (mode === 'playing' || mode === 'countdown') && <BoostMeters />}
      {coarse && humans > 0 && (mode === 'playing' || mode === 'countdown') && <TouchControls />}

      {(mode === 'roundOver' || mode === 'matchOver') && (
        <div className="overlay see-through">
          <div className="card result">
            <div className="ko">{mode === 'matchOver' ? 'GAME!' : winner ? 'K.O.!' : 'DRAW'}</div>
            {mode === 'matchOver' && <div className="grade">A+</div>}
            <h2 style={{ color: winner?.car.color }}>
              {!winner ? 'Everyone fell off! No point.' : mode === 'matchOver' ? `${winner.name} wins!` : `${winner.name} takes round ${round}`}
            </h2>
            <ol className="standings">
              {standings.map((p) => (
                <li key={p} style={{ color: seats[p].car.color }}>
                  <span>{seats[p].name}</span>
                  <span className="stars">{Array.from({ length: winsNeeded }, (_, k) => (k < scores[p] ? '★' : '☆')).join('')}</span>
                </li>
              ))}
            </ol>
            {mode === 'roundOver' ? (
              <p className="muted">Next round starting…</p>
            ) : online ? (
              host ? (
                <div className="row">
                  <button onClick={rcRematch}>Rematch</button>
                  <button className="ghost" onClick={rcBackToRoom}>
                    Back to room
                  </button>
                  <button className="ghost" onClick={() => leaveRcRoom()}>
                    Leave
                  </button>
                </div>
              ) : (
                <div className="row">
                  <p className="muted">Waiting for the host…</p>
                  <button className="ghost" onClick={() => leaveRcRoom()}>
                    Leave
                  </button>
                </div>
              )
            ) : (
              <div className="row">
                <button onClick={rematch}>Rematch</button>
                <button className="ghost" onClick={toSetup}>
                  Change cars
                </button>
                <button
                  className="ghost"
                  onClick={() => {
                    quitRc()
                    toLauncher()
                  }}
                >
                  Games
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {(mode === 'playing' || mode === 'countdown') && (
        <div className="menu-btn">
          <button className="ghost small-btn" title="Settings" onClick={() => setDialog(true)}>
            ⚙
          </button>
          {canFollow && (
            <button className="ghost small-btn" title="Switch camera (C)" onClick={toggleCam}>
              🎥 {follow ? 'Overview' : 'Follow car'}
            </button>
          )}
          <button className="ghost small-btn" onClick={quit}>
            {online ? 'Leave' : 'Menu'}
          </button>
        </div>
      )}
      {online && (
        <div className="hud-link">
          <LinkBadge />
        </div>
      )}
      {dialog && <SettingsDialog howTo={RC_HOWTO} onClose={() => setDialog(false)} />}
    </div>
  )
}

export function RcUi() {
  const setup = useRc((s) => s.mode === 'setup')
  const inRoom = useRcNet((n) => !!n.code)
  const lobby = useRcNet((n) => n.status === 'lobby')
  if (inRoom) return lobby || setup ? <RoomPanel /> : <Hud />
  return setup ? <SetupSheet /> : <Hud />
}
