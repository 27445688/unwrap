import type { SceneInput } from './input'
import { clamp } from './util'

export interface FrameEnv {
  /** 指针横向移动带来的风，逐帧衰减 */
  windPush: number
  /** 首屏滚出视野后为 true：场景不再自动放烟花 */
  quiet: boolean
}

export interface Scene {
  resize(w: number, h: number, dpr: number): void
  frame(ctx: CanvasRenderingContext2D, dt: number, t: number, env: FrameEnv): void
  tap(x: number, y: number): void
}

// 超大屏幕上限制画布像素总量，避免填充率拖垮帧率
const PIXEL_BUDGET = 6_000_000

export class Engine implements SceneInput {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private scene: Scene
  private animated: boolean
  private env: FrameEnv = { windPush: 0, quiet: false }
  private observer: ResizeObserver
  private raf = 0
  private last = 0
  private t = 0
  private stale = true
  private pointerX: number | null = null
  private timers: number[] = []

  /** animated 为 false 时（系统开启了“减少动态效果”）只画静止的一帧 */
  constructor(canvas: HTMLCanvasElement, scene: Scene, animated: boolean) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.scene = scene
    this.animated = animated
    this.observer = new ResizeObserver(() => {
      this.stale = true
      this.schedule()
    })
  }

  start() {
    this.observer.observe(this.canvas)
    window.addEventListener('pointermove', this.onPointerMove, { passive: true })
    document.addEventListener('visibilitychange', this.onVisibility)
    this.schedule()
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.timers.forEach((timer) => window.clearTimeout(timer))
    this.observer.disconnect()
    window.removeEventListener('pointermove', this.onPointerMove)
    document.removeEventListener('visibilitychange', this.onVisibility)
  }

  setQuiet(quiet: boolean) {
    this.env.quiet = quiet
  }

  tap(x: number, y: number) {
    if (this.animated) this.scene.tap(x, y)
  }

  /** 平面场景转不了，拖动只当作一阵风 */
  drag(dx: number) {
    this.env.windPush = clamp(this.env.windPush + dx * 0.9, -160, 160)
  }

  release() {}

  /** 平面场景的终场：十来秒里在画面上半部接连点出二十几发 */
  celebrate() {
    if (!this.animated) return
    for (let i = 0; i < 26; i++) {
      this.timers.push(
        window.setTimeout(() => this.scene.tap(this.canvas.clientWidth * (0.1 + Math.random() * 0.8), this.canvas.clientHeight * (0.1 + Math.random() * 0.4)), i * 420 + Math.random() * 300),
      )
    }
  }

  private schedule() {
    if (!this.raf && !document.hidden) this.raf = requestAnimationFrame(this.loop)
  }

  private loop = (ts: number) => {
    this.raf = 0
    const dt = this.animated && this.last ? Math.min(0.05, (ts - this.last) / 1000) : 0
    this.last = ts
    this.t += dt
    if (this.stale) this.fit()
    this.env.windPush *= Math.exp(-dt * 1.8)
    this.scene.frame(this.ctx, dt, this.t, this.env)
    if (this.animated) this.schedule()
  }

  private fit() {
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    if (!w || !h) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(PIXEL_BUDGET / (w * h)))
    this.canvas.width = Math.round(w * dpr)
    this.canvas.height = Math.round(h * dpr)
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.scene.resize(w, h, dpr)
    this.stale = false
  }

  private onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    } else {
      this.last = 0
      this.schedule()
    }
  }

  private onPointerMove = (e: PointerEvent) => {
    const dx = this.pointerX === null ? 0 : e.clientX - this.pointerX
    this.pointerX = e.clientX
    // 触屏上两次触摸之间坐标会跳变，跳变不算作风
    if (Math.abs(dx) < 120) this.env.windPush = clamp(this.env.windPush + dx * 0.9, -160, 160)
  }
}
