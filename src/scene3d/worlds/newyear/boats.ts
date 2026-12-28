import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { seeded } from '../../../scene/util'
import { TAU, glowPoints, polar, shaded, tinted, type GlowSpot } from '../../common'
import { BARGE_R, LANES } from './layout'
import type { Shared } from './shared'

// 湖上的船：放烟花的驳船和来来往往的游船。镜头绕湖走的时候它们会贴着眼前过去，细节要经得起近看。
// 灯光是画在颜色里的：船舱的窗亮着，甲板被灯照亮，每一面按朝向压过明暗

const BARGE_ANGLES = Array.from({ length: 6 }, (_, k) => ((k + 0.5) / 6) * TAU)
/** 烟花从这里升空 */
export const BARGES = BARGE_ANGLES.map((angle) => polar(angle, BARGE_R, 1.2))

type Rgb = readonly [r: number, g: number, b: number]

const WHITE: Rgb = [0.5, 0.49, 0.52]
const NAVY: Rgb = [0.035, 0.05, 0.12]
const DARK: Rgb = [0.03, 0.032, 0.045]
const TEAK: Rgb = [0.24, 0.135, 0.07]
const RUST: Rgb = [0.22, 0.03, 0.02]
const STEEL: Rgb = [0.24, 0.25, 0.3]
const ORANGE: Rgb = [0.85, 0.24, 0.03]
const GOLD: Rgb = [1.1, 0.7, 0.3]

/** 攒零件：每块上好颜色、按朝向压过明暗，最后拼成一个网格 */
class Kit {
  private parts: THREE.BufferGeometry[] = []
  private light = new THREE.Vector3(0.35, 0.55, 0.6)
  private level: number

  /** level 是没有灯直接照着的地方有多亮 */
  constructor(level: number) {
    this.level = level
  }

  /** glow 是自己会发光的东西：不分明暗，颜色可以大于 1 */
  add(geometry: THREE.BufferGeometry, color: Rgb, glow = false) {
    const done = tinted(geometry, new THREE.Color(...color))
    done.deleteAttribute('uv')
    if (!glow) {
      shaded(done, this.light, 0.14)
      // 夜里朝天的一面映着天光，发蓝；立着的一面被船上的灯照着，发暖
      const { normal, color: paint } = done.attributes
      for (let i = 0; i < normal.count; i++) {
        const up = Math.max(0, normal.getY(i))
        paint.setXYZ(i, paint.getX(i) * this.level * (1.08 - 0.5 * up), paint.getY(i) * this.level * (1 - 0.32 * up), paint.getZ(i) * this.level * (0.9 + 0.06 * up))
      }
    }
    this.parts.push(done)
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: Rgb, glow = false) {
    this.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color, glow)
  }

  tube(r0: number, r1: number, h: number, x: number, y: number, z: number, color: Rgb, sides = 8, glow = false) {
    this.add(new THREE.CylinderGeometry(r1, r0, h, sides).translate(x, y, z), color, glow)
  }

  /** 已经自己上好色的几何体 */
  raw(geometry: THREE.BufferGeometry) {
    geometry.deleteAttribute('uv')
    this.parts.push(geometry)
  }

  /** 一个人：腿、大衣、头、帽子。y 是脚底 */
  person(x: number, y: number, z: number, coat: Rgb, hat: Rgb) {
    this.box(0.3, 0.7, 0.24, x, y + 0.35, z, [0.05, 0.05, 0.07])
    this.tube(0.29, 0.19, 0.85, x, y + 1.1, z, coat, 6)
    this.add(new THREE.SphereGeometry(0.15, 6, 4).translate(x, y + 1.66, z), [0.5, 0.3, 0.2])
    this.add(new THREE.SphereGeometry(0.18, 6, 2, 0, TAU, 0, Math.PI / 2).translate(x, y + 1.7, z), hat)
  }

  build(): THREE.BufferGeometry {
    return mergeGeometries(this.parts)
  }
}

/** 一节船身：x 处甲板边的半宽、水线处的半宽、甲板多高 */
type Station = readonly [x: number, beam: number, water: number, deck: number]

/** 沿着几节船身，在水线以下 lo 到甲板以下 hi 之间铺一圈船壳。lo、hi 按甲板的高低算出 y */
function strake(stations: readonly Station[], lo: (deck: number) => number, hi: (deck: number) => number): THREE.BufferGeometry {
  const position: number[] = []
  const index: number[] = []
  const wide = ([, beam, water, deck]: Station, y: number) => {
    const t = THREE.MathUtils.clamp(y / deck, -0.3, 1)
    return water + (beam - water) * t * Math.abs(t)
  }
  for (const side of [1, -1]) {
    const base = position.length / 3
    stations.forEach((station, i) => {
      for (const y of [lo(station[3]), hi(station[3])]) position.push(station[0], y, side * wide(station, y))
      if (i < stations.length - 1) {
        const a = base + i * 2
        // 两舷的正面都要朝外
        if (side > 0) index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
        else index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    })
  }
  // 船尾的一块平板
  const stern = position.length / 3
  for (const y of [lo(stations[0][3]), hi(stations[0][3])]) for (const side of [-1, 1]) position.push(stations[0][0], y, side * wide(stations[0], y))
  index.push(stern, stern + 1, stern + 2, stern + 1, stern + 3, stern + 2)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** 甲板：沿着船身铺满 */
function decking(stations: readonly Station[], drop: number): THREE.BufferGeometry {
  const position: number[] = []
  const index: number[] = []
  stations.forEach(([x, beam, , deck], i) => {
    position.push(x, deck - drop, -beam * 0.97, x, deck - drop, beam * 0.97)
    if (i < stations.length - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** 侧面是一个多边形的舱室：shape 是（x, y），从船尾沿着底边往船头排；wide 是宽 */
function house(shape: readonly (readonly [number, number])[], wide: number): THREE.BufferGeometry {
  const outline = new THREE.Shape(shape.map(([x, y]) => new THREE.Vector2(x, y)))
  return new THREE.ExtrudeGeometry(outline, { depth: wide, bevelEnabled: false }).translate(0, 0, -wide / 2)
}

/** 游船：长约二十，船头朝 +x。两层舱室，上层甲板上有栏杆、雨棚和看烟花的人 */
function cruiserGeometry(low: boolean): THREE.BufferGeometry {
  const kit = new Kit(0.52)
  const rng = seeded(88)
  const stations: Station[] = [
    [-9.6, 2.25, 1.9, 1.8],
    [-7.5, 2.6, 2.3, 1.66],
    [-2, 2.75, 2.45, 1.58],
    [3, 2.7, 2.25, 1.66],
    [6, 2.3, 1.6, 1.92],
    [8.2, 1.45, 0.75, 2.26],
    [9.4, 0.72, 0.28, 2.52],
    [10.2, 0.06, 0.03, 2.74],
  ]
  // 船壳：水线上下一道红，藏青的船身，顶上一圈白，中间夹一道金线
  kit.add(strake(stations, () => -0.7, () => 0.24), RUST)
  kit.add(strake(stations, () => 0.24, (deck) => deck - 0.62), NAVY)
  kit.add(strake(stations, (deck) => deck - 0.62, (deck) => deck - 0.52), GOLD, true)
  kit.add(strake(stations, (deck) => deck - 0.52, (deck) => deck + 0.16), WHITE)
  kit.add(decking(stations, 0.02), TEAK)

  /** 一排窗：在 z 的两侧，从 x0 到 x1 平分成 count 扇。底下先垫一条深色的窗带 */
  const windows = (x0: number, x1: number, y0: number, y1: number, z: number, count: number) => {
    const step = (x1 - x0) / count
    for (const side of [-1, 1]) {
      kit.box(x1 - x0 + 0.16, y1 - y0 + 0.16, 0.06, (x0 + x1) / 2, (y0 + y1) / 2, side * z, DARK)
      for (let i = 0; i < count; i++) {
        // 有的窗亮，有的拉着帘子；上半截挨着顶灯，比下半截亮
        const k = rng() < 0.18 ? 0.16 : 0.5 + rng() * 0.6
        const x = x0 + (i + 0.5) * step
        const h = y1 - y0
        kit.box(step - 0.14, h * 0.6, 0.03, x, y1 - h * 0.3, side * (z + 0.06), [1.05 * k, 0.62 * k, 0.24 * k], true)
        kit.box(step - 0.14, h * 0.4, 0.03, x, y0 + h * 0.2, side * (z + 0.06), [0.66 * k, 0.33 * k, 0.11 * k], true)
      }
    }
  }
  /** 朝前的挡风玻璃：斜着的一排 */
  const windshield = (foot: readonly [number, number], head: readonly [number, number], wide: number, panes: number) => {
    const tilt = Math.atan2(foot[0] - head[0], head[1] - foot[1])
    const tall = Math.hypot(foot[0] - head[0], head[1] - foot[1])
    for (let i = 0; i < panes; i++) {
      const pane = new THREE.BoxGeometry(0.04, tall * 0.62, wide / panes - 0.14)
      pane.rotateZ(tilt).translate((foot[0] + head[0]) / 2 + 0.02, foot[1] + (head[1] - foot[1]) * 0.58, ((i + 0.5) / panes - 0.5) * wide)
      kit.add(pane, [0.75, 0.46, 0.2], true)
    }
  }

  // 下层客舱
  kit.add(house([[-7.8, 1.6], [5.6, 1.7], [4.5, 3.8], [-7.5, 3.8]], 4.1), WHITE)
  windows(-7, 3.9, 2.2, 3.3, 2.06, low ? 8 : 11)
  windshield([5.6, 1.7], [4.5, 3.8], 4, 4)
  for (const side of [-1, 1]) kit.box(12.6, 0.1, 0.06, -1.2, 1.94, side * 2.1, GOLD, true)
  // 上层甲板：边上一圈灯
  kit.box(13, 0.16, 4.6, -1.6, 3.88, 0, WHITE)
  kit.box(12.8, 0.03, 4.4, -1.6, 3.975, 0, TEAK)
  for (const side of [-1, 1]) kit.box(13, 0.07, 0.05, -1.6, 3.82, side * 2.32, GOLD, true)
  // 驾驶舱
  kit.add(house([[-0.9, 3.96], [3.7, 3.96], [2.9, 5.55], [-0.9, 5.55]], 2.9), WHITE)
  windows(-0.6, 2.7, 4.55, 5.25, 1.46, 4)
  windshield([3.7, 3.96], [2.9, 5.55], 2.7, 3)
  kit.box(4.5, 0.14, 3.3, 1, 5.62, 0, [0.42, 0.44, 0.52])
  // 桅杆、雷达、烟囱
  kit.tube(0.09, 0.06, 1.7, 0.7, 6.5, 0, STEEL, 6)
  kit.box(0.08, 0.08, 1.4, 0.7, 6.9, 0, STEEL)
  kit.box(0.24, 0.14, 1.3, 1.5, 6.1, 0, WHITE)
  kit.tube(0.1, 0.1, 0.5, 1.5, 5.85, 0, STEEL, 6)
  kit.tube(0.5, 0.44, 1.3, -1.9, 4.6, 0, WHITE, 10)
  kit.tube(0.5, 0.49, 0.4, -1.9, 5.1, 0, ORANGE, 10)
  kit.tube(0.46, 0.44, 0.2, -1.9, 5.4, 0, DARK, 10)
  // 船尾的雨棚：红白相间，四根柱子撑着，棚底下亮着灯
  for (let i = 0; i < 8; i++) kit.box(0.6, 0.1, 4.2, -7.4 + i * 0.6, 6.05, 0, i % 2 ? WHITE : [0.62, 0.05, 0.035])
  kit.box(4.6, 0.04, 0.5, -5.3, 5.97, 0, [1.1, 0.72, 0.36], true)
  for (const x of [-7.5, -3.1]) for (const z of [-1.95, 1.95]) kit.box(0.09, 2.1, 0.09, x, 5, z, STEEL)

  // 栏杆：上层甲板一圈，船头一段
  if (!low) {
    for (const side of [-1, 1]) {
      for (let x = -7.9; x < 4.8; x += 0.9) kit.box(0.05, 0.85, 0.05, x, 4.38, side * 2.22, STEEL)
      for (const y of [4.4, 4.8]) kit.box(12.7, 0.05, 0.05, -1.6, y, side * 2.22, STEEL)
      for (let x = 5.9; x < 9.6; x += 0.7) {
        const beam = x < 8.2 ? THREE.MathUtils.mapLinear(x, 6, 8.2, 2.3, 1.45) : THREE.MathUtils.mapLinear(x, 8.2, 10.2, 1.45, 0.06)
        kit.box(0.05, 0.8, 0.05, x, THREE.MathUtils.mapLinear(x, 6, 10.2, 2.4, 3.2), side * beam * 0.94, STEEL)
      }
      // 救生圈和挂在舷边的碰垫
      for (const x of [-6.4, -2.9, 0.4]) kit.add(new THREE.TorusGeometry(0.27, 0.08, 5, 12).translate(x, 4.55, side * 2.3), ORANGE)
      for (const x of [-6, -2.5, 1, 4.2]) kit.tube(0.14, 0.14, 0.7, x, 0.9, side * 2.84, [0.32, 0.32, 0.36], 6)
    }
    for (let z = -1.8; z <= 1.8; z += 0.9) kit.box(0.05, 0.85, 0.05, -8, 4.38, z, STEEL)
    for (const y of [4.4, 4.8]) kit.box(0.05, 0.05, 4.4, -8, y, 0, STEEL)
    // 上层甲板上看烟花的人
    const coats: Rgb[] = [[0.3, 0.05, 0.05], [0.08, 0.12, 0.3], [0.32, 0.24, 0.12], [0.1, 0.22, 0.2], [0.26, 0.26, 0.3], [0.4, 0.16, 0.05]]
    for (let i = 0; i < 9; i++) kit.person(-7.3 + i * 0.72 + rng() * 0.2, 3.98, (rng() < 0.5 ? -1 : 1) * (1.1 + rng() * 0.7), coats[Math.floor(rng() * coats.length)], coats[Math.floor(rng() * coats.length)])
  }
  // 船尾的旗
  kit.box(0.06, 1.7, 0.06, -9.4, 2.7, 0, STEEL)
  kit.box(0.9, 0.55, 0.03, -9.85, 3.2, 0, [0.7, 0.03, 0.02])
  return kit.build()
}

/** 驳船：长十三，船头朝 +x。左边是一排排扇形的发射架，右边是控制舱，甲板被两盏灯照着 */
function bargeGeometry(low: boolean): THREE.BufferGeometry {
  const kit = new Kit(0.72)
  const rng = seeded(66)
  const DECK = 1.1
  // 船身：两头往上翘的平底船
  const side: [number, number][] = [[-5.7, -0.6], [5.7, -0.6], [6.7, 0.5], [6.7, DECK], [-6.7, DECK], [-6.7, 0.5]]
  kit.add(house(side, 6.6), [0.07, 0.08, 0.13])
  kit.box(11.6, 0.42, 6.74, 0, -0.08, 0, RUST)
  kit.box(13.55, 0.16, 6.75, 0, DECK - 0.02, 0, [0.4, 0.38, 0.36])
  for (const z of [-3.39, 3.39]) kit.box(13.4, 0.09, 0.04, 0, 0.82, z, [0.95, 0.2, 0.08], true)
  for (const x of [-6.79, 6.79]) kit.box(0.04, 0.09, 6.6, x, 0.82, 0, [0.95, 0.2, 0.08], true)
  // 舷边挂着的旧轮胎
  if (!low) {
    for (const z of [-3.42, 3.42]) {
      for (let x = -5; x <= 5; x += 2) kit.add(new THREE.TorusGeometry(0.34, 0.13, 6, 12).translate(x, 0.42, z), [0.07, 0.07, 0.08])
    }
  }

  // 甲板：一条条木板，两盏灯底下各有一片亮
  const lamps: [x: number, z: number][] = [[2.1, -2.7], [-5.9, 2.7]]
  const planks = new THREE.PlaneGeometry(13.2, 6.4, low ? 22 : 44, low ? 8 : 16).rotateX(-Math.PI / 2).translate(0, DECK + 0.075, 0)
  const painted = tinted(planks, 0xffffff)
  const { position, color } = painted.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const z = position.getZ(i)
    let glow = 0.22
    for (const [lx, lz] of lamps) glow += 1.6 * Math.exp(-((x - lx) ** 2 + (z - lz) ** 2) * 0.16)
    const grain = Math.round((z + 3.2) / 0.4) % 2 ? 0.86 : 1
    color.setXYZ(i, 0.3 * glow * grain, 0.18 * glow * grain, 0.095 * glow * grain)
  }
  kit.raw(painted)

  // 发射架：木头的架子上一排炮筒，朝两边张成扇形
  const wood: Rgb = [0.34, 0.19, 0.09]
  const bands: Rgb[] = [[0.75, 0.08, 0.05], [0.75, 0.42, 0.08], [0.12, 0.2, 0.48]]
  const rack = (cx: number, cz: number, count: number, r: number, tall: number, tint: Rgb) => {
    const span = count * r * 2.6
    for (const z of [-0.42, 0.42]) for (const y of [0.32, 0.86]) kit.box(span + 0.3, 0.12, 0.09, cx, DECK + y, cz + z, wood)
    for (const x of [-0.5, 0.5]) for (const z of [-0.42, 0.42]) kit.box(0.12, 1, 0.12, cx + x * (span + 0.2), DECK + 0.55, cz + z, wood)
    for (let i = 0; i < count; i++) {
      const u = count > 1 ? i / (count - 1) - 0.5 : 0
      const put = (geometry: THREE.BufferGeometry) => geometry.rotateZ(-u * 0.62).translate(cx + u * (span - r * 2), DECK + 0.12, cz)
      kit.add(put(new THREE.CylinderGeometry(r, r, tall, low ? 6 : 9).translate(0, tall / 2, 0)), [0.26, 0.24, 0.25])
      kit.add(put(new THREE.CylinderGeometry(r * 1.07, r * 1.07, 0.14, low ? 6 : 9).translate(0, tall - 0.12, 0)), tint)
      // 刚放过的炮筒，筒口还有余火
      kit.add(put(new THREE.CircleGeometry(r * 0.8, 8).rotateX(-Math.PI / 2).translate(0, tall + 0.006, 0)), rng() < 0.45 ? [1.2, 0.42, 0.08] : [0.03, 0.02, 0.02], true)
    }
  }
  for (const [i, z] of [-2.2, -0.75, 0.75, 2.2].entries()) rack(-4.1, z, 6, 0.21, 1.25, bands[i % 3])
  for (const [i, z] of [-1.9, 0, 1.9].entries()) rack(-0.55, z, 3, 0.34, 1.65, bands[(i + 1) % 3])
  // 点火的线缆，从架子一路拖到控制舱
  for (const z of [-2.2, -0.75, 0.75, 2.2]) kit.box(5.4, 0.05, 0.05, 0.9, DECK + 0.11, z * 0.8, [0.6, 0.42, 0.05])

  // 控制舱
  const CABIN = 4.5
  kit.box(2.7, 1, 3.3, CABIN, DECK + 0.55, 0, WHITE)
  kit.box(2.74, 0.16, 3.34, CABIN, DECK + 0.9, 0, [0.7, 0.07, 0.04])
  kit.box(2.62, 0.86, 3.22, CABIN, DECK + 1.46, 0, DARK)
  const lit: Rgb = [1.05, 0.6, 0.22]
  for (const x of [-1.34, 1.34]) for (const z of [-1.05, 0, 1.05]) kit.box(0.03, 0.62, 0.86, CABIN + x, DECK + 1.46, z, lit, true)
  for (const z of [-1.64, 1.64]) for (const x of [-0.82, 0, 0.82]) kit.box(0.68, 0.62, 0.03, CABIN + x, DECK + 1.46, z, lit, true)
  kit.box(3.2, 0.18, 3.8, CABIN, DECK + 2, 0, [0.44, 0.46, 0.55])
  // 顶上：天线、雷达、一盏扫甲板的射灯
  kit.tube(0.07, 0.04, 2.2, CABIN + 0.9, DECK + 3.1, 0.9, STEEL, 6)
  kit.box(0.05, 0.05, 1, CABIN + 0.9, DECK + 3.6, 0.9, STEEL)
  kit.tube(0.09, 0.09, 0.5, CABIN - 0.5, DECK + 2.3, -0.6, STEEL, 6)
  kit.box(0.2, 0.14, 1.3, CABIN - 0.5, DECK + 2.6, -0.6, WHITE)
  kit.add(new THREE.TorusGeometry(0.3, 0.09, 6, 14).translate(CABIN - 0.6, DECK + 0.5, 1.7), ORANGE)
  kit.add(new THREE.TorusGeometry(0.3, 0.09, 6, 14).translate(CABIN - 0.6, DECK + 0.5, -1.7), ORANGE)

  // 甲板上的杂物：弹药箱、电缆盘
  for (const [x, z, s, turn] of [[1.75, 2.35, 0.8, 0.2], [2.55, 2.5, 0.62, -0.3], [1.95, 1.5, 0.55, 0.6]]) {
    kit.add(new THREE.BoxGeometry(s * 1.3, s, s).rotateY(turn).translate(x, DECK + 0.1 + s / 2, z), wood)
    kit.add(new THREE.BoxGeometry(s * 1.33, 0.07, s * 1.03).rotateY(turn).translate(x, DECK + 0.1 + s * 0.8, z), [0.2, 0.11, 0.05])
  }
  kit.add(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 12).rotateX(Math.PI / 2).translate(1.9, DECK + 0.6, -1), wood)
  kit.add(new THREE.CylinderGeometry(0.34, 0.34, 0.5, 10).rotateX(Math.PI / 2).translate(1.9, DECK + 0.6, -1.3), [0.6, 0.42, 0.05])
  kit.add(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 12).rotateX(Math.PI / 2).translate(1.9, DECK + 0.6, -1.6), wood)

  // 两根灯杆，和船尾一圈栏杆
  for (const [x, z] of lamps) {
    kit.tube(0.07, 0.05, 3.1, x, DECK + 1.55, z, STEEL, 6)
    kit.box(0.5, 0.16, 0.34, x, DECK + 3.1, z, [1.7, 1.25, 0.7], true)
  }
  if (!low) {
    for (const z of [-3.15, 3.15]) {
      for (let x = 2.6; x <= 6.5; x += 0.78) kit.box(0.05, 0.9, 0.05, x, DECK + 0.5, z, STEEL)
      for (const y of [0.52, 0.94]) kit.box(4, 0.05, 0.05, 4.55, DECK + y, z, STEEL)
    }
    for (let z = -2.4; z <= 2.4; z += 0.8) kit.box(0.05, 0.9, 0.05, 6.5, DECK + 0.5, z, STEEL)
    for (const y of [0.52, 0.94]) kit.box(0.05, 0.05, 6.3, 6.5, DECK + y, 0, STEEL)
  }
  // 点火的师傅：橙色的工作服，黄色的安全帽
  kit.person(2.5, DECK + 0.08, 0.3, ORANGE, [0.9, 0.6, 0.05])
  kit.person(2.75, DECK + 0.08, -0.55, ORANGE, [0.9, 0.6, 0.05])
  kit.person(-6.1, DECK + 0.08, -1.4, ORANGE, [0.8, 0.8, 0.8])
  return kit.build()
}

export function buildBoats({ low, rng, dot, steady, beacons, uniforms }: Shared) {
  const group = new THREE.Group()
  const paint = new THREE.MeshBasicMaterial({ vertexColors: true })
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const size = new THREE.Vector3(1, 1, 1)

  // ---------- 驳船：停在湖上不动，每条侧过来的角度略有不同 ----------
  const barges = new THREE.InstancedMesh(bargeGeometry(low), paint, BARGES.length)
  BARGES.forEach((at, i) => {
    matrix.compose(at.clone().setY(0), turn.setFromAxisAngle(up, BARGE_ANGLES[i] + (i % 2 ? Math.PI : 0) + Math.sin(i * 7.3) * 0.22), size)
    barges.setMatrixAt(i, matrix)
    const place = matrix.clone()
    const spot = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(place)
    for (const [x, z] of [[2.1, -2.7], [-5.9, 2.7]]) steady.push({ p: spot(x, 4.15, z), color: 0xffe2b0, size: 2.4 })
    for (const [x, z] of [[-6.5, -3.2], [6.5, -3.2], [-6.5, 3.2], [6.5, 3.2]]) beacons.push({ p: spot(x, 1.4, z), color: 0xff4a3a, size: 0.8 })
    beacons.push({ p: spot(5.4, 5.4, 0.9), color: 0xff4a3a, size: 1.2 })
  })
  barges.frustumCulled = false

  // ---------- 游船：三艘大的，船头到船尾拉着一串彩灯；其余是小一号的 ----------
  const bunting: GlowSpot[] = []
  const line = [new THREE.Vector3(9.7, 3.3, 0), new THREE.Vector3(0.7, 7.3, 0), new THREE.Vector3(-7.7, 6.3, 0)]
  for (let i = 0; i <= 19; i++) {
    const [a, b, u] = i < 10 ? [line[0], line[1], i / 10] : [line[1], line[2], (i - 10) / 9]
    // 两头拉着，中间往下坠一点
    const p = a.clone().lerp(b, u)
    p.y -= Math.sin(u * Math.PI) * 0.35
    bunting.push({ p, color: [0xffe2b0, 0xff6a5a, 0xffc860, 0x6fd0ff][i % 4], size: 0.8 })
  }
  // 两舷的航行灯：左红右绿，桅杆顶上一盏白的
  bunting.push(
    { p: new THREE.Vector3(3, 5.9, -1.5), color: 0xff3a2a, size: 0.9 },
    { p: new THREE.Vector3(3, 5.9, 1.5), color: 0x30ff70, size: 0.9 },
  )
  const big = 3
  const boats = LANES.slice(0, low ? 8 : LANES.length).map(([r, scale]) => ({ r, scale, angle: rng() * TAU, speed: (rng() < 0.5 ? -1 : 1) * (1.7 + rng() * 1.7) }))
  const fleet = new THREE.InstancedMesh(cruiserGeometry(low), paint, boats.length)
  fleet.frustumCulled = false
  const strings = boats.slice(0, big).map(() => glowPoints(bunting, dot, uniforms))
  group.add(barges, fleet, ...strings)

  let time = 0
  const roll = new THREE.Quaternion()
  const ahead = new THREE.Vector3(1, 0, 0)
  return {
    group,
    update(dt: number) {
      time += dt
      boats.forEach((boat, i) => {
        boat.angle += (boat.speed / boat.r) * dt
        // 跟着水浪轻轻地左右摇
        turn.setFromAxisAngle(up, boat.angle + (boat.speed > 0 ? 0 : Math.PI)).multiply(roll.setFromAxisAngle(ahead, Math.sin(time * 0.9 + i * 1.7) * 0.022))
        matrix.compose(polar(boat.angle, boat.r, Math.sin(time * 0.7 + i * 2.3) * 0.07), turn, size.setScalar(boat.scale))
        fleet.setMatrixAt(i, matrix)
        if (i < big) {
          strings[i].position.setFromMatrixPosition(matrix)
          strings[i].quaternion.copy(turn)
          strings[i].scale.copy(size)
        }
      })
      fleet.instanceMatrix.needsUpdate = true
    },
  }
}
