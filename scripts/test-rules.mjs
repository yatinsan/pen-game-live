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

// ---- presence & invites ----
await expect('write own presence', true, set(ref(guest.db, `presence/${guest.uid}`), { name: 'G', state: 'idle' }))
await expect("cannot write someone else's presence", false, set(ref(intruder.db, `presence/${guest.uid}`), { name: 'X', state: 'idle' }))
await expect('others can see who is online', true, get(ref(intruder.db, 'presence')))
const room2 = 'U' + Math.random().toString(36).slice(2, 6).toUpperCase()
await set(ref(host.db, `rooms/${room2}`), { hostId: host.uid, status: 'lobby', players: { [host.uid]: { name: 'H', slot: 0, connected: true } } })
await expect('host invites guest to own room', true, set(ref(host.db, `invites/${guest.uid}/${host.uid}`), { name: 'H', room: room2 }))
await expect("cannot invite to someone else's room", false, set(ref(intruder.db, `invites/${guest.uid}/${intruder.uid}`), { name: 'I', room: room2 }))
await expect("cannot forge an invite from someone else", false, set(ref(intruder.db, `invites/${guest.uid}/${host.uid}`), { name: 'H', room: room2 }))
await expect('receiver reads own invites', true, get(ref(guest.db, `invites/${guest.uid}`)))
await expect("others cannot read someone's invites", false, get(ref(intruder.db, `invites/${guest.uid}`)))
await expect('receiver declines', true, update(ref(guest.db, `invites/${guest.uid}/${host.uid}`), { status: 'declined' }))
await expect('sender cannot mark own invite declined', false, update(ref(host.db, `invites/${guest.uid}/${host.uid}`), { status: 'declined' }))
await expect('sender removes invite', true, remove(ref(host.db, `invites/${guest.uid}/${host.uid}`)))
await remove(ref(host.db, `rooms/${room2}`))
await remove(ref(guest.db, `presence/${guest.uid}`))

// ---- pen choice ----
const room3 = 'V' + Math.random().toString(36).slice(2, 6).toUpperCase()
await set(ref(host.db, `rooms/${room3}`), { hostId: host.uid, status: 'lobby', players: { [host.uid]: { name: 'H', slot: 0, connected: true, pen: 'marker', color: '#2f7cf6', ready: false } } })
await expect('pick a pen + colour', true, update(ref(host.db, `rooms/${room3}/players/${host.uid}`), { pen: 'pencil', color: '#ef4444', ready: true }))
await expect('unknown pen type rejected', false, update(ref(host.db, `rooms/${room3}/players/${host.uid}`), { pen: 'rocket' }))
await expect('bad colour rejected', false, update(ref(host.db, `rooms/${room3}/players/${host.uid}`), { color: 'red' }))
await remove(ref(host.db, `rooms/${room3}`))

await Promise.all(apps.map(deleteApp))
console.log(failed ? `\n${failed} check(s) failed` : '\nAll rules checks passed')
process.exit(failed ? 1 : 0)
