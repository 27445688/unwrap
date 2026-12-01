import type { FrameEnv, Scene } from './engine'
import { Fireworks } from './fireworks'
import { TAU, clamp, drawGlow, glow, makeLayer, rand, seeded, type Layer } from './util'

const PALETTE = ['#FFC857', '#FFE7A8', '#6FB3FF', '#B28DFF', '#FF7EB6', '#5FFFD2']
const WHITE = glow('#FFFFFF')
const BEACON = glow('#FF4B4B')

export function createNewYear(): Scene {
  const fireworks = new Fireworks(PALETTE)
  let w = 0
  let h = 0
  let sky: Layer | null = null
  let city: Layer | null = null
  let twinkles: { x: number; y: number; size: number; phase: number; speed: number }[] = []
  let beacons: { x: number; y: number; phase: number }[] = []
  let launchIn = 0.5

  function buildSky(dpr: number) {
    const layer = makeLayer(w, h, dpr)
    const g = layer.ctx
    const gradient = g.createLinearGradient(0, 0, 0, h)
    gradient.addColorStop(0, '#02030E')
    gradient.addColorStop(0.5, '#070B28')
    gradient.addColorStop(0.82, '#141B4C')
    gradient.addColorStop(1, '#2B2664')
    g.fillStyle = gradient
    g.fillRect(0, 0, w, h)

    const rng = seeded(31)
    const count = Math.min(260, Math.round((w * h) / 5200))
    twinkles = []
    for (let i = 0; i < count; i++) {
      const x = rng() * w
      const y = Math.pow(rng(), 1.4) * h * 0.6
      const r = 0.4 + rng() * 0.8
      if (rng() < 0.12) {
        twinkles.push({ x, y, size: 6 + r * 5, phase: rng() * TAU, speed: 0.6 + rng() * 1.8 })
        continue
      }
      g.globalAlpha = 0.2 + rng() * 0.5
      g.fillStyle = '#E6ECFF'
      g.beginPath()
      g.arc(x, y, r, 0, TAU)
      g.fill()
    }
    g.globalAlpha = 1

    // 城市的灯光把天边映亮
    const radius = Math.max(w, h) * 0.75
    const haze = g.createRadialGradient(w / 2, h * 1.05, 0, w / 2, h * 1.05, radius)
    haze.addColorStop(0, 'rgba(255, 170, 96, 0.28)')
    haze.addColorStop(1, 'rgba(255, 170, 96, 0)')
    g.fillStyle = haze
    g.fillRect(0, 0, w, h)
    sky = layer
  }

  function buildCity(dpr: number) {
    const layer = makeLayer(w, h, dpr)
    const g = layer.ctx
    const rng = seeded(88)
    const unit = clamp(w / 1100, 0.62, 1.1)
    const portrait = w < 720
    beacons = []

    g.fillStyle = '#0D1340'
    for (let x = -10; x < w; ) {
      const bw = (22 + rng() * 44) * unit
      const bh = (0.06 + rng() * 0.12) * h
      g.fillRect(x, h - bh, bw + 1, bh)
      x += bw + rng() * 4 * unit
    }

    for (let x = -16; x < w; ) {
      const bw = (30 + rng() * 60) * unit
      const bh = (0.08 + Math.pow(rng(), 1.6) * (portrait ? 0.17 : 0.24)) * h
      const top = h - bh
      g.fillStyle = '#05071C'
      g.fillRect(x, top, bw, bh)
      if (rng() < 0.35) {
        const crown = bw * (0.4 + rng() * 0.3)
        g.fillRect(x + (bw - crown) / 2, top - bh * 0.08, crown, bh * 0.08 + 1)
      }
      if (bh > h * (portrait ? 0.17 : 0.2)) {
        g.fillRect(x + bw / 2 - 0.75, top - bh * 0.22, 1.5, bh * 0.22)
        beacons.push({ x: x + bw / 2, y: top - bh * 0.22, phase: rng() * TAU })
      }
      for (let wy = top + 6 * unit; wy < h - 10 * unit; wy += 10 * unit) {
        for (let wx = x + 4 * unit; wx < x + bw - 5 * unit; wx += 7 * unit) {
          if (rng() >= 0.3) continue
          g.globalAlpha = 0.3 + rng() * 0.55
          g.fillStyle = rng() < 0.85 ? '#FFD98A' : '#CFE2FF'
          g.fillRect(wx, wy, 3 * unit, 4.5 * unit)
        }
      }
      g.globalAlpha = 1
      x += bw + (rng() < 0.25 ? 10 * unit : 2)
    }

    // 电视塔
    const tx = w * (portrait ? 0.84 : 0.7)
    const tw = Math.max(14, w * 0.02)
    const th = h * (portrait ? 0.36 : 0.46)
    const profile: [number, number][] = [
      [1, 0],
      [0.42, 0.7],
      [0.95, 0.73],
      [0.95, 0.79],
      [0.3, 0.82],
      [0.06, 1],
    ]
    g.fillStyle = '#04061A'
    g.beginPath()
    for (const [dx, dy] of profile) g.lineTo(tx - tw * dx, h - th * dy)
    for (let i = profile.length - 1; i >= 0; i--) g.lineTo(tx + tw * profile[i][0], h - th * profile[i][1])
    g.closePath()
    g.fill()
    beacons.push({ x: tx, y: h - th, phase: 0 })
    city = layer
  }

  return {
    resize(nw, nh, dpr) {
      w = nw
      h = nh
      fireworks.resize(w, h, dpr)
      buildSky(dpr)
      buildCity(dpr)
    },

    frame(ctx: CanvasRenderingContext2D, dt: number, t: number, env: FrameEnv) {
      if (!sky || !city) return
      if (!env.quiet && dt > 0) {
        launchIn -= dt
        if (launchIn <= 0) {
          fireworks.launch()
          if (Math.random() < 0.3) fireworks.launch()
          launchIn = rand(0.8, 2.2) * (w < 720 ? 1.35 : 1)
        }
      }

      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.drawImage(sky.canvas, 0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      for (const s of twinkles) {
        drawGlow(ctx, WHITE, s.x, s.y, s.size, 0.2 + 0.7 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase)))
      }

      // 烟花在楼群后面升起
      fireworks.step(ctx, dt)
      ctx.drawImage(city.canvas, 0, 0, w, h)

      ctx.globalCompositeOperation = 'lighter'
      for (const b of beacons) {
        drawGlow(ctx, BEACON, b.x, b.y, 16, 0.3 + 0.7 * Math.pow(Math.max(0, Math.sin(t * 2.2 + b.phase)), 3))
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
    },

    tap(x, y) {
      fireworks.launch(x, y)
    },
  }
}
