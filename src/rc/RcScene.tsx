import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Physics, useAfterPhysicsStep, useBeforePhysicsStep } from '@react-three/rapier'
import { useSettings } from '../game/settings'
import { sfx } from '../game/sound'
import { FLOOR_Y } from '../game/constants'
import { Desk } from '../scene/Desk'
import { RoomLights } from '../scene/RoomLights'
import { Car } from './Car'
import { BLAME_MS, carSpawns, cars, cpuInput, driveCar, FALL_Y } from './drive'
import { humanInput } from './input'
import { hostTick, useRcNet } from './net/room'
import { sendInput } from './net/link'
import { applySnapshot, makeSnapshot, net, remoteInput, roundKey } from './net/sync'
import { knockOut, roundClock, SUDDEN_DEATH_AFTER, useRc } from './store'

const BOARD = { title: 'RC SUMO!', line: 'Today: ram the cars off the desk' }
const IDLE = { throttle: 0, steer: 0, boost: false }

let guestSteps = 0

/** Sudden death: the desk gets more slippery and tilted every second, full strength after 10 s (0–1). */
function suddenDeath(mode: string, now: number) {
  const elapsed = (now - roundClock.start) / 1000
  return mode === 'playing' && elapsed > SUDDEN_DEATH_AFTER ? Math.min(1, 0.25 + (elapsed - SUDDEN_DEATH_AFTER) / 10) : 0
}

/** Guest: read my controls, count boost presses, and send them to the host (~30 a second). */
function guestControls(live: boolean) {
  const raw = humanInput(0, 1)
  const pressed = raw.boost && !net.lastBoostHeld
  net.lastBoostHeld = raw.boost
  if (pressed && live) net.boostCount++
  const { code } = useRcNet.getState()
  if (code && ++guestSteps % 2 === 0) sendInput(code, net.me, { th: raw.throttle, st: raw.steer, bc: net.boostCount })
  return { throttle: raw.throttle, steer: raw.steer, boost: pressed }
}

/**
 * Reads everyone's controls and drives every car, every physics step.
 *   local: this screen's keyboards/touch + CPUs.
 *   host:  my controls, the guests' (sent over the network) + CPUs; snapshots go out after each step.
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
      const myInput = guestControls(live && mine >= 0 && s.alive[mine])
      s.seats.forEach((_, i) => {
        const car = cars[i]
        if (!car) return
        if (!live || !s.alive[i]) return void driveCar(car, IDLE, world.timestep, now, 0)
        const input = i === mine ? myInput : (net.snapInputs[i] ?? IDLE)
        if (driveCar(car, input, world.timestep, now, suddenDeath(s.mode, now)) === 'boost' && i === mine) sfx.boost()
      })
      return
    }

    const humans = role === 'host' ? 1 : s.seats.filter((x) => !x.cpu).length
    const outward = suddenDeath(s.mode, now)
    let human = 0
    s.seats.forEach((seat, i) => {
      const car = cars[i]
      if (!car) return
      const n = seat.cpu ? -1 : human++
      if (!live || !s.alive[i]) {
        driveCar(car, IDLE, world.timestep, now, 0)
        return
      }
      const input = seat.cpu
        ? cpuInput(i, s.alive, now)
        : role === 'host'
          ? seat.uid === net.me
            ? humanInput(0, 1)
            : remoteInput(seat.uid)
          : humanInput(n, humans)
      if (driveCar(car, input, world.timestep, now, outward) === 'boost') sfx.boost()
    })
  })

  useAfterPhysicsStep(() => {
    const s = useRc.getState()
    const now = performance.now()
    if (net.role === 'host') hostTick(() => makeSnapshot(roundKey(s.matchId, s.round)))
    // Only the local game or the host decides who fell off.
    const scoring = net.role !== 'guest' && (s.mode === 'playing' || s.mode === 'roundOver')
    cars.forEach((car, i) => {
      if (!car) return
      const y = car.body.translation().y
      // Fallen cars that slipped past the floor: stop simulating them.
      if (y < FLOOR_Y - 2 && car.body.isEnabled()) car.body.setEnabled(false)
      if (!scoring || !s.alive[i]) return
      if (y < FALL_Y) {
        const hit = car.lastHit && now - car.lastHit.at < BLAME_MS ? car.lastHit.by : null
        knockOut(i, hit)
      }
    })
  })
  return null
}

export function RcScene() {
  const seats = useRc((s) => s.seats)
  const round = useRc((s) => s.round)
  const matchId = useRc((s) => s.matchId)
  const high = useSettings((s) => s.quality === 'high')
  const spawns = carSpawns(seats.length)

  return (
    <Canvas shadows={high} dpr={high ? [1, 2] : 1} camera={{ position: [0, 8, 9.5], fov: 45 }} style={{ touchAction: 'none' }}>
      <RoomLights />
      <Suspense fallback={null}>
        <Physics gravity={[0, -9.81, 0]}>
          <Desk board={BOARD} />
          {/* the key respawns every car at its start spot each round */}
          {seats.map((seat, i) => (
            <Car
              key={`${i}-${seats.length}-${matchId}-${round}-${seat.car.type}`}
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
        minDistance={6}
        maxDistance={13}
        minPolarAngle={0.2}
        maxPolarAngle={1.3}
        target={[0, 0, -0.3]}
      />
    </Canvas>
  )
}
