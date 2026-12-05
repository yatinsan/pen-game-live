import { useEffect } from 'react'
import { startKeyboard } from '../rc/input'
import { LandscapeLock } from '../rc/landscape'
import { DashScene } from './DashScene'
import { DashUi } from './DashUi'
import { quitDash } from './store'

/** Desk Dash: loaded only when it's picked in the launcher. */
export default function DashApp() {
  useEffect(() => {
    const stop = startKeyboard()
    return () => {
      stop()
      quitDash()
    }
  }, [])
  return (
    <>
      <DashScene />
      <DashUi />
      <LandscapeLock />
    </>
  )
}
