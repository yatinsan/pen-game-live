import { useEffect, useState } from 'react'
import { PEN_COLORS, PEN_ORDER, PEN_SPECS, isPenType, saveChoice, type PenChoice } from '../game/pens'
import { useGame } from '../game/store'
import { canStart, leaveRoom, seated, setMyChoice, setReady, startOnlineMatch, useOnline } from '../net/online'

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
export function PenSelect() {
  const mode = useGame((s) => s.mode)
  const { uid, players, status, code, hostId, title, maxPlayers, busy } = useOnline()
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

  if (!show || !me || !mine) return null

  function choose(c: PenChoice) {
    saveChoice(c)
    setMyChoice(c)
  }

  const host = uid === hostId
  const taken = new Map(others.map((o) => [o.color ?? '', o.name]))
  const readyCount = list.filter((p) => p.ready).length
  const startable = canStart()

  let footNote: string
  if (list.length < 2) footNote = `Waiting for players — share code ${code}`
  else if (host) footNote = startable ? 'Everyone is ready!' : `${readyCount}/${list.length} ready`
  else footNote = `${readyCount}/${list.length} ready · the host starts the game`

  return (
    <div className="select-panel">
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
        {Array.from({ length: maxPlayers }, (_, slot) => {
          const p = list.find((x) => x.slot === slot)
          if (!p)
            return (
              <li key={slot} className="seat empty">
                <span className="muted">empty seat…</span>
              </li>
            )
          return (
            <li key={slot} className={`seat ${p.uid === uid ? 'me' : ''}`} style={{ ['--pc' as string]: p.color }}>
              <span className="swatch mini" style={{ background: p.color }} />
              <b>{p.name}</b>
              {p.uid === hostId && <small className="muted"> (host)</small>}
              <small className={p.ready ? 'ok' : 'muted'}>
                {' '}
                {!p.connected ? 'offline' : p.ready ? 'ready!' : isPenType(p.pen) ? PEN_SPECS[p.pen].name : '…'}
              </small>
            </li>
          )
        })}
      </ul>

      <PenPicker choice={mine} onChoose={choose} taken={taken} disabled={me.ready} />

      <div className="select-foot">
        <div className="opp-status">{footNote}</div>
        <div className="row tight">
          <button className={`ready-btn ${me.ready ? 'is-ready' : ''}`} onClick={() => setReady(!me.ready)}>
            {me.ready ? 'Not ready' : 'Ready!'}
          </button>
          {host && (
            <button className="ready-btn" disabled={!startable || busy} onClick={() => startOnlineMatch()}>
              Start ({list.length})
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
