/**
 * Good-looking RC cars, built from code (no model files to load).
 * Every car is drawn facing +z, standing on y = 0, inside the car type's size box.
 */
import { Suspense, useMemo, type ReactNode } from 'react'
import { CanvasTexture, ExtrudeGeometry, Quaternion, Shape, SRGBColorSpace, Vector3, type MeshStandardMaterial } from 'three'
import { CAR_SPECS, wheelSetup, type CarSpec, type CarType } from './cars'
import { GlbCar, GlbCarPlaceholder } from './glbCar'

const RUBBER = '#1c1c20'
const PLASTIC = '#2a2a30'
const CHROME = '#d9dde3'

// ---------------------------------------------------------------- materials

export function Paint({ color }: { color: string }) {
  return <meshPhysicalMaterial color={color} roughness={0.32} metalness={0.15} clearcoat={1} clearcoatRoughness={0.12} />
}
const Plastic = () => <meshStandardMaterial color={PLASTIC} roughness={0.7} />
const Chrome = () => <meshStandardMaterial color={CHROME} metalness={0.9} roughness={0.22} />
const Glass = () => <meshPhysicalMaterial color="#1b2a3a" roughness={0.05} metalness={0.4} clearcoat={1} transparent opacity={0.85} />

// ---------------------------------------------------------------- helpers

type P = [number, number]

/** Draw a closed outline through (z, y) points. */
const polyline = (points: P[]) => (s: Shape) => {
  s.moveTo(points[0][0], points[0][1])
  for (const [z, y] of points.slice(1)) s.lineTo(z, y)
  s.closePath()
}

/**
 * A side profile drawn in (z, y), extruded across the car's width with rounded edges.
 * `key` must change whenever the drawing does (the car's size).
 */
function useProfile(key: string, width: number, bevel: number, draw: (s: Shape) => void) {
  return useMemo(() => {
    const s = new Shape()
    draw(s)
    const depth = Math.max(0.01, width - bevel * 2)
    const g = new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 })
    // Shape x → car length (z); extrusion → car width (x), centred.
    g.translate(0, 0, -depth / 2)
    g.rotateY(-Math.PI / 2)
    g.computeVertexNormals()
    return g
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, width, bevel])
}

const UP = new Vector3(0, 1, 0)
/** A round tube from a to b (roll cages, bull bars, struts). */
function Tube({ a, b, r = 0.014, children }: { a: [number, number, number]; b: [number, number, number]; r?: number; children?: ReactNode }) {
  const key = `${a}|${b}`
  const { pos, quat, len } = useMemo(() => {
    const va = new Vector3(...a)
    const vb = new Vector3(...b)
    const d = vb.clone().sub(va)
    return { pos: va.add(vb).multiplyScalar(0.5), quat: new Quaternion().setFromUnitVectors(UP, d.clone().normalize()), len: d.length() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return (
    <mesh position={pos} quaternion={quat} castShadow>
      <cylinderGeometry args={[r, r, len, 8]} />
      {children ?? <Plastic />}
    </mesh>
  )
}

/** The player's racing number in a white roundel, for the car's sides. */
function useNumberTexture(n: number, color: string) {
  return useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.arc(64, 64, 58, 0, Math.PI * 2)
    g.fill()
    g.lineWidth = 8
    g.strokeStyle = '#1c1c20'
    g.stroke()
    g.fillStyle = color
    g.font = 'bold 84px "Permanent Marker", "Arial Black", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(String(n), 64, 70)
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    return t
  }, [n, color])
}

function Roundels({ n, color, x, y, z, size }: { n: number; color: string; x: number; y: number; z: number; size: number }) {
  const tex = useNumberTexture(n, color)
  return (
    <>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * x, y, z]} rotation={[0, (s * Math.PI) / 2, 0]}>
          <circleGeometry args={[size, 24]} />
          <meshStandardMaterial map={tex} roughness={0.4} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
      ))}
    </>
  )
}

/** Head- and tail-lights. The tail-light material is handed back so it can glow when braking. */
function Lights({
  front,
  rear,
  onTail,
  size = 0.035,
}: {
  front: [number, number, number][]
  rear: [number, number, number][]
  onTail: (m: MeshStandardMaterial | null) => void
  size?: number
}) {
  return (
    <>
      {front.map((p, i) => (
        <mesh key={`f${i}`} position={p}>
          <boxGeometry args={[size * 1.6, size, 0.02]} />
          <meshStandardMaterial color="#fffbe6" emissive="#fff3b0" emissiveIntensity={1.6} />
        </mesh>
      ))}
      {rear.map((p, i) => (
        <mesh key={`r${i}`} position={p}>
          <boxGeometry args={[size * 1.6, size * 0.8, 0.02]} />
          <meshStandardMaterial ref={i === 0 ? onTail : undefined} color="#ff3b3b" emissive="#ff1a1a" emissiveIntensity={0.6} />
        </mesh>
      ))}
    </>
  )
}

// ---------------------------------------------------------------- wheels

/** A tyre with a spoked rim and a hub in the car's colour. Axle along x; `side` is -1 (left) or 1 (right). */
export function WheelModel({ r, width, side, knobby, color }: { r: number; width: number; side: number; knobby: boolean; color: string }) {
  const knobs = knobby ? 14 : 0
  const tyreR = knobby ? r * 0.9 : r
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[tyreR, tyreR, width, 24]} />
        <meshStandardMaterial color={RUBBER} roughness={0.95} />
      </mesh>
      {/* rounded tyre shoulders */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[(s * width) / 2, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[tyreR * 0.86, tyreR * 0.14, 8, 24]} />
          <meshStandardMaterial color={RUBBER} roughness={0.95} />
        </mesh>
      ))}
      {/* knobbly tread */}
      {Array.from({ length: knobs }, (_, i) => {
        const a = (i / knobs) * Math.PI * 2
        return (
          <mesh key={i} position={[0, Math.cos(a) * (r * 0.93), Math.sin(a) * (r * 0.93)]} rotation={[a, 0, 0]}>
            <boxGeometry args={[width * (i % 2 ? 0.95 : 0.7), r * 0.14, r * 0.22]} />
            <meshStandardMaterial color={RUBBER} roughness={0.95} />
          </mesh>
        )
      })}
      {/* rim, on the outside face */}
      <group position={[(side * width) / 2, 0, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[tyreR * 0.62, tyreR * 0.62, 0.012, 20]} />
          <Chrome />
        </mesh>
        {Array.from({ length: 5 }, (_, i) => (
          <mesh key={i} position={[side * 0.008, 0, 0]} rotation={[(i / 5) * Math.PI * 2, 0, 0]}>
            <boxGeometry args={[0.01, tyreR * 1.1, tyreR * 0.14]} />
            <meshStandardMaterial color="#9aa1ab" metalness={0.8} roughness={0.3} />
          </mesh>
        ))}
        <mesh position={[side * 0.012, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[tyreR * 0.18, tyreR * 0.18, 0.012, 12]} />
          <Paint color={color} />
        </mesh>
      </group>
    </group>
  )
}

// ---------------------------------------------------------------- bodies

interface BodyProps {
  spec: CarSpec
  color: string
  number: number
  onTail: (m: MeshStandardMaterial | null) => void
}

/** Low open-wheeler: curved wedge body, bubble canopy, side pods, big rear wing. */
function Racer({ spec, color, number, onTail }: BodyProps) {
  const [w, h, l] = spec.size
  const y0 = spec.wheel * 0.55
  const bw = w * 0.62
  const body = useProfile(`racer${w}${h}${l}`, bw, 0.03, (s) => {
    s.moveTo(-l / 2 + 0.04, 0)
    s.lineTo(-l / 2 + 0.02, h * 0.85)
    s.lineTo(-l * 0.12, h * 0.95)
    s.quadraticCurveTo(l * 0.18, h * 0.9, l * 0.3, h * 0.55)
    s.quadraticCurveTo(l * 0.44, h * 0.2, l / 2 - 0.02, h * 0.12)
    s.lineTo(l / 2 - 0.04, 0)
    s.closePath()
  })
  return (
    <group position={[0, y0, 0]}>
      <mesh geometry={body} castShadow>
        <Paint color={color} />
      </mesh>
      {/* side pods between the wheels */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (bw / 2 + 0.05), h * 0.32, -l * 0.04]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <capsuleGeometry args={[h * 0.3, l * 0.32, 4, 10]} />
          <Paint color={color} />
        </mesh>
      ))}
      {/* bubble canopy */}
      <mesh position={[0, h * 0.92, -l * 0.04]} scale={[bw * 0.42, h * 0.75, l * 0.2]}>
        <sphereGeometry args={[1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <Glass />
      </mesh>
      {/* white racing stripe over the nose */}
      <mesh position={[0, h * 0.9, l * 0.08]} rotation={[-0.12, 0, 0]}>
        <boxGeometry args={[bw * 0.22, 0.012, l * 0.2]} />
        <meshStandardMaterial color="#ffffff" roughness={0.4} />
      </mesh>
      {/* front splitter */}
      <mesh position={[0, 0.01, l / 2 - 0.02]}>
        <boxGeometry args={[w * 0.95, 0.018, 0.09]} />
        <Plastic />
      </mesh>
      {/* rear wing: plate, endplates, struts */}
      <group position={[0, h * 1.55, -l / 2 + 0.07]}>
        <mesh rotation={[0.18, 0, 0]} castShadow>
          <boxGeometry args={[w * 0.98, 0.02, 0.15]} />
          <Paint color={color} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[(s * w * 0.98) / 2, -0.02, 0]}>
            <boxGeometry args={[0.012, 0.08, 0.17]} />
            <Plastic />
          </mesh>
        ))}
        {[-1, 1].map((s) => (
          <Tube key={`st${s}`} a={[s * bw * 0.25, -h * 0.7, 0.02]} b={[s * bw * 0.25, 0, 0]} r={0.01} />
        ))}
      </group>
      {/* twin exhausts */}
      {[-1, 1].map((s) => (
        <mesh key={`ex${s}`} position={[s * 0.05, h * 0.35, -l / 2 - 0.005]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.018, 0.022, 0.06, 10]} />
          <Chrome />
        </mesh>
      ))}
      <Lights
        front={[-1, 1].map((s) => [s * bw * 0.3, h * 0.2, l / 2 - 0.035])}
        rear={[-1, 1].map((s) => [s * bw * 0.32, h * 0.62, -l / 2 + 0.005])}
        onTail={onTail}
        size={0.03}
      />
      <Roundels n={number} color={color} x={bw / 2 + 0.05 + h * 0.3 + 0.002} y={h * 0.32} z={-l * 0.04} size={h * 0.26} />
    </group>
  )
}

/** Dune buggy: open tub, tube roll cage, a little driver, engine out back. */
function Buggy({ spec, color, number, onTail }: BodyProps) {
  const [w, h, l] = spec.size
  const y0 = spec.wheel * 0.75
  const bw = w * 0.7
  const tub = useProfile(
    `buggy${w}${h}${l}`,
    bw,
    0.03,
    polyline([
      [-l * 0.38, 0],
      [-l * 0.42, h * 0.75],
      [l * 0.1, h * 0.75],
      [l * 0.44, h * 0.4],
      [l * 0.47, 0],
    ]),
  )
  const top = h * 0.75
  const cageH = h * 1.7
  const ry = top + cageH
  const cx = bw * 0.42
  return (
    <group position={[0, y0, 0]}>
      <mesh geometry={tub} castShadow>
        <Paint color={color} />
      </mesh>
      {/* seat + driver */}
      <mesh position={[0, top + 0.04, -l * 0.08]}>
        <boxGeometry args={[bw * 0.5, 0.08, 0.14]} />
        <Plastic />
      </mesh>
      <mesh position={[0, top + 0.13, -l * 0.06]} castShadow>
        <sphereGeometry args={[0.075, 18, 14]} />
        <meshPhysicalMaterial color="#ffffff" clearcoat={1} roughness={0.25} />
      </mesh>
      <mesh position={[0, top + 0.135, -l * 0.06 + 0.055]} rotation={[0, 0, 0]}>
        <boxGeometry args={[0.1, 0.035, 0.03]} />
        <Glass />
      </mesh>
      {/* roll cage */}
      {[-1, 1].flatMap((s) => [
        <Tube key={`a${s}`} a={[s * cx, top, l * 0.12]} b={[s * cx * 0.85, ry, -l * 0.02]} />,
        <Tube key={`b${s}`} a={[s * cx, top, -l * 0.3]} b={[s * cx * 0.85, ry, -l * 0.18]} />,
        <Tube key={`c${s}`} a={[s * cx * 0.85, ry, -l * 0.02]} b={[s * cx * 0.85, ry, -l * 0.18]} />,
        <Tube key={`d${s}`} a={[s * cx, top, -l * 0.3]} b={[s * cx, top * 0.6, -l * 0.46]} />,
      ])}
      <Tube a={[-cx * 0.85, ry, -l * 0.02]} b={[cx * 0.85, ry, -l * 0.02]} />
      <Tube a={[-cx * 0.85, ry, -l * 0.18]} b={[cx * 0.85, ry, -l * 0.18]} />
      {/* front bumper bar */}
      <Tube a={[-bw * 0.5, h * 0.25, l * 0.5]} b={[bw * 0.5, h * 0.25, l * 0.5]} r={0.016} />
      {[-1, 1].map((s) => (
        <Tube key={`fb${s}`} a={[s * bw * 0.4, h * 0.25, l * 0.5]} b={[s * bw * 0.35, h * 0.35, l * 0.4]} r={0.012} />
      ))}
      {/* engine + exhaust */}
      <mesh position={[0, top + 0.03, -l * 0.4]} castShadow>
        <boxGeometry args={[bw * 0.55, 0.1, 0.12]} />
        <meshStandardMaterial color="#3c3c44" metalness={0.6} roughness={0.45} />
      </mesh>
      <mesh position={[bw * 0.18, top + 0.1, -l * 0.46]} rotation={[Math.PI / 2.4, 0, 0]}>
        <cylinderGeometry args={[0.018, 0.018, 0.12, 10]} />
        <Chrome />
      </mesh>
      {/* suspension struts to the wheels */}
      {[-1, 1].flatMap((s) =>
        [-1, 1].map((f) => (
          <Tube key={`sh${s}${f}`} a={[s * bw * 0.45, top * 0.9, f * l * 0.3]} b={[s * (w / 2 + 0.01), 0, f * (l / 2 - spec.wheel * 0.95)]} r={0.01}>
            <meshStandardMaterial color="#e0b420" metalness={0.5} roughness={0.4} />
          </Tube>
        )),
      )}
      <Lights
        front={[-1, 1].map((s) => [s * bw * 0.25, h * 0.5, l * 0.455])}
        rear={[-1, 1].map((s) => [s * bw * 0.35, h * 0.5, -l * 0.415])}
        onTail={onTail}
        size={0.028}
      />
      <Roundels n={number} color={color} x={bw / 2 + 0.002} y={h * 0.4} z={l * 0.08} size={h * 0.28} />
    </group>
  )
}

/** Monster pickup: raised cab and bed, windows, roof light bar, bull bar. */
function Truck({ spec, color, number, onTail }: BodyProps) {
  const [w, h, l] = spec.size
  const y0 = spec.wheel * 0.95
  const bw = w * 0.9
  const roof = h * 1.45
  const shell = useProfile(
    `truck${w}${h}${l}`,
    bw,
    0.035,
    polyline([
      [-l / 2 + 0.02, 0],
      [-l / 2 + 0.02, h * 0.8],
      [-l * 0.08, h * 0.8],
      [-l * 0.08, roof],
      [l * 0.12, roof],
      [l * 0.22, h * 0.92],
      [l / 2 - 0.03, h * 0.82],
      [l / 2 - 0.02, 0],
    ]),
  )
  return (
    <group position={[0, y0, 0]}>
      {/* chassis rails under the body */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * bw * 0.3, -0.03, 0]}>
          <boxGeometry args={[0.05, 0.05, l * 0.9]} />
          <Plastic />
        </mesh>
      ))}
      <mesh geometry={shell} castShadow>
        <Paint color={color} />
      </mesh>
      {/* bed liner */}
      <mesh position={[0, h * 0.8 + 0.001, -l * 0.29]}>
        <boxGeometry args={[bw * 0.86, 0.01, l * 0.38]} />
        <meshStandardMaterial color="#202024" roughness={0.9} />
      </mesh>
      {/* side windows + windscreen */}
      <mesh position={[0, roof - h * 0.27, l * 0.025]}>
        <boxGeometry args={[bw + 0.006, h * 0.34, l * 0.17]} />
        <Glass />
      </mesh>
      <mesh position={[0, (roof + h * 0.92) / 2 + 0.005, l * 0.17 + 0.018]} rotation={[-Math.atan2(l * 0.1, roof - h * 0.92), 0, 0]}>
        <boxGeometry args={[bw * 0.86, (roof - h * 0.92) * 1.05, 0.012]} />
        <Glass />
      </mesh>
      {/* roof light bar */}
      <mesh position={[0, roof + 0.045, l * 0.04]}>
        <boxGeometry args={[bw * 0.8, 0.03, 0.04]} />
        <Plastic />
      </mesh>
      {Array.from({ length: 4 }, (_, i) => (
        <mesh key={i} position={[(i - 1.5) * bw * 0.18, roof + 0.045, l * 0.04 + 0.021]}>
          <boxGeometry args={[0.045, 0.022, 0.005]} />
          <meshStandardMaterial color="#fff6cc" emissive="#ffe27a" emissiveIntensity={1.4} />
        </mesh>
      ))}
      {/* grille + bull bar */}
      <mesh position={[0, h * 0.45, l / 2 - 0.012]}>
        <boxGeometry args={[bw * 0.6, h * 0.35, 0.02]} />
        <Chrome />
      </mesh>
      <Tube a={[-bw * 0.48, h * 0.2, l / 2 + 0.03]} b={[bw * 0.48, h * 0.2, l / 2 + 0.03]} r={0.018}>
        <Chrome />
      </Tube>
      <Tube a={[-bw * 0.3, h * 0.65, l / 2 + 0.03]} b={[bw * 0.3, h * 0.65, l / 2 + 0.03]} r={0.015}>
        <Chrome />
      </Tube>
      {[-1, 1].map((s) => (
        <Tube key={s} a={[s * bw * 0.3, h * 0.65, l / 2 + 0.03]} b={[s * bw * 0.38, h * 0.2, l / 2 + 0.03]} r={0.015}>
          <Chrome />
        </Tube>
      ))}
      {/* side steps */}
      {[-1, 1].map((s) => (
        <mesh key={`st${s}`} position={[s * (bw / 2 + 0.03), 0.02, l * 0.03]}>
          <boxGeometry args={[0.05, 0.02, l * 0.26]} />
          <Chrome />
        </mesh>
      ))}
      <Lights
        front={[-1, 1].map((s) => [s * bw * 0.4, h * 0.6, l / 2 - 0.01])}
        rear={[-1, 1].map((s) => [s * bw * 0.42, h * 0.55, -l / 2 + 0.01])}
        onTail={onTail}
        size={0.04}
      />
      <Roundels n={number} color={color} x={bw / 2 + 0.004} y={h * 0.42} z={-l * 0.02} size={h * 0.28} />
    </group>
  )
}

export function CarBody({ type, ...props }: BodyProps & { type: CarType }) {
  if (type === 'racer') return <Racer {...props} />
  if (type === 'buggy') return <Buggy {...props} />
  return <Truck {...props} />
}

/** A whole car with no physics, standing on y = 0 (for the garage preview). */
export function CarDisplay({ type, color, number = 1 }: { type: CarType; color: string; number?: number }) {
  const spec = CAR_SPECS[type]
  if (spec.model)
    return (
      <Suspense fallback={<GlbCarPlaceholder spec={spec} color={color} />}>
        <GlbCar spec={spec} color={color} />
      </Suspense>
    )
  const wheel = wheelSetup(type, spec)
  return (
    <group>
      <CarBody type={type} spec={spec} color={color} number={number} onTail={() => {}} />
      {[-1, 1].flatMap((sz) =>
        [-1, 1].map((sx) => (
          <group key={`${sx}${sz}`} position={[sx * wheel.x, wheel.r, sz * wheel.z]} rotation={[0, sz > 0 ? 0.3 : 0, 0]}>
            <WheelModel r={wheel.r} width={wheel.width} side={sx} knobby={wheel.knobby} color={color} />
          </group>
        )),
      )}
    </group>
  )
}
