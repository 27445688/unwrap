import { TAU, clamp, drawGlow, glow, makeLayer, pick, rand, type Layer } from './util'

type Kind = 'peony' | 'ring' | 'willow' | 'crackle'

interface Rocket {
  sx: number
  sy: number
  tx: number
  ty: number
  x: number
  y: number
  px: number
  py: number
  t: number
  dur: number
}

interface Spark {
  x: number
  y: number
  px: number
  py: number
  vx: number
  vy: number
  life: number
  ttl: number
  color: string
  sprite: HTMLCanvasElement
  width: number
  drag: number
  grav: number
  flicker: boolean
  /** 熄灭时再炸出几粒小火星 */
  pop: boolean
  /** 这一帧的亮度，拖尾和光点共用 */
  alpha: number
}

interface Flash {
  x: number
  y: number
  size: number
  alpha: number
  fade: number
  sprite: HTMLCanvasElement
}

const KINDS: readonly Kind[] = ['peony', 'peony', 'ring', 'willow', 'crackle']
const WHITE = glow('#FFFFFF')
const ROCKET = glow('#FFE9B0')

export class Fireworks {
  private palette: readonly string[]
  // 火星的轨迹画在单独的拖尾层上：每帧淡出一点而不是清空，就有了尾迹
  private trail: Layer | null = null
  private rockets: Rocket[] = []
  private sparks: Spark[] = []
  private flashes: Flash[] = []
  private w = 0
  private h = 0
  private scale = 1
  private cap = 1500
  private idle = 0

  constructor(palette: readonly string[]) {
    this.palette = palette
  }

  resize(w: number, h: number, dpr: number) {
    this.w = w
    this.h = h
    this.scale = clamp(Math.min(w, h) / 760, 0.62, 1.2)
    this.cap = w < 720 ? 750 : 1500
    this.trail = makeLayer(w, h, Math.min(dpr, 1.5))
    this.trail.ctx.lineCap = 'round'
  }

  /** 不传坐标时随机挑一个高处的落点 */
  launch(tx = rand(0.12, 0.88) * this.w, ty = rand(0.1, 0.44) * this.h) {
    ty = Math.min(ty, this.h * 0.74)
    const sx = clamp(tx + rand(-60, 60), 10, this.w - 10)
    const sy = this.h + 4
    const dur = clamp((sy - ty) / 900, 0.45, 1.05)
    this.rockets.push({ sx, sy, tx, ty, x: sx, y: sy, px: sx, py: sy, t: 0, dur })
  }

  private spark(x: number, y: number, vx: number, vy: number, color: string, extra: Partial<Spark> = {}) {
    this.sparks.push({
      x,
      y,
      px: x,
      py: y,
      vx,
      vy,
      life: 0,
      ttl: rand(1.2, 1.8),
      color,
      sprite: glow(color),
      width: 2.2,
      drag: 1.7,
      grav: 60,
      flicker: false,
      pop: false,
      alpha: 1,
      ...extra,
    })
  }

  private explode(x: number, y: number) {
    const room = this.cap - this.sparks.length
    if (room <= 0) return
    const kind = pick(KINDS)
    const color = pick(this.palette)
    const second = pick(this.palette)
    const k = this.scale

    if (kind === 'ring') {
      const n = Math.min(room, 72)
      const speed = rand(220, 290) * k
      const tilt = rand(0.35, 1)
      const turn = rand(0, TAU)
      const cos = Math.cos(turn)
      const sin = Math.sin(turn)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU
        const ux = Math.cos(a)
        const uy = Math.sin(a) * tilt
        this.spark(x, y, (ux * cos - uy * sin) * speed, (ux * sin + uy * cos) * speed, i % 2 ? color : second, {
          ttl: rand(1.2, 1.6),
        })
      }
    } else if (kind === 'willow') {
      const n = Math.min(room, 90)
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU)
        const speed = rand(70, 220) * k
        this.spark(x, y, Math.cos(a) * speed, Math.sin(a) * speed - 30 * k, '#FFD27A', {
          ttl: rand(2.1, 3),
          width: 1.7,
          drag: 1.1,
          grav: 85,
          flicker: true,
        })
      }
    } else {
      const crackle = kind === 'crackle'
      const n = Math.min(room, crackle ? 100 : 140)
      const speed = rand(240, 330) * k
      for (let i = 0; i < n; i++) {
        // 在球面上均匀取方向再投影到平面，边缘更密，看起来是个球
        const a = rand(0, TAU)
        const z = rand(-1, 1)
        const r = Math.sqrt(1 - z * z)
        const core = i % 5 === 0
        const s = speed * (core ? 0.45 : 1)
        this.spark(x, y, Math.cos(a) * r * s, Math.sin(a) * r * s, core ? second : color, {
          flicker: crackle,
          pop: crackle && i % 2 === 0,
        })
      }
    }
    // 炸开瞬间的闪光：一圈带颜色的光晕，中心一团很快熄灭的白光
    this.flashes.push(
      { x, y, size: 340 * k, alpha: 0.55, fade: 1.6, sprite: glow(color) },
      { x, y, size: 110 * k, alpha: 1, fade: 5, sprite: WHITE },
    )
  }

  /** 推进一帧并画到 ctx 上 */
  step(ctx: CanvasRenderingContext2D, dt: number) {
    const trail = this.trail
    if (!trail) return
    const { rockets, sparks, flashes } = this

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i]
      r.t += dt
      const p = Math.min(1, r.t / r.dur)
      r.px = r.x
      r.py = r.y
      r.x = r.sx + (r.tx - r.sx) * p
      r.y = r.sy + (r.ty - r.sy) * (1 - Math.pow(1 - p, 2.4))
      if (p >= 1) {
        rockets.splice(i, 1)
        this.explode(r.tx, r.ty)
      }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]
      s.life += dt
      if (s.life >= s.ttl) {
        if (s.pop && sparks.length < this.cap) {
          for (let j = 0; j < 3; j++) {
            const a = rand(0, TAU)
            const speed = rand(50, 120)
            this.spark(s.x, s.y, Math.cos(a) * speed, Math.sin(a) * speed, '#FFFFFF', {
              ttl: rand(0.2, 0.4),
              width: 1.4,
              drag: 3,
              grav: 40,
              flicker: true,
            })
          }
        }
        sparks[i] = sparks[sparks.length - 1]
        sparks.pop()
        continue
      }
      const d = Math.exp(-s.drag * dt)
      s.px = s.x
      s.py = s.y
      s.vx *= d
      s.vy = s.vy * d + s.grav * dt
      s.x += s.vx * dt
      s.y += s.vy * dt
      // 前半程全亮，后半程渐暗；会闪的火星在后半程忽明忽暗
      const p = s.life / s.ttl
      s.alpha = p < 0.5 ? 1 : (1 - p) / 0.5
      if (s.flicker && p > 0.4) s.alpha *= rand(0.3, 1)
    }

    for (let i = flashes.length - 1; i >= 0; i--) {
      flashes[i].alpha -= dt * flashes[i].fade
      if (flashes[i].alpha <= 0) flashes.splice(i, 1)
    }

    // 天上没东西时不必每帧处理整张拖尾层
    if (!rockets.length && !sparks.length) {
      if (this.idle < 2) {
        this.idle += dt
        if (this.idle >= 2) trail.ctx.clearRect(0, 0, this.w, this.h)
      }
      if (this.idle >= 2) return
    } else {
      this.idle = 0
    }

    const g = trail.ctx
    g.globalCompositeOperation = 'destination-out'
    g.globalAlpha = 1
    g.fillStyle = `rgba(0, 0, 0, ${1 - Math.exp(-dt * 7)})`
    g.fillRect(0, 0, this.w, this.h)
    g.globalCompositeOperation = 'lighter'
    for (const s of sparks) {
      g.globalAlpha = s.alpha * 0.8
      g.strokeStyle = s.color
      g.lineWidth = s.width
      g.beginPath()
      g.moveTo(s.px, s.py)
      g.lineTo(s.x, s.y)
      g.stroke()
    }
    g.globalAlpha = 0.9
    g.strokeStyle = '#FFE9B0'
    g.lineWidth = 2
    for (const r of rockets) {
      g.beginPath()
      g.moveTo(r.px, r.py)
      g.lineTo(r.x, r.y)
      g.stroke()
    }

    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 1
    ctx.drawImage(trail.canvas, 0, 0, this.w, this.h)
    // 每粒火星头上一个柔光点，烟花才有“发光”的感觉
    for (const s of sparks) drawGlow(ctx, s.sprite, s.x, s.y, s.width * 6.5, s.alpha)
    for (const r of rockets) drawGlow(ctx, ROCKET, r.x, r.y, 18, 0.9)
    for (const f of flashes) drawGlow(ctx, f.sprite, f.x, f.y, f.size, f.alpha)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
  }
}
