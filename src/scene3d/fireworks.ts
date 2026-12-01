import * as THREE from 'three'
import { Sparks, TAU } from './common'

type Kind = 'peony' | 'ring' | 'willow' | 'chrysanthemum' | 'crackle'

const KINDS: readonly Kind[] = ['peony', 'peony', 'chrysanthemum', 'ring', 'willow', 'crackle']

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
  flicker: boolean
  /** 熄灭时再炸出几粒小火星 */
  pop: boolean
  /** 还在升空的弹体：寿命到了就炸开 */
  shell: boolean
}

/** 三维的烟花：每粒火星每帧在身后留下一粒很快熄灭的光点，连起来就是拖尾 */
export class Fireworks3D {
  readonly sparks: Sparks
  /** 每炸开一朵调用一次，场景用它打一下闪光 */
  onBurst: ((x: number, y: number, z: number, color: THREE.Color) => void) | null = null
  private heads: Head[] = []
  private palette: THREE.Color[]
  private low: boolean
  private tick = 0
  private at = new THREE.Vector3()
  private white = new THREE.Color(1.6, 1.6, 1.6)
  private gold = new THREE.Color(1.9, 1.25, 0.5)

  constructor(map: THREE.Texture, palette: readonly number[], low: boolean) {
    this.low = low
    this.sparks = new Sparks(low ? 6000 : 20000, map, true)
    this.palette = palette.map((hex) => new THREE.Color(hex).multiplyScalar(1.7))
  }

  /** 从一点升空，到另一点炸开 */
  launch(from: THREE.Vector3, to: THREE.Vector3) {
    const ttl = 0.9 + Math.random() * 0.4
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
      trail: 0.3,
      size: 0.34,
      flicker: false,
      pop: false,
      shell: true,
    })
  }

  private explode(x: number, y: number, z: number) {
    const room = (this.low ? 320 : 900) - this.heads.length
    if (room <= 0) return
    const kind = KINDS[Math.floor(Math.random() * KINDS.length)]
    const color = this.palette[Math.floor(Math.random() * this.palette.length)]
    const second = this.palette[Math.floor(Math.random() * this.palette.length)]
    const density = this.low ? 0.55 : 1
    const add = (vx: number, vy: number, vz: number, tint: THREE.Color, extra: Partial<Head>) =>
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
        size: 0.42,
        flicker: false,
        pop: false,
        shell: false,
        ...extra,
      })

    if (kind === 'ring') {
      // 一个随机倾斜的圆环
      const n = Math.min(room, Math.round(72 * density))
      const speed = 16 + Math.random() * 5
      const tilt = Math.random() * 1.1
      const turn = Math.random() * TAU
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU
        const px = Math.cos(a)
        const py = Math.sin(a) * Math.cos(tilt)
        const pz = Math.sin(a) * Math.sin(tilt)
        add(
          (px * Math.cos(turn) - pz * Math.sin(turn)) * speed,
          py * speed,
          (px * Math.sin(turn) + pz * Math.cos(turn)) * speed,
          i % 2 ? color : second,
          { ttl: 1.2 + Math.random() * 0.4 },
        )
      }
    } else {
      const willow = kind === 'willow'
      const big = kind === 'chrysanthemum'
      const n = Math.min(room, Math.round((willow ? 90 : big ? 150 : 110) * density))
      const speed = willow ? 10 : (big ? 22 : 18) + Math.random() * 4
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU
        const h = Math.random() * 2 - 1
        const r = Math.sqrt(1 - h * h)
        if (willow) {
          // 垂柳：火星飞得慢、亮得久，拖着长长的金色尾巴垂下来
          const s = speed * (0.5 + Math.random() * 0.9)
          add(r * Math.cos(a) * s, h * s + 3, r * Math.sin(a) * s, this.gold, {
            ttl: 2.6 + Math.random() * 0.9,
            drag: 0.9,
            gravity: 5.5,
            trail: 0.95,
            size: 0.34,
            flicker: true,
          })
        } else {
          const core = i % 6 === 0
          const s = speed * (core ? 0.45 : 1)
          add(r * Math.cos(a) * s, h * s, r * Math.sin(a) * s, core ? second : color, {
            trail: big ? 0.7 : 0.4,
            flicker: kind === 'crackle',
            pop: kind === 'crackle' && i % 2 === 0,
          })
        }
      }
    }
    // 炸开瞬间中心的一团强光
    this.sparks.emit(this.at.set(x, y, z), 0, 0, 0, this.white, 0.7, 5, 0.18, 0, 0)
    this.onBurst?.(x, y, z, color)
  }

  update(dt: number, pointScale: number) {
    const { heads, sparks, at } = this
    this.tick++
    // 手机上隔一帧才留一粒拖尾
    const emit = dt > 0 && (!this.low || this.tick % 2 === 0)
    for (let i = heads.length - 1; i >= 0; i--) {
      const h = heads[i]
      h.life += dt
      if (h.life >= h.ttl) {
        heads[i] = heads[heads.length - 1]
        heads.pop()
        if (h.shell) {
          this.explode(h.x, h.y, h.z)
        } else if (h.pop) {
          at.set(h.x, h.y, h.z)
          for (let j = 0; j < 4; j++) {
            sparks.emit(at, Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5, this.white, 1, 0.34, 0.25 + Math.random() * 0.2, 4, 3)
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
      if (h.flicker && p > 0.35) alpha *= 0.3 + Math.random() * 0.7
      sparks.emit(
        at.set(h.x, h.y, h.z),
        (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 0.6,
        h.color,
        alpha,
        h.size,
        h.trail,
        1.2,
        1,
      )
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
