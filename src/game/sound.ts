/**
 * Sound effects, synthesised with Web Audio (no audio files to load).
 * Every sound is short and quiet enough to layer; all respect the settings volume.
 */
import { useSettings } from './settings'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noiseBuf: AudioBuffer | null = null

function audio() {
  const { sound, volume } = useSettings.getState()
  if (!sound) return null
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    master = ctx.createGain()
    master.connect(ctx.destination)
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  master!.gain.value = volume
  return ctx
}

// Browsers only allow audio after a user gesture: wake the context on the first one.
if (typeof window !== 'undefined') {
  const unlock = () => {
    audio()
    window.removeEventListener('pointerdown', unlock)
    window.removeEventListener('keydown', unlock)
  }
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
}

/** A pitched blip with an attack/decay envelope. */
function tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; delay?: number; slide?: number } = {}) {
  const a = audio()
  if (!a) return
  const t = a.currentTime + (opts.delay ?? 0)
  const osc = a.createOscillator()
  const g = a.createGain()
  osc.type = opts.type ?? 'sine'
  osc.frequency.setValueAtTime(freq, t)
  if (opts.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * opts.slide), t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.25, t + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(g).connect(master!)
  osc.start(t)
  osc.stop(t + dur + 0.02)
}

/** Filtered noise burst (swishes, thuds, scrapes). */
function noise(dur: number, opts: { freq?: number; q?: number; type?: BiquadFilterType; gain?: number; delay?: number; sweep?: number } = {}) {
  const a = audio()
  if (!a || !noiseBuf) return
  const t = a.currentTime + (opts.delay ?? 0)
  const src = a.createBufferSource()
  src.buffer = noiseBuf
  const f = a.createBiquadFilter()
  f.type = opts.type ?? 'bandpass'
  f.frequency.setValueAtTime(opts.freq ?? 1200, t)
  if (opts.sweep) f.frequency.exponentialRampToValueAtTime(opts.freq! * opts.sweep, t + dur)
  f.Q.value = opts.q ?? 1
  const g = a.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.3, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(master!)
  src.start(t, Math.random() * 0.5)
  src.stop(t + dur + 0.02)
}

let lastHit = 0

export const sfx = {
  /** Finger flick: a snap plus a swish that gets brighter with power. */
  flick(power: number) {
    noise(0.05, { freq: 3000, q: 2, gain: 0.35 })
    noise(0.18 + power * 0.15, { freq: 700 + power * 900, sweep: 2.5, q: 0.8, gain: 0.12 + power * 0.18 })
  },
  /** Pen hits pen (plastic clack); strength 0–1. Rate-limited so pile-ups don't buzz. */
  hit(strength: number) {
    const now = performance.now()
    if (now - lastHit < 45 || strength < 0.05) return
    lastHit = now
    const s = Math.min(1, strength)
    tone(1400 + Math.random() * 500, 0.06, { type: 'triangle', gain: 0.08 + s * 0.25 })
    noise(0.04, { freq: 2500, q: 3, gain: 0.05 + s * 0.2 })
  },
  /** Pen goes over the edge: falling whistle, then a thud on the floor. */
  fall() {
    tone(900, 0.45, { type: 'sine', slide: 0.35, gain: 0.12 })
    noise(0.25, { freq: 180, type: 'lowpass', gain: 0.5, delay: 0.45 })
    tone(90, 0.2, { slide: 0.5, gain: 0.3, delay: 0.45 })
  },
  /** Your turn. */
  turn() {
    tone(880, 0.12, { type: 'triangle', gain: 0.15 })
    tone(1320, 0.18, { type: 'triangle', gain: 0.12, delay: 0.09 })
  },
  /** Countdown tick, and the "go!" at zero. */
  tick() {
    tone(660, 0.1, { type: 'square', gain: 0.07 })
  },
  go() {
    tone(990, 0.35, { type: 'square', gain: 0.08 })
    tone(1320, 0.35, { type: 'triangle', gain: 0.1 })
  },
  /** Someone took a round. */
  roundWin() {
    ;[523, 659, 784].forEach((f, i) => tone(f, 0.22, { type: 'triangle', gain: 0.14, delay: i * 0.1 }))
  },
  /** Match over: a little fanfare. */
  matchWin() {
    ;[523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, { type: 'square', gain: 0.07, delay: i * 0.13 }))
    tone(1047, 0.7, { type: 'triangle', gain: 0.14, delay: 0.55 })
    tone(1319, 0.7, { type: 'triangle', gain: 0.1, delay: 0.55 })
  },
  /** RC cars bump: a low plastic thud; strength 0–1. Rate-limited like hit(). */
  crash(strength: number) {
    const now = performance.now()
    if (now - lastHit < 60 || strength < 0.08) return
    lastHit = now
    const s = Math.min(1, strength)
    noise(0.12, { freq: 500, type: 'lowpass', gain: 0.15 + s * 0.4 })
    tone(160 + Math.random() * 60, 0.1, { type: 'square', slide: 0.5, gain: 0.04 + s * 0.1 })
  },
  /** RC turbo boost: a quick rising whoosh. */
  boost() {
    noise(0.35, { freq: 400, sweep: 6, q: 1.2, gain: 0.22 })
    tone(220, 0.3, { type: 'sawtooth', slide: 2.2, gain: 0.05 })
  },
  /** UI button. */
  click() {
    tone(1800, 0.04, { type: 'triangle', gain: 0.06 })
  },
  /** Someone joined / readied in the room. */
  pop() {
    tone(600, 0.1, { slide: 1.8, gain: 0.12 })
  },
}
