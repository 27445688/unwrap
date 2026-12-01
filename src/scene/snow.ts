import { TAU, glow, lerp, rand } from './util'

interface Flake {
  x: number
  y: number
  r: number
  vy: number
  sway: number
  phase: number
  alpha: number
  /** 0 = 最远，1 = 最近 */
  depth: number
  /** 被点击推开后的额外速度，逐渐衰减 */
  ix: number
  iy: number
}

const NEAR = 0.85

export class Snow {
  private flakes: Flake[] = []
  private w = 0
  private h = 0
  private wind = 0
  private soft = glow('#FFFFFF')

  resize(w: number, h: number) {
    const sx = this.w ? w / this.w : 1
    const sy = this.h ? h / this.h : 1
    for (const f of this.flakes) {
      f.x *= sx
      f.y *= sy
    }
    this.w = w
    this.h = h
    const target = Math.min(420, Math.round((w * h) / 3200))
    while (this.flakes.length < target) this.flakes.push(this.spawn())
    this.flakes.length = target
  }

  private spawn(): Flake {
    const depth = Math.pow(Math.random(), 1.8)
    return {
      x: rand(0, this.w),
      y: rand(0, this.h),
      r: depth > NEAR ? rand(3, 5.5) : lerp(0.6, 2.6, depth / NEAR),
      vy: lerp(16, 90, depth) * rand(0.8, 1.2),
      sway: rand(0.5, 1.6),
      phase: rand(0, TAU),
      alpha: depth > NEAR ? rand(0.22, 0.4) : lerp(0.35, 0.95, depth / NEAR),
      depth,
      ix: 0,
      iy: 0,
    }
  }

  update(dt: number, t: number, push: number) {
    const gust = 12 * Math.sin(t * 0.23) + 8 * Math.sin(t * 0.41 + 1.3)
    this.wind += (gust + push - this.wind) * Math.min(1, dt * 2)
    const decay = Math.exp(-dt * 2.4)
    for (const f of this.flakes) {
      const k = 0.35 + f.depth
      f.x += (this.wind * k + Math.sin(t * f.sway + f.phase) * 9 * k + f.ix) * dt
      f.y += (f.vy + f.iy) * dt
      f.ix *= decay
      f.iy *= decay
      if (f.y > this.h + 8) {
        f.y = -8
        f.x = rand(0, this.w)
      }
      if (f.x < -12) f.x += this.w + 24
      else if (f.x > this.w + 12) f.x -= this.w + 24
    }
  }

  /** 把 (x, y) 附近的雪花向外推开 */
  impulse(x: number, y: number, radius: number, strength: number) {
    for (const f of this.flakes) {
      const dx = f.x - x
      const dy = f.y - y
      const d2 = dx * dx + dy * dy
      if (d2 >= radius * radius) continue
      const d = Math.sqrt(d2) || 1
      const k = (1 - d / radius) * strength
      f.ix += (dx / d) * k
      f.iy += (dy / d) * k
    }
  }

  /** 只画景深在 [from, to) 之间的雪花，方便把远处的雪画在布景后面 */
  draw(ctx: CanvasRenderingContext2D, from: number, to: number) {
    ctx.fillStyle = '#FFFFFF'
    for (const f of this.flakes) {
      if (f.depth < from || f.depth >= to) continue
      ctx.globalAlpha = f.alpha
      if (f.depth > NEAR) {
        ctx.drawImage(this.soft, f.x - f.r * 2.5, f.y - f.r * 2.5, f.r * 5, f.r * 5)
      } else if (f.r < 1.1) {
        ctx.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2)
      } else {
        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, TAU)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }
}
