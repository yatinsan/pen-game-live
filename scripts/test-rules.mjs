// Checks database.rules.json against the running emulator: `npm run emulators`, then `npm run test:rules`.
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase, ref, set, update, remove } from 'firebase/database'

const config = { apiKey: 'demo-key', projectId: 'demo-penfight', databaseURL: 'https://demo-penfight-default-rtdb.firebaseio.com' }
const apps = []
async function user(name) {
  const app = initializeApp(config, name)
  apps.push(app)
  const auth = getAuth(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const db = getDatabase(app)
  connectDatabaseEmulator(db, '127.0.0.1', 9000)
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

const host = await user('host'), guest = await user('guest'), intruder = await user('intruder')
const code = 'T' + Math.random().toString(36).slice(2, 6).toUpperCase()
const room = (u, p = '') => ref(u.db, `rooms/${code}${p}`)

await expect('host creates room', true, set(room(host), { hostId: host.uid, status: 'lobby', players: { [host.uid]: { name: 'H', slot: 0, connected: true } } }))
await expect('intruder cannot overwrite room', false, set(room(intruder), { hostId: intruder.uid, status: 'lobby', players: { [intruder.uid]: { name: 'I', slot: 0 } } }))
await expect('joining without claiming the seat is denied', false, set(room(intruder, `/players/${intruder.uid}`), { name: 'I', slot: 1, connected: true }))
await expect('guest claims seat + joins', true, update(room(guest), { guestId: guest.uid, [`players/${guest.uid}`]: { name: 'G', slot: 1, connected: true } }))
await expect('intruder cannot take the claimed seat', false, update(room(intruder), { guestId: intruder.uid, [`players/${intruder.uid}`]: { name: 'I', slot: 1, connected: true } }))
await expect('guest cannot change own slot', false, set(room(guest, `/players/${guest.uid}/slot`), 0))
await expect('guest cannot edit host entry', false, set(room(guest, `/players/${host.uid}/name`), 'X'))
await expect('guest cannot start the game', false, set(room(guest, '/status'), 'playing'))
await expect('host starts the game', true, update(room(host), { status: 'playing', control: { match: 1, round: 1 } }))
const move = { origin: [0, 0, 0], dir: [1, 0, 0], power: 0.5, round: 1 }
await expect('guest moves own pen', true, set(room(guest, '/matches/1/moves/m1'), { ...move, by: 1 }))
await expect("guest cannot move host's pen", false, set(room(guest, '/matches/1/moves/m2'), { ...move, by: 0 }))
await expect('moves are write-once', false, set(room(guest, '/matches/1/moves/m1'), { ...move, by: 1, power: 1 }))
await expect('intruder cannot write moves', false, set(room(intruder, '/matches/1/moves/m3'), { ...move, by: 1 }))
await expect('intruder cannot change control', false, set(room(intruder, '/control/round'), 2))
await expect('guest cannot delete room', false, remove(room(guest)))
await expect('host deletes room', true, remove(room(host)))

await Promise.all(apps.map(deleteApp))
console.log(failed ? `\n${failed} check(s) failed` : '\nAll rules checks passed')
process.exit(failed ? 1 : 0)
