import { Suspense, useEffect, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import { OrbitControls } from '@react-three/drei'
import { Physics, useAfterPhysicsStep, useBeforePhysicsStep } from '@react-three/rapier'
import { useSettings } from '../game/settings'
import { sfx } from '../game/sound'
import { FLOOR_Y } from '../game/constants'
import { Desk } from '../scene/Desk'
import { ArenaDesk } from './ArenaDesk'
import { RoomLights } from '../scene/RoomLights'
import { Car } from './Car'
import { followIndex, useRcCam } from './camera'
import { BLAME_MS, carSpawns, cars, cpuInput, driveCar, FALL_Y, heading } from './drive'
import { humanInput } from './input'
import { arena, MAPS, type MapId, type RcMap } from './maps'
import { hostTick, useRcNet } from './net/room'
import { sendInput } from './net/link'
import { applySnapshot, carState, followCar, makeSnapshot, net, remoteInput, roundKey } from './net/sync'
import { knockOut, useRc } from './store'

const IDLE = { throttle: 0, steer: 0, boost: false }

let guestSteps = 0

/**
 * Guest: read my controls, count boost presses, and send them to the host (~30 a second).
 * In 'own' mode my car's state goes with them: my screen is the truth for my car.
 */
function guestControls(live: boolean, mine: number, key: number) {
  const raw = humanInput(0, 1)
  const pressed = raw.boost && !net.lastBoostHeld
  net.lastBoostHeld = raw.boost
  if (pressed && live) net.boostCount++
  const { code } = useRcNet.getState()
  if (code && ++guestSteps % 2 === 0) {
    const car = mine >= 0 ? cars[mine] : null
    const own = net.sync === 'own' && car ? { cs: carState(car), k: key, l: net.latency, n: Date.now() } : {}
    sendInput(code, net.me, { th: raw.throttle, st: raw.steer, bc: net.boostCount, hb: raw.handbrake ? 1 : 0, ...own })
  }
  return { throttle: raw.throttle, steer: raw.steer, boost: pressed, handbrake: raw.handbrake }
}

/** Host, 'own' mode: which guest owns each car (undefined: I do, or it's a CPU). */
function guestOwners(seats: { cpu: boolean; uid?: string }[]) {
  if (net.role !== 'host' || net.sync !== 'own') return []
  return seats.map((seat) => (!seat.cpu && seat.uid && seat.uid !== net.me ? seat.uid : undefined))
}

/**
 * Reads everyone's controls and drives every car, every physics step.
 *   local: this screen's keyboards/touch + CPUs.
 *   host:  my controls, the guests' (sent over the network) + CPUs; snapshots go out after each step.
 *          'own' mode: each guest's car follows that guest's own reports instead (see sync.ts).
 *   guest: my controls for my car, the host's last-known controls for the rest, corrected by snapshots.
 */
function Driver() {
  useBeforePhysicsStep((world) => {
    const s = useRc.getState()
    const live = s.mode === 'playing' || s.mode === 'roundOver' || s.mode === 'matchOver'
    const now = performance.now()
    const role = net.role
    const key = roundKey(s.matchId, s.round)

    if (role === 'guest') {
      const mine = s.seats.findIndex((x) => x.uid === net.me)
      const snap = net.pending
      net.pending = null
      if (snap && snap.k === key) applySnapshot(snap, mine)
      const myInput = guestControls(live && mine >= 0 && s.alive[mine], mine, key)
      s.seats.forEach((_, i) => {
        const car = cars[i]
        if (!car) return
        if (!live || !s.alive[i]) return void driveCar(car, IDLE, world.timestep, now)
        const input = i === mine ? myInput : (net.snapInputs[i] ?? IDLE)
        if (driveCar(car, input, world.timestep, now) === 'boost' && i === mine) sfx.boost()
      })
      return
    }

    const humans = role === 'host' ? 1 : s.seats.filter((x) => !x.cpu).length
    const owners = guestOwners(s.seats)
    let human = 0
    s.seats.forEach((seat, i) => {
      const car = cars[i]
      if (!car) return
      const n = seat.cpu ? -1 : human++
      // 'own' mode: a guest's car follows that guest's reports, driven between them by their last stick.
      const owner = owners[i]
      if (owner) {
        const o = net.owned.get(owner)
        const current = o && o.k === key ? o : null
        if (current?.fresh) {
          followCar(car, current.cs, current.l)
          current.fresh = false
        }
        driveCar(car, live && s.alive[i] && current ? { throttle: current.cs[13], steer: current.cs[14], boost: false, handbrake: current.cs[16] === 1 } : IDLE, world.timestep, now)
        return
      }
      if (!live || !s.alive[i]) {
        driveCar(car, IDLE, world.timestep, now)
        return
      }
      const input = seat.cpu
        ? cpuInput(i, s.alive, now)
        : role === 'host'
          ? seat.uid === net.me
            ? humanInput(0, 1)
            : remoteInput(seat.uid)
          : humanInput(n, humans)
      if (driveCar(car, input, world.timestep, now) === 'boost') sfx.boost()
    })
  })

  useAfterPhysicsStep(() => {
    const s = useRc.getState()
    const now = performance.now()
    const key = roundKey(s.matchId, s.round)
    const owners = guestOwners(s.seats)
    if (net.role === 'host') hostTick(() => makeSnapshot(key, owners))
    // Only the local game or the host decides who fell off.
    const scoring = net.role !== 'guest' && (s.mode === 'playing' || s.mode === 'roundOver')
    cars.forEach((car, i) => {
      if (!car) return
      let y = car.body.translation().y
      // Fallen cars that slipped past the floor: stop simulating them.
      if (y < FLOOR_Y - 2 && car.body.isEnabled()) car.body.setEnabled(false)
      if (!scoring || !s.alive[i]) return
      // 'own' mode: a guest's car is out when its owner's screen says it fell, not when my guess does.
      const owner = owners[i]
      if (owner) {
        const o = net.owned.get(owner)
        if (!o || o.k !== key) return
        y = o.cs[1]
      }
      if (y < FALL_Y) {
        const hit = car.lastHit && now - car.lastHit.at < BLAME_MS ? car.lastHit.by : null
        knockOut(i, hit)
      }
    })
  })
  return null
}

function useArena(map: RcMap) {
  arena.map = map
}

/** Move the camera to the map's view when the map changes. */
function CameraFor({ map }: { map: MapId }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as { update?: () => void } | null
  useEffect(() => {
    camera.position.set(...MAPS[map].camera)
    controls?.update?.()
  }, [map, camera, controls])
  return null
}

const ORBIT_TARGET = new Vector3(0, 0, -0.3)
/** Behind and above the car, and how far ahead of it to look. */
const BACK = 2.7
const UP = 1.25
const AHEAD = 1.4
const FOLLOW_FOV = 58
const ORBIT_FOV = 45

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/**
 * Third-person camera: rides behind your car while you drive, then glides back to
 * the overview (and hands over to the orbit controls) when you're out or switch it off.
 */
function CameraRig({ map }: { map: RcMap }) {
  const phase = useRef<'orbit' | 'follow' | 'return'>('orbit')
  const yaw = useRef(0)
  const look = useRef(new Vector3())
  const goal = useRef(new Vector3())

  useFrame((three, dt) => {
    const camera = three.camera as typeof three.camera & { fov: number; updateProjectionMatrix: () => void }
    const controls = three.controls as unknown as { enabled: boolean; update: () => void } | null
    const s = useRc.getState()
    const i = followIndex(s)
    const car = i >= 0 ? cars[i] : null
    const p = car?.body.translation()
    const playing = s.mode === 'countdown' || s.mode === 'playing' || s.mode === 'roundOver'
    // Keep watching your car fall for a moment after it's knocked off.
    const follow = !!car && !!p && useRcCam.getState().follow && playing && (s.alive[i] || p.y > -2.5)
    const k = 1 - Math.exp(-6 * dt)
    const cam = camera

    if (follow && car && p) {
      if (phase.current !== 'follow') {
        phase.current = 'follow'
        yaw.current = heading(car.body).yaw
        look.current.copy(ORBIT_TARGET)
      }
      if (controls) controls.enabled = false
      // Swing round behind the car smoothly (and stop turning once it tumbles).
      if (!car.loose) yaw.current += wrap(heading(car.body).yaw - yaw.current) * (1 - Math.exp(-4 * dt))
      const fx = Math.sin(yaw.current)
      const fz = Math.cos(yaw.current)
      goal.current.set(p.x - fx * BACK, Math.max(p.y, 0) + UP, p.z - fz * BACK)
      camera.position.lerp(goal.current, k)
      look.current.lerp(goal.current.set(p.x + fx * AHEAD, p.y + 0.25, p.z + fz * AHEAD), k * 1.5)
      camera.lookAt(look.current)
      cam.fov += (FOLLOW_FOV - cam.fov) * k
      cam.updateProjectionMatrix()
      return
    }

    if (phase.current === 'follow') phase.current = 'return'
    if (phase.current === 'return') {
      goal.current.set(...map.camera)
      camera.position.lerp(goal.current, 1 - Math.exp(-3.5 * dt))
      look.current.lerp(ORBIT_TARGET, 1 - Math.exp(-3.5 * dt))
      camera.lookAt(look.current)
      cam.fov += (ORBIT_FOV - cam.fov) * k
      cam.updateProjectionMatrix()
      if (camera.position.distanceTo(goal.current) < 0.15) {
        phase.current = 'orbit'
        cam.fov = ORBIT_FOV
        cam.updateProjectionMatrix()
        if (controls) {
          controls.enabled = true
          controls.update()
        }
      }
    }
  })
  return null
}

export function RcScene() {
  const seats = useRc((s) => s.seats)
  const round = useRc((s) => s.round)
  const matchId = useRc((s) => s.matchId)
  const high = useSettings((s) => s.quality === 'high')
  const mapId = useRc((s) => s.map)
  const map = MAPS[mapId]
  // Physics and CPUs read the map from here; set it before the cars spawn on it.
  useArena(map)
  const spawns = carSpawns(seats.length)

  return (
    <Canvas shadows={high} dpr={high ? [1, 2] : 1} camera={{ position: map.camera, fov: 45 }} style={{ touchAction: 'none' }}>
      <CameraFor map={mapId} />
      <CameraRig map={map} />
      <RoomLights span={map.shadowSpan} />
      <Suspense fallback={null}>
        <Physics gravity={[0, -9.81, 0]}>
          {mapId === 'desk' ? <Desk board={map.board} /> : <ArenaDesk key={mapId} map={map} />}
          {/* the key respawns every car at its start spot each round */}
          {seats.map((seat, i) => (
            <Car
              key={`${mapId}-${i}-${seats.length}-${matchId}-${round}-${seat.car.type}`}
              index={i}
              choice={seat.car}
              position={spawns[i].position}
              yaw={spawns[i].yaw}
            />
          ))}
          <Driver />
        </Physics>
      </Suspense>
      <OrbitControls
        makeDefault
        enablePan={false}
        minDistance={map.zoom[0]}
        maxDistance={map.zoom[1]}
        minPolarAngle={0.2}
        maxPolarAngle={1.3}
        target={[0, 0, -0.3]}
      />
    </Canvas>
  )
}
