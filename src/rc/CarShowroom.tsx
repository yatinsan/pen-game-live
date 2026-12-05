import { Suspense, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import type { Group } from 'three'
import { CarDisplay } from './carModel'
import { CAR_COLORS, CAR_ORDER, CAR_SPECS, type CarChoice, type CarSpec, type CarType } from './cars'

/** Stats shown as 1–5 bars, scaled across the three cars. */
const STATS: { label: string; get: (s: CarSpec) => number }[] = [
  { label: 'Top speed', get: (s) => s.maxSpeed },
  { label: 'Acceleration', get: (s) => s.accel },
  { label: 'Handling', get: (s) => s.turn },
  { label: 'Weight', get: (s) => s.mass },
  { label: 'Turbo', get: (s) => s.boost },
]

function bars(type: CarType, get: (s: CarSpec) => number) {
  const all = CAR_ORDER.map((t) => get(CAR_SPECS[t]))
  const min = Math.min(...all)
  const max = Math.max(...all)
  return max === min ? 3 : Math.round(1 + (4 * (get(CAR_SPECS[type]) - min)) / (max - min))
}

export function StatBars({ type }: { type: CarType }) {
  return (
    <div className="car-stats">
      {STATS.map((st) => {
        const n = bars(type, st.get)
        return (
          <div key={st.label} className="car-stat">
            <span>{st.label}</span>
            <span className="car-bars">
              {Array.from({ length: 5 }, (_, i) => (
                <i key={i} className={i < n ? 'on' : ''} />
              ))}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** The car slowly turning on a lit turntable. */
function Turntable({ choice }: { choice: CarChoice }) {
  const spin = useRef<Group>(null)
  useFrame((_, dt) => {
    if (spin.current) spin.current.rotation.y += dt * 0.6
  })
  return (
    <>
      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#ffffff', '#30303a', 0.6]} />
      <directionalLight position={[2.5, 4, 3]} intensity={2.2} />
      <directionalLight position={[-3, 2, -2]} intensity={0.8} color="#9cc8ff" />
      <spotLight position={[0, 3.2, 0]} angle={0.55} penumbra={0.6} intensity={18} distance={6} />
      <group ref={spin} rotation={[0, -0.6, 0]}>
        {/* the key swaps the model cleanly between car types */}
        <CarDisplay key={choice.type} type={choice.type} color={choice.color} />
        {/* turntable */}
        <mesh position={[0, -0.025, 0]} receiveShadow>
          <cylinderGeometry args={[0.85, 0.88, 0.05, 48]} />
          <meshStandardMaterial color="#2c2d35" metalness={0.6} roughness={0.35} />
        </mesh>
      </group>
      {/* glowing ring round the turntable */}
      <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.88, 0.92, 64]} />
        <meshBasicMaterial color={choice.color} />
      </mesh>
    </>
  )
}

/**
 * Garage-style car picker: a 3D preview on a turntable, arrows to flip through
 * the cars, a card for each car with its stats, and paint colours.
 */
export function CarShowroom({
  choice,
  onChange,
  taken,
  disabled,
}: {
  choice: CarChoice
  onChange: (c: CarChoice) => void
  /** colours other players already have */
  taken: Set<string>
  disabled?: boolean
}) {
  const spec = CAR_SPECS[choice.type]
  const i = CAR_ORDER.indexOf(choice.type)
  const step = (d: number) => onChange({ ...choice, type: CAR_ORDER[(i + d + CAR_ORDER.length) % CAR_ORDER.length] })

  return (
    <div className={`showroom ${disabled ? 'locked' : ''}`}>
      <div className="stage" style={{ ['--pc' as string]: choice.color }}>
        <Canvas dpr={[1, 2]} camera={{ position: [1.55, 0.95, 1.75], fov: 32 }} gl={{ alpha: true }} onCreated={({ camera }) => camera.lookAt(0, 0.12, 0)}>
          <Suspense fallback={null}>
            <Turntable choice={choice} />
          </Suspense>
        </Canvas>
        <button type="button" className="arrow left" disabled={disabled} onClick={() => step(-1)} aria-label="Previous car">
          ‹
        </button>
        <button type="button" className="arrow right" disabled={disabled} onClick={() => step(1)} aria-label="Next car">
          ›
        </button>
        <div className="stage-name">
          <b>{spec.name}</b>
          <small>
            {i + 1} / {CAR_ORDER.length}
          </small>
        </div>
        {disabled && <div className="stage-lock">Ready ✓ (press Not ready to change car)</div>}
      </div>

      {/* one tab per car */}
      <div className="car-strip" role="tablist">
        {CAR_ORDER.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === choice.type}
            className={`car-tab ${t === choice.type ? 'picked' : ''}`}
            disabled={disabled}
            onClick={() => onChange({ ...choice, type: t })}
          >
            <b>{CAR_SPECS[t].name}</b>
            <small>{CAR_SPECS[t].tag}</small>
          </button>
        ))}
      </div>

      <div className="paint-row">
        <span>Paint</span>
        <div className="colors inline">
          {CAR_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`swatch ${choice.color === c ? 'picked' : ''} ${taken.has(c) ? 'taken' : ''}`}
              style={{ background: c }}
              disabled={disabled || taken.has(c)}
              onClick={() => onChange({ ...choice, color: c })}
              aria-label={`Paint ${c}`}
            />
          ))}
        </div>
      </div>

      <p className="car-blurb">{spec.blurb}</p>
      <StatBars type={choice.type} />
    </div>
  )
}
