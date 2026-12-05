import { Suspense, useLayoutEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { ConvexHullCollider, CuboidCollider, Physics, RigidBody, useAfterPhysicsStep, useBeforePhysicsStep } from '@react-three/rapier'
import { ExtrudeGeometry, Shape, Vector3, type Texture } from 'three'
import { FLOOR_Y } from '../game/constants'
import { useSettings } from '../game/settings'
import { sfx } from '../game/sound'
import { Car } from '../rc/Car'
import { cars, driveCar, heading, setTerrain } from '../rc/drive'
import { humanInput } from '../rc/input'
import { Classroom } from '../scene/Classroom'
import { RoomLights } from '../scene/RoomLights'
import { useClassroomTextures } from '../scene/textures'
import { CheckpointMarker } from './Checkpoint'
import { courseById, courseTerrain, inGate, type Course, type CourseRamp, type Platform } from './course'
import { passGate, respawn, useDash } from './store'

const IDLE = { throttle: 0, steer: 0, boost: false }
const BOARD = { title: 'Desk Dash', line: 'Checkpoints · Jumps · Beat your time' }
const FRAME = '#55625a'

// ------------------------------------------------------------------ the course

function DeskModel({ p, wood }: { p: Platform; wood: Texture | undefined }) {
  const legH = p.y - p.h - FLOOR_Y
  const lx = p.w / 2 - 0.3
  const lz = p.d / 2 - 0.3
  return (
    <RigidBody type="fixed" colliders={false} position={[p.x, p.y, p.z]}>
      <CuboidCollider args={[p.w / 2, p.h / 2, p.d / 2]} position={[0, -p.h / 2, 0]} friction={0.7} restitution={0.15} />
      <mesh key={wood ? 'tex' : 'plain'} position={[0, -p.h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[p.w, p.h, p.d]} />
        <meshStandardMaterial map={wood ?? null} color={wood ? '#ffffff' : '#c08347'} roughness={0.45} />
      </mesh>
      {legH > 0 &&
        [-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <mesh key={`${sx}${sz}`} position={[sx * lx, -p.h - legH / 2, sz * lz]} castShadow>
              <cylinderGeometry args={[0.1, 0.1, legH, 10]} />
              <meshStandardMaterial color={FRAME} metalness={0.5} roughness={0.45} />
            </mesh>
          )),
        )}
    </RigidBody>
  )
}

/** A stack of books: coloured covers with pale page edges. */
function BooksModel({ p }: { p: Platform }) {
  const n = Math.max(1, Math.round(p.h / 0.12))
  const t = p.h / n
  const colors = [p.color ?? '#2e6db4', '#c0392b', '#3b8f4f', '#e0a526']
  return (
    <RigidBody type="fixed" colliders={false} position={[p.x, p.y, p.z]}>
      <CuboidCollider args={[p.w / 2, p.h / 2, p.d / 2]} position={[0, -p.h / 2, 0]} friction={0.6} restitution={0.15} />
      {Array.from({ length: n }, (_, i) => (
        <group key={i} position={[(i % 2 ? 0.03 : -0.03), -p.h + t * (i + 0.5), 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[p.w, t * 0.98, p.d]} />
            <meshStandardMaterial color={colors[i % colors.length]} roughness={0.7} />
          </mesh>
          <mesh position={[0, 0, p.d / 2 + 0.002]}>
            <planeGeometry args={[p.w * 0.94, t * 0.7]} />
            <meshStandardMaterial color="#f4efe0" roughness={0.9} />
          </mesh>
        </group>
      ))}
    </RigidBody>
  )
}

function RampModel({ r }: { r: CourseRamp }) {
  const { geo, hull } = useMemo(() => {
    const s = new Shape()
    s.moveTo(-r.len / 2, 0)
    s.lineTo(r.len / 2, 0)
    s.lineTo(r.len / 2, r.h)
    s.closePath()
    const g = new ExtrudeGeometry(s, { depth: r.w, bevelEnabled: false })
    // shape x → along the ramp (local +z), shape z → across it, centred
    g.rotateY(-Math.PI / 2)
    g.translate(r.w / 2, 0, 0)
    const pts: number[] = []
    for (const sx of [-1, 1]) pts.push(sx * (r.w / 2), 0, -r.len / 2, sx * (r.w / 2), 0, r.len / 2, sx * (r.w / 2), r.h, r.len / 2)
    return { geo: g, hull: new Float32Array(pts) }
  }, [r])
  const slope = Math.atan2(r.h, r.len)
  const hyp = Math.hypot(r.h, r.len)
  return (
    <RigidBody type="fixed" colliders={false} position={[r.x, r.y, r.z]} rotation={[0, r.yaw, 0]}>
      <ConvexHullCollider args={[hull]} friction={0.4} restitution={0.05} />
      <mesh geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial color={r.color} roughness={0.55} />
      </mesh>
      {[-0.25, 0.1].map((t, i) => (
        <mesh key={i} position={[0, r.h / 2 + t * r.h + 0.006, t * r.len]} rotation={[-Math.PI / 2 - slope, 0, 0]}>
          <planeGeometry args={[r.w * 0.7, hyp * 0.08]} />
          <meshStandardMaterial color="#fff6d8" roughness={0.6} />
        </mesh>
      ))}
    </RigidBody>
  )
}

function CourseModel({ c }: { c: Course }) {
  const tex = useClassroomTextures(BOARD)
  const passed = useDash((s) => s.passed)
  const n = c.checkpoints.length
  return (
    <>
      {c.platforms.map((p, i) => (p.kind === 'desk' ? <DeskModel key={i} p={p} wood={tex?.wood} /> : <BooksModel key={i} p={p} />))}
      {c.ramps.map((r, i) => (
        <RampModel key={i} r={r} />
      ))}
      {c.checkpoints.map((g, i) => (
        <CheckpointMarker key={i} g={g} state={i === passed ? 'next' : i === passed + 1 ? 'after' : 'hidden'} toward={c.checkpoints[i + 1] ?? c.finish} />
      ))}
      <CheckpointMarker g={c.finish} finish state={passed >= n ? 'next' : passed === n - 1 ? 'after' : 'hidden'} />
      <Classroom tex={tex} room={c.room} spread={c.spread} />
    </>
  )
}

// ------------------------------------------------------------------ driving

/** Your car each physics step: drive, pass gates, and back to the last gate after a fall. */
function Driver({ c }: { c: Course }) {
  const fallen = useRef<unknown>(null)
  useBeforePhysicsStep((world) => {
    const car = cars[0]
    if (!car) return
    const s = useDash.getState()
    const input = s.mode === 'running' ? humanInput(0, 1) : IDLE
    if (driveCar(car, input, world.timestep, performance.now()) === 'boost') sfx.boost()
  })
  useAfterPhysicsStep(() => {
    const car = cars[0]
    const s = useDash.getState()
    if (!car || s.mode !== 'running') return
    const p = car.body.translation()
    const next = s.passed < c.checkpoints.length ? c.checkpoints[s.passed] : c.finish
    if (inGate(next, p.x, p.y, p.z)) {
      if (next === c.finish) sfx.matchWin()
      else sfx.tick()
      passGate()
    }
    if (p.y < c.killY && fallen.current !== car.body) {
      fallen.current = car.body
      sfx.fall()
      respawn(true)
    }
  })
  return null
}

// ------------------------------------------------------------------ camera

const BACK = 2.9
const UP = 1.35
const AHEAD = 1.5
/** Showroom (start menu): how far out and up the camera circles, and how fast (rad/s). */
const SHOW_R = 2.6
const SHOW_UP = 0.85
const SHOW_SPIN = 0.25
/** Width of the menu panel down the left (matches .dash-side). */
const panelWidth = (w: number) => Math.min(400, w * 0.44)

/**
 * Start menu: circles your car like a showroom, framing it in the part of the screen the
 * menu doesn't cover. Driving: rides behind the car. Going from one to the other glides;
 * a restart at a checkpoint jumps straight behind the car.
 */
function DashCamera() {
  const yaw = useRef(0)
  const orbit = useRef(Math.PI * 0.8)
  const look = useRef(new Vector3())
  const goal = useRef(new Vector3())
  const fwd = useRef(new Vector3())
  const right = useRef(new Vector3())
  const body = useRef<unknown>(null)
  useFrame(({ camera, size }, dt) => {
    const car = cars[0]
    if (!car) return
    const p = car.body.translation()
    const mode = useDash.getState().mode
    const fresh = body.current !== car.body
    body.current = car.body

    if (mode === 'menu') {
      orbit.current += dt * SHOW_SPIN
      goal.current.set(p.x + Math.sin(orbit.current) * SHOW_R, p.y + SHOW_UP, p.z + Math.cos(orbit.current) * SHOW_R)
      camera.position.lerp(goal.current, 1 - Math.exp(-3 * dt))
      // Aim a little left of the car so it sits in the middle of the free part of the screen.
      fwd.current.set(p.x - camera.position.x, 0, p.z - camera.position.z)
      const dist = fwd.current.length() || 1
      right.current.set(-fwd.current.z, 0, fwd.current.x).divideScalar(dist)
      const cam = camera as typeof camera & { fov: number; aspect: number }
      const halfX = Math.tan(((cam.fov ?? 60) * Math.PI) / 360) * (cam.aspect ?? size.width / size.height)
      const shift = (panelWidth(size.width) / size.width) * dist * halfX
      look.current.set(p.x - right.current.x * shift, p.y + 0.2, p.z - right.current.z * shift)
      camera.lookAt(look.current)
      yaw.current = heading(car.body).yaw
      return
    }

    const snap = fresh && mode === 'running'
    if (snap) yaw.current = heading(car.body).yaw
    else if (!car.loose) yaw.current += wrap(heading(car.body).yaw - yaw.current) * (1 - Math.exp(-4 * dt))
    const fx = Math.sin(yaw.current)
    const fz = Math.cos(yaw.current)
    goal.current.set(p.x - fx * BACK, p.y + UP, p.z - fz * BACK)
    const k = snap ? 1 : 1 - Math.exp(-(mode === 'countdown' ? 2.5 : 6) * dt)
    camera.position.lerp(goal.current, k)
    look.current.lerp(goal.current.set(p.x + fx * AHEAD, p.y + 0.25, p.z + fz * AHEAD), snap ? 1 : Math.min(1, k * 1.5))
    camera.lookAt(look.current)
  })
  return null
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

// ------------------------------------------------------------------ scene

export function DashScene() {
  const courseId = useDash((s) => s.courseId)
  const car = useDash((s) => s.car)
  const spawn = useDash((s) => s.spawn)
  const life = useDash((s) => s.life)
  const high = useSettings((s) => s.quality === 'high')
  const c = courseById(courseId)

  // The car drives on this course's desks instead of RC Sumo's (set and undone together, so a
  // remount, e.g. React's dev double-mount, can't leave the car on RC Sumo's desk).
  useLayoutEffect(() => {
    setTerrain(courseTerrain(c))
    return () => setTerrain(null)
  }, [c])

  return (
    <Canvas shadows={high} dpr={high ? [1, 2] : 1} camera={{ position: [spawn.x, spawn.y + UP, spawn.z - BACK], fov: 60 }} style={{ touchAction: 'none' }}>
      <RoomLights span={16} />
      <DashCamera />
      <Suspense fallback={null}>
        <Physics gravity={[0, -9.81, 0]}>
          <CourseModel c={c} />
          <Car key={`${c.id}-${life}-${car.type}-${car.color}`} index={0} choice={car} position={[spawn.x, spawn.y, spawn.z]} yaw={spawn.yaw} />
          <Driver c={c} />
        </Physics>
      </Suspense>
    </Canvas>
  )
}
