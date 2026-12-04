/**
 * Classroom textures drawn with canvas: notebook paper, chalkboard, desk wood, floor tiles.
 * Seeded randomness so every player sees the same doodles.
 */
import { useEffect, useState } from 'react'
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}

function toTexture(c: HTMLCanvasElement, repeat?: [number, number]) {
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  if (repeat) {
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(...repeat)
  }
  return t
}

/** A wobbly hand-drawn line. */
function scribble(g: CanvasRenderingContext2D, pts: [number, number][], r: () => number, wobble = 1.5) {
  g.beginPath()
  pts.forEach(([x, y], i) => {
    const jx = x + (r() - 0.5) * wobble
    const jy = y + (r() - 0.5) * wobble
    if (i === 0) g.moveTo(jx, jy)
    else g.lineTo(jx, jy)
  })
  g.stroke()
}

function star(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, r: () => number) {
  const pts: [number, number][] = []
  for (let i = 0; i <= 5; i++) {
    const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5
    pts.push([cx + Math.cos(a) * s, cy + Math.sin(a) * s])
  }
  scribble(g, pts, r, 2)
}

function heart(g: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  g.beginPath()
  g.moveTo(cx, cy + s * 0.9)
  g.bezierCurveTo(cx - s * 1.4, cy - s * 0.1, cx - s * 0.6, cy - s * 1.1, cx, cy - s * 0.35)
  g.bezierCurveTo(cx + s * 0.6, cy - s * 1.1, cx + s * 1.4, cy - s * 0.1, cx, cy + s * 0.9)
  g.stroke()
}

// ---------------------------------------------------------------------------

export function drawNotebookPaper() {
  const W = 1600
  const H = 1100
  const [c, g] = canvas(W, H)
  const r = rng(7)

  g.fillStyle = '#fbf8ee'
  g.fillRect(0, 0, W, H)
  // faint paper fibres
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = `rgba(120,100,60,${r() * 0.04})`
    g.fillRect(r() * W, r() * H, 1 + r() * 2, 1)
  }

  // ruled lines + header line
  g.strokeStyle = '#9cc0e6'
  g.lineWidth = 2
  for (let y = 130; y < H; y += 48) {
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(W, y)
    g.stroke()
  }
  // red margin
  g.strokeStyle = '#e48b8b'
  g.lineWidth = 3
  g.beginPath()
  g.moveTo(170, 0)
  g.lineTo(170, H)
  g.stroke()
  // punched holes
  g.fillStyle = '#b9a98a'
  for (const y of [H * 0.18, H * 0.5, H * 0.82]) {
    g.beginPath()
    g.arc(70, y, 26, 0, Math.PI * 2)
    g.fill()
  }

  // pencil + blue-ink doodles
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.font = '54px "Patrick Hand"'
  g.fillStyle = '#2b3a67'
  g.fillText('Name: ____________', 220, 100)
  g.fillText('Class 5-B', W - 300, 100)

  g.strokeStyle = 'rgba(70,70,75,0.55)'
  g.lineWidth = 3
  star(g, 300, 260, 36, r)
  star(g, 1380, 900, 30, r)
  heart(g, 1430, 250, 34)
  // tic-tac-toe
  g.lineWidth = 3
  const tx = 1250
  const ty = 560
  scribble(g, [[tx + 40, ty - 10], [tx + 40, ty + 140]], r)
  scribble(g, [[tx + 90, ty - 10], [tx + 90, ty + 140]], r)
  scribble(g, [[tx - 10, ty + 40], [tx + 140, ty + 40]], r)
  scribble(g, [[tx - 10, ty + 90], [tx + 140, ty + 90]], r)
  g.strokeStyle = 'rgba(43,58,103,0.7)'
  scribble(g, [[tx + 5, ty + 5], [tx + 30, ty + 30]], r)
  scribble(g, [[tx + 30, ty + 5], [tx + 5, ty + 30]], r)
  g.beginPath()
  g.arc(tx + 65, ty + 65, 15, 0, Math.PI * 2)
  g.stroke()
  scribble(g, [[tx + 105, ty + 105], [tx + 130, ty + 130]], r)
  scribble(g, [[tx + 130, ty + 105], [tx + 105, ty + 130]], r)
  // spiral
  g.strokeStyle = 'rgba(70,70,75,0.5)'
  g.beginPath()
  for (let a = 0; a < Math.PI * 8; a += 0.2) g.lineTo(320 + Math.cos(a) * a * 3.2, 880 + Math.sin(a) * a * 3.2)
  g.stroke()
  // smiley
  g.beginPath()
  g.arc(760, 960, 34, 0, Math.PI * 2)
  g.stroke()
  g.beginPath()
  g.arc(760, 966, 18, 0.2, Math.PI - 0.2)
  g.stroke()
  g.fillStyle = 'rgba(70,70,75,0.6)'
  g.fillRect(746, 948, 5, 7)
  g.fillRect(770, 948, 5, 7)
  // homework scribbles
  g.font = '44px "Patrick Hand"'
  g.fillStyle = 'rgba(43,58,103,0.55)'
  g.fillText('7 x 8 = 56', 230, 470)
  g.fillText('12 + 19 = 31', 230, 566)
  g.fillStyle = 'rgba(70,70,75,0.45)'
  g.fillText('don’t fall off!!', 560, 270)

  return c
}

export function drawChalkboard() {
  const W = 1600
  const H = 700
  const [c, g] = canvas(W, H)
  const r = rng(11)
  // wooden frame
  g.fillStyle = '#8a5a2b'
  g.fillRect(0, 0, W, H)
  // board
  g.fillStyle = '#2f4a3a'
  g.fillRect(36, 36, W - 72, H - 110)
  // old eraser smudges
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(255,255,255,${0.015 + r() * 0.03})`
    g.beginPath()
    g.ellipse(36 + r() * (W - 72), 36 + r() * (H - 110), 60 + r() * 140, 20 + r() * 50, r() * 3, 0, Math.PI * 2)
    g.fill()
  }
  // chalk tray
  g.fillStyle = '#6e4520'
  g.fillRect(20, H - 74, W - 40, 40)
  g.fillStyle = '#f3f1e7'
  g.fillRect(300, H - 86, 70, 14)
  g.fillStyle = '#f6d9e2'
  g.fillRect(420, H - 86, 50, 14)

  // chalk writing: draw several jittered passes so it looks dusty
  const chalk = (text: string, x: number, y: number, size: number, color = '255,255,255') => {
    g.font = `${size}px "Patrick Hand"`
    for (let i = 0; i < 6; i++) {
      g.fillStyle = `rgba(${color},${0.16 + r() * 0.1})`
      g.fillText(text, x + (r() - 0.5) * 3, y + (r() - 0.5) * 3)
    }
  }
  chalk('PEN FIGHT!', 520, 250, 150)
  chalk('Today: knock the pen off the desk', 300, 400, 64)
  chalk(new Date().toLocaleDateString('en', { month: 'short', day: 'numeric' }), 1270, 130, 56)
  chalk('No running in the hall', 120, 560, 44, '255,230,170')
  g.strokeStyle = 'rgba(255,255,255,0.35)'
  g.lineWidth = 5
  star(g, 380, 180, 40, r)
  star(g, 1330, 260, 34, r)
  return c
}

export function drawDeskWood() {
  const W = 1600
  const H = 960
  const [c, g] = canvas(W, H)
  const r = rng(3)
  const grad = g.createLinearGradient(0, 0, 0, H)
  grad.addColorStop(0, '#c7894b')
  grad.addColorStop(1, '#b9783f')
  g.fillStyle = grad
  g.fillRect(0, 0, W, H)
  // grain
  for (let i = 0; i < 140; i++) {
    const y0 = r() * H
    g.strokeStyle = `rgba(${90 + r() * 30},50,20,${0.08 + r() * 0.12})`
    g.lineWidth = 1 + r() * 3
    g.beginPath()
    for (let x = 0; x <= W; x += 40) g.lineTo(x, y0 + Math.sin(x / 180 + i) * 6 + Math.sin(x / 47) * 2)
    g.stroke()
  }
  // varnish shine
  g.fillStyle = 'rgba(255,240,210,0.06)'
  g.fillRect(0, 0, W, H * 0.4)
  // carved scratches + initials
  g.strokeStyle = 'rgba(70,35,12,0.55)'
  g.lineWidth = 3
  g.lineCap = 'round'
  heart(g, 1430, 150, 40)
  g.font = '40px "Patrick Hand"'
  g.fillStyle = 'rgba(70,35,12,0.5)'
  g.fillText('A + K', 1390, 160)
  for (let i = 0; i < 5; i++) scribble(g, [[90 + i * 16, 820], [92 + i * 16, 880]], r, 2)
  scribble(g, [[80, 870], [170, 830]], r, 2)
  g.fillText('PEN FIGHT CHAMP', 1150, 890)
  scribble(g, [[200, 120], [380, 140]], r, 3)
  scribble(g, [[230, 160], [330, 150]], r, 3)
  return c
}

export function drawFloor() {
  const [c, g] = canvas(256, 256)
  const colors = ['#cfc6ae', '#8fa48a']
  for (let y = 0; y < 2; y++)
    for (let x = 0; x < 2; x++) {
      g.fillStyle = colors[(x + y) % 2]
      g.fillRect(x * 128, y * 128, 128, 128)
    }
  g.strokeStyle = 'rgba(0,0,0,0.08)'
  g.strokeRect(0, 0, 256, 256)
  return c
}

/** Builds the textures once the handwriting font has loaded (so canvas text uses it). */
export function useClassroomTextures() {
  const [tex, setTex] = useState<Record<'paper' | 'board' | 'wood' | 'floor', Texture> | null>(null)
  useEffect(() => {
    let alive = true
    Promise.all([document.fonts.load('48px "Patrick Hand"'), document.fonts.ready])
      .catch(() => {})
      .then(() => {
        if (!alive) return
        setTex({
          paper: toTexture(drawNotebookPaper()),
          board: toTexture(drawChalkboard()),
          wood: toTexture(drawDeskWood()),
          floor: toTexture(drawFloor(), [24, 24]),
        })
      })
    return () => {
      alive = false
    }
  }, [])
  return tex
}
