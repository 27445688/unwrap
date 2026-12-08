import { TAU, rand } from './util'

// 盖在所有界面之上的一层粒子：点赞、封存时的小火花，零点时满屏的彩纸。没有粒子时不跑动画循环。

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
  /** 四角星、圆点，还是一片会翻面的彩纸 */
  shape: 'star' | 'dot' | 'paper'
  gravity: number
  drag: number
  /** 彩纸飘落时左右摆动的相位 */
  sway: number
}

let canvas: HTMLCanvasElement | null = null
let ctx: CanvasRenderingContext2D | null = null
let particles: Particle[] = []
let raf = 0
let last = 0

const still = () => !canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function attachFx(el: HTMLCanvasElement | null) {
  canvas = el
  ctx = el?.getContext('2d') ?? null
  if (!el) {
    cancelAnimationFrame(raf)
    raf = 0
    particles = []
  }
}

function start() {
  if (!raf) {
    last = performance.now()
    raf = requestAnimationFrame(tick)
  }
}

export function fxBurst(x: number, y: number, colors: readonly string[], count = 16, power = 1) {
  if (still()) return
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
      shape: i % 3 !== 0 ? 'star' : 'dot',
      gravity: 420,
      drag: 2.6,
      sway: 0,
    })
  }
  start()
}

/** 满屏的彩纸从上面飘下来。streamers：屏幕两个下角再各喷出一把，像拉响了礼花筒 */
export function fxConfetti(colors: readonly string[], streamers = false) {
  if (still()) return
  const w = window.innerWidth
  const h = window.innerHeight
  const count = Math.round(Math.min(170, Math.max(70, w / 8)))
  for (let i = 0; i < count; i++) {
    particles.push({
      x: rand(0, w),
      // 分几批落下来，前后持续三四秒
      y: -rand(10, h * 1.3),
      vx: rand(-30, 30),
      vy: rand(60, 150),
      life: 0,
      ttl: rand(6, 9),
      size: rand(6, 12),
      color: colors[i % colors.length],
      spin: rand(-7, 7),
      shape: i % 6 === 0 ? 'star' : 'paper',
      gravity: 190,
      drag: 1.5,
      sway: rand(0, TAU),
    })
  }
  if (streamers) {
    for (const side of [0, 1]) {
      for (let i = 0; i < 46; i++) {
        // 朝着屏幕中上方喷出去
        const a = (side ? Math.PI * 0.68 : Math.PI * 0.32) + rand(-0.3, 0.3)
        const speed = rand(0.9, 1.9) * Math.max(h, 500)
        particles.push({
          x: side ? w + 10 : -10,
          y: h + 10,
          vx: Math.cos(a) * speed,
          vy: -Math.sin(a) * speed,
          life: 0,
          ttl: rand(4, 6.5),
          size: rand(6, 11),
          color: colors[i % colors.length],
          spin: rand(-9, 9),
          shape: 'paper',
          gravity: 380,
          drag: 1.7,
          sway: rand(0, TAU),
        })
      }
    }
  }
  start()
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
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]
    p.life += dt
    if (p.life >= p.ttl || p.y > h + 40) {
      particles[i] = particles[particles.length - 1]
      particles.pop()
      continue
    }
    const drag = Math.exp(-p.drag * dt)
    p.vx *= drag
    p.vy = p.vy * drag + p.gravity * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    const fade = 1 - p.life / p.ttl
    ctx.fillStyle = p.color
    if (p.shape === 'paper') {
      // 一片纸：一边转一边翻面，飘落时左右摆
      p.x += Math.sin(p.life * 2.4 + p.sway) * 34 * dt
      ctx.globalAlpha = Math.min(1, fade * 4)
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.spin * p.life * 0.5 + p.sway)
      ctx.scale(1, Math.cos(p.life * p.spin + p.sway))
      ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6)
      ctx.restore()
      continue
    }
    ctx.globalAlpha = Math.min(1, fade * 1.6)
    ctx.beginPath()
    if (p.shape === 'star') {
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
