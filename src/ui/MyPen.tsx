import { useEffect, useState } from 'react'
import { PEN_SPECS, loadChoice, saveChoice, type PenChoice } from '../game/pens'
import { useGame } from '../game/store'
import { PenPicker } from './PenSelect'

/** Main menu → My pen: your pen sits on the desk while you pick its type and colour below. */
export function MyPen() {
  const show = useGame((s) => s.mode === 'myPen')
  return show ? <MyPenPanel /> : null
}

function MyPenPanel() {
  const [choice, setChoice] = useState<PenChoice>(loadChoice)

  // Put just this pen on the desk, and update it as you pick.
  useEffect(() => {
    useGame.getState().setPens([choice])
  }, [choice])

  const choose = (c: PenChoice) => {
    setChoice(c)
    saveChoice(c)
  }
  const spec = PEN_SPECS[choice.type]

  return (
    <>
      <div className="pen-showcase-label" style={{ color: choice.color }}>
        {spec.name}
      </div>
      <div className="select-panel">
        <div className="select-head">
          <h2>My pen</h2>
          <button className="small-btn" onClick={() => useGame.getState().toMenu()}>
            Done ✓
          </button>
        </div>
        <p className="muted small">Your favourite pen — used when you host, join or play locally. Drag the desk to look around it.</p>
        <PenPicker choice={choice} onChoose={choose} taken={new Map()} />
      </div>
    </>
  )
}
