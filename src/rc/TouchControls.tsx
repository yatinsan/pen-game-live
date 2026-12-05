import { useEffect, useRef, useState } from 'react'
import { touch } from './input'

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
export function TouchControls() {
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
