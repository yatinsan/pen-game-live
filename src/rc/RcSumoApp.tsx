import { useEffect } from 'react'
import { cars } from './drive'
import { startKeyboard } from './input'
import { LandscapeLock } from './landscape'
import { leaveRcRoom, useRcNet } from './net/room'
import { net } from './net/sync'
import { RcScene } from './RcScene'
import { RcSounds } from './RcSounds'
import { quitRc, useRc } from './store'
import { RcUi } from './RcUi'

// Handy for poking at the game from the browser console while developing.
if (import.meta.env.DEV) Object.assign(window, { __rc: { useRc, useRcNet, cars, net } })

/** RC Sumo: loaded only when it's picked in the launcher. */
export default function RcSumoApp() {
  useEffect(() => {
    const stop = startKeyboard()
    return () => {
      stop()
      if (useRcNet.getState().code) leaveRcRoom()
      quitRc()
    }
  }, [])
  return (
    <>
      <RcScene />
      <RcUi />
      <RcSounds />
      <LandscapeLock />
    </>
  )
}
