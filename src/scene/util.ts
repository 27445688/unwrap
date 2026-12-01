export const TAU = Math.PI * 2

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const rand = (min: number, max: number) => min + Math.random() * (max - min)
export const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]

/** 固定种子的随机数：布景重绘（比如手机地址栏收起）时位置保持不变 */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

export interface Layer {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
}

/** 离屏画布：静态布景只画一次，之后每帧整张贴上去 */
export function makeLayer(w: number, h: number, dpr = 1): Layer {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * dpr))
  canvas.height = Math.max(1, Math.round(h * dpr))
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)
  return { canvas, ctx }
}

const glowCache = new Map<string, HTMLCanvasElement>()

/** 预渲染的柔光圆点，绘制时按需缩放 */
export function glow(hex: string): HTMLCanvasElement {
  let sprite = glowCache.get(hex)
  if (!sprite) {
    const { canvas, ctx } = makeLayer(64, 64)
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, rgba(hex, 1))
    gradient.addColorStop(0.2, rgba(hex, 0.55))
    gradient.addColorStop(0.5, rgba(hex, 0.16))
    gradient.addColorStop(1, rgba(hex, 0))
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
    glowCache.set(hex, canvas)
    sprite = canvas
  }
  return sprite
}

export function drawGlow(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  x: number,
  y: number,
  size: number,
  alpha: number,
) {
  ctx.globalAlpha = alpha
  ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size)
}
