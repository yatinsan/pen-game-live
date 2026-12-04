/**
 * Classroom textures drawn with canvas: chalkboard, desk wood (with its doodles), floor tiles.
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

/** What's written on the board: each game brings its own. */
export interface BoardText {
  title: string
  line: string
}
export const PEN_BOARD: BoardText = { title: 'PEN FIGHT!', line: 'Today: knock the pen off the desk' }

export function drawChalkboard(text: BoardText = PEN_BOARD) {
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
  g.textAlign = 'center'
  chalk(text.title, 790, 250, 150)
  chalk(text.line, 780, 400, 64)
  g.textAlign = 'left'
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
  g.lineCap = 'round'
  g.lineJoin = 'round'

  /** Writing on the desk: a few jittered passes so it looks like pen pressed into wood. */
  const write = (text: string, x: number, y: number, size: number, color: string, rot = 0, font = 'Patrick Hand') => {
    g.save()
    g.translate(x, y)
    g.rotate(rot)
    g.font = `${size}px "${font}"`
    g.fillStyle = color
    for (let i = 0; i < 3; i++) g.fillText(text, (r() - 0.5) * 1.5, (r() - 0.5) * 1.5)
    g.restore()
  }
  const pen = (color: string, width: number) => {
    g.strokeStyle = color
    g.lineWidth = width
  }
  const blue = 'rgba(35,58,140,0.8)'
  const red = 'rgba(200,35,60,0.78)'
  const pencil = 'rgba(55,50,50,0.55)'
  const carved = 'rgba(70,35,12,0.55)'

  // ---- the names ----
  // hamdan + muhsin: blue ballpoint, boxed in a wobbly frame with stars
  write('hamdan + muhsin', 250, 330, 84, blue, -0.07)
  pen(blue, 4)
  scribble(g, [[240, 250], [810, 205], [835, 345], [255, 385], [240, 250]], r, 6)
  star(g, 870, 230, 26, r)
  star(g, 200, 400, 20, r)
  write('best friends 4ever', 330, 425, 44, 'rgba(35,58,140,0.6)', -0.07)

  // vishnu + neethu: red ink, inside a big heart with an arrow through it
  pen(red, 5)
  g.save()
  g.translate(1080, 640)
  g.rotate(0.05)
  g.beginPath()
  g.moveTo(0, 175)
  g.bezierCurveTo(-420, 20, -250, -190, 0, -70)
  g.bezierCurveTo(250, -190, 420, 20, 0, 175)
  g.stroke()
  // arrow through the heart
  scribble(g, [[-380, 110], [380, -120]], r, 2)
  scribble(g, [[380, -120], [340, -125]], r, 1)
  scribble(g, [[380, -120], [362, -85]], r, 1)
  scribble(g, [[-380, 110], [-405, 90]], r, 1)
  scribble(g, [[-380, 110], [-400, 130]], r, 1)
  g.restore()
  write('vishnu + neethu', 885, 660, 74, red, 0.05)

  // ---- doodles ----
  // carved heart + initials (old, top right)
  pen(carved, 3)
  heart(g, 1430, 150, 40)
  write('A + K', 1390, 160, 40, 'rgba(70,35,12,0.5)')
  // tally marks, bottom left
  for (let i = 0; i < 5; i++) scribble(g, [[90 + i * 16, 820], [92 + i * 16, 880]], r, 2)
  scribble(g, [[80, 870], [170, 830]], r, 2)
  write('PEN FIGHT CHAMP', 1150, 900, 40, 'rgba(70,35,12,0.5)')

  // smiley sun, top left
  pen(pencil, 4)
  g.beginPath()
  g.arc(110, 110, 42, 0, Math.PI * 2)
  g.stroke()
  for (let i = 0; i < 10; i++) {
    const a2 = (i / 10) * Math.PI * 2
    scribble(g, [[110 + Math.cos(a2) * 56, 110 + Math.sin(a2) * 56], [110 + Math.cos(a2) * 80, 110 + Math.sin(a2) * 80]], r, 2)
  }
  g.beginPath()
  g.arc(110, 116, 22, 0.25, Math.PI - 0.25)
  g.stroke()
  g.fillStyle = pencil
  g.fillRect(96, 96, 7, 9)
  g.fillRect(117, 96, 7, 9)

  // stick figure holding a pen like a sword, right side
  pen(blue, 4)
  const sx = 1380
  const sy = 360
  g.beginPath()
  g.arc(sx, sy, 26, 0, Math.PI * 2)
  g.stroke()
  scribble(g, [[sx, sy + 26], [sx, sy + 110]], r, 2)
  scribble(g, [[sx, sy + 110], [sx - 32, sy + 170]], r, 2)
  scribble(g, [[sx, sy + 110], [sx + 32, sy + 170]], r, 2)
  scribble(g, [[sx, sy + 55], [sx - 40, sy + 90]], r, 2)
  scribble(g, [[sx, sy + 55], [sx + 48, sy + 30]], r, 2)
  pen(red, 6)
  scribble(g, [[sx + 48, sy + 30], [sx + 120, sy - 40]], r, 1)
  write('en garde!', sx - 70, sy - 45, 36, 'rgba(35,58,140,0.65)', -0.05)

  // tic-tac-toe in pencil, bottom middle-left
  pen(pencil, 3)
  const tx = 470
  const ty = 690
  scribble(g, [[tx + 40, ty - 10], [tx + 40, ty + 140]], r)
  scribble(g, [[tx + 90, ty - 10], [tx + 90, ty + 140]], r)
  scribble(g, [[tx - 10, ty + 40], [tx + 140, ty + 40]], r)
  scribble(g, [[tx - 10, ty + 90], [tx + 140, ty + 90]], r)
  pen(blue, 3)
  for (const [cx, cy] of [[15, 15], [115, 115], [65, 15]]) {
    scribble(g, [[tx + cx - 11, ty + cy - 11], [tx + cx + 11, ty + cy + 11]], r)
    scribble(g, [[tx + cx + 11, ty + cy - 11], [tx + cx - 11, ty + cy + 11]], r)
  }
  pen(red, 3)
  for (const [cx, cy] of [[65, 65], [15, 115]]) {
    g.beginPath()
    g.arc(tx + cx, ty + cy, 13, 0, Math.PI * 2)
    g.stroke()
  }

  // cat face, left middle
  pen(pencil, 4)
  const kx = 120
  const ky = 560
  g.beginPath()
  g.arc(kx, ky, 44, 0, Math.PI * 2)
  g.stroke()
  scribble(g, [[kx - 38, ky - 22], [kx - 30, ky - 70], [kx - 8, ky - 42]], r, 2)
  scribble(g, [[kx + 38, ky - 22], [kx + 30, ky - 70], [kx + 8, ky - 42]], r, 2)
  for (const s2 of [-1, 1]) {
    scribble(g, [[kx + s2 * 14, ky + 8], [kx + s2 * 62, ky]], r, 2)
    scribble(g, [[kx + s2 * 14, ky + 14], [kx + s2 * 60, ky + 20]], r, 2)
  }
  g.fillStyle = pencil
  g.fillRect(kx - 18, ky - 12, 7, 9)
  g.fillRect(kx + 11, ky - 12, 7, 9)

  // rocket, top middle
  pen(blue, 4)
  const rx = 1060
  const ry = 120
  scribble(g, [[rx - 22, ry + 70], [rx - 22, ry], [rx, ry - 45], [rx + 22, ry], [rx + 22, ry + 70], [rx - 22, ry + 70]], r, 2)
  scribble(g, [[rx - 22, ry + 40], [rx - 45, ry + 80], [rx - 22, ry + 70]], r, 2)
  scribble(g, [[rx + 22, ry + 40], [rx + 45, ry + 80], [rx + 22, ry + 70]], r, 2)
  g.beginPath()
  g.arc(rx, ry + 15, 9, 0, Math.PI * 2)
  g.stroke()
  pen(red, 4)
  scribble(g, [[rx - 12, ry + 78], [rx, ry + 115], [rx + 12, ry + 78]], r, 3)

  // little flowers + spiral + random scratches
  pen(pencil, 3)
  for (const [fx, fy] of [[700, 120], [760, 150]]) {
    for (let i = 0; i < 5; i++) {
      const a2 = (i / 5) * Math.PI * 2
      g.beginPath()
      g.ellipse(fx + Math.cos(a2) * 14, fy + Math.sin(a2) * 14, 10, 6, a2, 0, Math.PI * 2)
      g.stroke()
    }
    scribble(g, [[fx, fy + 18], [fx + 4, fy + 70]], r, 2)
  }
  g.beginPath()
  for (let a2 = 0; a2 < Math.PI * 8; a2 += 0.2) g.lineTo(1500 + Math.cos(a2) * a2 * 3.2, 760 + Math.sin(a2) * a2 * 3.2)
  g.stroke()
  write('don’t fall off!!', 560, 560, 46, 'rgba(55,50,50,0.5)', 0.04)
  write('7 x 8 = 56', 300, 900, 40, 'rgba(35,58,140,0.5)', -0.03)
  pen(carved, 3)
  scribble(g, [[300, 170], [470, 185]], r, 3)
  scribble(g, [[330, 200], [420, 195]], r, 3)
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

export function drawWindowView() {
  const W = 512
  const H = 640
  const [c, g] = canvas(W, H)
  const r = rng(19)
  const sky = g.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#8cc4ee')
  sky.addColorStop(0.7, '#d9eefa')
  sky.addColorStop(1, '#f4f1dc')
  g.fillStyle = sky
  g.fillRect(0, 0, W, H)
  // clouds
  g.fillStyle = 'rgba(255,255,255,0.85)'
  for (let i = 0; i < 5; i++) {
    const cx = r() * W
    const cy = 60 + r() * 220
    for (let k = 0; k < 4; k++) {
      g.beginPath()
      g.ellipse(cx + k * 34 - 50, cy + (k % 2) * 10, 46, 26, 0, 0, Math.PI * 2)
      g.fill()
    }
  }
  // far hills + school yard trees
  g.fillStyle = '#9cc28a'
  g.beginPath()
  g.moveTo(0, H)
  for (let x = 0; x <= W; x += 32) g.lineTo(x, 470 + Math.sin(x / 90) * 30)
  g.lineTo(W, H)
  g.fill()
  for (let i = 0; i < 4; i++) {
    const tx = 40 + i * 140 + r() * 40
    g.fillStyle = '#6b4a2e'
    g.fillRect(tx - 7, 470, 14, 120)
    g.fillStyle = i % 2 ? '#5d9a4f' : '#4f8b45'
    g.beginPath()
    g.arc(tx, 450, 60 + r() * 20, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = '#c9b38a'
  g.fillRect(0, 590, W, 50)
  return c
}

export function drawCorkboard() {
  const W = 1024
  const H = 640
  const [c, g] = canvas(W, H)
  const r = rng(23)
  g.fillStyle = '#7a5530'
  g.fillRect(0, 0, W, H)
  g.fillStyle = '#c89a62'
  g.fillRect(24, 24, W - 48, H - 48)
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? '90,55,20' : '240,210,160'},${0.15 + r() * 0.25})`
    g.fillRect(24 + r() * (W - 48), 24 + r() * (H - 48), 2, 2)
  }
  const notes: [string, string, number, number, number, number][] = [
    ['#fff59a', 'SPELLING\nTEST FRI', 70, 60, 230, 200],
    ['#ffffff', 'Class rules\n1. Be kind\n2. Raise hand\n3. No pen\n   fights :)', 340, 50, 260, 300],
    ['#ffc6d9', 'Art club\n3:30', 650, 70, 200, 170],
    ['#bfe3ff', 'Lunch menu\nMon: pasta\nTue: tacos', 90, 320, 250, 220],
    ['#c9f2c0', 'Field trip!\nZoo - Dec 12', 640, 300, 280, 200],
  ]
  for (const [bg, text, x, y, w, h] of notes) {
    g.save()
    g.translate(x + w / 2, y + h / 2)
    g.rotate((r() - 0.5) * 0.12)
    g.fillStyle = 'rgba(0,0,0,0.18)'
    g.fillRect(-w / 2 + 5, -h / 2 + 6, w, h)
    g.fillStyle = bg
    g.fillRect(-w / 2, -h / 2, w, h)
    g.fillStyle = '#233a78'
    g.font = '34px "Patrick Hand"'
    text.split('\n').forEach((line, i) => g.fillText(line, -w / 2 + 16, -h / 2 + 44 + i * 38))
    g.fillStyle = ['#d33', '#25c', '#2a2', '#e90'][Math.floor(r() * 4)]
    g.beginPath()
    g.arc(0, -h / 2 + 12, 9, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  return c
}

/** Builds the textures once the handwriting font has loaded (so canvas text uses it). */
export type ClassroomTextures = Record<'board' | 'wood' | 'floor' | 'window' | 'cork', Texture>

export function useClassroomTextures(board: BoardText = PEN_BOARD) {
  const [tex, setTex] = useState<Record<'board' | 'wood' | 'floor' | 'window' | 'cork', Texture> | null>(null)
  useEffect(() => {
    let alive = true
    Promise.all([document.fonts.load('48px "Patrick Hand"'), document.fonts.ready])
      .catch(() => {})
      .then(() => {
        if (!alive) return
        setTex({
          board: toTexture(drawChalkboard(board)),
          wood: toTexture(drawDeskWood()),
          floor: toTexture(drawFloor(), [16, 12]),
          window: toTexture(drawWindowView()),
          cork: toTexture(drawCorkboard()),
        })
      })
    return () => {
      alive = false
    }
  }, [board])
  return tex
}
