import type { FrameEnv, Scene } from './engine'
import { Snow } from './snow'
import { TAU, clamp, drawGlow, glow, makeLayer, pick, rand, seeded, type Layer } from './util'

interface Light {
  x: number
  y: number
  size: number
  phase: number
  speed: number
  sprite: HTMLCanvasElement
}

interface Twinkle {
  x: number
  y: number
  size: number
  phase: number
  speed: number
}

interface Sparkle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  ttl: number
  size: number
  sprite: HTMLCanvasElement
}

const LIGHT_COLORS = ['#FFD27A', '#FF6B6B', '#FFF4D6', '#7DE3B0', '#8EC5FF']
const ORNAMENT_COLORS = ['#D7263D', '#F2C14E', '#C0392B', '#E8D5A3']
const SPARKLE_COLORS = ['#FFFFFF', '#FFE9A6', '#E9C46A']
const WHITE = glow('#FFFFFF')
const GOLD = glow('#FFD98A')
const WARM = glow('#FFB45A')
const SMOKE = glow('#C9D6DF')

/** 极光贴图：很小的一张，绘制时放大，自然就是柔和的光带。横向可无缝平铺 */
function buildAurora(): HTMLCanvasElement {
  const W = 256
  const { canvas, ctx } = makeLayer(W, 128)
  const wave = (x: number, cycles: number, phase: number) => Math.sin((x / W) * TAU * cycles + phase)
  for (let x = 0; x < W; x++) {
    const base = 92 + 14 * wave(x, 2, 0.4) + 7 * wave(x, 5, 2.1)
    const height = 54 + 22 * wave(x, 3, 1.2) + 12 * wave(x, 7, 4)
    const alpha = 0.16 + 0.1 * wave(x, 4, 0.9) + 0.06 * wave(x, 9, 3.3)
    const curtain = ctx.createLinearGradient(0, base - height, 0, base)
    curtain.addColorStop(0, 'rgba(126, 112, 255, 0)')
    curtain.addColorStop(0.4, `rgba(70, 214, 196, ${alpha * 0.5})`)
    curtain.addColorStop(0.88, `rgba(96, 255, 176, ${alpha})`)
    curtain.addColorStop(1, 'rgba(96, 255, 176, 0)')
    ctx.fillStyle = curtain
    ctx.fillRect(x, base - height, 1, height)
  }
  return canvas
}

export function createChristmas(): Scene {
  const snow = new Snow()
  const aurora = buildAurora()
  const sparkles: Sparkle[] = []
  let w = 0
  let h = 0
  let sky: Layer | null = null
  let land: Layer | null = null
  let twinkles: Twinkle[] = []
  let lights: Light[] = []
  let windows: { x: number; y: number; size: number }[] = []
  let chimney = { x: 0, y: 0, scale: 1 }
  let tree = { x: 0, base: 0, height: 0 }
  let boost = 0
  let shootIn = 5
  let shoot: { x: number; y: number; life: number } | null = null

  const groundY = (x: number) =>
    h * 0.885 + Math.sin((x / w) * 4.2 + 0.6) * h * 0.014 + Math.sin((x / w) * 9.1 + 2) * h * 0.006

  function buildSky(dpr: number) {
    const layer = makeLayer(w, h, dpr)
    const g = layer.ctx
    const gradient = g.createLinearGradient(0, 0, 0, h)
    gradient.addColorStop(0, '#040913')
    gradient.addColorStop(0.45, '#08192B')
    gradient.addColorStop(0.78, '#0E2F3A')
    gradient.addColorStop(1, '#174540')
    g.fillStyle = gradient
    g.fillRect(0, 0, w, h)

    const rng = seeded(7)
    const count = Math.min(520, Math.round((w * h) / 2600))
    twinkles = []
    for (let i = 0; i < count; i++) {
      const x = rng() * w
      const y = Math.pow(rng(), 1.6) * h * 0.72
      const r = 0.4 + rng() * 0.9
      if (rng() < 0.12) {
        twinkles.push({ x, y, size: 7 + r * 5, phase: rng() * TAU, speed: 0.6 + rng() * 1.8 })
        continue
      }
      g.globalAlpha = 0.25 + rng() * 0.6
      g.fillStyle = rng() < 0.2 ? '#FFE9C4' : '#EAF2FF'
      g.beginPath()
      g.arc(x, y, r, 0, TAU)
      g.fill()
    }
    g.globalAlpha = 1

    // 窄屏上天空要留给倒计时，月亮只在宽屏出现
    if (w >= 900) {
      const x = w * 0.86
      const y = h * 0.2
      const r = clamp(h * 0.05, 30, 46)
      const halo = g.createRadialGradient(x, y, r * 0.8, x, y, r * 6)
      halo.addColorStop(0, 'rgba(207, 230, 255, 0.24)')
      halo.addColorStop(0.25, 'rgba(207, 230, 255, 0.11)')
      halo.addColorStop(0.55, 'rgba(207, 230, 255, 0.035)')
      halo.addColorStop(1, 'rgba(207, 230, 255, 0)')
      g.fillStyle = halo
      g.fillRect(x - r * 6, y - r * 6, r * 12, r * 12)
      const disk = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r)
      disk.addColorStop(0, '#FFFDF2')
      disk.addColorStop(1, '#E4E0C9')
      g.fillStyle = disk
      g.beginPath()
      g.arc(x, y, r, 0, TAU)
      g.fill()
      g.fillStyle = 'rgba(120, 130, 140, 0.12)'
      for (const [dx, dy, s] of [[-0.3, 0.2, 0.22], [0.25, -0.25, 0.16], [0.15, 0.4, 0.12]]) {
        g.beginPath()
        g.arc(x + dx * r, y + dy * r, s * r, 0, TAU)
        g.fill()
      }
    }
    sky = layer
  }

  function buildLand(dpr: number) {
    const layer = makeLayer(w, h, dpr)
    const g = layer.ctx
    const rng = seeded(21)
    const portrait = w < 720

    const ridge = (y: (x: number) => number, from: number, top: string, bottom: string) => {
      g.beginPath()
      g.moveTo(0, h)
      for (let x = 0; x <= w + 8; x += 8) g.lineTo(x, y(x))
      g.lineTo(w, h)
      g.closePath()
      const fill = g.createLinearGradient(0, from, 0, h)
      fill.addColorStop(0, top)
      fill.addColorStop(1, bottom)
      g.fillStyle = fill
      g.fill()
    }

    // 远山
    ridge(
      (x) => h * 0.72 - h * 0.05 * (0.6 * Math.sin((x / w) * 5.1 + 1) + 0.4 * Math.sin((x / w) * 11.3 + 4)),
      h * 0.66,
      '#0F2B38',
      '#0A1C27',
    )

    // 中景的松林
    const forestY = (x: number) => h * 0.8 - h * 0.022 * Math.sin((x / w) * 6.3 + 2.4)
    ridge(forestY, h * 0.78, '#07191F', '#06141A')
    const unit = clamp(h / 800, 0.7, 1.3)
    for (let x = -10; x < w + 10; x += (14 + rng() * 18) * unit) {
      const height = (22 + rng() * 34) * unit
      const base = forestY(x) + 6
      g.fillStyle = rng() < 0.5 ? '#06161B' : '#081C22'
      for (let i = 0; i < 3; i++) {
        const top = base - height + i * height * 0.26
        const half = height * (0.14 + i * 0.07)
        g.beginPath()
        g.moveTo(x, top)
        g.lineTo(x - half, top + height * 0.48)
        g.lineTo(x + half, top + height * 0.48)
        g.closePath()
        g.fill()
      }
    }

    // 雪地
    g.beginPath()
    g.moveTo(0, h)
    for (let x = 0; x <= w + 8; x += 8) g.lineTo(x, groundY(x))
    g.lineTo(w, h)
    g.closePath()
    const snowFill = g.createLinearGradient(0, h * 0.865, 0, h)
    snowFill.addColorStop(0, '#B9CEDC')
    snowFill.addColorStop(0.3, '#7C9BB0')
    snowFill.addColorStop(1, '#3F5B70')
    g.fillStyle = snowFill
    g.fill()

    drawCabin(g, portrait ? w * 0.2 : w * 0.17, portrait ? clamp(w * 0.23, 78, 108) : clamp(h * 0.17, 66, 176))
    const treeX = portrait ? w * 0.76 : w * 0.8
    drawTree(
      g,
      treeX,
      groundY(treeX) + 4,
      // 宽屏上树高同时受宽度限制，免得中等宽度时压到倒计时
      portrait ? clamp(h * 0.205, 120, 210) : clamp(Math.min(h * 0.47, w * 0.42), 150, 470),
      rng,
      dpr,
    )
    land = layer
  }

  function drawCabin(g: CanvasRenderingContext2D, cx: number, u: number) {
    const gy = groundY(cx) + u * 0.04
    const wallTop = gy - u * 0.5
    const triangle = (ax: number, ay: number, bx: number, by: number, ex: number, ey: number) => {
      g.beginPath()
      g.moveTo(ax, ay)
      g.lineTo(bx, by)
      g.lineTo(ex, ey)
      g.closePath()
    }

    g.fillStyle = 'rgba(16, 36, 56, 0.3)'
    g.beginPath()
    g.ellipse(cx, gy + u * 0.02, u * 0.66, u * 0.06, 0, 0, TAU)
    g.fill()

    // 烟囱
    g.fillStyle = '#231712'
    g.fillRect(cx + u * 0.2, gy - u * 0.98, u * 0.12, u * 0.3)
    g.fillStyle = '#E6F0F6'
    g.fillRect(cx + u * 0.185, gy - u, u * 0.15, u * 0.045)
    chimney = { x: cx + u * 0.26, y: gy - u, scale: u / 110 }

    // 墙
    g.fillStyle = '#2B1D18'
    g.fillRect(cx - u * 0.5, wallTop, u, gy - wallTop)
    g.strokeStyle = 'rgba(0, 0, 0, 0.28)'
    g.lineWidth = 1
    g.beginPath()
    for (let y = wallTop + u * 0.09; y < gy; y += u * 0.09) {
      g.moveTo(cx - u * 0.5, y)
      g.lineTo(cx + u * 0.5, y)
    }
    g.stroke()

    // 屋顶：先画积雪，再压上山墙，露出一圈雪边
    g.fillStyle = '#E6F0F6'
    triangle(cx - u * 0.66, wallTop + u * 0.03, cx, gy - u * 1.02, cx + u * 0.66, wallTop + u * 0.03)
    g.fill()
    g.fillStyle = '#2B1D18'
    g.strokeStyle = '#140D0A'
    g.lineWidth = u * 0.03
    triangle(cx - u * 0.5, wallTop + u * 0.03, cx, gy - u * 0.9, cx + u * 0.5, wallTop + u * 0.03)
    g.fill()
    g.stroke()

    // 门和花环
    g.fillStyle = '#3B2418'
    g.fillRect(cx - u * 0.085, gy - u * 0.3, u * 0.17, u * 0.3)
    g.strokeStyle = '#1F7A4D'
    g.lineWidth = u * 0.022
    g.beginPath()
    g.arc(cx, gy - u * 0.22, u * 0.042, 0, TAU)
    g.stroke()
    g.fillStyle = '#D7263D'
    g.beginPath()
    g.arc(cx, gy - u * 0.178, u * 0.014, 0, TAU)
    g.fill()

    // 两扇亮着灯的窗，和洒在雪地上的光
    windows = []
    for (const side of [-1, 1]) {
      const wx = cx + side * u * 0.31
      const wy = gy - u * 0.27
      const s = u * 0.17
      const warm = g.createLinearGradient(0, wy - s / 2, 0, wy + s / 2)
      warm.addColorStop(0, '#FFE0A0')
      warm.addColorStop(1, '#FFA347')
      g.fillStyle = warm
      g.fillRect(wx - s / 2, wy - s / 2, s, s)
      g.strokeStyle = '#2B1D18'
      g.lineWidth = u * 0.016
      g.beginPath()
      g.moveTo(wx, wy - s / 2)
      g.lineTo(wx, wy + s / 2)
      g.moveTo(wx - s / 2, wy)
      g.lineTo(wx + s / 2, wy)
      g.stroke()
      windows.push({ x: wx, y: wy, size: u * 0.95 })

      g.save()
      g.translate(wx, gy + u * 0.05)
      g.scale(1, 0.28)
      const spill = g.createRadialGradient(0, 0, 0, 0, 0, u * 0.34)
      spill.addColorStop(0, 'rgba(255, 184, 96, 0.34)')
      spill.addColorStop(1, 'rgba(255, 184, 96, 0)')
      g.fillStyle = spill
      g.beginPath()
      g.arc(0, 0, u * 0.34, 0, TAU)
      g.fill()
      g.restore()
    }
  }

  function drawTree(
    g: CanvasRenderingContext2D,
    x: number,
    base: number,
    th: number,
    rng: () => number,
    dpr: number,
  ) {
    tree = { x, base, height: th }
    lights = []

    g.fillStyle = 'rgba(16, 36, 56, 0.32)'
    g.beginPath()
    g.ellipse(x, base + th * 0.012, th * 0.32, th * 0.03, 0, 0, TAU)
    g.fill()
    g.fillStyle = '#2A1A12'
    g.fillRect(x - th * 0.035, base - th * 0.1, th * 0.07, th * 0.1)

    // 从最下层往上画，上层压住下层
    for (let i = 4; i >= 0; i--) {
      const top = base - th * 0.97 + i * th * 0.155
      const bottom = top + th * 0.27
      const half = th * (0.1 + i * 0.058)
      const scallops = 4 + i
      const lift = (bottom - top) * 0.15

      // 下缘是一排向下垂的枝梢
      const edge = () => {
        for (let k = 0; k < scallops; k++) {
          const x0 = x - half + (2 * half * k) / scallops
          const x1 = x - half + (2 * half * (k + 1)) / scallops
          g.quadraticCurveTo((x0 + x1) / 2, bottom - lift, x1, bottom)
        }
      }
      const outline = () => {
        g.beginPath()
        g.moveTo(x, top)
        g.quadraticCurveTo(x - half * 0.3, top + (bottom - top) * 0.66, x - half, bottom)
        edge()
        g.quadraticCurveTo(x + half * 0.3, top + (bottom - top) * 0.66, x, top)
        g.closePath()
      }

      const body = g.createLinearGradient(x - half, 0, x + half, 0)
      body.addColorStop(0, '#13543D')
      body.addColorStop(0.5, '#0C3A2B')
      body.addColorStop(1, '#07231C')
      outline()
      g.shadowColor = 'rgba(0, 0, 0, 0.5)'
      g.shadowBlur = th * 0.035 * dpr
      g.shadowOffsetY = th * 0.012 * dpr
      g.fillStyle = body
      g.fill()
      g.shadowColor = 'transparent'
      g.shadowBlur = 0
      g.shadowOffsetY = 0

      // 枝梢上的积雪：沿下缘描一道白边，裁掉树形以外的部分
      g.save()
      outline()
      g.clip()
      g.beginPath()
      g.moveTo(x - half, bottom)
      edge()
      g.strokeStyle = 'rgba(232, 243, 250, 0.9)'
      g.lineWidth = th * 0.034
      g.stroke()
      g.restore()

      if (i === 0) continue

      // 灯串：一条略微倾斜、中间下垂的线，灯泡沿线排开
      const y = top + (bottom - top) * 0.62
      const tilt = th * 0.022 * (i % 2 ? 1 : -1)
      const ax = x - half * 0.7
      const ay = y - tilt
      const bx = x + half * 0.7
      const by = y + tilt
      const sag = y + th * 0.04
      g.strokeStyle = 'rgba(0, 0, 0, 0.35)'
      g.lineWidth = 1
      g.beginPath()
      g.moveTo(ax, ay)
      g.quadraticCurveTo(x, sag, bx, by)
      g.stroke()
      const bulbs = Math.max(3, Math.round((bx - ax) / (th * 0.055)))
      for (let k = 0; k <= bulbs; k++) {
        const u = k / bulbs
        lights.push({
          x: (1 - u) * (1 - u) * ax + 2 * (1 - u) * u * x + u * u * bx,
          y: (1 - u) * (1 - u) * ay + 2 * (1 - u) * u * sag + u * u * by,
          size: th * 0.085,
          phase: rng() * TAU,
          speed: 1.2 + rng() * 2.2,
          sprite: glow(LIGHT_COLORS[(k + i) % LIGHT_COLORS.length]),
        })
      }

      // 挂饰
      for (const side of [-1, 1]) {
        const ox = x + side * half * (0.25 + rng() * 0.35)
        const oy = top + (bottom - top) * (0.8 + rng() * 0.07)
        const r = th * 0.017
        g.fillStyle = ORNAMENT_COLORS[(i + (side > 0 ? 1 : 0)) % ORNAMENT_COLORS.length]
        g.beginPath()
        g.arc(ox, oy, r, 0, TAU)
        g.fill()
        g.fillStyle = 'rgba(255, 255, 255, 0.55)'
        g.beginPath()
        g.arc(ox - r * 0.3, oy - r * 0.35, r * 0.3, 0, TAU)
        g.fill()
      }
    }

    // 树顶的星
    const sy = base - th * 0.985
    const sr = th * 0.045
    g.fillStyle = '#FFE9A6'
    g.beginPath()
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5
      const r = k % 2 ? sr * 0.45 : sr
      g.lineTo(x + Math.cos(a) * r, sy + Math.sin(a) * r)
    }
    g.closePath()
    g.fill()
  }

  function drawAurora(ctx: CanvasRenderingContext2D, offset: number, y: number, aw: number, ah: number, alpha: number) {
    const shift = ((offset % aw) + aw) % aw
    ctx.globalAlpha = alpha
    ctx.drawImage(aurora, -shift, y, aw, ah)
    ctx.drawImage(aurora, aw - shift, y, aw, ah)
  }

  return {
    resize(nw, nh, dpr) {
      w = nw
      h = nh
      snow.resize(w, h)
      buildSky(dpr)
      buildLand(dpr)
    },

    frame(ctx: CanvasRenderingContext2D, dt: number, t: number, env: FrameEnv) {
      if (!sky || !land) return
      snow.update(dt, t, env.windPush)

      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.drawImage(sky.canvas, 0, 0, w, h)

      ctx.globalCompositeOperation = 'lighter'
      const aw = Math.max(w, 720) * 1.5
      const ah = h * 0.52
      drawAurora(ctx, t * 9, h * 0.02, aw, ah, 0.55 + 0.2 * Math.sin(t * 0.17))
      drawAurora(ctx, aw * 0.37 - t * 5, h * 0.1, aw * 0.8, ah * 0.8, 0.34 + 0.16 * Math.sin(t * 0.11 + 2))
      for (const s of twinkles) {
        drawGlow(ctx, WHITE, s.x, s.y, s.size, 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase)))
      }

      // 偶尔划过一颗流星
      shootIn -= dt
      if (!shoot && shootIn <= 0) {
        shoot = { x: rand(0.1, 0.7) * w, y: rand(0.05, 0.3) * h, life: 0 }
        shootIn = rand(7, 16)
      }
      if (shoot) {
        shoot.life += dt
        const p = shoot.life / 0.9
        if (p >= 1) {
          shoot = null
        } else {
          const hx = shoot.x + p * 300
          const hy = shoot.y + p * 110
          const tail = ctx.createLinearGradient(hx, hy, hx - 113, hy - 41)
          tail.addColorStop(0, `rgba(255, 255, 255, ${0.9 * Math.sin(p * Math.PI)})`)
          tail.addColorStop(1, 'rgba(255, 255, 255, 0)')
          ctx.globalAlpha = 1
          ctx.strokeStyle = tail
          ctx.lineWidth = 1.6
          ctx.beginPath()
          ctx.moveTo(hx, hy)
          ctx.lineTo(hx - 113, hy - 41)
          ctx.stroke()
        }
      }

      // 远处的雪落在山和树的后面
      ctx.globalCompositeOperation = 'source-over'
      snow.draw(ctx, 0, 0.45)
      ctx.drawImage(land.canvas, 0, 0, w, h)

      // 炊烟
      for (let k = 0; k < 7; k++) {
        const p = (t * 0.12 + k / 7) % 1
        const s = chimney.scale
        const x = chimney.x + (p * p * 22 + Math.sin(t * 0.9 + k) * 3 * p) * s + env.windPush * 0.12 * p
        const size = (12 + p * 40) * s
        drawGlow(ctx, SMOKE, x, chimney.y - p * 74 * s, size, (1 - p) * 0.2 * Math.min(1, p * 6))
      }

      ctx.globalCompositeOperation = 'lighter'
      windows.forEach((win, i) => {
        drawGlow(ctx, WARM, win.x, win.y, win.size, 0.5 + 0.08 * Math.sin(t * 5.3 + i * 2) + 0.04 * Math.sin(t * 13.7 + i))
      })

      // 树上的灯：各闪各的；点到树时一起亮一下
      boost = Math.max(0, boost - dt * 1.4)
      for (const l of lights) {
        const twinkle = Math.pow(0.5 + 0.5 * Math.sin(t * l.speed + l.phase), 1.6)
        const alpha = Math.min(1, 0.3 + 0.7 * twinkle + boost)
        drawGlow(ctx, l.sprite, l.x, l.y, l.size * (0.8 + 0.5 * alpha), alpha)
      }
      const pulse = 0.75 + 0.25 * Math.sin(t * 2.2)
      const starY = tree.base - tree.height * 0.985
      const starSize = tree.height * 0.045
      drawGlow(ctx, GOLD, tree.x, starY, starSize * 9 * pulse, 0.9)
      ctx.globalAlpha = 0.5 * pulse
      ctx.drawImage(GOLD, tree.x - starSize * 7, starY - starSize * 0.8, starSize * 14, starSize * 1.6)
      ctx.drawImage(GOLD, tree.x - starSize * 0.8, starY - starSize * 7, starSize * 1.6, starSize * 14)

      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.fillStyle = '#FFFBEA'
      for (const l of lights) {
        ctx.beginPath()
        ctx.arc(l.x, l.y, l.size * 0.09, 0, TAU)
        ctx.fill()
      }

      snow.draw(ctx, 0.45, 1.01)

      ctx.globalCompositeOperation = 'lighter'
      for (let i = sparkles.length - 1; i >= 0; i--) {
        const s = sparkles[i]
        s.life += dt
        if (s.life >= s.ttl) {
          sparkles[i] = sparkles[sparkles.length - 1]
          sparkles.pop()
          continue
        }
        const drag = Math.exp(-2.2 * dt)
        s.vx *= drag
        s.vy = s.vy * drag + 150 * dt
        s.x += s.vx * dt
        s.y += s.vy * dt
        drawGlow(ctx, s.sprite, s.x, s.y, s.size * 7, (1 - s.life / s.ttl) * (0.6 + 0.4 * Math.sin(t * 30 + i)))
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
    },

    tap(x, y) {
      snow.impulse(x, y, 170, 340)
      for (let i = 0; i < 24; i++) {
        const a = rand(0, TAU)
        const speed = rand(40, 230)
        sparkles.push({
          x,
          y,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed - 40,
          life: 0,
          ttl: rand(0.6, 1.3),
          size: rand(1, 2.4),
          sprite: glow(pick(SPARKLE_COLORS)),
        })
      }
      if (Math.abs(x - tree.x) < tree.height * 0.36 && y > tree.base - tree.height && y < tree.base) boost = 1
    },
  }
}
