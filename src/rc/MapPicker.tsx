import { MAP_ORDER, MAPS, type MapId } from './maps'

/** Little top-down sketch of a map: the desk, its holes, ramps and blocks. */
function MapSketch({ id }: { id: MapId }) {
  const m = MAPS[id]
  const s = 72 / Math.max(m.w, m.d * 1.6)
  const W = m.w * s
  const D = m.d * s
  return (
    <svg className="map-sketch" viewBox={`${-W / 2 - 2} ${-D / 2 - 2} ${W + 4} ${D + 4}`} aria-hidden>
      <rect x={-W / 2} y={-D / 2} width={W} height={D} rx={1.5} fill="#c8894c" stroke="#7a4a22" strokeWidth={1} />
      {m.holes.map((h, i) => (
        <rect key={`h${i}`} x={(h.x - h.w / 2) * s} y={(h.z - h.d / 2) * s} width={h.w * s} height={h.d * s} fill="#2b2620" />
      ))}
      {m.ramps.map((r, i) => (
        <rect
          key={`r${i}`}
          x={-r.w * s * 0.5}
          y={-r.len * s * 0.5}
          width={r.w * s}
          height={r.len * s}
          fill={r.color}
          transform={`translate(${r.x * s} ${r.z * s}) rotate(${(-r.yaw * 180) / Math.PI})`}
        />
      ))}
      {m.blocks.map((k, i) => (
        <rect key={`b${i}`} x={(k.x - k.w / 2) * s} y={(k.z - k.d / 2) * s} width={k.w * s} height={k.d * s} fill={k.color} />
      ))}
    </svg>
  )
}

/** Choose the arena: one card per map. */
export function MapPicker({ value, onChange, disabled }: { value: MapId; onChange: (m: MapId) => void; disabled?: boolean }) {
  return (
    <div className="map-pick" role="radiogroup" aria-label="Map">
      {MAP_ORDER.map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={id === value}
          className={`map-card ${id === value ? 'picked' : ''}`}
          disabled={disabled && id !== value}
          title={MAPS[id].blurb}
          onClick={() => !disabled && onChange(id)}
        >
          <MapSketch id={id} />
          <b>{MAPS[id].name}</b>
        </button>
      ))}
    </div>
  )
}
