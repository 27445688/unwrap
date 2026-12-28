import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { seeded } from '../../../scene/util'
import { TAU, TONE } from '../../common'

// 龙头、龙尾和龙珠。照着舞龙的布龙头来塑：一整张捏出来的脸，张开的嘴里有獠牙和舌头，
// 怒目，鹿角，腮边的鳍，嘴边一圈白毛，脑后一大把会飘的鬃毛。龙头朝 +z，脖子在原点附近

export type Tint = readonly [number, number, number]

/** 一条龙用的几种颜色（线性值） */
export interface Palette {
  skin: Tint
  /** 暗处：嘴里、褶皱里 */
  deep: Tint
  gold: Tint
  /** 眉骨、鳍根这些地方的撞色 */
  jade: Tint
  fur: Tint
  flame: Tint
}

// 颜色不能太亮：过亮的红经过色调映射会褪成粉色
export const PALETTES = {
  red: { skin: [0.68, 0.028, 0.012], deep: [0.13, 0.005, 0.005], gold: [0.98, 0.47, 0.05], jade: [0.008, 0.27, 0.23], fur: [0.82, 0.68, 0.46], flame: [0.92, 0.17, 0.015] },
  // 金龙：石绿换成朱红，不然一身金分不出眉眼
  gold: { skin: [0.98, 0.44, 0.02], deep: [0.26, 0.04, 0.005], gold: [1.05, 0.62, 0.1], jade: [0.66, 0.025, 0.01], fur: [0.92, 0.8, 0.56], flame: [0.84, 0.09, 0.01] },
} satisfies Record<string, Palette>

type Point = readonly [x: number, y: number, z: number]

const clamp = THREE.MathUtils.clamp
const smooth = THREE.MathUtils.smoothstep
const mix = (a: Tint, b: Tint, t: number): Tint => {
  const k = clamp(t, 0, 1)
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}
const shade = (a: Tint, k: number): Tint => [a[0] * k, a[1] * k, a[2] * k]

/** 一块零件除了形状和颜色，还记着：毛发摆动的幅度和相位、跟着下巴转几成、有多光亮 */
interface Traits {
  sway?: (t: number) => number
  phase?: number
  jaw?: number
  gloss?: number
}

/** 下巴绕着这里开合 */
const HINGE: Point = [0, -0.2, -0.5]

function assemble(position: number[], index: number[], color: number[], part: number[], scaly?: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('aScaly', new THREE.Float32BufferAttribute(scaly ?? new Float32Array(position.length / 3), 1))
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geometry.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 4))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** 把一圈圈点连成面：rings 圈，每圈 sides 个点，首尾相接（没有接缝） */
function weave(rings: number, sides: number, index: number[]) {
  for (let i = 0; i < rings - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k
      const b = i * sides + ((k + 1) % sides)
      index.push(a, a + sides, b, b, a + sides, b + sides)
    }
  }
}

/**
 * 沿着一条曲线扫出来的一根：角、须、鬃毛、牙、舌头都是它。
 * girth 是 t 处的半宽，flat 是厚度占宽度的几成，face 是扁的那一面朝着哪边
 */
function strand(
  points: readonly Point[],
  options: { segs: number; sides?: number; girth: (t: number) => number; flat?: number; face?: Point; paint: (t: number, a: number) => Tint } & Traits,
): THREE.BufferGeometry {
  const { segs, sides = 4, girth, flat = 1, face = [0, 1, 0], paint, sway, phase = 0, jaw = 0, gloss = 0.3 } = options
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
  const facing = new THREE.Vector3(...face)
  const position: number[] = []
  const color: number[] = []
  const part: number[] = []
  const index: number[] = []
  const ahead = new THREE.Vector3()
  const wide = new THREE.Vector3()
  const thick = new THREE.Vector3()
  // 走向由前后两点相减得出，比每处都去求曲线的切线快一倍
  const spine = curve.getPoints(segs)
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const middle = spine[i]
    ahead.subVectors(spine[Math.min(segs, i + 1)], spine[Math.max(0, i - 1)]).normalize()
    wide.crossVectors(ahead, facing).normalize()
    thick.crossVectors(wide, ahead)
    const r = Math.max(0.002, girth(t))
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU
      const cos = Math.cos(a) * r
      const sin = Math.sin(a) * r * flat
      position.push(middle.x + wide.x * cos + thick.x * sin, middle.y + wide.y * cos + thick.y * sin, middle.z + wide.z * cos + thick.z * sin)
      color.push(...paint(t, a))
      part.push(sway?.(t) ?? 0, phase, jaw, gloss)
    }
  }
  weave(segs + 1, sides, index)
  return assemble(position, index, color, part)
}

/** 一个球（或者椭球）。paint 按离 axis 方向的夹角上色，眼珠的一圈圈就是这么画出来的 */
function ball(at: Point, r: number, axis: Point, paint: (angle: number) => Tint, { jaw = 0, gloss = 0.6, sway = 0, phase = 0, cap = Math.PI, squash = 1, segs = 20 } = {}): THREE.BufferGeometry {
  const rows = Math.max(3, Math.round((segs * 0.7 * cap) / Math.PI))
  const position: number[] = []
  const color: number[] = []
  const part: number[] = []
  const index: number[] = []
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...axis).normalize())
  const p = new THREE.Vector3()
  for (let i = 0; i <= rows; i++) {
    const angle = Math.max(0.001, (i / rows) * cap)
    for (let k = 0; k < segs; k++) {
      const a = (-k / segs) * TAU
      p.set(Math.sin(angle) * Math.cos(a), Math.cos(angle) * squash, Math.sin(angle) * Math.sin(a)).multiplyScalar(r).applyQuaternion(turn)
      position.push(p.x + at[0], p.y + at[1], p.z + at[2])
      color.push(...paint(angle))
      part.push(sway, phase, jaw, gloss)
    }
  }
  weave(rows + 1, segs, index)
  return assemble(position, index, color, part)
}

/** 一圈细环，围着 axis 方向 */
function hoop(at: Point, r: number, thick: number, axis: Point, tint: Tint, jaw = 0): THREE.BufferGeometry {
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...axis).normalize())
  const geometry = new THREE.TorusGeometry(r, thick, 6, 22).applyQuaternion(turn).translate(...at)
  const count = geometry.attributes.position.count
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => tint).flat(), 3))
  geometry.setAttribute('aPart', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [0, 0, jaw, 0.8]).flat(), 4))
  geometry.setAttribute('aScaly', new THREE.Float32BufferAttribute(new Float32Array(count), 1))
  geometry.deleteAttribute('uv')
  return geometry
}

/**
 * 一扇张开的鳍：从 at 出发，方向从 from 转到 to，rays 根骨，骨与骨之间的膜往里凹。
 * 根部是 root 的颜色，往外过渡到 body，边上描一道 edge
 */
function fin(at: Point, from: Point, to: Point, rays: number, length: (s: number) => number, [root, body, edge]: [Tint, Tint, Tint], jaw = 0, phase = 0): THREE.BufferGeometry {
  const rows = 5
  const cols = rays * 6
  const a = new THREE.Vector3(...from).normalize()
  const b = new THREE.Vector3(...to).normalize()
  const bulge = new THREE.Vector3().crossVectors(a, b).normalize()
  const position: number[] = []
  const color: number[] = []
  const part: number[] = []
  const index: number[] = []
  const dir = new THREE.Vector3()
  for (let i = 0; i <= rows; i++) {
    const q = i / rows
    for (let k = 0; k <= cols; k++) {
      const s = k / cols
      // 离最近的一根骨有多远：0 在骨上，1 在两根骨正中
      const between = 1 - Math.abs(Math.cos(s * rays * Math.PI))
      const reach = length(s) * (1 - 0.4 * Math.pow(between, 0.7) * q)
      dir.copy(a).lerp(b, s).normalize()
      const lift = (0.16 * Math.sin(q * 2.2) + 0.05 * (0.5 - between)) * length(s)
      position.push(at[0] + dir.x * reach * q + bulge.x * lift, at[1] + dir.y * reach * q + bulge.y * lift, at[2] + dir.z * reach * q + bulge.z * lift)
      const bone = 1 - smooth(between, 0.05, 0.4)
      color.push(...mix(mix(mix(root, body, smooth(q, 0.1, 0.7)), edge, smooth(q, 0.78, 1)), edge, bone * 0.55))
      part.push(0.3 * q * q, phase + s, jaw, 0.4)
      if (i < rows && k < cols) {
        const v = i * (cols + 1) + k
        index.push(v, v + cols + 1, v + 1, v + 1, v + cols + 1, v + cols + 2)
      }
    }
  }
  return assemble(position, index, color, part)
}

type Station = readonly [z: number, middle: number, wide: number, up: number, down: number]

/** 在几站之间平滑过渡，返回 z 处的截面：中心高、半宽、上半高、下半高 */
function spline(stations: readonly Station[]) {
  const n = stations.length
  const slope = (i: number, c: number) => {
    const a = stations[Math.max(0, i - 1)]
    const b = stations[Math.min(n - 1, i + 1)]
    return (b[c] - a[c]) / (b[0] - a[0])
  }
  return (z: number): [number, number, number, number] => {
    let i = 0
    while (i < n - 2 && stations[i + 1][0] < z) i++
    const [p, q] = [stations[i], stations[i + 1]]
    const span = q[0] - p[0]
    const t = clamp((z - p[0]) / span, 0, 1)
    const [t2, t3] = [t * t, t * t * t]
    const at = (c: number) => (2 * t3 - 3 * t2 + 1) * p[c] + (t3 - 2 * t2 + t) * span * slope(i, c) + (3 * t2 - 2 * t3) * q[c] + (t3 - t2) * span * slope(i + 1, c)
    return [at(1), at(2), at(3), at(4)]
  }
}

/** 一块捏出来的形体：先沿 z 放样出大形，再由 sculpt 推推捏捏。surface 能查到表面上任何一点，好往上装东西 */
function clay(stations: readonly Station[], sculpt: (p: THREE.Vector3) => void) {
  const section = spline(stations)
  const first = stations[0][0]
  const last = stations[stations.length - 1][0]
  /** z 处、角度 a（顶上是 0，往 +x 转，正下方是 π）的表面 */
  const surface = (z: number, a: number) => {
    const [middle, wide, up, down] = section(z)
    const s = Math.sin(a)
    const c = Math.cos(a)
    const p = new THREE.Vector3(Math.sign(s) * Math.pow(Math.abs(s), 0.86) * wide, middle + Math.sign(c) * Math.pow(Math.abs(c), 0.9) * (c > 0 ? up : down), z)
    sculpt(p)
    return p
  }
  const mesh = (rings: number, sides: number, paint: (p: THREE.Vector3, a: number) => Tint, jaw: number, gloss: number, scales: (p: THREE.Vector3, a: number) => number = () => 0) => {
    const position: number[] = []
    const color: number[] = []
    const part: number[] = []
    const index: number[] = []
    const scaly: number[] = []
    for (let i = 0; i < rings; i++) {
      // 鼻尖收口的地方加密
      const u = i / (rings - 1)
      const z = first + (last - first) * (u + 0.09 * Math.sin(u * Math.PI) * u)
      for (let k = 0; k < sides; k++) {
        const turn = (k / sides) * TAU
        const a = turn > Math.PI ? turn - TAU : turn
        const p = surface(z, a)
        position.push(p.x, p.y, p.z)
        color.push(...paint(p, a))
        part.push(0, 0, jaw, gloss)
        scaly.push(scales(p, a))
      }
    }
    // 从上往 +x 转是顺时针，连面的时候反过来，正面才朝外
    for (let i = 0; i < rings - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const a = i * sides + k
        const b = i * sides + ((k + 1) % sides)
        index.push(a, b, a + sides, b, b + sides, a + sides)
      }
    }
    return assemble(position, index, color, part, scaly)
  }
  return { surface, mesh }
}

/** 以某处为中心、往外渐渐消失的一团影响。左右对称的地方传 |x| */
const near = (x: number, y: number, z: number, [cx, cy, cz]: Point, [rx, ry, rz]: Point) =>
  Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2))

const BROW: [Point, Point] = [[0.52, 1.12, 0.5], [0.34, 0.28, 0.42]]
const SOCKET: [Point, Point] = [[0.84, 0.76, 0.9], [0.28, 0.3, 0.34]]
const CHEEK: [Point, Point] = [[0.98, 0.1, 0.16], [0.42, 0.4, 0.5]]
const WING: [Point, Point] = [[0.38, 0.84, 2.2], [0.23, 0.26, 0.27]]
const EYE: Point = [0.67, 0.8, 0.9]

/** 头颅连着上颚：额头高，鼻梁塌下去，鼻头再翘起来 */
const SKULL: readonly Station[] = [
  [-1.3, 0.0, 0.72, 0.66, 0.66],
  [-0.8, 0.12, 0.92, 0.9, 0.68],
  [-0.3, 0.2, 1.02, 1.04, 0.54],
  [0.2, 0.25, 0.98, 1.0, 0.43],
  [0.65, 0.23, 0.84, 0.76, 0.36],
  [1.05, 0.18, 0.67, 0.47, 0.31],
  [1.45, 0.18, 0.59, 0.36, 0.3],
  [1.8, 0.27, 0.6, 0.4, 0.33],
  [2.1, 0.4, 0.63, 0.47, 0.38],
  [2.35, 0.5, 0.56, 0.43, 0.38],
  [2.52, 0.55, 0.36, 0.31, 0.28],
  [2.6, 0.57, 0.02, 0.02, 0.02],
]
/** 下巴（合着嘴时的样子） */
const JAW: readonly Station[] = [
  [-0.62, -0.44, 0.58, 0.13, 0.3],
  [-0.1, -0.48, 0.76, 0.15, 0.36],
  [0.4, -0.48, 0.71, 0.15, 0.34],
  [0.9, -0.45, 0.59, 0.14, 0.3],
  [1.4, -0.42, 0.53, 0.14, 0.28],
  [1.85, -0.38, 0.54, 0.16, 0.34],
  [2.15, -0.34, 0.45, 0.16, 0.32],
  [2.36, -0.31, 0.24, 0.11, 0.2],
  [2.43, -0.3, 0.02, 0.02, 0.02],
]

/** 鼻梁上一道道横褶所在的范围 */
const folds = (p: THREE.Vector3) => smooth(p.z, 0.96, 1.16) * (1 - smooth(p.z, 1.7, 1.9)) * smooth(p.y, 0.24, 0.46)

export function buildHead(palette: Palette, low: boolean): THREE.BufferGeometry {
  const { skin, deep, gold, jade, fur, flame } = palette
  const rng = seeded(88)
  const parts: THREE.BufferGeometry[] = []
  const add = (...pieces: THREE.BufferGeometry[]) => parts.push(...pieces)
  const ivory: Tint = [1, 0.94, 0.76]
  const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)]

  const skull = clay(SKULL, (p) => {
    const { x, y, z } = p
    const ax = Math.abs(x)
    const side = x < 0 ? -1 : 1
    const brow = near(ax, y, z, ...BROW)
    const socket = near(ax, y, z, ...SOCKET)
    const cheek = near(ax, y, z, ...CHEEK)
    const wing = near(ax, y, z, ...WING)
    // 眉骨高高隆起，压在眼窝上；颧骨往两边鼓；鼻翼像如意的云头，往上翻
    p.y += brow * 0.32 + wing * 0.22
    p.x += side * (brow * 0.15 - socket * 0.26 + cheek * 0.2 + wing * 0.18)
    p.z += brow * 0.16 + wing * 0.05
    // 鼻头正中一道沟，把两边的鼻翼分开
    p.y -= near(x, y, z, [0, 0.92, 2.24], [0.13, 0.3, 0.34]) * 0.17
    // 鼻梁正中一道棱，棱上一道道横褶
    p.y += Math.exp(-((x / 0.19) ** 2)) * 0.1 * smooth(z, 0.7, 1.0) * (1 - smooth(z, 1.7, 2.0)) * smooth(y, 0.2, 0.5)
    p.y += 0.05 * Math.sin(z * 21) * folds(p)
    // 两眼之间凹下去一点；嘴角往上提，腮上挤出两道肉褶
    p.y -= near(ax, y, z, [0, 1.06, 0.92], [0.2, 0.3, 0.24]) * 0.15
    const jowl = smooth(ax, 0.5, 0.75) * smooth(z, 0.35, 0.6) * (1 - smooth(z, 1.0, 1.3)) * (1 - smooth(y, 0.2, 0.45))
    p.x += side * 0.05 * Math.sin((z + y * 0.9) * 17) * jowl
  })
  add(
    skull.mesh(low ? 54 : 92, low ? 36 : 64, (p, a) => {
      const side = Math.abs(a)
      const ax = Math.abs(p.x)
      // 上颚的里面
      if (side > 2.12) return shade(deep, 0.8)
      const brow = near(ax, p.y - 0.22, p.z - 0.08, ...BROW)
      const wing = near(ax, p.y - 0.16, p.z, ...WING)
      const socket = near(ax, p.y, p.z, ...SOCKET)
      const cheek = near(ax, p.y, p.z, ...CHEEK)
      // 底色：朱红，往后、往下沉成暗红
      let tint = mix(skin, shade(skin, 0.45), Math.max(smooth(p.z, 0.1, -1.1), 0.7 * smooth(p.y, 0.3, -0.35)))
      // 横褶：鼓起来的地方描金，凹下去的地方深
      const fold = Math.sin(p.z * 21) * folds(p)
      tint = mix(tint, gold, smooth(fold, 0.35, 0.8) * 0.9)
      tint = mix(tint, deep, smooth(-fold, 0.3, 0.9) * 0.85)
      // 额头正中一道火焰似的金纹
      const mark = Math.abs(p.x) / (0.05 + 0.2 * Math.max(0, Math.sin((p.z + 0.62) * 2.6)))
      tint = mix(tint, gold, (1 - smooth(mark, 0.75, 1)) * smooth(p.y, 0.9, 1.05) * (1 - smooth(p.z, 0.5, 0.62)) * smooth(p.z, -0.62, -0.45) * 0.9)
      // 眉骨是撞色，外面描一圈金
      tint = mix(tint, gold, smooth(brow, 0.26, 0.38) * 0.95)
      tint = mix(tint, jade, smooth(brow, 0.44, 0.58))
      // 鼻翼：从红到金
      tint = mix(tint, gold, smooth(wing, 0.42, 0.75) * 0.85)
      // 颧骨上一片火焰色，上面的卷云是贴着脸的金线（见下面）
      tint = mix(tint, flame, smooth(cheek, 0.2, 0.85) * 0.55)
      // 眼圈：一片浅色慢慢化进红里，眼睛才跳得出来
      const ring = Math.hypot(ax - EYE[0] - 0.06, p.y - EYE[1], (p.z - EYE[2]) * 0.8)
      tint = mix(tint, fur, (1 - smooth(ring, 0.4, 0.66)) * 0.8)
      tint = shade(tint, 1 - 0.3 * socket)
      // 嘴唇：上面一道深线，下面一道厚厚的金边
      tint = mix(tint, deep, smooth(side, 1.74, 1.8) * 0.85)
      return mix(tint, gold, smooth(side, 1.86, 1.92))
    }, 0, 0.6, (p, a) => (Math.abs(a) < 1.9 && p.z < 0.42 && near(Math.abs(p.x), p.y - 0.22, p.z - 0.08, ...BROW) < 0.25 && near(Math.abs(p.x), p.y, p.z, ...CHEEK) < 0.3 ? smooth(p.z, 0.42, 0.1) : 0)),
  )

  const jaw = clay(JAW, (p) => {
    const ax = Math.abs(p.x)
    // 下巴颏往前翘，往下兜；腮帮子鼓一点
    const chin = near(ax, p.y, p.z, [0, -0.66, 2.0], [0.42, 0.3, 0.36])
    p.y -= chin * 0.16
    p.z += chin * 0.1
    p.x += (p.x < 0 ? -1 : 1) * near(ax, p.y, p.z, [0.74, -0.6, 0.0], [0.4, 0.34, 0.5]) * 0.14
  })
  add(
    jaw.mesh(low ? 28 : 44, low ? 24 : 36, (p, a) => {
      const side = Math.abs(a)
      if (side < 1.02) return mix(shade(deep, 0.6), [0.42, 0.03, 0.035], smooth(p.z, 0.2, 1.8) * (0.55 + 0.45 * side))
      const tint = mix(shade(skin, 0.85), flame, smooth(side, 2.1, 3) * 0.6)
      const chin = near(Math.abs(p.x), p.y, p.z, [0, -0.72, 2.02], [0.36, 0.26, 0.3])
      return mix(mix(tint, jade, smooth(chin, 0.35, 0.6)), gold, 1 - smooth(side, 1.2, 1.3))
    }, 1, 0.75),
  )

  // ---------- 嘴里：喉咙、舌头、上下两排牙 ----------
  add(ball([0, -0.28, 0.12], 0.62, [0, 0, 1], () => shade(deep, 0.35), { gloss: 0.1, segs: 14 }))
  add(
    strand([[0, -0.44, 0.1], [0, -0.36, 0.8], [0, -0.33, 1.45], [0, -0.27, 2.0], [0, -0.1, 2.5], [0, 0.16, 2.84]], {
      segs: 20,
      sides: 12,
      // 舌面宽宽的，到舌尖才收成一个圆头
      girth: (t) => 0.31 * Math.sqrt(Math.max(0, 1 - Math.pow(t, 3.2))) * (1 - 0.3 * t),
      flat: 0.2,
      paint: (t, a) => mix([0.78, 0.055, 0.07], [0.26, 0.01, 0.018], Math.abs(Math.cos(a)) < 0.3 ? 0.75 : 0.6 * (1 - t)),
      jaw: 0.74,
      gloss: 0.9,
    }),
  )
  // 嘴角：一片连着上下颌的皮，跟着嘴的张合拉开，前沿往里凹
  for (const side of [-1, 1]) {
    const rows = 8
    const cols = 9
    const position: number[] = []
    const color: number[] = []
    const part: number[] = []
    const index: number[] = []
    for (let i = 0; i <= rows; i++) {
      const t = i / rows
      const front = 0.86 - 0.62 * Math.sin(t * Math.PI)
      for (let k = 0; k <= cols; k++) {
        const u = k / cols
        const z = -0.62 + (front + 0.62) * u
        const upper = skull.surface(z, side * 2.02)
        const lower = jaw.surface(z, side * 1.12)
        // 皮上一道道撑开的褶
        const pleat = 0.035 * Math.sin(t * 15) * Math.sin(t * Math.PI)
        position.push((upper.x + (lower.x - upper.x) * t) * (0.97 - 0.1 * Math.sin(t * Math.PI) * u) + side * pleat, upper.y + (lower.y - upper.y) * t, z)
        color.push(...mix(mix(shade(skin, 0.62), shade(deep, 1.2), 0.5 + 0.5 * Math.sin(t * 15)), gold, smooth(u, 0.86, 0.97) * 0.9))
        part.push(0, 0, t, 0.6)
        if (i < rows && k < cols) {
          const v = i * (cols + 1) + k
          index.push(v, v + 1, v + cols + 1, v + 1, v + cols + 2, v + cols + 1)
        }
      }
    }
    add(assemble(position, index, color, part))
  }
  /** 一颗弯弯的尖牙：根在 at，往 up 的方向长 */
  const tooth = (at: THREE.Vector3, up: number, length: number, r: number, jawed: number) =>
    add(
      strand([[at.x, at.y - up * 0.05, at.z], [at.x * 1.03, at.y + up * length * 0.55, at.z + length * 0.16], [at.x * 0.96, at.y + up * length, at.z + length * 0.04]], {
        segs: 5,
        sides: 6,
        girth: (t) => r * Math.pow(1 - t, 0.72),
        face: [0, 0, 1],
        paint: (t) => mix([0.72, 0.46, 0.2], ivory, smooth(t, 0, 0.3)),
        jaw: jawed,
        gloss: 0.9,
      }),
    )
  for (const side of [-1, 1]) {
    const upper: [z: number, length: number, r: number][] = [
      [2.3, 0.17, 0.05],
      [2.08, 0.58, 0.105],
      [1.82, 0.22, 0.06],
      [1.6, 0.25, 0.065],
      [1.38, 0.21, 0.06],
      [1.16, 0.19, 0.055],
      [0.94, 0.17, 0.055],
      [0.72, 0.15, 0.05],
    ]
    for (const [z, length, r] of upper) tooth(skull.surface(z, side * 2.14), -1, length, r, 0)
    const lower: [z: number, length: number, r: number][] = [
      [2.22, 0.15, 0.05],
      [1.98, 0.48, 0.095],
      [1.72, 0.18, 0.055],
      [1.48, 0.2, 0.06],
      [1.24, 0.17, 0.055],
      [1.0, 0.16, 0.05],
      [0.76, 0.14, 0.05],
    ]
    for (const [z, length, r] of lower) tooth(jaw.surface(z, side * 0.98), 1, length, r, 1)
  }

  for (const side of [-1, 1]) {
    // ---------- 眼睛：暴突的眼珠，一圈圈的虹膜，上眼皮斜着压下来，是瞪着的 ----------
    const eye: Point = [EYE[0] * side, EYE[1], EYE[2]]
    const gaze: Point = [side * 0.44, -0.02, 0.9]
    add(
      ball(eye, 0.36, gaze, (angle) => {
        if (angle < 0.3) return [0.006, 0.004, 0.004]
        // 虹膜：贴着瞳孔一圈火一样的亮，往外沉成深红，最外面一道黑边
        if (angle < 0.82) return mix([1.3, 0.62, 0.05], [0.5, 0.055, 0.008], smooth(angle, 0.34, 0.8))
        if (angle < 0.9) return [0.02, 0.006, 0.005]
        return mix([0.74, 0.58, 0.32], [0.4, 0.05, 0.03], smooth(angle, 1.0, 1.7))
      }, { gloss: 1, segs: low ? 20 : 30 }),
      // 瞳孔上的一点高光
      ball([eye[0] + side * 0.12, eye[1] + 0.08, eye[2] + 0.335], 0.045, gaze, () => [1.8, 1.7, 1.5], { gloss: 0, segs: 8 }),
      hoop([eye[0], eye[1] - 0.01, eye[2]], 0.37, 0.045, gaze, shade(gold, 0.9)),
      hoop([eye[0], eye[1] - 0.01, eye[2] - 0.03], 0.42, 0.035, gaze, shade(deep, 0.5)),
      ball(eye, 0.392, [-side * 0.36, 0.8, 0.48], (angle) => mix(mix(shade(skin, 0.5), skin, smooth(angle, 0.3, 0.8)), gold, smooth(angle, 0.94, 1.02)), { cap: 1.08, gloss: 0.5, segs: low ? 14 : 22 }),
    )
    // 上眼皮上翘着的睫毛
    for (let k = 0; k < 9; k++) {
      const u = k / 8 - 0.5
      const root: Point = [eye[0] + side * u * 0.58, eye[1] + 0.2 + u * 0.24 - u * u * 0.26, eye[2] + 0.33 - Math.abs(u) * 0.2]
      add(
        strand([root, [root[0] + side * u * 0.1, root[1] + 0.07, root[2] + 0.12], [root[0] + side * u * 0.26, root[1] + 0.24, root[2] + 0.17]], {
          segs: 3,
          sides: 3,
          girth: (t) => 0.02 * (1 - t),
          paint: () => [0.03, 0.012, 0.01],
        }),
      )
    }

    // ---------- 眉毛：一大丛往后上方甩的毛 ----------
    const brows = low ? 12 : 26
    for (let k = 0; k < brows; k++) {
      const u = k / (brows - 1)
      const root = skull.surface(0.96 - u * 0.86, side * (0.5 + u * 0.36 + (rng() - 0.5) * 0.14))
      const long = (0.62 + 0.34 * Math.sin(u * Math.PI)) * (0.75 + rng() * 0.4)
      const out = rng() * 0.18
      add(
        strand(
          [
            [root.x, root.y - 0.05, root.z],
            [root.x + side * (0.1 + out), root.y + long * 0.4, root.z + 0.03],
            [root.x + side * (0.26 + out + u * 0.18), root.y + long * 0.78, root.z - 0.26],
            [root.x + side * (0.34 + out + u * 0.3), root.y + long * 0.86, root.z - 0.7],
          ],
          { segs: 6, sides: 4, girth: (t) => (low ? 0.075 : 0.05) * Math.pow(1 - t, 0.6) * (0.75 + 0.6 * t), flat: 0.6, paint: (t) => mix(mix(shade(gold, 0.55), fur, smooth(t, 0.05, 0.4)), gold, smooth(t, 0.75, 1) * 0.7), sway: (t) => t * t * 0.42, phase: k * 0.7 + side },
        ),
      )
    }

    // ---------- 鼻孔：藏在鼻翼底下，外面一道卷起来的金边，像如意的云头 ----------
    const flare = new THREE.Vector3(side * 0.62, -0.1, 0.78).normalize()
    const nostril = new THREE.Vector3(side * 0.31, 0.7, 2.47)
    add(ball([nostril.x, nostril.y, nostril.z], 0.1, [flare.x, flare.y, flare.z], () => [0.02, 0.003, 0.003], { gloss: 0.1, squash: 0.4, segs: 12 }))
    const across = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), flare).normalize()
    const upward = new THREE.Vector3().crossVectors(flare, across)
    const curl = Array.from({ length: 13 }, (_, k): Point => {
      const u = k / 12
      const a = -0.9 + u * 7.4
      const r = 0.27 - 0.17 * u
      const at = nostril.clone().addScaledVector(across, Math.cos(a) * r * side).addScaledVector(upward, Math.sin(a) * r + 0.03).addScaledVector(flare, 0.035 + 0.05 * u)
      return [at.x, at.y, at.z]
    })
    add(strand(curl, { segs: low ? 22 : 34, sides: 6, girth: (t) => 0.05 * (1 - 0.45 * t), paint: () => gold, gloss: 0.9, face: [flare.x, flare.y, flare.z] }))

    // ---------- 腮上的卷云：贴着颧骨盘进去的一道金线，外面再套一道短的 ----------
    const cloud = (z0: number, a0: number, r0: number, r1: number, from: number, turns: number) => {
      const points = Array.from({ length: 16 }, (_, k): Point => {
        const u = k / 15
        const r = r0 + (r1 - r0) * u
        const around = from + u * turns * TAU
        const at = skull.surface(z0 + Math.cos(around) * r, side * (a0 + Math.sin(around) * r * 0.95))
        return [at.x + side * 0.025, at.y, at.z]
      })
      add(strand(points, { segs: low ? 18 : 32, sides: 5, girth: (t) => 0.036 * (1 - 0.55 * t), paint: () => gold, gloss: 0.9, face: [side, 0, 0] }))
    }
    cloud(0.2, 1.42, 0.34, 0.06, -0.6, 1.75)
    cloud(-0.28, 1.1, 0.2, 0.05, 0.4, 1.3)

    // ---------- 鹿角：一根主枝往后上方弯，分出三个叉，一节节的环纹 ----------
    const horn = (points: Point[], r0: number, r1: number, segs: number) =>
      add(
        strand(points, {
          segs,
          sides: low ? 7 : 10,
          girth: (t) => (r0 + (r1 - r0) * t) * (1 + 0.1 * Math.max(0, Math.sin(t * segs * 2.1))),
          paint: (t) => mix(mix(shade(gold, 0.32), gold, 0.25 + 0.6 * Math.max(0, Math.sin(t * segs * 2.1))), fur, smooth(t, 0.6, 1) * 0.8),
          gloss: 0.8,
        }),
      )
    const s = side
    horn([[s * 0.42, 1.0, -0.2], [s * 0.56, 1.62, -0.5], [s * 0.9, 2.14, -0.96], [s * 1.08, 2.56, -1.6], [s * 0.98, 3.0, -2.24]], 0.185, 0.03, 18)
    horn([[s * 0.54, 1.5, -0.44], [s * 0.68, 1.88, -0.16], [s * 0.7, 2.32, -0.08]], 0.11, 0.02, 8)
    horn([[s * 0.84, 2.06, -0.88], [s * 1.26, 2.32, -0.86], [s * 1.6, 2.74, -0.96]], 0.1, 0.02, 8)
    horn([[s * 1.04, 2.44, -1.42], [s * 1.06, 2.84, -1.26], [s * 0.98, 3.24, -1.3]], 0.085, 0.018, 7)

    // ---------- 牛耳：里面是浅色的 ----------
    add(
      strand([[s * 0.86, 0.7, -0.36], [s * 1.22, 0.92, -0.5], [s * 1.62, 0.98, -0.78], [s * 1.86, 0.9, -1.1]], {
        segs: 9,
        sides: 8,
        girth: (t) => 0.27 * Math.sin(Math.pow(t, 0.6) * Math.PI * 0.96 + 0.1),
        flat: 0.3,
        face: [0, 0.35, 1],
        paint: (t, a) => (Math.sin(a) > 0.45 ? mix([0.62, 0.16, 0.1], gold, smooth(t, 0.55, 1) * 0.6) : mix(shade(skin, 0.7), gold, smooth(t, 0.8, 1))),
        sway: (t) => t * t * 0.12,
        phase: s,
      }),
    )

    // ---------- 腮鳍：里外两扇 ----------
    add(
      fin([s * 0.92, 0.06, -0.3], [s * 1.05, 0.9, -0.62], [s * 0.86, -0.95, -0.5], 7, (u) => 1.42 + 0.34 * Math.sin(u * Math.PI), [shade(flame, 0.5), flame, gold], 0, s),
      fin([s * 0.98, 0.0, 0.0], [s * 1.2, 0.6, -0.42], [s * 1.0, -0.86, -0.2], 5, (u) => 0.9 + 0.2 * Math.sin(u * Math.PI), [shade(jade, 0.45), jade, fur], 0, s + 2),
    )

    // ---------- 嘴边一圈毛：细、密、方向各不相同，近看是一蓬一蓬的 ----------
    const tufts = low ? 22 : 56
    for (let k = 0; k < tufts; k++) {
      const u = (k + rng()) / tufts
      for (const [clay_, angle, drop, jawed] of [
        [skull, 1.9, -0.15, 0],
        [jaw, 1.62, -0.55, 1],
      ] as const) {
        const long = (0.17 + 0.2 * u) * (0.7 + rng() * 0.6)
        const z = jawed ? 2.2 - u * 2.5 : 2.36 - u * 2.8
        const root = clay_.surface(z, s * (angle + (rng() - 0.5) * 0.16))
        const fall = drop + (rng() - 0.5) * 0.9
        add(
          strand(
            [
              [root.x * 0.98, root.y, root.z],
              [root.x + s * long * 0.62, root.y + fall * long * 0.4, root.z - long * 0.2],
              [root.x + s * long * (0.7 + rng() * 0.3), root.y + fall * long, root.z - long * (0.6 + rng() * 0.6)],
            ],
            { segs: 3, sides: 3, girth: (t) => (low ? 0.05 : 0.034) * Math.pow(1 - t, 0.55), paint: (t) => mix(shade(gold, 0.4), fur, smooth(t, 0, 0.5)), sway: (t) => t * t * 0.16, phase: k * 0.9, jaw: jawed },
          ),
        )
      }
    }

    // ---------- 长须：从鼻子两边甩出去，再往后飘 ----------
    add(
      strand([[s * 0.52, 0.5, 2.14], [s * 1.08, 0.34, 2.62], [s * 1.7, 0.66, 2.42], [s * 2.06, 1.3, 1.7], [s * 2.04, 1.86, 0.76], [s * 1.8, 2.06, -0.24]], {
        segs: 26,
        sides: 6,
        girth: (t) => 0.085 * Math.pow(1 - t, 0.75) + 0.008,
        paint: (t) => mix(gold, fur, smooth(t, 0.4, 1)),
        sway: (t) => t * t * 1.1,
        phase: s * 1.3,
        gloss: 0.7,
      }),
    )
  }

  // ---------- 额头正中：火焰托着的宝珠；头顶一排往后倒的火焰 ----------
  add(ball([0, 1.22, 0.62], 0.18, [0, 0.4, 1], (angle) => mix([1.25, 0.92, 0.42], [0.8, 0.24, 0.03], smooth(angle, 0.3, 1.5)), { gloss: 1, segs: 16 }), hoop([0, 1.21, 0.6], 0.195, 0.05, [0, 0.45, 1], gold))
  for (let k = 0; k < 5; k++) {
    const lean = (k - 2) * 0.42
    add(
      strand([[Math.sin(lean) * 0.15, 1.27 + Math.cos(lean) * 0.12, 0.54], [Math.sin(lean) * 0.32, 1.35 + Math.cos(lean) * 0.34, 0.46], [Math.sin(lean) * 0.38, 1.4 + Math.cos(lean) * 0.62, 0.24]], {
        segs: 5,
        sides: 4,
        girth: (t) => 0.105 * Math.sin((1 - t) * 1.9 + 0.35) * (1 - t * 0.75),
        flat: 0.4,
        face: [0, 0, 1],
        paint: (t) => mix(flame, gold, t),
        sway: (t) => t * 0.08,
        phase: k,
      }),
    )
  }
  for (let k = 0; k < 6; k++) {
    const root = skull.surface(0.05 - k * 0.24, 0)
    const tall = 0.62 - Math.abs(k - 2.4) * 0.05
    add(
      strand([[0, root.y - 0.06, root.z], [0, root.y + tall * 0.55, root.z - 0.08], [0, root.y + tall * 0.95, root.z - 0.46], [0, root.y + tall * 1.02, root.z - 0.86]], {
        segs: 7,
        sides: 4,
        girth: (t) => 0.21 * Math.pow(1 - t, 0.75),
        flat: 0.32,
        face: [1, 0, 0],
        paint: (t) => mix(jade, mix(gold, fur, smooth(t, 0.7, 1)), smooth(t, 0.12, 0.45)),
        sway: (t) => t * t * 0.24,
        phase: k * 0.8,
      }),
    )
  }
  // 绒球：架在弹簧上，一跑起来就乱颤
  const pompoms: [Point, Point, Tint][] = [
    [[0.26, 1.3, 0.36], [0.4, 1.98, 0.66], [0.8, 0.05, 0.12]],
    [[-0.26, 1.3, 0.36], [-0.4, 1.98, 0.66], [0.8, 0.05, 0.12]],
    [[0.1, 0.84, 2.0], [0.2, 1.38, 2.3], shade(jade, 1.5)],
    [[-0.1, 0.84, 2.0], [-0.2, 1.38, 2.3], shade(jade, 1.5)],
  ]
  pompoms.forEach(([from, to, tint], k) => {
    add(
      strand([from, [(from[0] + to[0]) / 2 + 0.05, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2 + 0.08], to], { segs: 4, sides: 4, girth: () => 0.018, paint: () => gold, sway: (t) => t * 0.45, phase: k * 2 }),
      ball(to, 0.125, [0, 1, 0], (angle) => shade(tint, 0.85 + 0.25 * Math.cos(angle * 7)), { sway: 0.45, phase: k * 2, gloss: 0.1, segs: 12 }),
    )
  })

  // ---------- 鬃毛：里外四层，越靠里越长，每一绺都弯成 S 形；下巴底下一把胡子 ----------
  const layers: [z: number, count: number, length: number, girth: number, tints: Tint[]][] = [
    [-1.12, low ? 20 : 44, 2.9, 0.088, [shade(flame, 0.8), shade(skin, 0.9), flame]],
    [-0.94, low ? 18 : 40, 2.3, 0.082, [flame, gold, shade(flame, 0.8)]],
    [-0.74, low ? 16 : 34, 1.7, 0.076, [gold, flame, gold, jade]],
    [-0.52, low ? 14 : 30, 1.05, 0.066, [fur, gold, fur]],
  ]
  for (const [z, count, length, girth, tints] of layers) {
    for (let k = 0; k < count; k++) {
      const a = ((k + 0.5 + (rng() - 0.5) * 0.7) / count - 0.5) * 5.5
      const root = skull.surface(z + (rng() - 0.5) * 0.12, a)
      const out = new THREE.Vector3(root.x, root.y - 0.1, 0).normalize()
      // 绕着身子的方向：往这边、那边弯一弯
      const across = new THREE.Vector3(-out.y, out.x, 0)
      const long = length * (0.7 + rng() * 0.55)
      const bend = (rng() - 0.5) * 0.6
      const point = (reach: number, back: number, twist: number, fall: number): Point => [
        root.x + out.x * long * reach + across.x * twist,
        root.y + out.y * long * reach + across.y * twist - fall,
        root.z - long * back,
      ]
      const tint = pick(tints)
      add(
        strand([[root.x * 0.94, root.y * 0.96, root.z + 0.06], point(0.2, 0.12, bend * 0.2, 0), point(0.33, 0.4, bend * 0.7, 0), point(0.3, 0.7, bend * 0.2, 0.03), point(0.36, 1, -bend * 0.6, 0.02)], {
          segs: low ? 5 : 8,
          sides: low ? 3 : 4,
          girth: (t) => girth * (low ? 1.5 : 1) * Math.pow(1 - t, 0.55) * (0.6 + 0.9 * t),
          flat: 0.5,
          face: [out.x, out.y, 0.2],
          // 根部深，往梢头亮，最后一截发白
          paint: (t) => mix(shade(tint, 0.22), mix(tint, fur, smooth(t, 0.78, 1) * 0.6), smooth(t, 0.02, 0.5)),
          sway: (t) => t * t * 0.85,
          phase: k * 1.31 + z * 5,
          gloss: 0.4,
        }),
      )
    }
  }
  const beard = low ? 14 : 34
  for (let k = 0; k < beard; k++) {
    const u = (k / (beard - 1)) * 2 - 1
    const root = jaw.surface(1.42 + 0.66 * (1 - u * u) + (rng() - 0.5) * 0.2, Math.PI + u * 1.0)
    const long = 1.2 * (1 - 0.42 * u * u) * (0.72 + rng() * 0.5)
    const drift = (rng() - 0.5) * 0.24
    add(
      strand(
        [
          [root.x, root.y + 0.05, root.z],
          [root.x * 1.15 + drift * 0.3, root.y - long * 0.38, root.z + 0.12],
          [root.x * 1.3 + drift, root.y - long * 0.78, root.z - 0.06],
          [root.x * 1.25 + u * 0.1 + drift * 0.4, root.y - long, root.z - 0.46],
        ],
        { segs: 6, sides: 4, girth: (t) => (low ? 0.085 : 0.055) * Math.pow(1 - t, 0.6), flat: 0.6, face: [0, 0, 1], paint: (t) => mix(shade(gold, 0.35), fur, smooth(t, 0.02, 0.45)), sway: (t) => t * t * 0.65, phase: k * 0.9, jaw: 1 },
      ),
    )
  }
  return mergeGeometries(parts)
}

/** 龙尾：散开的一把火焰，朝 -z */
export function buildTail(palette: Palette): THREE.BufferGeometry {
  const { gold, jade, fur, flame, skin } = palette
  const parts: THREE.BufferGeometry[] = []
  const blades: [lean: number, length: number, girth: number, tint: Tint][] = [
    [0, 2.7, 0.34, flame],
    [0.42, 2.2, 0.28, gold],
    [-0.42, 2.2, 0.28, gold],
    [0.86, 1.7, 0.24, jade],
    [-0.86, 1.7, 0.24, jade],
    [1.3, 1.2, 0.2, skin],
    [-1.3, 1.2, 0.2, skin],
  ]
  blades.forEach(([lean, length, girth, tint], k) => {
    const [up, back] = [Math.sin(lean), Math.cos(lean)]
    parts.push(
      strand(
        [
          [0, up * 0.08, 0.1],
          [0, up * length * 0.5, -back * length * 0.36],
          [0, up * length * 0.66, -back * length * 0.74],
          [0, up * length * 0.62 + (lean ? 0 : 0.2), -back * length * 0.74 - length * 0.36],
        ],
        { segs: 9, sides: 4, girth: (t) => girth * Math.sin(Math.pow(1 - t, 0.8) * 2.5) * 0.98 + 0.004, flat: 0.22, face: [1, 0, 0], paint: (t, a) => mix(mix(tint, gold, Math.abs(Math.cos(a)) > 0.9 ? 0.85 : 0), fur, smooth(t, 0.72, 1) * 0.6), sway: (t) => t * t * 1.1, phase: k * 0.6 },
      ),
    )
  })
  return mergeGeometries(parts)
}

/** 龙珠：一颗透亮的宝珠，四周腾着火焰。正面朝 +z */
export function buildPearl({ gold, flame }: Palette): THREE.BufferGeometry {
  const parts = [ball([0, 0, 0], 0.62, [0.25, 0.3, 0.9], (angle) => mix([1.7, 1.35, 0.8], [0.95, 0.2, 0.02], smooth(angle, 0.15, 1.45)), { gloss: 1, segs: 24 })]
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU
    const long = k % 2 ? 0.62 : 0.95
    const at = (r: number, turn: number): Point => [Math.cos(a + turn) * r, Math.sin(a + turn) * r, 0]
    parts.push(
      strand([at(0.5, 0), at(0.62 + long * 0.4, 0.16), at(0.62 + long * 0.8, 0.2), at(0.62 + long, 0.02)], {
        segs: 6,
        sides: 4,
        girth: (t) => 0.17 * Math.pow(1 - t, 0.7),
        flat: 0.5,
        face: [0, 0, 1],
        paint: (t) => mix(mix(flame, gold, smooth(t, 0.05, 0.4)), shade(flame, 0.9), smooth(t, 0.5, 0.95)),
        sway: (t) => t * t * 0.3,
        phase: k,
      }),
    )
  }
  return mergeGeometries(parts)
}

/**
 * 龙头、龙尾、龙珠用的材质：绸布和漆的质感。灯在里面，所以本身就亮；外面再给一盏跟着镜头走的主光和一道轮廓光，
 * 捏出来的起伏才看得见。毛发随着时间飘，下巴按 jaw 张合（弧度）
 */
export function dragonSkin(time: { value: number }, jaw: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uJaw: jaw },
    vertexShader: `
      attribute vec3 color;
      attribute vec4 aPart;
      attribute float aScaly;
      uniform float uTime;
      uniform float uJaw;
      varying vec4 vScale;
      varying vec3 vColor;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vGloss;
      void main() {
        vec3 p = position;
        vec3 n = normal;
        // 下巴绕着腮边的轴往下张
        float open = uJaw * aPart.z;
        float c = cos(open);
        float s = sin(open);
        vec2 q = p.yz - vec2(${HINGE[1].toFixed(2)}, ${HINGE[2].toFixed(2)}) * step(0.001, aPart.z);
        p.yz = vec2(q.x * c - q.y * s, q.x * s + q.y * c) + vec2(${HINGE[1].toFixed(2)}, ${HINGE[2].toFixed(2)}) * step(0.001, aPart.z);
        n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c);
        // 毛、须、鳍一波一波地飘，越到梢头摆得越大
        p += vec3(sin(uTime * 5.0 + aPart.y + p.z * 1.3), cos(uTime * 4.1 + aPart.y * 1.7 + p.z), 0.35 * sin(uTime * 3.3 + aPart.y)) * aPart.x * 0.26;
        vColor = color;
        vScale = vec4(position, aScaly);
        vGloss = aPart.w;
        vNormal = normalMatrix * n;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vView = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec4 vScale;
      varying vec3 vColor;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vGloss;
      void main() {
        vec3 base = vColor;
        if (vScale.w > 0.01) {
          // 后脑和两腮上的鳞：和身上的一样，一行行错开的半圆，边上描金
          vec2 cell = vec2(atan(vScale.x, vScale.y - 0.1) * 3.2, vScale.z * 3.4);
          float row = floor(cell.y);
          vec2 f = vec2(fract(cell.x + mod(row, 2.0) * 0.5) - 0.5, 1.0 - fract(cell.y));
          float arc = length(vec2(f.x, f.y * 0.85));
          float rim = smoothstep(0.4, 0.47, arc) * (1.0 - smoothstep(0.52, 0.6, arc));
          vec3 scale_ = base * (0.55 + 0.75 * f.y);
          base = mix(base, mix(scale_, vec3(0.8, 0.36, 0.05), rim * 0.85), vScale.w);
        }
        vec3 n = normalize(vNormal + vec3(0.00001));
        vec3 v = normalize(vView);
        if (dot(n, v) < 0.0) n = -n;
        // 镜头左上方的一盏主光
        vec3 l = vec3(-0.41, 0.74, 0.53);
        float key = max(dot(n, l), 0.0);
        float edge = 1.0 - max(dot(n, v), 0.0);
        // 一半是里面透出来的光，一半是外面照上去的光。侧面和底下沉下去，起伏才出得来
        vec3 col = base * (0.3 + 0.74 * key + 0.12 * n.y) * (1.0 - 0.3 * edge);
        // 塔上的灯从背后勾出一道暖色的轮廓
        col += vec3(1.0, 0.36, 0.1) * edge * edge * edge * 0.2;
        float shine = max(dot(reflect(-l, n), v), 0.0);
        shine *= shine * shine;
        shine *= shine * shine;
        shine *= shine;
        col += vec3(1.0, 0.82, 0.55) * shine * vGloss * 0.4;
        gl_FragColor = vec4(col, 1.0);
        ${TONE}
      }
    `,
    side: THREE.DoubleSide,
  })
}
