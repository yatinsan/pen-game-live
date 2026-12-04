import { useEffect } from 'react'
import { PEN_COLORS, PEN_ORDER, PEN_SPECS, isPenType, saveChoice, type PenChoice } from '../game/pens'
import { useGame } from '../game/store'
import { leaveRoom, setMyChoice, setReady, useOnline } from '../net/online'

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

/** Shown to both players once they're in a room together, before the match starts. */
export function PenSelect() {
  const mode = useGame((s) => s.mode)
  const { uid, players, status } = useOnline()

  const me = uid ? players[uid] : undefined
  const oppEntry = Object.entries(players).find(([id]) => id !== uid)
  const opp = oppEntry?.[1]
  const show = mode === 'lobby' && status === 'lobby' && !!me && !!opp

  const mine: PenChoice | null = me
    ? { type: isPenType(me.pen) ? me.pen : 'ballpoint', color: me.color ?? PEN_COLORS[me.slot] }
    : null

  // Two players can't share a colour: whoever joined second moves to a free one.
  useEffect(() => {
    if (!show || !me || !opp || !mine || me.slot !== 1 || mine.color !== opp.color) return
    const free = PEN_COLORS.find((c) => c !== opp.color)!
    choose({ ...mine, color: free })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, me?.color, opp?.color])

  if (!show || !me || !opp || !mine) return null

  function choose(c: PenChoice) {
    saveChoice(c)
    setMyChoice(c)
  }

  const spec = PEN_SPECS[mine.type]
  const oppType = isPenType(opp.pen) ? PEN_SPECS[opp.pen].name : '…'

  return (
    <div className="select-panel">
      <div className="select-head">
        <h2 className="pixel">SELECT YOUR PEN</h2>
        <button
          className="ghost small-btn"
          onClick={() => {
            leaveRoom()
            useGame.getState().toMenu()
          }}
        >
          LEAVE
        </button>
      </div>

      <div className="pen-cards">
        {PEN_ORDER.map((id) => {
          const p = PEN_SPECS[id]
          return (
            <button
              key={id}
              className={`pen-card ${mine.type === id ? 'picked' : ''}`}
              disabled={me.ready}
              onClick={() => choose({ ...mine, type: id })}
            >
              <span className="pixel pen-name">{p.name}</span>
              <Bars label="WEIGHT" n={p.stats.weight} />
              <Bars label="SPEED" n={p.stats.speed} />
              <Bars label="GRIP" n={p.stats.grip} />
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
          const taken = c === opp.color
          return (
            <button
              key={c}
              className={`swatch ${mine.color === c ? 'picked' : ''} ${taken ? 'taken' : ''}`}
              style={{ background: c }}
              disabled={taken || me.ready}
              title={taken ? `${opp.name} has this colour` : ''}
              onClick={() => choose({ ...mine, color: c })}
            />
          )
        })}
      </div>

      <div className="select-foot">
        <div className="opp-status">
          <span className="swatch mini" style={{ background: opp.color }} />
          <b>{opp.name}</b>: {oppType}{' '}
          <span className={opp.ready ? 'ok' : 'muted'}>{opp.ready ? 'READY!' : 'choosing…'}</span>
        </div>
        <button className={`ready-btn ${me.ready ? 'is-ready' : ''}`} onClick={() => setReady(!me.ready)}>
          {me.ready ? (opp.ready ? 'STARTING…' : 'WAITING… (CANCEL)') : 'READY!'}
        </button>
      </div>
    </div>
  )
}
