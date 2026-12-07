import * as THREE from 'three'
import { seeded } from '../scene/util'

// 所有贴图都用 Canvas 2D 现画，不依赖图片文件。

const TAU = Math.PI * 2

function make(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return { canvas, g: canvas.getContext('2d')! }
}

function texture(canvas: HTMLCanvasElement, color = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas)
  if (color) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** 柔光圆点：光晕、雪花、火星都用它 */
export function softDot(): THREE.Texture {
  const { canvas, g } = make(64, 64)
  const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)')
  gradient.addColorStop(0.25, 'rgba(255, 255, 255, 0.6)')
  gradient.addColorStop(0.6, 'rgba(255, 255, 255, 0.14)')
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
  g.fillStyle = gradient
  g.fillRect(0, 0, 64, 64)
  return texture(canvas)
}

/** 十字星芒 */
export function flareTexture(): THREE.Texture {
  const { canvas, g } = make(128, 128)
  g.translate(64, 64)
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 4)
    const reach = i % 2 ? 62 : 34
    const beam = g.createLinearGradient(-reach, 0, reach, 0)
    beam.addColorStop(0, 'rgba(255, 255, 255, 0)')
    beam.addColorStop(0.5, 'rgba(255, 255, 255, 0.9)')
    beam.addColorStop(1, 'rgba(255, 255, 255, 0)')
    g.fillStyle = beam
    g.beginPath()
    g.ellipse(0, 0, reach, i % 2 ? 2.2 : 1.4, 0, 0, TAU)
    g.fill()
  }
  return texture(canvas)
}

/**
 * 冷杉的一截枝叶：中间一根小枝，两侧分出带针叶的细枝。
 * 一张图里并排放两种（左边茂密，右边稀疏），纵向是从枝根到枝梢。
 */
export function frondTexture(): THREE.Texture {
  const { canvas, g } = make(512, 512)
  const rng = seeded(11)
  g.lineCap = 'round'

  for (let variant = 0; variant < 2; variant++) {
    const cx = variant * 256 + 128
    const fullness = variant === 0 ? 1 : 0.78
    const twigs: { y: number; angle: number; length: number }[] = []
    for (let i = 0; i < 9; i++) {
      const t = 0.05 + i * 0.097
      const side = i % 2 ? 1 : -1
      const length = (1 - t * 0.78) * 116 * fullness
      twigs.push({ y: 506 - t * 492, angle: side * (0.8 + rng() * 0.16), length })
      twigs.push({ y: 494 - t * 492, angle: -side * (0.8 + rng() * 0.16), length: length * 0.9 })
    }
    twigs.push({ y: 508, angle: 0, length: 494 })

    // 三遍：先铺一层粗而暗的底保证枝叶不透空，再画针叶，最后提亮新叶
    for (let pass = 0; pass < 3; pass++) {
      for (const twig of twigs) {
        const dx = Math.sin(twig.angle)
        const dy = -Math.cos(twig.angle)
        const steps = Math.max(2, Math.floor(twig.length / (pass === 0 ? 5 : pass === 1 ? 3 : 4.5)))
        for (let i = 0; i <= steps; i++) {
          const u = i / steps
          const px = cx + dx * twig.length * u
          const py = twig.y + dy * twig.length * u
          const needle = (24 - 14 * u) * (0.85 + rng() * 0.3)
          for (const side of [-1, 1]) {
            const a = twig.angle + side * (0.7 + rng() * 0.35) * (1 - u * 0.3)
            if (pass === 0) {
              g.strokeStyle = `hsl(${140 + rng() * 10}, 42%, ${8 + rng() * 5}%)`
              g.lineWidth = 7.5
            } else if (pass === 1) {
              g.strokeStyle = `hsl(${130 + rng() * 20}, ${36 + rng() * 14}%, ${16 + rng() * 9 + u * 6}%)`
              g.lineWidth = 2.6
            } else {
              g.strokeStyle = `hsl(${118 + rng() * 26}, ${34 + rng() * 18}%, ${27 + rng() * 12 + u * 8}%)`
              g.lineWidth = 1.5
            }
            g.beginPath()
            g.moveTo(px, py)
            g.lineTo(px + Math.sin(a) * needle, py - Math.cos(a) * needle)
            g.stroke()
          }
        }
      }
    }
    g.strokeStyle = '#3b2c1c'
    g.lineWidth = 2.4
    for (const twig of twigs) {
      g.beginPath()
      g.moveTo(cx, twig.y)
      g.lineTo(cx + Math.sin(twig.angle) * twig.length * 0.9, twig.y - Math.cos(twig.angle) * twig.length * 0.9)
      g.stroke()
    }
  }
  return texture(canvas)
}

/** 枝头的一团积雪 */
export function clumpTexture(): THREE.Texture {
  const { canvas, g } = make(128, 128)
  const rng = seeded(3)
  for (let i = 0; i < 7; i++) {
    const x = 64 + (rng() - 0.5) * 56
    const y = 66 + (rng() - 0.5) * 26
    const r = 20 + rng() * 16
    const blob = g.createRadialGradient(x, y, r * 0.2, x, y, r)
    blob.addColorStop(0, 'rgba(255, 255, 255, 1)')
    blob.addColorStop(0.7, 'rgba(255, 255, 255, 0.95)')
    blob.addColorStop(1, 'rgba(255, 255, 255, 0)')
    g.fillStyle = blob
    g.beginPath()
    g.arc(x, y, r, 0, TAU)
    g.fill()
  }
  // 底部背光，偏蓝偏暗
  g.globalCompositeOperation = 'source-atop'
  const shade = g.createLinearGradient(0, 40, 0, 110)
  shade.addColorStop(0, 'rgba(160, 190, 230, 0)')
  shade.addColorStop(1, 'rgba(120, 150, 200, 0.75)')
  g.fillStyle = shade
  g.fillRect(0, 0, 128, 128)
  return texture(canvas)
}

/** 远处树林用的一棵挂雪的松树 */
export function pineTexture(): THREE.Texture {
  const { canvas, g } = make(256, 512)
  const rng = seeded(5)
  const cx = 128
  g.lineCap = 'round'
  g.fillStyle = '#17100a'
  g.fillRect(cx - 4, 440, 8, 72)
  const tiers = 15
  for (let i = tiers - 1; i >= 0; i--) {
    const t = i / (tiers - 1)
    const y = 26 + t * 428
    const half = 12 + t * 102
    const drop = 26 + t * 28
    for (let k = -half; k <= half; k += 2.2) {
      const u = k / half
      g.strokeStyle = `hsl(${150 + rng() * 14}, ${30 + rng() * 14}%, ${7 + rng() * 9}%)`
      g.lineWidth = 3.4
      g.beginPath()
      g.moveTo(cx + k * 0.25, y - 4)
      g.quadraticCurveTo(cx + k * 0.7, y + 2, cx + k, y + drop * (0.35 + 0.65 * u * u) + rng() * 6)
      g.stroke()
    }
    for (let k = -half; k <= half; k += 3.4) {
      if (rng() < 0.25) continue
      const u = k / half
      g.strokeStyle = `rgba(226, 238, 250, ${0.55 + rng() * 0.4})`
      g.lineWidth = 3 + rng() * 3
      g.beginPath()
      g.moveTo(cx + k * 0.3, y - 6)
      g.quadraticCurveTo(cx + k * 0.66, y - 3, cx + k * 0.86, y + drop * (0.3 + 0.5 * u * u) - 5)
      g.stroke()
    }
  }
  return texture(canvas)
}

/** 包装纸 */
export function wrapTexture(kind: 'stripe' | 'dot' | 'star' | 'plain', base: string, accent: string): THREE.Texture {
  const { canvas, g } = make(128, 128)
  g.fillStyle = base
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = accent
  g.strokeStyle = accent
  if (kind === 'stripe') {
    g.lineWidth = 9
    for (let i = -128; i < 256; i += 32) {
      g.beginPath()
      g.moveTo(i, 0)
      g.lineTo(i + 128, 128)
      g.stroke()
    }
  } else if (kind === 'dot') {
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        g.beginPath()
        g.arc(x * 32 + (y % 2 ? 16 : 0) + 8, y * 32 + 16, 5.5, 0, TAU)
        g.fill()
      }
    }
  } else if (kind === 'star') {
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 3; x++) {
        const px = x * 43 + (y % 2 ? 21 : 0) + 12
        const py = y * 43 + 22
        g.beginPath()
        for (let k = 0; k < 8; k++) {
          const r = k % 2 ? 3 : 9
          g.lineTo(px + Math.cos((k * Math.PI) / 4) * r, py + Math.sin((k * Math.PI) / 4) * r)
        }
        g.closePath()
        g.fill()
      }
    }
  }
  const t = texture(canvas)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** 极光的纵向条纹：一行灰度，横向首尾相接 */
export function streakTexture(): THREE.Texture {
  const { canvas, g } = make(512, 4)
  for (let x = 0; x < 512; x++) {
    const u = (x / 512) * TAU
    const v =
      0.5 +
      0.22 * Math.sin(u * 3 + 0.4) +
      0.16 * Math.sin(u * 7 + 2.1) +
      0.14 * Math.sin(u * 17 + 4.4) +
      0.1 * Math.sin(u * 41 + 1.3) +
      0.08 * Math.sin(u * 89 + 5.2)
    const level = Math.round(255 * Math.min(1, Math.max(0, v)))
    g.fillStyle = `rgb(${level}, ${level}, ${level})`
    g.fillRect(x, 0, 1, 4)
  }
  const t = texture(canvas, false)
  t.wrapS = THREE.RepeatWrapping
  return t
}

export function moonTexture(): THREE.Texture {
  const { canvas, g } = make(256, 256)
  const disk = g.createRadialGradient(108, 104, 10, 128, 128, 120)
  disk.addColorStop(0, '#fffdf2')
  disk.addColorStop(0.8, '#ece8d2')
  disk.addColorStop(1, '#cfcab2')
  g.fillStyle = disk
  g.beginPath()
  g.arc(128, 128, 120, 0, TAU)
  g.fill()
  g.fillStyle = 'rgba(110, 118, 128, 0.16)'
  const maria: [number, number, number][] = [
    [92, 150, 30],
    [158, 96, 22],
    [146, 172, 16],
    [86, 92, 15],
    [176, 138, 12],
  ]
  for (const [x, y, r] of maria) {
    g.beginPath()
    g.arc(x, y, r, 0, TAU)
    g.fill()
  }
  return texture(canvas)
}

/** 木纹：纹理沿纵向走 */
export function woodTexture(): THREE.Texture {
  const { canvas, g } = make(64, 256)
  const rng = seeded(8)
  g.fillStyle = '#5a3a24'
  g.fillRect(0, 0, 64, 256)
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(${rng() < 0.5 ? '20, 10, 4' : '150, 104, 64'}, ${0.1 + rng() * 0.25})`
    g.lineWidth = 0.6 + rng() * 2
    const x = rng() * 64
    g.beginPath()
    g.moveTo(x, 0)
    g.bezierCurveTo(x + rng() * 6 - 3, 80, x + rng() * 6 - 3, 170, x + rng() * 4 - 2, 256)
    g.stroke()
  }
  const t = texture(canvas)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

export function stoneTexture(): THREE.Texture {
  const { canvas, g } = make(128, 128)
  const rng = seeded(14)
  g.fillStyle = '#2b2a2c'
  g.fillRect(0, 0, 128, 128)
  for (let row = 0; row < 6; row++) {
    let x = row % 2 ? -14 : 0
    while (x < 128) {
      const w = 22 + rng() * 22
      const tone = 78 + rng() * 50
      g.fillStyle = `rgb(${tone}, ${tone - 4}, ${tone - 8})`
      g.beginPath()
      g.roundRect(x + 2, row * 21.3 + 2, w - 4, 17.5, 5)
      g.fill()
      x += w
    }
  }
  const t = texture(canvas)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** 亮着灯的窗：暖光、两侧窗帘、屋里隐约有一棵挂着灯的小树 */
export function windowTexture(): THREE.Texture {
  const { canvas, g } = make(128, 128)
  const rng = seeded(21)
  const warm = g.createLinearGradient(0, 0, 0, 128)
  warm.addColorStop(0, '#ffe2a6')
  warm.addColorStop(1, '#ff9d3f')
  g.fillStyle = warm
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = 'rgba(60, 110, 60, 0.55)'
  g.beginPath()
  g.moveTo(78, 34)
  g.lineTo(52, 128)
  g.lineTo(104, 128)
  g.closePath()
  g.fill()
  for (let i = 0; i < 12; i++) {
    g.fillStyle = ['#fff3c4', '#ff6b5c', '#8ee0ff'][i % 3]
    g.beginPath()
    g.arc(62 + rng() * 32, 60 + rng() * 60, 2.6, 0, TAU)
    g.fill()
  }
  g.fillStyle = 'rgba(150, 40, 30, 0.75)'
  g.beginPath()
  g.moveTo(0, 0)
  g.lineTo(34, 0)
  g.quadraticCurveTo(26, 70, 0, 96)
  g.closePath()
  g.fill()
  g.beginPath()
  g.moveTo(128, 0)
  g.lineTo(94, 0)
  g.quadraticCurveTo(102, 70, 128, 96)
  g.closePath()
  g.fill()
  return texture(canvas)
}

/** 环绕四周的远山，三层由远及近，山顶有雪 */
export function mountainTexture(): THREE.Texture {
  const W = 2048
  const H = 256
  const { canvas, g } = make(W, H)
  const layers = [
    { base: 150, amp: 78, body: '#13283a', snow: 'rgba(170, 195, 225, 0.5)', seed: 1.3 },
    { base: 178, amp: 56, body: '#0d1d2c', snow: 'rgba(150, 178, 210, 0.36)', seed: 4.1 },
    { base: 206, amp: 34, body: '#081521', snow: 'rgba(130, 160, 195, 0.22)', seed: 7.7 },
  ]
  for (const layer of layers) {
    // 用整数倍频率的正弦叠加，贴图左右两端才接得上
    const ridge = (x: number) => {
      const u = (x / W) * TAU
      const n =
        Math.sin(u * 3 + layer.seed) * 0.4 +
        Math.sin(u * 7 + layer.seed * 2) * 0.25 +
        Math.abs(Math.sin(u * 13 + layer.seed * 3)) * 0.3 +
        Math.sin(u * 29 + layer.seed) * 0.08 +
        Math.sin(u * 61 + layer.seed * 5) * 0.04
      return layer.base - layer.amp * (0.45 + n * 0.6)
    }
    g.beginPath()
    g.moveTo(0, H)
    for (let x = 0; x <= W; x += 4) g.lineTo(x, ridge(x))
    g.lineTo(W, H)
    g.closePath()
    g.fillStyle = layer.body
    g.fill()
    g.save()
    g.clip()
    for (let x = 0; x <= W; x += 4) {
      const top = ridge(x)
      const cap = g.createLinearGradient(0, top, 0, top + 46)
      cap.addColorStop(0, layer.snow)
      cap.addColorStop(1, 'rgba(160, 190, 220, 0)')
      g.fillStyle = cap
      g.fillRect(x, top, 4, 46)
    }
    g.restore()
  }
  const t = texture(canvas)
  t.wrapS = THREE.RepeatWrapping
  return t
}

/** 圆形广场的铺地：一圈圈石板深浅交替，其中两圈是镶边 */
export function pavingTexture(slabs: [string, string], trim: string): THREE.Texture {
  const S = 1024
  const { canvas, g } = make(S, S)
  g.fillStyle = slabs[0]
  g.fillRect(0, 0, S, S)
  g.translate(S / 2, S / 2)
  const rings = 24
  for (let i = 0; i < rings; i++) {
    const outer = (S / 2) * (1 - i / rings)
    const inner = (S / 2) * (1 - (i + 1) / rings)
    g.fillStyle = i === 1 || i === 9 ? trim : slabs[i % 2]
    g.beginPath()
    g.arc(0, 0, outer, 0, TAU)
    g.fill()
    // 石板之间的缝
    g.strokeStyle = 'rgba(12, 12, 16, 0.55)'
    g.lineWidth = 1.5
    g.beginPath()
    g.arc(0, 0, outer, 0, TAU)
    g.stroke()
    const joints = Math.round((outer * TAU) / 34)
    for (let k = 0; k < joints; k++) {
      const a = ((k + (i % 2) * 0.5) / joints) * TAU
      g.beginPath()
      g.moveTo(Math.cos(a) * inner, Math.sin(a) * inner)
      g.lineTo(Math.cos(a) * outer, Math.sin(a) * outer)
      g.stroke()
    }
  }
  const t = texture(canvas)
  t.anisotropy = 8
  return t
}
