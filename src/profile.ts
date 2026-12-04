/** Your name, shared by every game (saved in this browser; no network needed). */
import { create } from 'zustand'

const NAME_KEY = 'penfight.name'
export const MIN_NAME = 2

/** The saved name, unless it's one of the old auto-generated "Player123" names. */
function savedName() {
  const n = (localStorage.getItem(NAME_KEY) ?? '').trim()
  return n.length >= MIN_NAME && !/^Player\d{3}$/.test(n) ? n : ''
}
export const hasSavedName = () => savedName() !== ''

// Dev only: ?as=Name plays as that name without saving it (see firebase.ts).
const devName = import.meta.env.DEV ? new URLSearchParams(location.search).get('as') : null

export const useProfile = create<{ name: string }>(() => ({ name: devName || savedName() }))

export function setName(raw: string) {
  const name = raw.slice(0, 16)
  useProfile.setState({ name })
  const clean = name.trim()
  if (clean.length >= MIN_NAME && !devName) localStorage.setItem(NAME_KEY, clean)
}

export const myName = () => useProfile.getState().name.trim() || savedName() || 'Student'
