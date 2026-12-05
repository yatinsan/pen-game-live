import { useEffect, useState } from 'react'
import { toLauncher } from '../arcade'
import { StatBars } from '../rc/CarShowroom'
import { BOOST_COOLDOWN, CAR_COLORS, CAR_ORDER, CAR_SPECS } from '../rc/cars'
import { cars } from '../rc/drive'
import { TouchControls } from '../rc/TouchControls'
import { COURSES, courseById, medalFor } from './course'
import { respawn, setCourse, setDashCar, startRun, toDashMenu, useDash } from './store'

const MEDALS = ['🥇 Gold', '🥈 Silver', '🥉 Bronze']
const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`
const coarse = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches

/**
 * Before a run: a side panel to pick the course and your car. The rest of the screen is the
 * showroom: your car at the start line, the camera slowly circling it (see DashScene).
 */
function Menu() {
  const { courseId, car, best } = useDash()
  const c = courseById(courseId)
  const spec = CAR_SPECS[car.type]
  return (
    <div className="dash-side">
      <div className="dash-side-head">
        <h2>
          Desk <span className="accent">Dash</span>
        </h2>
        <button className="ghost small-btn" onClick={toLauncher}>
          ← Games
        </button>
      </div>

      <h3>Course</h3>
      <div className="dash-courses">
        {COURSES.map((x) => (
          <button key={x.id} type="button" className={`dash-course ${x.id === courseId ? 'picked' : ''}`} onClick={() => setCourse(x.id)}>
            <b>{x.name}</b>
            <small>{x.blurb}</small>
            <small>
              🥇 {x.medals[0]}s · 🥈 {x.medals[1]}s · 🥉 {x.medals[2]}s{best[x.id] !== undefined && ` · best ${fmt(best[x.id])}`}
            </small>
          </button>
        ))}
      </div>

      <h3>Car</h3>
      <div className="car-strip">
        {CAR_ORDER.map((t) => (
          <button key={t} type="button" className={`car-tab ${t === car.type ? 'picked' : ''}`} onClick={() => setDashCar({ ...car, type: t })}>
            <b>{CAR_SPECS[t].name}</b>
            <small>{CAR_SPECS[t].tag}</small>
          </button>
        ))}
      </div>
      <div className="paint-row">
        <span>Paint</span>
        <div className="colors inline">
          {CAR_COLORS.map((col) => (
            <button
              key={col}
              type="button"
              className={`swatch ${col === car.color ? 'picked' : ''}`}
              style={{ background: col }}
              aria-label={`Paint ${col}`}
              onClick={() => setDashCar({ ...car, color: col })}
            />
          ))}
        </div>
      </div>
      <p className="car-blurb">{spec.blurb}</p>
      <StatBars type={car.type} />

      <p className="muted small">
        {coarse() ? 'Hold the phone sideways. ◀ ▶ steer, GAS / BRAKE, BOOST, hold DRIFT.' : 'W A S D or arrows · X boost · hold Space to drift · R back to the last checkpoint'}
      </p>
      <button className="ready-btn dash-go" onClick={startRun}>
        GO ▶ <small>{c.name}</small>
      </button>
    </div>
  )
}

/** The clock, gate count and turbo while driving. */
function RunHud() {
  const { mode, courseId, passed, startedAt, best, countdown } = useDash()
  const c = courseById(courseId)
  const [now, setNow] = useState(performance.now())
  useEffect(() => {
    let raf = 0
    const loop = (t: number) => {
      setNow(t)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])
  const t = mode === 'running' ? (now - startedAt) / 1000 : 0
  const n = c.checkpoints.length
  const car = cars[0]
  const boostLeft = car ? Math.max(0, car.boostReady - now) / (BOOST_COOLDOWN * 1000) : 0
  return (
    <div className="hud">
      <div className="round-badge dash-badge">
        <div className="dash-time">{fmt(t)}</div>
        <div className="muted small">
          {passed < n ? `Checkpoint ${passed + 1} of ${n}` : 'To the finish!'}
          {best[c.id] !== undefined && ` · best ${fmt(best[c.id])}`}
        </div>
      </div>
      <div className="dash-turbo">
        <span>TURBO</span>
        <div className="bar">
          <i style={{ width: `${(1 - boostLeft) * 100}%` }} />
        </div>
      </div>
      <div className="dash-buttons">
        <button className="ghost small-btn" onClick={() => respawn(false)} disabled={mode !== 'running'}>
          ↺ Checkpoint{coarse() ? '' : ' (R)'}
        </button>
        <button className="ghost small-btn" onClick={toDashMenu}>
          Menu
        </button>
      </div>
      {mode === 'countdown' && (
        <div key={countdown} className="countdown">
          {countdown}
        </div>
      )}
      {coarse() && <TouchControls />}
    </div>
  )
}

/** After the finish: your time and medal. */
function Finished() {
  const { courseId, time, best, newBest, falls } = useDash()
  const c = courseById(courseId)
  if (time === null) return null
  const medal = medalFor(c, time)
  return (
    <div className="overlay see-through">
      <div className="card result">
        <div className="ko">FINISH!</div>
        <div className="big">{fmt(time)}</div>
        <p>{medal >= 0 ? MEDALS[medal] : `No medal: bronze is ${c.medals[2]}s`}</p>
        <p className="muted">
          {newBest ? 'New best time!' : `Best: ${fmt(best[c.id])}`}
          {falls > 0 && ` · ${falls} fall${falls > 1 ? 's' : ''}`}
        </p>
        <div className="row">
          <button className="ghost" onClick={toDashMenu}>
            Menu
          </button>
          <button className="ready-btn" onClick={startRun}>
            Again ↺
          </button>
        </div>
      </div>
    </div>
  )
}

export function DashUi() {
  const mode = useDash((s) => s.mode)

  // R: back to the last checkpoint. Enter: start / go again.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || e.repeat) return
      const m = useDash.getState().mode
      if (e.code === 'KeyR' && m === 'running') respawn(false)
      if (e.code === 'Enter' && (m === 'menu' || m === 'finished')) startRun()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      {mode === 'menu' && <Menu />}
      {(mode === 'countdown' || mode === 'running') && <RunHud />}
      {mode === 'finished' && <Finished />}
    </>
  )
}
