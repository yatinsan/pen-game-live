import { useEffect, useState } from 'react'
import { sfx } from '../game/sound'
import { PEN_COLORS, PEN_ORDER, PEN_SPECS, isPenType, saveChoice, type PenChoice } from '../game/pens'
import { useGame } from '../game/store'
import { changeMyPen, isActive, leaveRoom, seated, setMyChoice, setReady, setWinsNeeded, startOnlineMatch, useOnline } from '../net/online'
import { WinsPicker } from './controls'

function Bars({ label, n }: { label: string; n: number }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <span className="bars">
        {Array.from({ length: 5 }, (_, i) => (
          <i key={i} className={i < n ? 'on' : ''} />
        ))}
      </span>
    </div>
  )
}

/** Pen cards + colour swatches. `taken` maps colour → who has it. */
export function PenPicker({
  choice,
  onChoose,
  taken,
  disabled,
}: {
  choice: PenChoice
  onChoose: (c: PenChoice) => void
  taken: Map<string, string>
  disabled?: boolean
}) {
  const spec = PEN_SPECS[choice.type]
  return (
    <>
      <div className="pen-cards">
        {PEN_ORDER.map((id) => {
          const p = PEN_SPECS[id]
          return (
            <button
              key={id}
              className={`pen-card ${choice.type === id ? 'picked' : ''}`}
              disabled={disabled}
              onClick={() => onChoose({ ...choice, type: id })}
            >
              <span className="pen-name">{p.name}</span>
              <Bars label="weight" n={p.stats.weight} />
              <Bars label="speed" n={p.stats.speed} />
              <Bars label="grip" n={p.stats.grip} />
            </button>
          )
        })}
      </div>
      <p className="blurb">
        <b>{spec.name}:</b> {spec.blurb}
        {spec.clip ? ' Has a pocket clip.' : ''}
      </p>
      <div className="colors">
        {PEN_COLORS.map((c) => {
          const who = taken.get(c)
          return (
            <button
              key={c}
              className={`swatch ${choice.color === c ? 'picked' : ''} ${who ? 'taken' : ''}`}
              style={{ background: c }}
              disabled={!!who || disabled}
              title={who ? `${who} has this colour` : ''}
              onClick={() => onChoose({ ...choice, color: c })}
            />
          )
        })}
      </div>
    </>
  )
}

/** The online room: who's here, pick your pen, ready up. */
const COUNTDOWN = 5

export function PenSelect() {
  const mode = useGame((s) => s.mode)
  const { uid, players, status, code, hostId, title, maxPlayers, winsNeeded } = useOnline()
  const [copied, setCopied] = useState(false)

  const me = uid ? players[uid] : undefined
  const list = seated(players)
  const others = list.filter((p) => p.uid !== uid)
  const show = mode === 'lobby' && status === 'lobby' && !!me

  const mine: PenChoice | null = me
    ? { type: isPenType(me.pen) ? me.pen : 'ballpoint', color: me.color ?? PEN_COLORS[me.slot % PEN_COLORS.length] }
    : null

  // Two players can't share a colour: whoever sits in the later seat moves to a free one.
  const clash = !!me && !!mine && others.some((o) => o.color === mine.color && o.slot < me.slot)
  useEffect(() => {
    if (!show || !mine || !clash) return
    const used = new Set(others.map((o) => o.color))
    const free = PEN_COLORS.find((c) => !used.has(c))
    if (free) choose({ ...mine, color: free })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, clash])

  // Everyone (2+) ready → count down from 5 on every screen; the host starts the match at 0.
  const host = uid === hostId
  const allReady = show && list.length >= 2 && list.every((p) => p.connected && p.ready)
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    if (!allReady) {
      setCount(null)
      return
    }
    let n = COUNTDOWN
    setCount(n)
    sfx.tick()
    const id = window.setInterval(() => {
      n--
      setCount(n)
      if (n > 0) return sfx.tick()
      window.clearInterval(id)
      sfx.go()
      if (host) startOnlineMatch()
    }, 1000)
    return () => window.clearInterval(id)
  }, [allReady, host, list.length])

  // A pop when someone joins or readies up.
  const joinedOrReady = list.length * 10 + list.filter((p) => p.ready).length
  useEffect(() => {
    if (show) sfx.pop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joinedOrReady])

  if (!show || !me || !mine) return null

  function choose(c: PenChoice) {
    saveChoice(c)
    setMyChoice(c)
  }

  const taken = new Map(others.map((o) => [o.color ?? '', o.name]))
  const readyCount = list.filter((p) => p.ready).length

  let footNote: string
  if (list.length < 2) footNote = `Waiting for players — share code ${code}`
  else if (count !== null) footNote = 'Everyone is ready!'
  else footNote = `${readyCount}/${list.length} ready · starts when everyone is ready`

  return (
    <div className="select-panel">
      {count !== null && (
        <div className="countdown" key={count}>
          {count > 0 ? count : 'GO!'}
        </div>
      )}
      <div className="select-head">
        <h2>
          {title}{' '}
          <button
            className="ghost small-btn code-btn"
            title="Copy room code"
            onClick={() => {
              navigator.clipboard?.writeText(code ?? '')
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
          >
            {copied ? 'copied!' : `code: ${code}`}
          </button>
        </h2>
        <button
          className="ghost small-btn"
          onClick={() => {
            leaveRoom()
            useGame.getState().toMenu()
          }}
        >
          Leave
        </button>
      </div>

      <ul className="seats">
        {list.map((p) => (
          <li key={p.uid} className={`seat ${p.uid === uid ? 'me' : ''}`} style={{ ['--pc' as string]: p.color }}>
            <span className="swatch mini" style={{ background: p.color }} />
            <b>{p.name}</b>
            {p.uid === hostId && <small className="muted"> (host)</small>}
            <small className={p.ready ? 'ok' : 'muted'}>
              {' '}
              {!p.connected ? 'offline' : p.ready ? 'ready!' : isPenType(p.pen) ? PEN_SPECS[p.pen].name : '…'}
            </small>
          </li>
        ))}
        {list.length < maxPlayers && (
          <li className="seat empty">
            <span className="muted">anyone can join… ({maxPlayers - list.length} spots left)</span>
          </li>
        )}
      </ul>

      <PenPicker choice={mine} onChoose={choose} taken={taken} disabled={me.ready} />

      <div className="wins-row">
        <span>Wins needed:</span>
        <WinsPicker value={winsNeeded} onChange={setWinsNeeded} disabled={!host || count !== null} />
        <small className="muted">{host ? 'first to win this many rounds' : 'set by the host'}</small>
      </div>

      <div className="select-foot">
        <div className="opp-status">{footNote}</div>
        <button className={`ready-btn ${me.ready ? 'is-ready' : ''}`} onClick={() => setReady(!me.ready)}>
          {me.ready ? 'Not ready' : 'Ready!'}
        </button>
      </div>
    </div>
  )
}

/** Joined while a game is running: watch the score and pick a pen until your round starts. */
export function WaitingRoom() {
  const mode = useGame((s) => s.mode)
  const { uid, players, status, code, title, control, winsNeeded } = useOnline()
  const me = uid ? players[uid] : undefined
  if (mode !== 'lobby' || status !== 'playing' || !me) return null

  const list = seated(players)
  const others = list.filter((p) => p.uid !== uid)
  const playing = control ? list.filter((p) => isActive(p, control.match, control.round)) : []
  const mine: PenChoice = { type: isPenType(me.pen) ? me.pen : 'ballpoint', color: me.color ?? PEN_COLORS[me.slot % PEN_COLORS.length] }
  const when =
    me.joinAt && control && me.joinAt.match === control.match ? `round ${me.joinAt.round}` : 'the next match'

  return (
    <div className="select-panel">
      <div className="select-head">
        <h2>
          {title} <small className="muted code-btn">code: {code}</small>
        </h2>
        <button
          className="ghost small-btn"
          onClick={() => {
            leaveRoom()
            useGame.getState().toMenu()
          }}
        >
          Leave
        </button>
      </div>

      <div className="waiting-note">
        <span className="spinner small" /> Game in progress — you jump in at the start of <b>{when}</b>.
      </div>

      <ul className="seats">
        {playing.map((p) => (
          <li key={p.uid} className="seat" style={{ ['--pc' as string]: p.color }}>
            <span className="swatch mini" style={{ background: p.color }} />
            <b>{p.name}</b>
            <small className="muted">
              {' '}
              {'★'.repeat(control?.scores?.[p.slot] ?? 0)}
              {'☆'.repeat(Math.max(0, winsNeeded - (control?.scores?.[p.slot] ?? 0)))}
            </small>
          </li>
        ))}
        {list
          .filter((p) => !playing.includes(p))
          .map((p) => (
            <li key={p.uid} className={`seat ${p.uid === uid ? 'me' : ''}`} style={{ ['--pc' as string]: p.color }}>
              <span className="swatch mini" style={{ background: p.color }} />
              <b>{p.name}</b>
              <small className="muted"> waiting…</small>
            </li>
          ))}
      </ul>

      <p className="muted small">Pick your pen while you wait:</p>
      <PenPicker
        choice={mine}
        taken={new Map(others.map((o) => [o.color ?? '', o.name]))}
        onChoose={(c) => {
          saveChoice(c)
          changeMyPen(c)
        }}
      />
    </div>
  )
}
