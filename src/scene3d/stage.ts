import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { now } from '../lib/clock'
import type { Holiday, HolidayId, Theme } from '../lib/holidays'
import type { SceneInput } from '../scene/input'
import { UNREFLECTED } from './common'
import { WORLD_LOADERS } from './loaders'
import { Pace, QUALITY } from './pace'

/** 镜头怎么摆。位置和注视点都是相对 pivot 的偏移，拖动时绕 pivot 的竖轴转，可以转满一圈 */
export interface Framing {
  fov: number
  pivot: THREE.Vector3
  eye: THREE.Vector3
  look: THREE.Vector3
  /** 把画面整体右移、下移的比例（相对视口宽高），让主体避开正中的倒计时 */
  shiftX: number
  shiftY: number
  azimuth: number
}

/** 视口，以及首屏文字占掉的范围（像素）。场景据此把主体摆到文字挡不住的地方 */
export interface ViewInfo {
  width: number
  height: number
  contentRight: number
  contentBottom: number
  /** 场景主体的脚最低能落到哪里（手机上主按钮浮在屏幕底部，要让开它） */
  floor: number
}

/** 场景的主角有多大。up、down 是从注视点往上到顶、往下到脚（含脚边的东西）各有多少个单位 */
export interface Hero {
  width: number
  up: number
  down: number
  lookY: number
  eyeY: number
  /** 镜头绕主角一圈的半径。会挡住视线的东西都要摆在这个圈的外面 */
  orbit: number
  /** 竖屏时镜头先绕到哪个角度 */
  tallAzimuth?: number
}

/**
 * 把主角摆在首屏文字挡不住的地方：文字右边，或者文字下面，哪种能摆得更大就用哪种。
 * 镜头离主角的距离是固定的，主角在屏幕上该多大，靠视角的宽窄来调。可以绕着转一整圈。
 */
export function frameHero(view: ViewInfo, hero: Hero): Framing {
  const { width: w, height: h, floor } = view
  const tall = hero.up + hero.down
  const beside = Math.min(((w - view.contentRight) * 0.96) / hero.width, (floor - h * 0.08) / tall)
  const below = Math.min((w * 0.9) / hero.width, (floor - view.contentBottom - 6) / tall)
  const side = beside >= below
  const wanted = Math.max(beside, below, 1)
  const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(h / (2 * hero.orbit * wanted))), 30, 78)
  const pxPerUnit = h / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2) * hero.orbit)
  const centerX = side ? (view.contentRight + w * 0.985) / 2 : w * 0.56
  // 屏幕太小、视角放到最宽还是摆不下时，主角的顶贴着文字，脚压到按钮后面去
  const centerY = Math.max(floor - hero.down * pxPerUnit, side ? 0 : view.contentBottom + 6 + hero.up * pxPerUnit)
  return {
    fov,
    pivot: new THREE.Vector3(0, 0, 0),
    eye: new THREE.Vector3(0, hero.eyeY, hero.orbit),
    look: new THREE.Vector3(0, hero.lookY, 0),
    shiftX: (centerX - w / 2) / w,
    shiftY: (centerY - h / 2) / h,
    azimuth: side ? 0 : (hero.tallAzimuth ?? 0),
  }
}

export interface FrameContext {
  camera: THREE.PerspectiveCamera
  /** 首屏滚出视野或弹层打开时为 true */
  quiet: boolean
  /** 指针横向移动带来的风 */
  wind: number
  /** 世界里 1 个单位在距离 1 处占多少像素，用来换算粒子大小 */
  pointScale: number
  pixelRatio: number
  /** 离这个节日的零点还有几秒（带小数）。只在最后十秒里有值，场景这时候屏住呼吸；其余时间是 null */
  countdown: number | null
  /** 今天就是这个节日：场景比平时热闹 */
  party: boolean
}

/** 一个节日的三维世界 */
export interface World {
  scene: THREE.Scene
  exposure: number
  bloom: { strength: number; radius: number; threshold: number }
  frame(view: ViewInfo): Framing
  update(dt: number, t: number, ctx: FrameContext): void
  tap(ray: THREE.Raycaster): void
  /** 零点到了（或者访客想再看一遍）：放一遍终场 */
  finale(): void
  /** 树下属于用户的礼物（胶囊）个数 */
  setGifts?(count: number): void
  dispose(): void
}

export interface WorldEnv {
  renderer: THREE.WebGLRenderer
  /** 手机等性能有限的设备：减少粒子和细节 */
  low: boolean
  /** 节日在哪一年。元旦的灯牌、大屏幕、烟花上都写着它 */
  year: number
}

/**
 * 夜空是一大片极暗的渐变，而屏幕上每种颜色只有 256 级，会显出一圈圈的色带。
 * 最后输出时给每个像素加上不到一级的抖动，把色带的边界打散
 */
function dithered(pass: OutputPass): OutputPass {
  const { material } = pass
  material.fragmentShader = material.fragmentShader.replace(
    /\}\s*$/,
    `  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
    }`,
  )
  return pass
}

const FADE_MS = 420
/** 松手后惯性最快转多快（弧度每秒）。不设上限的话，快速一甩能转好几圈 */
const MAX_SPIN = 2.2
/** 没人碰的时候镜头自己绕着主角走的速度：一圈七八分钟 */
const AUTO_ORBIT = 0.014
/** 放终场的时候镜头绕得快一些，把四周的热闹都扫一遍。不能太快：拼出来的字要在天上停两三秒，转快了会漂出画面 */
const FINALE_ORBIT = 0.028
const FINALE_SECONDS = 46

export class Stage3D implements SceneInput {
  private canvas: HTMLCanvasElement
  private renderer: THREE.WebGLRenderer
  private composer: EffectComposer
  private renderPass: RenderPass
  private bloomPass: UnrealBloomPass
  // 近裁剪面不能太近：0.1 的话，三百个单位以外隔着不到 0.1 的两层东西就分不清前后，会闪成一条条虚线
  private camera = new THREE.PerspectiveCamera(40, 1, 0.5, 900)
  private raycaster = new THREE.Raycaster()
  private observer: ResizeObserver
  /** 建好的世界，每种节日留一个；id 是照哪一年的节日建的 */
  private worlds = new Map<Theme, { id: HolidayId; world: World }>()
  /** 换了年份、已经被新的顶替的世界：可能还在屏幕上，等换下来了再释放 */
  private retired = new Set<World>()
  private world: World | null = null
  private framing: Framing | null = null
  private wanted: HolidayId | null = null
  private animated: boolean
  private low: boolean
  private onSlow: () => void
  private quiet = false
  private gifts = 0
  private content: { right: number; bottom: number; floor: number } | null = null
  private raf = 0
  private last = 0
  private t = 0
  private frames = 0
  private stale = true
  private height = 1
  // 拖动转场景
  private turn = 0
  private spin = 0
  private dragging = false
  private dragAt = 0
  /** 距离上一次拖动或点击过了多久（秒） */
  private idle = 0
  // 当前节日的起止时间，和终场的状态
  private startMs = Infinity
  private endMs = Infinity
  private finaleLeft = 0
  private finalePending = false
  /** 此刻实际用的视角和画面偏移。首屏文字的占位变了（比如零点一到换成了祝福语），它慢慢追上新的取景，不跳 */
  private shown: { fov: number; shiftX: number; shiftY: number; width: number; height: number } | null = null
  /** 当前的世界是什么时候换上来的（舞台时间） */
  private shownAt = 0
  // 指针位置（-1..1）带来的轻微视差，和横向移动带来的风
  private pointer = new THREE.Vector2()
  private parallax = new THREE.Vector2()
  private pointerX: number | null = null
  private wind = 0
  // 帧率监控：太卡就一档一档降画质，再不行通知外面换回 2D。一直盯着，零点的终场比平时吃力得多
  private pace = new Pace()
  private destroyed = false

  constructor(canvas: HTMLCanvasElement, options: { animated: boolean; onSlow: () => void }) {
    this.canvas = canvas
    this.animated = options.animated
    this.onSlow = options.onSlow
    this.low = window.matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.setClearColor(0x000000, 1)

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.low ? 0 : 4 })
    this.composer = new EffectComposer(this.renderer, target)
    this.renderPass = new RenderPass(new THREE.Scene(), this.camera)
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.8, 0.6, 0.9)
    this.composer.addPass(this.renderPass)
    this.composer.addPass(this.bloomPass)
    this.composer.addPass(dithered(new OutputPass()))

    this.observer = new ResizeObserver(() => {
      this.stale = true
      this.schedule()
    })
    this.observer.observe(canvas)
    window.addEventListener('pointermove', this.onPointerMove, { passive: true })
    document.addEventListener('visibilitychange', this.onVisibility)
    canvas.addEventListener('webglcontextlost', this.onSlow)
    this.camera.layers.enable(UNREFLECTED)
    this.raycaster.layers.enable(UNREFLECTED)
    canvas.style.opacity = '0'
    canvas.style.transition = `opacity ${FADE_MS}ms ease`
    // 开发时在控制台和自动化截图里用：__stage.turn = 1.57 把镜头转到指定角度
    if (import.meta.env.DEV) Object.assign(window, { __stage: this })
  }

  /** 切到某个节日的世界：没建过就先建，然后暗转过去。传 null 表示暂时让位给平面场景 */
  async show(holiday: Holiday | null) {
    const id = holiday?.id ?? null
    this.wanted = id
    const load = holiday && WORLD_LOADERS[holiday.theme]
    if (!holiday || !load) {
      // 淡出后停止渲染，世界留着，回来时不用重建
      this.canvas.style.opacity = '0'
      await new Promise((resolve) => window.setTimeout(resolve, FADE_MS))
      if (this.wanted === id) this.world = null
      return
    }
    const { theme, year } = holiday
    // 场景里有些地方写着年份，所以要的是同一年的
    const ready = () => {
      const built = this.worlds.get(theme)
      return built?.id === id ? built.world : undefined
    }
    let world = ready()
    if (!world) {
      const module = await load()
      // 等待期间可能已经销毁，或者别处已经建好了
      if (this.destroyed) return
      world = ready()
      if (!world) {
        world = module.default({ renderer: this.renderer, low: this.low, year })
        // 把这个世界里所有材质的着色器先编译好，包括此刻藏着的东西（空投的礼物、零点才出场的金龙）：
        // 不然它们第一次露面的那一帧会卡一下。要在合成器的渲染目标上编译，编出来的才是实际用的那一版
        this.renderer.setRenderTarget(this.composer.readBuffer)
        this.renderer.compile(world.scene, this.camera)
        this.renderer.setRenderTarget(null)
        const replaced = this.worlds.get(theme)
        if (replaced) this.retired.add(replaced.world)
        this.worlds.set(theme, { id: holiday.id, world })
      }
    }
    if (this.wanted !== id || this.world === world) return
    if (this.world) {
      this.canvas.style.opacity = '0'
      await new Promise((resolve) => window.setTimeout(resolve, FADE_MS))
      if (this.wanted !== id) return
    }
    this.world = world
    this.retired.forEach((old) => old.dispose())
    this.retired.clear()
    this.renderPass.scene = world.scene
    this.bloomPass.strength = world.bloom.strength
    this.bloomPass.radius = world.bloom.radius
    this.bloomPass.threshold = world.bloom.threshold
    this.renderer.toneMappingExposure = world.exposure
    world.setGifts?.(this.gifts)
    this.turn = 0
    this.spin = 0
    this.idle = 0
    this.finaleLeft = 0
    this.shown = null
    this.shownAt = this.t
    this.pace.reset()
    this.stale = true
    this.last = 0
    this.schedule()
    // 画出第一帧之后再淡入
    requestAnimationFrame(() => requestAnimationFrame(() => (this.canvas.style.opacity = '1')))
  }

  setQuiet(quiet: boolean) {
    this.quiet = quiet
  }

  /** 首屏文字块的右边缘、下边缘，以及场景主体的脚最低能落到哪里 */
  setContentBox(right: number, bottom: number, floor: number) {
    this.content = { right, bottom, floor }
    this.stale = true
    this.schedule()
  }

  setGifts(count: number) {
    this.gifts = count
    this.world?.setGifts?.(count)
  }

  /** 当前节日从什么时候到什么时候（毫秒时间戳）。场景据此知道离零点还有多久、今天是不是节日 */
  setSchedule(startMs: number, endMs: number) {
    this.startMs = startMs
    this.endMs = endMs
  }

  /** 让当前的世界放一遍终场。先记着，等世界建好、画过一帧（知道镜头在哪了）再放 */
  celebrate() {
    if (!this.animated) return
    this.finalePending = true
    this.schedule()
  }

  tap(x: number, y: number) {
    if (!this.world || !this.animated) return
    const box = this.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(((x - box.left) / box.width) * 2 - 1, -((y - box.top) / box.height) * 2 + 1)
    this.raycaster.setFromCamera(ndc, this.camera)
    this.world.tap(this.raycaster)
    this.idle = 0
  }

  drag(dx: number) {
    if (!this.animated) return
    const now = performance.now()
    const angle = -dx * 0.005
    this.turn += angle
    // 记下松手前的角速度，松手后靠惯性继续转一会儿
    const dt = Math.max(8, now - this.dragAt) / 1000
    this.spin = this.dragging ? THREE.MathUtils.clamp(this.spin * 0.5 + (angle / dt) * 0.5, -MAX_SPIN, MAX_SPIN) : 0
    this.dragAt = now
    this.dragging = true
    this.idle = 0
  }

  release() {
    this.dragging = false
    if (performance.now() - this.dragAt > 80) this.spin = 0
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.destroyed = true
    this.observer.disconnect()
    window.removeEventListener('pointermove', this.onPointerMove)
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.canvas.removeEventListener('webglcontextlost', this.onSlow)
    this.worlds.forEach(({ world }) => world.dispose())
    this.worlds.clear()
    this.retired.forEach((world) => world.dispose())
    this.retired.clear()
    this.world = null
    this.composer.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }

  private schedule() {
    if (!this.raf && !document.hidden) this.raf = requestAnimationFrame(this.loop)
  }

  private loop = (ts: number) => {
    this.raf = 0
    const world = this.world
    if (!world) return
    const raw = this.last ? (ts - this.last) / 1000 : 0
    this.last = ts
    if (this.animated) this.schedule()

    // 首屏不在眼前时每三帧才画一帧
    this.frames++
    if (this.quiet && this.frames % 3) return
    const dt = this.animated ? Math.min(0.05, this.quiet ? raw * 3 : raw) : 0
    this.t += dt
    if (this.stale) this.fit()
    const framing = this.framing
    if (!framing) return

    if (!this.dragging) {
      this.idle += dt
      // 松手后先靠惯性转一会儿；几秒没人碰，镜头就自己绕着主角慢慢走，四周的景物轮流转到眼前
      const orbit = this.finaleLeft > 0 ? FINALE_ORBIT * Math.min(1, this.finaleLeft / 6) : AUTO_ORBIT
      this.turn += (this.spin + orbit * THREE.MathUtils.smoothstep(this.idle, this.finaleLeft > 0 ? 1.5 : 3, this.finaleLeft > 0 ? 4 : 8)) * dt
      this.spin *= Math.exp(-2.6 * dt)
    }
    this.finaleLeft = Math.max(0, this.finaleLeft - dt)
    this.parallax.lerp(this.pointer, Math.min(1, dt * 3))
    this.wind *= Math.exp(-dt * 1.8)

    // 取景变了：视角和画面偏移慢慢追过去
    const shown = this.shown
    if (shown && (shown.fov !== framing.fov || shown.shiftX !== framing.shiftX || shown.shiftY !== framing.shiftY)) {
      const k = 1 - Math.exp(-dt * 3.2)
      shown.fov += (framing.fov - shown.fov) * k
      shown.shiftX += (framing.shiftX - shown.shiftX) * k
      shown.shiftY += (framing.shiftY - shown.shiftY) * k
      if (Math.abs(shown.fov - framing.fov) < 0.01 && Math.abs(shown.shiftX - framing.shiftX) < 0.0005 && Math.abs(shown.shiftY - framing.shiftY) < 0.0005) {
        shown.fov = framing.fov
        shown.shiftX = framing.shiftX
        shown.shiftY = framing.shiftY
      }
      this.applyShown()
    }

    const azimuth = framing.azimuth + this.turn + this.parallax.x * 0.03
    const cos = Math.cos(azimuth)
    const sin = Math.sin(azimuth)
    const { pivot, eye, look } = framing
    this.camera.position.set(
      pivot.x + eye.x * cos + eye.z * sin,
      pivot.y + eye.y + this.parallax.y * 0.12,
      pivot.z - eye.x * sin + eye.z * cos,
    )
    this.camera.lookAt(pivot.x + look.x * cos + look.z * sin, pivot.y + look.y, pivot.z - look.x * sin + look.z * cos)

    const pixelRatio = this.renderer.getPixelRatio()
    const clock = now()
    const left = (this.startMs - clock) / 1000
    world.update(dt, this.t, {
      camera: this.camera,
      quiet: this.quiet,
      wind: this.wind,
      pointScale: (this.height * pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)),
      pixelRatio,
      countdown: left > 0 && left <= 10 ? left : null,
      party: clock >= this.startMs && clock < this.endMs,
    })
    if (this.finalePending) {
      this.finalePending = false
      world.finale()
      this.finaleLeft = FINALE_SECONDS
      this.idle = Math.max(this.idle, 1.5)
    }
    if (QUALITY[this.pace.level].bloom) this.composer.render()
    else this.renderer.render(world.scene, this.camera)

    // 刚换上场景的头两秒在编译着色器、上传贴图，不算数
    if (this.quiet || !this.animated || raw <= 0 || this.t - this.shownAt < 2) return
    const verdict = this.pace.frame(raw, this.finaleLeft > 0 || (left > 0 && left <= 10))
    if (verdict === 'lower') this.stale = true
    else if (verdict === 'give-up') this.onSlow()
  }

  private fit() {
    const world = this.world
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    if (!world || !w || !h) return
    this.height = h
    const budget = this.low ? 2_300_000 : 4_200_000
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(budget / (w * h))) * QUALITY[this.pace.level].resolution
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w, h, false)
    this.composer.setPixelRatio(ratio)
    this.composer.setSize(w, h)
    const framing = world.frame({
      width: w,
      height: h,
      contentRight: this.content?.right ?? w * 0.64,
      contentBottom: this.content?.bottom ?? h * 0.66,
      floor: this.content?.floor ?? h * 0.93,
    })
    this.framing = framing
    // 刚换了世界、窗口大小变了、或者不放动画：直接到位。否则留给 loop 慢慢追
    if (!this.shown || this.shown.width !== w || this.shown.height !== h || !this.animated || this.t - this.shownAt < 0.6) {
      this.shown = { fov: framing.fov, shiftX: framing.shiftX, shiftY: framing.shiftY, width: w, height: h }
    }
    this.applyShown()
    this.stale = false
  }

  private applyShown() {
    const shown = this.shown
    if (!shown) return
    this.camera.fov = shown.fov
    this.camera.aspect = shown.width / shown.height
    this.camera.setViewOffset(shown.width, shown.height, -shown.shiftX * shown.width, -shown.shiftY * shown.height, shown.width, shown.height)
    this.camera.updateProjectionMatrix()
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
    this.pointer.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2)
    const dx = this.pointerX === null ? 0 : e.clientX - this.pointerX
    this.pointerX = e.clientX
    if (Math.abs(dx) < 120) this.wind = THREE.MathUtils.clamp(this.wind + dx * 0.9, -160, 160)
  }
}
