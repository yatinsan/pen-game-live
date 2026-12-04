// Checks database.rules.json against the running emulator: `npm run emulators`, then `npm run test:rules`.
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth'
import { connectDatabaseEmulator, get, getDatabase, ref, set, update, remove } from 'firebase/database'

const config = { apiKey: 'demo-key', projectId: 'demo-penfight', databaseURL: 'https://demo-penfight-default-rtdb.firebaseio.com' }
const apps = []
async function user(name) {
  const app = initializeApp(config, name)
  apps.push(app)
  const auth = getAuth(app)
  connectAuthEmulator(auth, `http://127.0.0.1:${process.env.AUTH_PORT ?? 9099}`, { disableWarnings: true })
  const db = getDatabase(app)
  connectDatabaseEmulator(db, '127.0.0.1', Number(process.env.DB_PORT ?? 9000))
  const { user } = await signInAnonymously(auth)
  return { uid: user.uid, db }
}

let failed = 0
async function expect(label, shouldPass, p) {
  let ok
  try { await p; ok = true } catch { ok = false }
  const good = ok === shouldPass
  if (!good) failed++
  console.log(`${good ? 'PASS' : 'FAIL'}  ${label} (${ok ? 'allowed' : 'denied'})`)
}

const host = await user('host'), guest = await user('guest'), third = await user('third'), intruder = await user('intruder')
const code = 'T' + Math.random().toString(36).slice(2, 6).toUpperCase()
const room = (u, p = '') => ref(u.db, `rooms/${code}${p}`)
const seat = (u, slot, extra = {}) => update(room(u), { [`seats/${slot}`]: u.uid, [`players/${u.uid}`]: { name: 'P', slot, connected: true, ...extra } })
const newRoom = (u, max = 3) => ({ hostId: u.uid, title: "H's desk", maxPlayers: max, winsNeeded: 2, status: 'lobby', seats: { 0: u.uid }, players: { [u.uid]: { name: 'H', slot: 0, connected: true } } })

await expect('host creates room', true, set(room(host), newRoom(host)))
await expect('intruder cannot overwrite room', false, set(room(intruder), newRoom(intruder)))
await expect('joining without claiming a seat is denied', false, set(room(intruder, `/players/${intruder.uid}`), { name: 'I', slot: 1, connected: true }))
await expect('guest claims seat 1 + joins', true, seat(guest, 1))
await expect('intruder cannot take seat 1', false, seat(intruder, 1))
await expect('cannot claim a seat for another slot number', false, update(room(intruder), { 'seats/2': intruder.uid, [`players/${intruder.uid}`]: { name: 'I', slot: 1 } }))
await expect('seat beyond maxPlayers is denied', false, seat(intruder, 3))
await expect('third claims seat 2', true, seat(third, 2))
await expect('room is full now', false, seat(intruder, 0))
await expect('guest cannot change own slot', false, set(room(guest, `/players/${guest.uid}/slot`), 0))
await expect('guest cannot edit host entry', false, set(room(guest, `/players/${host.uid}/name`), 'X'))
await expect('guest cannot change maxPlayers', false, set(room(guest, '/maxPlayers'), 6))
await expect('guest cannot start the game', false, set(room(guest, '/status'), 'playing'))
await expect('host sets wins needed', true, set(room(host, '/winsNeeded'), 3))
await expect('guest cannot set wins needed', false, set(room(guest, '/winsNeeded'), 1))
await expect('wins needed must be 1–5', false, set(room(host, '/winsNeeded'), 9))
await expect('third leaves (seat + entry)', true, update(room(third), { 'seats/2': null, [`players/${third.uid}`]: null }))
await expect("guest cannot free someone else's seat", false, set(room(guest, '/seats/0'), null))
await expect('host starts the game', true, update(room(host), { status: 'playing', control: { match: 1, round: 1 } }))
await expect('can join mid-game (waits for next round)', true, seat(intruder, 2, { joinAt: { match: 1, round: 2 } }))
await expect('bad joinAt rejected', false, set(room(intruder, `/players/${intruder.uid}/joinAt`), { match: 1 }))
await expect('mid-game joiner leaves again', true, update(room(intruder), { 'seats/2': null, [`players/${intruder.uid}`]: null }))
const move = { origin: [0, 0, 0], dir: [1, 0, 0], power: 0.5, round: 1 }
await expect('guest moves own pen', true, set(room(guest, '/matches/1/moves/m1'), { ...move, by: 1 }))
await expect("guest cannot move host's pen", false, set(room(guest, '/matches/1/moves/m2'), { ...move, by: 0 }))
await expect('moves are write-once', false, set(room(guest, '/matches/1/moves/m1'), { ...move, by: 1, power: 1 }))
await expect('intruder cannot write moves', false, set(room(intruder, '/matches/1/moves/m3'), { ...move, by: 1 }))
await expect('intruder cannot change control', false, set(room(intruder, '/control/round'), 2))

// ---- public room list ----
const lobby = (u) => ref(u.db, `lobbies/${code}`)
const entry = { title: "H's desk", host: 'H', count: 2, max: 3, status: 'playing', updated: Date.now() }
await expect('host lists the room', true, set(lobby(host), entry))
await expect('anyone can read the room list', true, get(ref(intruder.db, 'lobbies')))
await expect('guest cannot edit the listing', false, set(lobby(guest), { ...entry, count: 1 }))
await expect('intruder cannot list a room they do not host', false, set(lobby(intruder), entry))
await expect('bad max rejected', false, set(lobby(host), { ...entry, max: 9 }))
await expect('host unlists the room', true, remove(lobby(host)))

await expect('guest cannot delete room', false, remove(room(guest)))
await expect('host deletes room', true, remove(room(host)))

// ---- pen choice ----
const room3 = 'V' + Math.random().toString(36).slice(2, 6).toUpperCase()
await set(ref(host.db, `rooms/${room3}`), { ...newRoom(host, 2), players: { [host.uid]: { name: 'H', slot: 0, connected: true, pen: 'marker', color: '#2f7cf6', ready: false } } })
await expect('pick a pen + colour', true, update(ref(host.db, `rooms/${room3}/players/${host.uid}`), { pen: 'pencil', color: '#ef4444', ready: true }))
await expect('unknown pen type rejected', false, update(ref(host.db, `rooms/${room3}/players/${host.uid}`), { pen: 'rocket' }))
await expect('bad colour rejected', false, update(ref(host.db, `rooms/${room3}/players/${host.uid}`), { color: 'red' }))
await remove(ref(host.db, `rooms/${room3}`))

// ---- RC Sumo rooms ----
const rc = 'R' + Math.random().toString(36).slice(2, 6).toUpperCase()
const rcRoom = (u, p = '') => ref(u.db, `rcRooms/${rc}${p}`)
const car = (name = 'P') => ({ name, car: 'racer', color: '#ef4444', joined: 1 })
await expect('rc: host creates room', true, set(rcRoom(host), { hostId: host.uid, title: "H's desk", status: 'lobby', winsNeeded: 3, cpus: 0, lobbyId: 1, players: { [host.uid]: car('H') } }))
await expect('rc: cannot create a room for someone else', false, set(ref(intruder.db, `rcRooms/X${rc}`), { hostId: host.uid, players: { [intruder.uid]: car() } }))
await expect('rc: intruder cannot overwrite room', false, set(rcRoom(intruder), { hostId: intruder.uid, players: { [intruder.uid]: car() } }))
await expect('rc: guest joins', true, set(rcRoom(guest, `/players/${guest.uid}`), car('G')))
await expect("rc: guest cannot write someone else's entry", false, set(rcRoom(guest, `/players/${host.uid}/name`), 'X'))
await expect('rc: unknown car rejected', false, set(rcRoom(guest, `/players/${guest.uid}/car`), 'tank'))
await expect('rc: guest readies up', true, set(rcRoom(guest, `/players/${guest.uid}/ready`), 1))
await expect('rc: guest cannot start the match', false, set(rcRoom(guest, '/status'), 'playing'))
await expect('rc: guest cannot add CPUs', false, set(rcRoom(guest, '/cpus'), 3))
await expect('rc: host adds CPUs', true, set(rcRoom(host, '/cpus'), 2))
await expect('rc: too many CPUs rejected', false, set(rcRoom(host, '/cpus'), 9))
await expect('rc: host picks the big desk', true, set(rcRoom(host, '/map'), 'big'))
await expect('rc: guest cannot pick the map', false, set(rcRoom(guest, '/map'), 'desk'))
await expect('rc: unknown map rejected', false, set(rcRoom(host, '/map'), 'moon'))
await expect('rc: guest cannot write the match', false, set(rcRoom(guest, '/game'), { mode: 'matchOver' }))
await expect('rc: host writes the match', true, set(rcRoom(host, '/game'), { mode: 'countdown', round: 1 }))
await expect('rc: guest cannot take over as host', false, set(rcRoom(guest, '/hostId'), guest.uid))
await expect('rc: guest sends a connection offer', true, set(rcRoom(guest, `/signal/${host.uid}/${guest.uid}/a`), { kind: 'offer', data: '{}' }))
await expect('rc: cannot send as someone else', false, set(rcRoom(guest, `/signal/${guest.uid}/${host.uid}/b`), { kind: 'answer', data: '{}' }))
await expect('rc: host answers', true, set(rcRoom(host, `/signal/${guest.uid}/${host.uid}/b`), { kind: 'answer', data: '{}' }))
await expect('rc: guest clears its setup messages', true, remove(rcRoom(guest, `/signal/${guest.uid}/${host.uid}`)))
await expect('rc: outsider cannot signal', false, set(rcRoom(intruder, `/signal/${host.uid}/${intruder.uid}/c`), { kind: 'offer', data: '{}' }))
await expect('rc: guest relays own input', true, set(rcRoom(guest, `/relay/in/${guest.uid}`), { th: 1, st: 0, bc: 0 }))
await expect("rc: cannot relay someone else's input", false, set(rcRoom(guest, `/relay/in/${host.uid}`), { th: 1, st: 0, bc: 0 }))
await expect('rc: guest cannot write relayed snapshots', false, set(rcRoom(guest, '/relay/state'), { k: 1 }))
await expect('rc: host writes relayed snapshots', true, set(rcRoom(host, '/relay/state'), { k: 1 }))
await expect('rc: host lists the room', true, set(ref(host.db, `rcLobbies/${rc}`), { title: "H's desk", host: 'H', count: 2, max: 6, status: 'lobby' }))
await expect('rc: guest cannot list the room', false, set(ref(guest.db, `rcLobbies/${rc}`), { title: 'X', host: 'G', count: 2, max: 6, status: 'lobby' }))
await expect('rc: unknown field rejected', false, set(rcRoom(host, '/junk'), 1))
await expect('rc: guest leaves', true, remove(rcRoom(guest, `/players/${guest.uid}`)))
await expect('rc: guest cannot delete the room', false, remove(rcRoom(guest)))
await expect('rc: host closes the room', true, Promise.all([remove(ref(host.db, `rcLobbies/${rc}`)), remove(rcRoom(host))]))
await expect('rc: cannot join a closed room', false, set(rcRoom(guest, `/players/${guest.uid}`), car('G')))

await Promise.all(apps.map(deleteApp))
console.log(failed ? `\n${failed} check(s) failed` : '\nAll rules checks passed')
process.exit(failed ? 1 : 0)
