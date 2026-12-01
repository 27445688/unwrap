import type { FrameEnv, Scene } from './engine'
import { Fireworks } from './fireworks'
import { TAU, clamp, drawGlow, glow, makeLayer, rand, seeded, type Layer } from './util'

const PALETTE = ['#FFC83D', '#FF4530', '#FF8A2A', '#FFE9B0', '#FF3B7A']
const STAR = glow('#FFE2B0')
const EAVE = glow('#FF5236')
const LANTERN = glow('#FF6A3D')

interface Lantern {
  x: number
  length: number
  phase: number
}

/** 灯笼只画一次，之后每帧带着摆动角度贴上去 */
function buildLantern(s: number, dpr: number): Layer {
  const layer = makeLayer(s * 1.2, s * 1.75, dpr)
  const g = layer.ctx
  const cx = s * 0.6
  const top = s * 0.14
  const bh = s * 0.86

  const body = g.createRadialGradient(cx, top + bh * 0.45, s * 0.05, cx, top + bh * 0.5, s * 0.6)
  body.addColorStop(0, '#FFB86B')
  body.addColorStop(0.4, '#F0442E')
  body.addColorStop(1, '#A3131A')
  g.fillStyle = body
  g.beginPath()
  g.ellipse(cx, top + bh / 2, s / 2, bh / 2, 0, 0, TAU)
  g.fill()

  g.strokeStyle = 'rgba(110, 8, 8, 0.4)'
  g.lineWidth = 1
  for (const k of [0.33, 0.68]) {
    g.beginPath()
    g.ellipse(cx, top + bh / 2, (s / 2) * k, bh / 2, 0, 0, TAU)
    g.stroke()
  }

  g.fillStyle = '#E8B84A'
  g.fillRect(cx - s * 0.2, top - s * 0.05, s * 0.4, s * 0.09)
  g.fillRect(cx - s * 0.2, top + bh - s * 0.04, s * 0.4, s * 0.09)

  g.strokeStyle = '#F2C55C'
  g.lineWidth = 1.2
  const tassel = top + bh + s * 0.05
  for (const dx of [-0.08, -0.04, 0, 0.04, 0.08]) {
    g.beginPath()
    g.moveTo(cx, tassel)
    g.lineTo(cx + dx * s, tassel + s * 0.5)
    g.stroke()
  }
  return layer
}

export function createSpring(): Scene {
  const fireworks = new Fireworks(PALETTE)
  let w = 0
  let h = 0
  let sky: Layer | null = null
  let town: Layer | null = null
  let lanternSprite: Layer | null = null
  let lanternSize = 40
  let lanterns: Lantern[] = []
  let twinkles: { x: number; y: number; size: number; phase: number; speed: number }[] = []
  let eaveLights: { x: number; y: number; phase: number }[] = []
  let launchIn = 0.5

  function buildSky(dpr: number) {
    const layer = makeLayer(w, h, dpr)
    const g = layer.ctx
    const gradient = g.createLinearGradient(0, 0, 0, h)
    gradient.addColorStop(0, '#0C0202')
    gradient.addColorStop(0.5, '#280606')
    gradient.addColorStop(0.84, '#551010')
    gradient.addColorStop(1, '#7A1D12')
    g.fillStyle = gradient
    g.fillRect(0, 0, w, h)

    const rng = seeded(64)
    const count = Math.min(180, Math.round((w * h) / 7000))
    twinkles = []
    for (let i = 0; i < count; i++) {
      const x = rng() * w
      const y = Math.pow(rng(), 1.4) * h * 0.6
      const r = 0.4 + rng() * 0.8
      if (rng() < 0.15) {
        twinkles.push({ x, y, size: 6 + r * 5, phase: rng() * TAU, speed: 0.6 + rng() * 1.8 })
        continue
      }
      g.globalAlpha = 0.2 + rng() * 0.45
      g.fillStyle = '#FFE2B0'
      g.beginPath()
      g.arc(x, y, r, 0, TAU)
      g.fill()
    }
    g.globalAlpha = 1

    const radius = Math.max(w, h) * 0.7
    const haze = g.createRadialGradient(w / 2, h * 1.05, 0, w / 2, h * 1.05, radius)
    haze.addColorStop(0, 'rgba(255, 150, 80, 0.26)')
    haze.addColorStop(1, 'rgba(255, 150, 80, 0)')
    g.fillStyle = haze
    g.fillRect(0, 0, w, h)
    sky = layer
  }

  function buildTown(dpr: number) {
    const layer = makeLayer(w, h, dpr)
    const g = layer.ctx
    const rng = seeded(55)
    const unit = clamp(w / 1100, 0.62, 1.1)
    const portrait = w < 720
    eaveLights = []

    // 一栋翘角屋檐的房子；lit 的檐角挂小红灯
    const house = (x: number, wallTop: number, bw: number, color: string, lit: boolean) => {
      const roof = bw * 0.2
      const over = bw * 0.1
      const lift = bw * 0.035
      g.fillStyle = color
      g.beginPath()
      g.moveTo(x - over, wallTop - lift)
      g.quadraticCurveTo(x + bw * 0.16, wallTop - roof * 0.2, x + bw * 0.3, wallTop - roof)
      g.lineTo(x + bw * 0.7, wallTop - roof)
      g.quadraticCurveTo(x + bw * 0.84, wallTop - roof * 0.2, x + bw + over, wallTop - lift)
      g.lineTo(x + bw + over * 0.6, wallTop + bw * 0.02)
      g.lineTo(x - over * 0.6, wallTop + bw * 0.02)
      g.closePath()
      g.fill()
      g.fillRect(x, wallTop, bw, h - wallTop)
      g.fillRect(x + bw * 0.3 - 2, wallTop - roof - 3, 4, 4)
      g.fillRect(x + bw * 0.7 - 2, wallTop - roof - 3, 4, 4)
      if (!lit) return
      eaveLights.push(
        { x: x - over * 0.7, y: wallTop + bw * 0.05, phase: rng() * TAU },
        { x: x + bw + over * 0.7, y: wallTop + bw * 0.05, phase: rng() * TAU },
      )
      if (h - wallTop > bw * 0.28) {
        g.fillStyle = 'rgba(255, 186, 96, 0.8)'
        g.fillRect(x + bw * 0.26, wallTop + bw * 0.11, bw * 0.07, bw * 0.08)
        g.fillRect(x + bw * 0.67, wallTop + bw * 0.11, bw * 0.07, bw * 0.08)
      }
    }

    for (let x = -20; x < w; ) {
      const bw = (60 + rng() * 70) * unit
      house(x, h - (0.07 + rng() * 0.05) * h, bw, '#2A0909', false)
      x += bw * 0.92
    }

    // 塔：五层，每层一圈翘角的檐
    const cx = w * (portrait ? 0.2 : 0.16)
    const ph = h * (portrait ? 0.3 : 0.4)
    const tier = ph * 0.15
    let y = h
    g.fillStyle = '#1C0606'
    for (let i = 0; i < 5; i++) {
      const tw = ph * 0.3 * (1 - i * 0.13)
      const eave = y - tier
      g.fillRect(cx - tw * 0.36, eave, tw * 0.72, tier)
      g.beginPath()
      g.moveTo(cx - tw * 0.62, eave - tw * 0.06)
      g.quadraticCurveTo(cx - tw * 0.34, eave + tw * 0.01, cx - tw * 0.22, eave - tier * 0.28)
      g.lineTo(cx + tw * 0.22, eave - tier * 0.28)
      g.quadraticCurveTo(cx + tw * 0.34, eave + tw * 0.01, cx + tw * 0.62, eave - tw * 0.06)
      g.lineTo(cx + tw * 0.5, eave + tw * 0.03)
      g.lineTo(cx - tw * 0.5, eave + tw * 0.03)
      g.closePath()
      g.fill()
      eaveLights.push(
        { x: cx - tw * 0.6, y: eave, phase: rng() * TAU },
        { x: cx + tw * 0.6, y: eave, phase: rng() * TAU },
      )
      y = eave - tier * 0.28
    }
    g.fillRect(cx - 1.5, y - ph * 0.1, 3, ph * 0.1)

    for (let x = -30; x < w; ) {
      const bw = (80 + rng() * 90) * unit
      house(x, h - (0.035 + rng() * 0.045) * h, bw, '#140404', true)
      x += bw * 0.95
    }
    town = layer
  }

  return {
    resize(nw, nh, dpr) {
      w = nw
      h = nh
      fireworks.resize(w, h, dpr)
      buildSky(dpr)
      buildTown(dpr)
      const portrait = w < 720
      lanternSize = portrait ? 34 : clamp(w * 0.04, 44, 60)
      lanternSprite = buildLantern(lanternSize, dpr)
      lanterns = portrait
        ? [
            { x: w * 0.09, length: h * 0.16, phase: 0 },
            { x: w * 0.91, length: h * 0.2, phase: 2 },
          ]
        : [
            { x: w * 0.06, length: h * 0.2, phase: 0 },
            { x: w * 0.13, length: h * 0.1, phase: 1.4 },
            { x: w * 0.87, length: h * 0.12, phase: 2.6 },
            { x: w * 0.94, length: h * 0.24, phase: 4 },
          ]
    },

    frame(ctx: CanvasRenderingContext2D, dt: number, t: number, env: FrameEnv) {
      if (!sky || !town || !lanternSprite) return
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
        drawGlow(ctx, STAR, s.x, s.y, s.size, 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase)))
      }

      fireworks.step(ctx, dt)
      ctx.drawImage(town.canvas, 0, 0, w, h)

      ctx.globalCompositeOperation = 'lighter'
      for (const e of eaveLights) {
        drawGlow(ctx, EAVE, e.x, e.y, 14, 0.55 + 0.35 * Math.sin(t * 1.7 + e.phase))
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1

      // 挂在最前面的灯笼，随风轻轻摆
      const size = lanternSize
      for (const l of lanterns) {
        ctx.save()
        ctx.translate(l.x, -4)
        ctx.rotate(0.05 * Math.sin(t * 0.8 + l.phase) + env.windPush * 0.0007)
        ctx.strokeStyle = 'rgba(255, 214, 140, 0.45)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.lineTo(0, l.length)
        ctx.stroke()
        ctx.globalCompositeOperation = 'lighter'
        drawGlow(ctx, LANTERN, 0, l.length + size * 0.57, size * 3.4, 0.42 + 0.08 * Math.sin(t * 2.6 + l.phase))
        ctx.globalCompositeOperation = 'source-over'
        ctx.globalAlpha = 1
        ctx.drawImage(lanternSprite.canvas, -size * 0.6, l.length, size * 1.2, size * 1.75)
        ctx.restore()
      }
    },

    tap(x, y) {
      fireworks.launch(x, y)
    },
  }
}
