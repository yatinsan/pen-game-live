/** Player preferences, saved in this browser. */
import { create } from 'zustand'

export interface Settings {
  sound: boolean
  /** 0–1 */
  volume: number
  vibrate: boolean
  /** High = shadows + sharp rendering; low = faster on old phones. */
  quality: 'high' | 'low'
  /** Show the "X knocked Y off!" pop-ups. */
  koPopups: boolean
}

const KEY = 'penfight.settings'
const DEFAULTS: Settings = { sound: true, volume: 0.7, vibrate: true, quality: 'high', koPopups: true }

function load(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULTS
  }
}

export const useSettings = create<Settings>(load)

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  useSettings.setState({ [key]: value } as Partial<Settings>)
  localStorage.setItem(KEY, JSON.stringify(useSettings.getState()))
}

export function buzz(ms: number | number[]) {
  if (useSettings.getState().vibrate) navigator.vibrate?.(ms)
}
