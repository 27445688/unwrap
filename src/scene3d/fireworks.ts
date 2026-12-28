import * as THREE from 'three'
import { Sparks, TAU } from './common'

export type FireworkKind = 'peony' | 'ring' | 'willow' | 'chrysanthemum' | 'crackle' | 'saturn' | 'double' | 'palm' | 'strobe'

const KINDS: readonly FireworkKind[] = [
  'peony',
  'peony',
  'chrysanthemum',
  'chrysanthemum',
  'ring',
  'willow',
  'willow',
  'crackle',
  'saturn',
  'double',
  'palm',
  'strobe',
]

interface Head {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  ttl: number
  color: THREE.Color
  drag: number
  gravity: number
  /** 留下的拖尾能亮多久 */
  trail: number
  size: number
  /** 0 不闪；1 快熄灭时明灭不定；2 从头到尾一亮一灭 */
  flicker: 0 | 1 | 2
  /** 熄灭时再炸出几粒小火星 */
  pop: boolean
  /** 还在升空的弹体：寿命到了就炸开，炸多大、什么花型（或者拼成什么图案） */
  shell: { scale: number; kind: FireworkKind | null; pattern: Pattern | null } | null
}

/** 拼图案的烟花：炸开后每粒火星飞到图案上自己的位置停住 */
interface Pattern {
  /** 图案上的点，中心为原点，y 向上 */
  dots: readonly [x: number, y: number][]
  /** 图案朝着谁：一般是镜头的右方和上方，这样图案正对着看的人 */
  right: THREE.Vector3
  up: THREE.Vector3
  /** 图案上 1 个单位合世界里多大 */
  size: number
  /** 每粒火星多大：相邻两点间距的一半多一点。再大，点和点就糊成一片，认不出字了 */
  dot: number
  color: THREE.Color | null
}

/**
 * 拼图案的烟花该多大（图案上 1 个单位合世界里多少）：在离镜头 distance 远的地方，
 * 让图案的高度占画面高度的 share，但宽度不超过画面宽度的三分之二（镜头在慢慢转，要给它留出漂移的余地）
 */
export function patternSize(camera: THREE.PerspectiveCamera, distance: number, dots: readonly [number, number][], share: number): number {
  let half = 0.01
  for (const [x] of dots) half = Math.max(half, Math.abs(x))
  const viewHalf = distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
  return Math.min(share * viewHalf, (0.66 * viewHalf * camera.aspect) / half)
}

/** 三维的烟花：每粒火星沿着飞过的路撒下很快熄灭的光点，连起来就是拖尾 */
export class Fireworks3D {
  readonly sparks: Sparks
  /** 每炸开一朵调用一次，场景用它打一下闪光、放一声响。scale 是这一朵的大小 */
  onBurst: ((x: number, y: number, z: number, color: THREE.Color, scale: number) => void) | null = null
  private heads: Head[] = []
  private palette: THREE.Color[]
  private low: boolean
  private maxHeads: number
  private tick = 0
  private at = new THREE.Vector3()
  private white = new THREE.Color(1.6, 1.6, 1.6)
  private gold = new THREE.Color(1.9, 1.25, 0.5)

  constructor(map: THREE.Texture, palette: readonly number[], low: boolean) {
    this.low = low
    this.maxHeads = low ? 380 : 1500
    this.sparks = new Sparks(low ? 8000 : 36000, map, true)
    this.palette = palette.map((hex) => new THREE.Color(hex).multiplyScalar(1.7))
  }

  /** 从一点升空，到另一点炸开。scale 是这一朵的大小，kind 不给就随机挑一种花型 */
  launch(from: THREE.Vector3, to: THREE.Vector3, scale = 1, kind: FireworkKind | null = null) {
    const ttl = THREE.MathUtils.clamp((to.y - from.y) / 55, 0.9, 1.6) + Math.random() * 0.3
    const gravity = 9
    this.heads.push({
      x: from.x,
      y: from.y,
      z: from.z,
      vx: (to.x - from.x) / ttl,
      vy: (to.y - from.y) / ttl + 0.5 * gravity * ttl,
      vz: (to.z - from.z) / ttl,
      life: 0,
      ttl,
      color: this.gold,
      drag: 0,
      gravity,
      trail: 0.35,
      size: 0.34 * Math.sqrt(scale),
      flicker: 0,
      pop: false,
      shell: { scale, kind, pattern: null },
    })
  }

  /**
   * 放一发拼图案的烟花：在 to 炸开，拼出 dots 的形状，正对着镜头。
   * size 是图案上 1 个单位合世界里多大；color 不给就从调色板里随机挑
   */
  launchPattern(from: THREE.Vector3, to: THREE.Vector3, dots: readonly [number, number][], camera: THREE.Camera, size: number, color: THREE.Color | null = null) {
    this.launch(from, to, 1.6)
    // 相邻两点的间距：拿前几十个点两两比一下，取最近的
    let pitch = Infinity
    for (let i = 0; i < Math.min(dots.length, 48); i++) {
      for (let j = i + 1; j < Math.min(dots.length, 48); j++) {
        const d = Math.hypot(dots[i][0] - dots[j][0], dots[i][1] - dots[j][1])
        if (d > 1e-4 && d < pitch) pitch = d
      }
    }
    this.heads[this.heads.length - 1].shell!.pattern = {
      dots,
      right: new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0),
      up: new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1),
      size,
      dot: THREE.MathUtils.clamp(pitch * size * 0.55, 0.6, 2.4),
      color,
    }
  }

  /** 一颗不炸开的彗星：拖着一条粗尾巴飞出去，落下来熄灭。钟楼、塔檐上喷出来的焰火用它 */
  comet(from: THREE.Vector3, vx: number, vy: number, vz: number, color: THREE.Color, ttl: number) {
    if (this.heads.length >= this.maxHeads) return
    this.heads.push({ x: from.x, y: from.y, z: from.z, vx, vy, vz, life: 0, ttl, color, drag: 0.25, gravity: 9, trail: 0.7, size: 0.55, flicker: 1, pop: false, shell: null })
  }

  /** 一道往下淌的火瀑布：从 a 到 b 这条线上洒下火星。每帧调用一次 */
  curtain(a: THREE.Vector3, b: THREE.Vector3, color: THREE.Color, count: number) {
    for (let i = 0; i < count; i++) {
      this.at.lerpVectors(a, b, Math.random())
      this.sparks.emit(this.at, (Math.random() - 0.5) * 0.8, -Math.random() * 2, (Math.random() - 0.5) * 0.8, color, 0.9, 0.3, 1.5 + Math.random() * 1.1, 7, 1.1)
    }
  }

  /** 地上的喷花：往上喷一小把火星。每帧调用一次就是一棵火树 */
  spout(at: THREE.Vector3, color: THREE.Color, height: number, count: number) {
    const speed = Math.sqrt(2 * 14 * height)
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU
      const lean = Math.random() * 0.22 * speed
      this.sparks.emit(
        at,
        Math.cos(a) * lean,
        speed * (0.6 + Math.random() * 0.4),
        Math.sin(a) * lean,
        color,
        1,
        0.3,
        0.7 + Math.random() * 0.7,
        14,
        0.5,
      )
    }
  }

  private explodePattern(x: number, y: number, z: number, pattern: Pattern) {
    const color = pattern.color ?? this.palette[Math.floor(Math.random() * this.palette.length)]
    // 阻力让火星越飞越慢，最后停在离中心“初速 ÷ 阻力”远的地方：按图案上的位置给初速
    const drag = 2.6
    // 图案缺一块就认不出来了，所以不受火星数量上限的限制
    for (let i = 0; i < pattern.dots.length; i++) {
      const [dx, dy] = pattern.dots[i]
      const { right, up, size } = pattern
      this.heads.push({
        x,
        y,
        z,
        vx: (right.x * dx + up.x * dy) * size * drag,
        vy: (right.y * dx + up.y * dy) * size * drag + 1.2,
        vz: (right.z * dx + up.z * dy) * size * drag,
        life: 0,
        ttl: 2.9 + Math.random() * 0.5,
        color,
        drag,
        gravity: 1.1,
        trail: 0.24,
        size: pattern.dot,
        flicker: 1,
        pop: false,
        shell: null,
      })
    }
    this.sparks.emit(this.at.set(x, y, z), 0, 0, 0, this.white, 0.7, 7, 0.18, 0, 0)
    this.onBurst?.(x, y, z, color, 2.2)
  }

  private explode(x: number, y: number, z: number, scale: number, kind: FireworkKind) {
    let room = this.maxHeads - this.heads.length
    if (room <= 0) return
    const color = this.palette[Math.floor(Math.random() * this.palette.length)]
    const second = this.palette[Math.floor(Math.random() * this.palette.length)]
    const density = this.low ? 0.55 : 1
    const big = Math.sqrt(scale)
    const add = (vx: number, vy: number, vz: number, tint: THREE.Color, extra?: Partial<Head>) => {
      if (room-- <= 0) return
      this.heads.push({
        x,
        y,
        z,
        vx,
        vy,
        vz,
        life: 0,
        ttl: 1.3 + Math.random() * 0.6,
        color: tint,
        drag: 1.6,
        gravity: 3,
        trail: 0.4,
        size: 0.42 * big,
        flicker: 0,
        pop: false,
        shell: null,
        ...extra,
      })
    }
    // 朝四面八方散开的一团。速度几乎一样，炸开来是一层球壳而不是一个实心球
    const sphere = (count: number, speed: number, tint: THREE.Color, extra?: Partial<Head>) => {
      for (let i = Math.round(count * density); i > 0; i--) {
        const a = Math.random() * TAU
        const h = Math.random() * 2 - 1
        const r = Math.sqrt(1 - h * h)
        const s = speed * scale * (0.92 + Math.random() * 0.08)
        add(r * Math.cos(a) * s, h * s, r * Math.sin(a) * s, tint, extra)
      }
    }
    // 一个随机倾斜的圆环
    const ring = (count: number, speed: number, a: THREE.Color, b: THREE.Color) => {
      const n = Math.round(count * density)
      const tilt = Math.random() * 1.1
      const turn = Math.random() * TAU
      for (let i = 0; i < n; i++) {
        const angle = (i / n) * TAU
        const px = Math.cos(angle)
        const py = Math.sin(angle) * Math.cos(tilt)
        const pz = Math.sin(angle) * Math.sin(tilt)
        const s = speed * scale
        add((px * Math.cos(turn) - pz * Math.sin(turn)) * s, py * s, (px * Math.sin(turn) + pz * Math.cos(turn)) * s, i % 2 ? a : b, {
          ttl: 1.2 + Math.random() * 0.4,
        })
      }
    }

    if (kind === 'peony') {
      sphere(110, 18, color)
      sphere(22, 8, second)
    } else if (kind === 'chrysanthemum') {
      // 菊花：火星拖着长尾
      sphere(150, 22, color, { trail: 0.75 })
      sphere(20, 7, this.white, { trail: 0.2 })
    } else if (kind === 'crackle') {
      // 快熄灭时噼噼啪啪炸出小火星
      sphere(60, 17, color, { flicker: 1, pop: true })
      sphere(55, 17, color, { flicker: 1 })
    } else if (kind === 'ring') {
      ring(72, 16 + Math.random() * 5, color, second)
    } else if (kind === 'saturn') {
      // 土星：一团球，外面套一个环
      sphere(70, 11, color)
      ring(64, 21, second, second)
    } else if (kind === 'double') {
      // 两层不同颜色的球壳
      sphere(100, 21, color)
      sphere(60, 11.5, second)
    } else if (kind === 'palm') {
      // 棕榈：十几道粗壮的金色火流往上甩出去，再垂下来
      for (let arm = 12 + Math.floor(Math.random() * 4); arm > 0; arm--) {
        const a = Math.random() * TAU
        const e = 0.35 + Math.random() * 0.95
        for (let i = 0; i < 5; i++) {
          const s = 19 * scale * (0.84 + i * 0.04)
          add(Math.cos(e) * Math.cos(a) * s, Math.sin(e) * s, Math.cos(e) * Math.sin(a) * s, this.gold, {
            ttl: 2 + Math.random() * 0.5,
            drag: 1,
            gravity: 7,
            trail: 0.9,
            size: 0.5 * big,
          })
        }
      }
    } else if (kind === 'strobe') {
      // 一团闪个不停的银色碎屑，慢慢往下飘
      sphere(130, 14, this.white, { ttl: 2.3 + Math.random() * 0.8, drag: 2, gravity: 1.4, trail: 0.1, flicker: 2, size: 0.5 * big })
    } else {
      // 垂柳：火星飞得慢、亮得久，拖着长长的金色尾巴垂下来
      for (let i = Math.round(90 * density); i > 0; i--) {
        const a = Math.random() * TAU
        const h = Math.random() * 2 - 1
        const r = Math.sqrt(1 - h * h)
        const s = 10 * scale * (0.5 + Math.random() * 0.9)
        add(r * Math.cos(a) * s, h * s + 3 * scale, r * Math.sin(a) * s, this.gold, {
          ttl: 2.6 + Math.random() * 0.9,
          drag: 0.9,
          gravity: 5.5,
          trail: 0.95,
          size: 0.34 * big,
          flicker: 1,
        })
      }
    }
    // 炸开瞬间中心的一团强光
    this.sparks.emit(this.at.set(x, y, z), 0, 0, 0, this.white, 0.6, 3.4 * scale, 0.16, 0, 0)
    this.onBurst?.(x, y, z, color, scale)
  }

  update(dt: number, pointScale: number) {
    const { heads, sparks, at } = this
    this.tick++
    // 手机上隔一帧才撒一次；粒子池快满的时候也省着用
    const every = (this.low ? 2 : 1) + (sparks.load > 0.7 ? 1 : 0)
    const emit = dt > 0 && this.tick % every === 0
    // 两次之间飞出去多远，中间就补几粒：不然飞得快的、帧率低的时候，拖尾是一串断开的点
    const most = sparks.load > 0.7 ? 1 : sparks.load > 0.4 ? 2 : 4
    for (let i = heads.length - 1; i >= 0; i--) {
      const h = heads[i]
      h.life += dt
      if (h.life >= h.ttl) {
        heads[i] = heads[heads.length - 1]
        heads.pop()
        if (h.shell?.pattern) {
          this.explodePattern(h.x, h.y, h.z, h.shell.pattern)
        } else if (h.shell) {
          this.explode(h.x, h.y, h.z, h.shell.scale, h.shell.kind ?? KINDS[Math.floor(Math.random() * KINDS.length)])
        } else if (h.pop) {
          at.set(h.x, h.y, h.z)
          for (let j = 0; j < 4; j++) {
            sparks.emit(at, Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5, this.white, 1, h.size * 0.8, 0.25 + Math.random() * 0.2, 4, 3)
          }
        }
        continue
      }
      const drag = Math.exp(-h.drag * dt)
      h.vx *= drag
      h.vy = h.vy * drag - h.gravity * dt
      h.vz *= drag
      h.x += h.vx * dt
      h.y += h.vy * dt
      h.z += h.vz * dt
      if (!emit) continue
      const p = h.life / h.ttl
      let alpha = p < 0.55 ? 1 : (1 - p) / 0.45
      if (h.flicker === 2) alpha *= Math.random() < 0.3 ? 1 : 0.04
      else if (h.flicker === 1 && p > 0.35) alpha *= 0.3 + Math.random() * 0.7
      const span = Math.min(dt * every, h.life)
      const gap = Math.hypot(h.vx, h.vy, h.vz) * span
      // 升空的弹体飞得最快、数量又少，再忙也给它补满
      const count = Math.min(h.shell ? 5 : most, Math.max(1, Math.ceil(gap / (h.size * 0.85))))
      // 光点是叠加发亮的：补得越密，每一粒就要越淡，不然整朵花会亮成一团白
      const share = alpha / Math.sqrt(count)
      for (let k = 0; k < count; k++) {
        // 补在身后的那几粒是早先留下的，也早一点熄灭
        const ago = (k / count) * span
        sparks.emit(
          at.set(h.x - h.vx * ago, h.y - h.vy * ago, h.z - h.vz * ago),
          (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 0.6,
          h.color,
          share,
          h.size,
          Math.max(0.02, h.trail - ago),
          1.2,
          1,
        )
      }
    }
    sparks.update(dt, pointScale)
  }
}

/** 烟花炸开时照亮四周的几盏灯，轮流使用 */
export class BurstLights {
  readonly lights: THREE.PointLight[] = []
  private next = 0

  constructor(count: number, distance: number) {
    for (let i = 0; i < count; i++) this.lights.push(new THREE.PointLight(0xffffff, 0, distance, 1.4))
  }

  flash(x: number, y: number, z: number, color: THREE.Color, power: number) {
    const light = this.lights[this.next]
    this.next = (this.next + 1) % this.lights.length
    light.position.set(x, y, z)
    light.color.copy(color).multiplyScalar(1 / 1.7)
    light.intensity = power
  }

  update(dt: number) {
    for (const light of this.lights) light.intensity *= Math.exp(-dt * 2.2)
  }
}
