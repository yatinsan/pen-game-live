import { initializeApp } from 'firebase/app'
import { browserSessionPersistence, connectAuthEmulator, inMemoryPersistence, initializeAuth, signInAnonymously } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase } from 'firebase/database'

const env = import.meta.env
const hasConfig = Boolean(env.VITE_FIREBASE_API_KEY)

/** Dev without config in .env.local → use the local emulators (npm run emulators). */
export const usingEmulator = env.DEV && (!hasConfig || env.VITE_FIREBASE_EMULATOR === 'true')

/** A production build without Firebase config can't play online. */
export const onlineAvailable = hasConfig || env.DEV

const app = initializeApp(
  hasConfig
    ? {
        apiKey: env.VITE_FIREBASE_API_KEY,
        authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
        databaseURL: env.VITE_FIREBASE_DATABASE_URL,
        projectId: env.VITE_FIREBASE_PROJECT_ID,
        appId: env.VITE_FIREBASE_APP_ID,
      }
    : {
        apiKey: 'demo-key',
        projectId: 'demo-penfight',
        databaseURL: 'https://demo-penfight-default-rtdb.firebaseio.com',
      },
)

// Session persistence: each browser tab is its own player (handy for testing),
// and a refresh keeps the same anonymous user.
// Dev only: ?as=Name makes this frame a separate player (for testing several players in one tab).
const devPlayer = env.DEV && new URLSearchParams(location.search).has('as')
export const auth = initializeAuth(app, { persistence: devPlayer ? inMemoryPersistence : browserSessionPersistence })
export const db = getDatabase(app)

if (usingEmulator) {
  const host = location.hostname
  // Ports can be overridden when the defaults are busy (e.g. another copy's emulators are running).
  connectAuthEmulator(auth, `http://${host}:${env.VITE_EMULATOR_AUTH_PORT || 9099}`, { disableWarnings: true })
  connectDatabaseEmulator(db, host, Number(env.VITE_EMULATOR_DB_PORT || 9000))
}

export async function ensureSignedIn(): Promise<string> {
  if (auth.currentUser) return auth.currentUser.uid
  const cred = await signInAnonymously(auth)
  return cred.user.uid
}
