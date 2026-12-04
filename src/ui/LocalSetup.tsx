import { useEffect, useState } from 'react'
import { MAX_PLAYERS } from '../game/constants'
import { PEN_COLORS, PEN_ORDER, PEN_SPECS, loadChoice, type PenChoice } from '../game/pens'
import { useGame } from '../game/store'
import { useProfile } from '../profile'
import { PlayerCount, WinsPicker } from './controls'
import { PenPicker } from './PenSelect'

interface Seat {
  name: string
  cpu: boolean
  pen: PenChoice
}

const SETUP_KEY = 'penfight.local'

function defaultSeats(): Seat[] {
  const me = loadChoice()
  const others = PEN_COLORS.filter((c) => c !== me.color)
  return Array.from({ length: MAX_PLAYERS }, (_, i) =>
    i === 0
      ? { name: useProfile.getState().name.trim() || 'Player 1', cpu: false, pen: me }
      : { name: `CPU ${i}`, cpu: true, pen: { type: PEN_ORDER[i % PEN_ORDER.length], color: others[(i - 1) % others.length] } },
  )
}

interface Setup {
  count: number
  wins: number
  seats: Seat[]
}

function loadSetup(): Setup {
  let setup: Setup = { count: 2, wins: 2, seats: defaultSeats() }
  try {
    const s = JSON.parse(localStorage.getItem(SETUP_KEY) ?? '')
    if (s.count >= 2 && s.count <= MAX_PLAYERS && s.seats?.length === MAX_PLAYERS) setup = { wins: 2, ...s }
  } catch {
    /* nothing saved */
  }
  // Seat 1 uses the pen picked in "My pen"; anyone else with that colour moves to a free one.
  const seats = setup.seats.map((x) => ({ ...x, pen: { ...x.pen } }))
  seats[0].pen = loadChoice()
  for (let i = 1; i < seats.length; i++) {
    const used = new Set(seats.slice(0, i).map((x) => x.pen.color))
    if (used.has(seats[i].pen.color)) seats[i].pen.color = PEN_COLORS.find((c) => !used.has(c)) ?? seats[i].pen.color
  }
  return { ...setup, seats }
}

/** Local play: 2–6 seats on this screen, each a person (pass the device) or the CPU. */
export function LocalSetup() {
  const show = useGame((s) => s.mode === 'localSetup')
  return show ? <SetupPanel /> : null
}

function SetupPanel() {
  const [{ count, wins, seats }, setSetup] = useState(loadSetup)
  const [editing, setEditing] = useState(0)

  const active = seats.slice(0, count)

  // Show the chosen pens on the desk while setting up.
  useEffect(() => {
    useGame.getState().setPens(active.map((s) => s.pen))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, JSON.stringify(active.map((s) => s.pen))])

  const save = (next: Setup) => {
    setSetup(next)
    localStorage.setItem(SETUP_KEY, JSON.stringify(next))
  }
  const setSeat = (i: number, patch: Partial<Seat>) =>
    save({ count, wins, seats: seats.map((s, j) => (j === i ? { ...s, ...patch } : s)) })

  const setCount = (n: number) => {
    // A newly added seat must not share a colour with anyone already playing.
    const next = seats.map((s) => ({ ...s }))
    for (let i = count; i < n; i++) {
      const used = new Set(next.slice(0, i).map((s) => s.pen.color))
      if (used.has(next[i].pen.color)) next[i].pen = { ...next[i].pen, color: PEN_COLORS.find((c) => !used.has(c))! }
    }
    save({ count: n, wins, seats: next })
    if (editing >= n) setEditing(0)
  }

  const cur = Math.min(editing, count - 1)
  const taken = new Map(active.flatMap((s, i) => (i === cur ? [] : [[s.pen.color, s.name] as [string, string]])))
  const humans = active.filter((s) => !s.cpu).length

  const start = () =>
    useGame.getState().startMatch({
      kind: 'local',
      names: active.map((s, i) => s.name.trim() || `Player ${i + 1}`),
      pens: active.map((s) => s.pen),
      cpu: active.map((s) => s.cpu),
      roundsToWin: wins,
    })

  return (
    <div className="select-panel">
      <div className="select-head">
        <h2>Local play</h2>
        <button className="ghost small-btn" onClick={() => useGame.getState().toMenu()}>
          Back
        </button>
      </div>

      <div className="local-count">
        Players: <PlayerCount value={count} onChange={setCount} />
      </div>
      <div className="local-count">
        Wins needed: <WinsPicker value={wins} onChange={(w) => save({ count, wins: w, seats })} />
      </div>

      <ul className="seats local">
        {active.map((s, i) => (
          <li
            key={i}
            className={`seat ${i === cur ? 'me' : ''}`}
            style={{ ['--pc' as string]: s.pen.color }}
            onClick={() => setEditing(i)}
          >
            <span className="swatch mini" style={{ background: s.pen.color }} />
            <input
              className="seat-name"
              value={s.name}
              maxLength={16}
              onFocus={() => setEditing(i)}
              onChange={(e) => setSeat(i, { name: e.target.value })}
            />
            <button
              type="button"
              className={`ghost small-btn who ${s.cpu ? 'cpu' : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                setSeat(i, { cpu: !s.cpu })
              }}
            >
              {s.cpu ? 'CPU' : 'Human'}
            </button>
            <small className="muted">{PEN_SPECS[s.pen.type].name}</small>
          </li>
        ))}
      </ul>

      <p className="muted small">
        Editing <b style={{ color: active[cur].pen.color }}>{active[cur].name || `Player ${cur + 1}`}</b>'s pen — tap a
        seat to change it.
      </p>
      <PenPicker choice={active[cur].pen} taken={taken} onChoose={(pen) => setSeat(cur, { pen })} />

      <div className="select-foot">
        <div className="opp-status muted">
          {humans === 0 ? 'All CPUs — sit back and watch!' : humans > 1 ? 'Pass the screen on each turn.' : 'You vs the CPU.'}
        </div>
        <button className="ready-btn" onClick={start}>
          Start!
        </button>
      </div>
    </div>
  )
}
