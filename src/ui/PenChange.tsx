import { useState } from 'react'
import { saveChoice, type PenChoice } from '../game/pens'
import { useGame } from '../game/store'
import { changeMyPen } from '../net/online'
import { Modal } from './controls'
import { PenPicker } from './PenSelect'

/** Between rounds: pick a different pen for the next round. */
export function PenChangeDialog({ onClose }: { onClose: () => void }) {
  const { kind, mySlot, pens, names, cpu, out } = useGame()
  const online = kind === 'online'
  const seats = online ? [mySlot] : pens.map((_, i) => i).filter((i) => !cpu[i] && !out[i])
  const [seat, setSeat] = useState(seats[0] ?? 0)
  if (!seats.length) return null

  const taken = new Map(pens.flatMap((c, i) => (i === seat || out[i] ? [] : [[c.color, names[i]] as [string, string]])))

  const choose = (c: PenChoice) => {
    useGame.getState().setPenFor(seat, c)
    if (online) {
      saveChoice(c)
      changeMyPen(c)
    }
  }

  return (
    <Modal title="Change pen" onClose={onClose}>
      {seats.length > 1 && (
        <div className="seat-tabs">
          {seats.map((i) => (
            <button
              key={i}
              className={`small-btn ${i === seat ? '' : 'ghost'}`}
              style={{ color: pens[i].color }}
              onClick={() => setSeat(i)}
            >
              {names[i]}
            </button>
          ))}
        </div>
      )}
      <div className="picker-in-card">
        <PenPicker choice={pens[seat]} onChoose={choose} taken={taken} />
      </div>
      <p className="muted small">Your new pen goes on the desk for the next round.</p>
    </Modal>
  )
}
