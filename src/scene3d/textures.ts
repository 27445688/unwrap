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

/** 松树贴图上并排画了几种树 */
export const PINE_KINDS = 4

/**
 * 远处树林用的挂雪的松树：四种胖瘦、疏密不同的，横着排在一张图里。
 * 一层层的枝条朝四面伸出去（这里只画朝着人的半圈），长短不齐、梢头下垂，雪一团一团地压在枝上
 */
export function pineTexture(): THREE.Texture {
  const W = 256
  const H = 512
  const { canvas, g } = make(W * PINE_KINDS, H)
  const rng = seeded(5)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  /** 宽窄、枝条多密、梢头垂多少、雪有多厚 */
  const kinds: [wide: number, tiers: number, droop: number, snow: number][] = [
    [104, 21, 0.42, 0.85],
    [82, 24, 0.55, 0.62],
    [112, 18, 0.34, 1],
    [70, 26, 0.62, 0.74],
  ]
  kinds.forEach(([wide, tiers, droop, snow], kind) => {
    const cx = kind * W + W / 2
    const top = 14 + rng() * 14
    const foot = H - 44
    g.fillStyle = '#140d08'
    g.fillRect(cx - 4, foot - 20, 8, 64)
    // 从最下面一层往上画，上面的枝条压着下面的
    for (let i = tiers; i >= 0; i--) {
      const t = i / tiers
      const y = top + Math.pow(t, 0.92) * (foot - top) + (rng() - 0.5) * 7
      const reach = 7 + Math.pow(t, 0.86) * wide * (0.82 + rng() * 0.3)
      const count = 5 + Math.round(t * 9)
      // 朝两侧伸的先画，朝着人伸的后画，压在上面
      const branches = Array.from({ length: count }, (_, k) => ((k + 0.5 + (rng() - 0.5) * 0.7) / count) * Math.PI).sort((p, q) => Math.sin(p) - Math.sin(q))
      for (const a of branches) {
        const side = Math.cos(a)
        const toward = Math.sin(a)
        const length = reach * (0.78 + rng() * 0.34)
        const tipX = cx + side * length
        const tipY = y + length * droop * (0.42 + 0.62 * toward) + rng() * 5
        const midX = cx + side * length * 0.55
        const midY = y + length * droop * 0.1
        const at = (u: number): [number, number] => [
          (1 - u) * (1 - u) * cx + 2 * u * (1 - u) * midX + u * u * tipX,
          (1 - u) * (1 - u) * (y - 3) + 2 * u * (1 - u) * midY + u * u * tipY,
        ]
        // 针叶：一簇簇往外往下垂。分深中浅三种颜色，每种一笔画完
        const steps = 5 + Math.round(length / 7)
        for (let shade = 0; shade < 3; shade++) {
          g.strokeStyle = `hsl(${152 + rng() * 22}, ${26 + rng() * 16}%, ${5 + shade * 2.6 + toward * 5}%)`
          g.lineWidth = 3.8 - shade * 0.6
          g.beginPath()
          for (let s = 1; s <= steps; s++) {
            const [px, py] = at((s - rng() * 0.8) / steps)
            const fringe = 7 + 9 * (1 - (s / steps) * 0.5)
            g.moveTo(px, py)
            g.lineTo(px + side * fringe * 0.55 + (rng() - 0.5) * 9, py + fringe * (0.5 + rng() * 0.6))
          }
          g.stroke()
        }
        // 雪：先是蓝灰的背光面，再盖上亮的一层，中间断断续续
        if (rng() > snow + 0.12) continue
        const from = 0.12 + rng() * 0.3
        const to = 0.72 + rng() * 0.28
        for (const [color, lift, thick] of [
          ['rgba(112, 142, 186, 0.95)', 0, 1],
          [`rgba(${214 + rng() * 26}, ${226 + rng() * 18}, 248, 0.96)`, -2.2, 0.62],
        ] as const) {
          g.strokeStyle = color
          for (let u = from; u < to; u += 0.12) {
            if (rng() < 0.16) continue
            const [ax, ay] = at(u)
            const [bx, by] = at(Math.min(1, u + 0.13))
            g.lineWidth = (3.4 + 5.6 * snow * (1 - Math.abs(u - 0.55))) * thick * (0.75 + rng() * 0.5)
            g.beginPath()
            g.moveTo(ax, ay - 3 + lift)
            g.lineTo(bx, by - 3 + lift)
            g.stroke()
          }
        }
      }
    }
    // 树尖上的一小撮雪
    g.strokeStyle = 'rgba(226, 236, 250, 0.95)'
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(cx, top - 6)
    g.lineTo(cx, top + 7)
    g.stroke()
  })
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
  // 月海：几片边缘柔和的暗斑，和星星点点的环形山
  g.save()
  g.clip()
  const rng = seeded(33)
  const maria: [number, number, number, number][] = [
    [88, 96, 34, 0.3],
    [118, 80, 26, 0.24],
    [84, 146, 36, 0.32],
    [122, 122, 24, 0.2],
    [160, 98, 24, 0.3],
    [180, 128, 18, 0.26],
    [148, 164, 20, 0.18],
  ]
  for (const [x, y, r, alpha] of maria) {
    const patch = g.createRadialGradient(x, y, r * 0.2, x, y, r)
    patch.addColorStop(0, `rgba(104, 112, 126, ${alpha})`)
    patch.addColorStop(0.7, `rgba(110, 118, 130, ${alpha * 0.7})`)
    patch.addColorStop(1, 'rgba(116, 124, 134, 0)')
    g.fillStyle = patch
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let k = 0; k < 46; k++) {
    const a = rng() * TAU
    const d = Math.sqrt(rng()) * 112
    const r = 1.5 + rng() * rng() * 7
    g.strokeStyle = `rgba(${rng() < 0.5 ? '255, 254, 244' : '128, 132, 138'}, 0.3)`
    g.lineWidth = 1.2
    g.beginPath()
    g.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, r, 0, TAU)
    g.stroke()
  }
  g.restore()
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

/** 雪地上的一个靴印：朝上是脚尖。只要不透明度，颜色由材质给 */
export function bootTexture(): THREE.Texture {
  const { canvas, g } = make(64, 128)
  const sole = (grow: number, alpha: number) => {
    g.fillStyle = `rgba(255, 255, 255, ${alpha})`
    g.beginPath()
    g.ellipse(32, 44, 17 + grow, 32 + grow, 0, 0, TAU)
    g.ellipse(32, 98, 14 + grow, 18 + grow, 0, 0, TAU)
    g.fill()
  }
  sole(5, 0.16)
  sole(2, 0.3)
  sole(0, 0.95)
  // 鞋底的横纹
  g.globalCompositeOperation = 'destination-out'
  g.fillStyle = 'rgba(0, 0, 0, 0.4)'
  for (let y = 20; y < 112; y += 11) g.fillRect(12, y, 40, 4)
  return texture(canvas)
}

/** 雪地里点着蜡烛的纸灯笼：烛火在底部，把纸袋映得下亮上暗，纸上镂着一颗星 */
export function paperBagTexture(): THREE.Texture {
  const { canvas, g } = make(64, 96)
  const paper = g.createLinearGradient(0, 96, 0, 0)
  paper.addColorStop(0, '#ffb04a')
  paper.addColorStop(0.35, '#ff9a34')
  paper.addColorStop(0.75, '#c8641c')
  paper.addColorStop(1, '#7a3a12')
  g.fillStyle = paper
  g.fillRect(0, 0, 64, 96)
  const flame = g.createRadialGradient(32, 72, 2, 32, 66, 34)
  flame.addColorStop(0, 'rgba(255, 246, 200, 1)')
  flame.addColorStop(0.4, 'rgba(255, 214, 120, 0.7)')
  flame.addColorStop(1, 'rgba(255, 170, 70, 0)')
  g.fillStyle = flame
  g.fillRect(0, 0, 64, 96)
  g.fillStyle = '#fff3cc'
  g.beginPath()
  for (let k = 0; k < 10; k++) {
    const r = k % 2 ? 5.5 : 13
    const a = (k / 10) * TAU - Math.PI / 2
    g.lineTo(32 + Math.cos(a) * r, 38 + Math.sin(a) * r)
  }
  g.closePath()
  g.fill()
  // 折起来的袋口和两边的折痕
  g.fillStyle = 'rgba(80, 34, 10, 0.55)'
  g.fillRect(0, 0, 64, 9)
  g.fillRect(0, 0, 2, 96)
  g.fillRect(62, 0, 2, 96)
  return texture(canvas)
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
