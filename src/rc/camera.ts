/**
 * RC camera mode: "follow" rides behind your car (third person), "overview"
 * is the free orbit view of the whole desk. Follow only works when exactly one
 * person drives on this screen (online: always you).
 */
import { create } from 'zustand'
import { MAPS } from './maps'
import { net } from './net/sync'
import type { RcState } from './store'

const KEY = 'rcsumo.cam'

export const useRcCam = create<{ follow: boolean }>(() => ({ follow: localStorage.getItem(KEY) !== 'overview' }))

export function toggleCam() {
  const follow = !useRcCam.getState().follow
  localStorage.setItem(KEY, follow ? 'follow' : 'overview')
  useRcCam.setState({ follow })
}

/** The car to ride behind: yours online, or the only human driver locally (-1: none, or a map without the follow camera). */
export function followIndex(s: Pick<RcState, 'seats' | 'map'>) {
  if (!MAPS[s.map].followCam) return -1
  if (net.role !== 'local') return s.seats.findIndex((x) => x.uid === net.me)
  const humans = s.seats.flatMap((x, i) => (x.cpu ? [] : [i]))
  return humans.length === 1 ? humans[0] : -1
}
