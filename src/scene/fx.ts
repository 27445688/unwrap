import { TAU, rand } from './util'

// 盖在所有界面之上的一层粒子：点赞、封存时的小火花。没有粒子时不跑动画循环。

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  ttl: number
  size: number
  color: string
  spin: number
  /** 四角星还是圆点 */
  star: boolean
}

let canvas: HTMLCanvasElement | null = null
let ctx: CanvasRenderingContext2D | null = null
let particles: Particle[] = []
let raf = 0
let last = 0

export function attachFx(el: HTMLCanvasElement | null) {
  canvas = el
  ctx = el?.getContext('2d') ?? null
  if (!el) {
    cancelAnimationFrame(raf)
    raf = 0
    particles = []
  }
}

export function fxBurst(x: number, y: number, colors: readonly string[], count = 16, power = 1) {
  if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  for (let i = 0; i < count; i++) {
    const a = rand(0, TAU)
    const speed = rand(70, 260) * power
    particles.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 60 * power,
      life: 0,
      ttl: rand(0.5, 1),
      size: rand(2.5, 6) * power,
      color: colors[i % colors.length],
      spin: rand(-6, 6),
      star: i % 3 !== 0,
    })
  }
  if (!raf) {
    last = performance.now()
    raf = requestAnimationFrame(tick)
  }
}

function tick(ts: number) {
  raf = 0
  if (!canvas || !ctx) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = window.innerWidth
  const h = window.innerHeight
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)

  const dt = Math.min(0.05, (ts - last) / 1000)
  last = ts
  const drag = Math.exp(-2.6 * dt)
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]
    p.life += dt
    if (p.life >= p.ttl) {
      particles[i] = particles[particles.length - 1]
      particles.pop()
      continue
    }
    p.vx *= drag
    p.vy = p.vy * drag + 420 * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    const fade = 1 - p.life / p.ttl
    ctx.globalAlpha = Math.min(1, fade * 1.6)
    ctx.fillStyle = p.color
    ctx.beginPath()
    if (p.star) {
      const rot = p.spin * p.life
      for (let k = 0; k < 8; k++) {
        const r = k % 2 ? p.size * 0.36 : p.size
        const a = rot + (k * Math.PI) / 4
        ctx.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r)
      }
      ctx.closePath()
    } else {
      ctx.arc(p.x, p.y, p.size * 0.42 * (0.5 + fade * 0.5), 0, TAU)
    }
    ctx.fill()
  }
  ctx.globalAlpha = 1
  if (particles.length) raf = requestAnimationFrame(tick)
}
