import { initializeApp } from 'firebase/app'
import { browserSessionPersistence, inMemoryPersistence, initializeAuth, signInAnonymously } from 'firebase/auth'
import { getDatabase } from 'firebase/database'

const env = import.meta.env
const hasConfig = Boolean(env.VITE_FIREBASE_API_KEY)

/** Without Firebase config (.env.local / .env.production) there's no online play; local play still works. */
export const onlineAvailable = hasConfig

const app = initializeApp(
  hasConfig
    ? {
        apiKey: env.VITE_FIREBASE_API_KEY,
        authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
        databaseURL: env.VITE_FIREBASE_DATABASE_URL,
        projectId: env.VITE_FIREBASE_PROJECT_ID,
        appId: env.VITE_FIREBASE_APP_ID,
      }
    : // Placeholder so the modules still load; nothing connects while onlineAvailable is false.
      {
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

export async function ensureSignedIn(): Promise<string> {
  if (auth.currentUser) return auth.currentUser.uid
  const cred = await signInAnonymously(auth)
  return cred.user.uid
}
