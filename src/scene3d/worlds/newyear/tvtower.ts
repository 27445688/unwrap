import * as THREE from 'three'
import { seeded } from '../../../scene/util'
import { TAU, TONE, glowSprite, polar } from '../../common'
import { AIR, FLASHES, QUAY, type FacadeUniforms } from './facade'
import { FAR, SHORE } from './layout'
import type { Shared } from './shared'

// 电视塔：照东方明珠的结构搭。三根斜撑和三根立柱托着两个大球，立柱之间串着五个小球，
// 再往上是太空舱和一节一节收细的天线，脚下是一圈玻璃的进厅。
// 外壳、窗、灯全在一个着色器里画，整座塔只画一次

const ANGLE = FAR + 1.32
/** 塔尖有多高：换灯光、读秒时，光都是从塔脚一路爬到这里 */
const TOP = 108.4
/** 斜撑和立柱在哪三个方向：两根朝着湖，一根在背后 */
const LEGS = [Math.PI / 3, -Math.PI / 3, Math.PI]
const COLUMN = { ring: 2.15, r: 0.92 }
/** 斜撑的脚离塔心多远 */
const STANCE = 13.4
const LOWER = { y: 22.5, r: 7 }
const UPPER = { y: 62, r: 6.1 }
const CAPSULE = { y: 80, r: 2.3 }
const BEADS = [33.6, 38.6, 43.6, 48.6, 53.6]

/** 表面的种类，着色器按它决定怎么画 */
const SKIN = {
  /** 球：三角形的玻璃拼成，骨架的每个交点上一盏灯 */
  glass: 0,
  /** 立柱、斜撑、天线：混凝土的管子，被每一节脚下的射灯打亮 */
  tube: 1,
  window: 2,
  /** 灯带 */
  trim: 3,
  /** 平台、檐口、台阶 */
  slab: 4,
  /** 塔脚下的广场 */
  plaza: 5,
} as const

/** x 是种类，后面三个数各种表面自己用，见着色器 */
type Skin = readonly [kind: number, a: number, b: number, c: number]

const DARK: Skin = [SKIN.slab, 0, 0, 0]
/** 灯带：show 是跟着灯光秀变色的成分，其余是暖白；power 是有多亮 */
const trim = (show: number, power: number): Skin => [SKIN.trim, 0, show, power]

/** 把塔的各个部分攒成一个网格。坐标是塔自己的：原点在塔脚，+z 朝着湖 */
class Shell {
  private position: number[] = []
  private normal: number[] = []
  private face: number[] = []
  private cell: number[] = []
  private skin: number[] = []
  private index: number[] = []
  private rng: () => number
  private p = new THREE.Vector3()
  private n = new THREE.Vector3()

  constructor(rng: () => number) {
    this.rng = rng
  }

  private push(p: THREE.Vector3, n: THREE.Vector3, face: THREE.Vector3, cell: readonly number[], skin: Skin) {
    this.position.push(p.x, p.y, p.z)
    this.normal.push(n.x, n.y, n.z)
    this.face.push(face.x, face.y, face.z)
    this.cell.push(...cell)
    this.skin.push(...skin)
  }

  /**
   * 绕竖轴转出来的一圈面：a、b 是截面上相邻的两点（半径、高）。往上走正面朝外，往外走正面朝下。
   * cell 给出绕到 u、走到 v（都是 0 到 1）处的格子坐标；place 把这一圈挪到别处、放斜
   */
  band(a: readonly [r: number, y: number], b: readonly [r: number, y: number], segs: number, skin: Skin, cell: (u: number, v: number) => readonly [number, number, number], place?: THREE.Matrix4) {
    const base = this.position.length / 3
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    const out = (b[1] - a[1]) / length
    const up = (a[0] - b[0]) / length
    for (let k = 0; k <= segs; k++) {
      const angle = (k / segs) * TAU
      for (const [v, [r, y]] of [a, b].entries()) {
        this.p.set(Math.sin(angle) * r, y, Math.cos(angle) * r)
        this.n.set(Math.sin(angle) * out, up, Math.cos(angle) * out)
        if (place) {
          this.p.applyMatrix4(place)
          this.n.transformDirection(place)
        }
        this.push(this.p, this.n, this.n, cell(k / segs, v), skin)
      }
      if (k < segs) this.index.push(base + k * 2, base + k * 2 + 2, base + k * 2 + 1, base + k * 2 + 1, base + k * 2 + 2, base + k * 2 + 3)
    }
  }

  /** 沿着截面一路转出来的几圈 */
  lathe(points: readonly (readonly [r: number, y: number])[], segs: number, skin: Skin, place?: THREE.Matrix4) {
    for (let i = 1; i < points.length; i++) this.band(points[i - 1], points[i], segs, skin, (u) => [u, 0, 0], place)
  }

  /** 一节管子：y0 是这一节的脚，射灯从那里往上打 */
  tube(r0: number, r1: number, y0: number, y1: number, segs: number, { lift = 0, paint = 0, lines = 0 }, place?: THREE.Matrix4) {
    this.band([r0, y0], [r1, y1], segs, [SKIN.tube, lift, paint, lines], (u, v) => [u, v * (y1 - y0), y1 - y0], place)
  }

  /** 一圈窗：绕一圈 count 扇，上下 rows 排。top 是上沿的半径，和 r 不一样就是斜的 */
  windows(r: number, y0: number, y1: number, count: number, rows: number, segs: number, power = 1, top = r) {
    const from = Math.floor(this.rng() * 90)
    this.band([r, y0], [top, y1], segs, [SKIN.window, from, power, 0], (u, v) => [u * count, v * rows, 0])
  }

  /** 一圈平台：底、边、顶。边上嵌着灯带 */
  deck(y: number, r: number, thick: number, inner: number, segs: number, edge: Skin, place?: THREE.Matrix4) {
    this.lathe([[inner, y], [r, y]], segs, DARK, place)
    this.lathe([[r, y], [r, y + thick]], segs, edge, place)
    this.lathe([[r, y + thick], [inner, y + thick]], segs, DARK, place)
  }

  /** 三角形玻璃拼的球 */
  ball(at: THREE.Vector3, r: number, detail: number) {
    const geometry = new THREE.IcosahedronGeometry(1, detail)
    const { position } = geometry.attributes
    // 转一下，让一个顶点正对着上方：花纹绕着塔身是对称的
    const upright = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, (1 + Math.sqrt(5)) / 2).normalize(), new THREE.Vector3(0, 1, 0))
    const corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    const face = new THREE.Vector3()
    for (let i = 0; i < position.count; i += 3) {
      corner.forEach((c, k) => c.fromBufferAttribute(position, i + k).applyQuaternion(upright))
      const seed = this.rng()
      // 每块玻璃装得都有一点点歪，映出来的灯火就各不相同
      face.set(0, 0, 0)
      for (const c of corner) face.add(c)
      face.normalize()
      face.x += (this.rng() - 0.5) * 0.17
      face.y += (this.rng() - 0.5) * 0.17
      face.z += (this.rng() - 0.5) * 0.17
      face.normalize()
      corner.forEach((c, k) => {
        this.index.push(this.position.length / 3)
        this.push(this.p.copy(c).multiplyScalar(r).add(at), c, face, [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0], [SKIN.glass, seed, c.y, r])
      })
    }
    geometry.dispose()
  }

  /** 一个方盒子 */
  box(w: number, h: number, d: number, place: THREE.Matrix4, skin: Skin = DARK) {
    const geometry = new THREE.BoxGeometry(w, h, d)
    const { position, normal, uv } = geometry.attributes
    const base = this.position.length / 3
    for (let i = 0; i < position.count; i++) {
      this.p.fromBufferAttribute(position, i).applyMatrix4(place)
      this.n.fromBufferAttribute(normal, i).transformDirection(place)
      this.push(this.p, this.n, this.n, [uv.getX(i), uv.getY(i), 0], skin)
    }
    for (const i of geometry.index!.array) this.index.push(base + i)
    geometry.dispose()
  }

  build(place: THREE.Matrix4): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('aFace', new THREE.Float32BufferAttribute(this.face, 3))
    geometry.setAttribute('aCell', new THREE.Float32BufferAttribute(this.cell, 3))
    geometry.setAttribute('aSkin', new THREE.Float32BufferAttribute(this.skin, 4))
    geometry.setIndex(this.index)
    geometry.attributes.aFace.transformDirection(place)
    return geometry.applyMatrix4(place)
  }
}

/** 从 from 指向 to 的一根斜管子该怎么放：管子自己的 +y 对着那个方向 */
function lean(from: THREE.Vector3, to: THREE.Vector3): THREE.Matrix4 {
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize())
  return new THREE.Matrix4().compose(from, turn, new THREE.Vector3(1, 1, 1))
}

function assemble(low: boolean, rng: () => number): Shell {
  const shell = new Shell(rng)
  const round = low ? 28 : 48
  const slim = low ? 12 : 20
  const at = (y: number, x = 0, z = 0) => new THREE.Vector3(x, y, z)

  // ---------- 塔脚：广场、台阶、两层玻璃进厅 ----------
  shell.band([17, 0.1], [0.01, 0.1], round, [SKIN.plaza, 0, 0, 0], (_, v) => [(1 - v) * 17, 0, 0])
  shell.lathe([[17, 0], [17, 0.1]], round, DARK)
  shell.lathe([[11.7, 0.1], [11.7, 0.4], [11, 0.4], [11, 0.75], [9.2, 0.75]], round, DARK)
  shell.windows(9.2, 0.75, 3.9, 46, 2, round, 1.25)
  shell.deck(3.9, 10.4, 0.42, 7, round, trim(0.35, 0.9))
  shell.lathe([[10.4, 4.32], [6.6, 5.1]], round, DARK)
  shell.windows(6.6, 5, 7.3, 34, 1, round, 1.1)
  shell.deck(7.3, 7.4, 0.32, 3, round, trim(0.35, 0.9))
  shell.windows(7.1, 7.62, 9.3, 34, 2, round, 0.8, 3.4)
  // 朝湖的大门：雨棚和两根柱子
  const spot = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z)
  shell.box(5.6, 0.34, 3.4, spot(0, 3.05, 10.9), trim(0.2, 0.55))
  for (const x of [-2.4, 2.4]) shell.box(0.26, 2.4, 0.26, spot(x, 1.7, 12.3))

  // ---------- 三根斜撑，脚下各踩着一个球 ----------
  for (const angle of LEGS) {
    const foot = polar(angle, STANCE)
    const head = polar(angle, COLUMN.ring, LOWER.y)
    shell.lathe([[2.9, 0], [2.9, 0.5], [2.4, 0.5], [2.1, 1.1]], slim, DARK, spot(foot.x, 0, foot.z))
    shell.ball(polar(angle, STANCE - 0.2, 1.7), 1.75, 1)
    const place = lean(foot, head)
    const length = foot.distanceTo(head)
    const cuts = [1.2, length * 0.38, length * 0.7, length]
    for (let i = 1; i < cuts.length; i++) {
      shell.tube(0.98 - i * 0.03, 0.95 - i * 0.03, cuts[i - 1], cuts[i], slim, { lines: 1 }, place)
      if (i < 3) shell.deck(cuts[i] - 0.18, 1.2, 0.36, 0.8, slim, trim(0.6, 1.1), place)
    }
  }

  // ---------- 三根立柱，从进厅一直通到上面的大球 ----------
  // 每一节从一层平台到下一层平台
  const floors = [8.6, 12.4, LOWER.y, ...BEADS, UPPER.y]
  LEGS.forEach((angle, k) => {
    const { x, z } = polar(angle, COLUMN.ring)
    // 让 0 度正对着柱子朝外的一面：观光电梯在那里上下
    const place = new THREE.Matrix4().makeRotationY(angle).setPosition(x, 0, z)
    for (let i = 1; i < floors.length; i++) shell.tube(COLUMN.r, COLUMN.r, floors[i - 1], floors[i], slim, { lift: k + 1, lines: 1 }, place)
  })
  shell.deck(12.2, 3.5, 0.4, 0.5, round, trim(0.5, 1.2))
  // 立柱之间的小球，每个球的腰上一层平台把三根柱子箍在一起
  for (const y of BEADS) {
    shell.ball(at(y), 2, low ? 1 : 2)
    shell.deck(y - 0.2, 3.55, 0.4, 1.6, round, trim(0.55, 1.2))
  }

  // ---------- 下面的大球 ----------
  shell.ball(at(LOWER.y), LOWER.r, 3)
  {
    const { y, r } = LOWER
    // 腰上的观光层：两排窗，上下两道灯带
    shell.lathe([[r - 0.3, y - 1.5], [r + 0.45, y - 1.15]], round, trim(0.8, 1))
    shell.windows(r + 0.45, y - 1.15, y + 1.15, 64, 2, round)
    shell.lathe([[r + 0.45, y + 1.15], [r - 0.3, y + 1.5]], round, trim(0.8, 1))
    for (const lift of [-4.4, 4.4]) shell.deck(y + lift - 0.16, Math.sqrt(r * r - lift * lift) + 0.28, 0.32, 4.8, round, trim(1, 1))
    // 立柱进出球的地方，各有一圈领口
    shell.lathe([[3.3, y - 6.9], [3.9, y - 6.9], [4, y - 6.1]], round, DARK)
    shell.deck(y + 6, 3.7, 0.5, 1, round, trim(0.4, 1.1))
  }

  // ---------- 上面的大球 ----------
  shell.ball(at(UPPER.y), UPPER.r, 3)
  {
    const { y, r } = UPPER
    shell.lathe([[r - 0.3, y - 0.55], [r + 0.4, y - 0.25]], round, trim(0.8, 1))
    shell.windows(r + 0.4, y - 0.25, y + 1.75, 56, 2, round, 1.1)
    shell.lathe([[r + 0.4, y + 1.75], [r - 0.5, y + 2.1]], round, trim(0.8, 1))
    // 腰下面一圈露天的观光廊，栏杆上一道灯
    shell.deck(y - 2.5, r + 0.75, 0.3, 5, round, trim(0.2, 1.1))
    shell.lathe([[r + 0.7, y - 2.2], [r + 0.7, y - 1.75]], round, trim(0.2, 0.35))
    shell.deck(y + 4.1, Math.sqrt(r * r - 4.1 * 4.1) + 0.26, 0.3, 4, round, trim(1, 1))
    shell.deck(y - 5.3, 3.6, 0.45, 1, round, trim(0.4, 1.1))
  }

  // ---------- 塔身往上收成一根，套着几道箍 ----------
  const waist = [UPPER.y + 5.7, 70.4, 73, 75.6]
  shell.deck(waist[0], 2.9, 0.5, 1, slim, trim(0.4, 1.1))
  for (let i = 0; i < waist.length; i++) {
    const [from, to] = [waist[i] + (i ? 0 : 0.5), waist[i + 1] ?? CAPSULE.y]
    shell.tube(1.55 - i * 0.09, 1.46 - i * 0.09, from, to, slim, { lines: 1 })
    if (i) shell.deck(from - 0.16, 1.95 - i * 0.08, 0.32, 1, slim, trim(0.6, 1.2))
  }

  // ---------- 太空舱 ----------
  shell.windows(1.25, 76.6, 78.5, 16, 2, slim, 0.7, 2)
  shell.ball(at(CAPSULE.y), CAPSULE.r, low ? 1 : 2)
  shell.lathe([[CAPSULE.r - 0.1, CAPSULE.y - 0.75], [CAPSULE.r + 0.22, CAPSULE.y - 0.5]], slim, trim(0.6, 1.1))
  shell.windows(CAPSULE.r + 0.22, CAPSULE.y - 0.5, CAPSULE.y + 0.4, 24, 1, slim, 1.2)
  shell.lathe([[CAPSULE.r + 0.22, CAPSULE.y + 0.4], [CAPSULE.r - 0.1, CAPSULE.y + 0.65]], slim, trim(0.6, 1.1))

  // ---------- 天线：一节比一节细，漆着红白的航空标志，四面挂着发射板 ----------
  shell.tube(1.05, 0.95, 82, 84.2, slim, {})
  const mast: [y0: number, y1: number, r: number, deck: number][] = [
    [84.5, 90.4, 0.62, 1.6],
    [90.7, 96.5, 0.44, 1.2],
    [96.8, 102.2, 0.29, 0.85],
  ]
  mast.forEach(([y0, y1, r, deck], i) => {
    shell.deck(y0 - 0.3, deck, 0.3, 0.1, slim, trim(0.3, 1.2))
    shell.tube(r, r * 0.9, y0, y1, low ? 8 : 12, { paint: 1 })
    const rows = 4 - i
    for (let row = 0; row < rows; row++) {
      for (let side = 0; side < 4; side++) {
        const turn = (side / 4) * TAU + Math.PI / 4
        const p = polar(turn, r + 0.2, y0 + ((row + 0.6) / (rows + 0.2)) * (y1 - y0))
        shell.box(0.42 - i * 0.07, 0.95, 0.36, new THREE.Matrix4().makeRotationY(turn).setPosition(p))
      }
    }
  })
  shell.tube(0.17, 0.05, 102.2, TOP, 6, { paint: 1 })
  return shell
}

interface TvUniforms {
  uTime: { value: number }
  uCity: { value: number }
  uFlashAt: { value: THREE.Vector3[] }
  uFlash: { value: THREE.Color[] }
  /** 灯光走到哪一拍：热闹的时候走得快 */
  uBeat: { value: number }
  /** 灯光秀有多亮 */
  uGlow: { value: number }
  /** 零点那一下全塔亮闪，随后很快落下去 */
  uFlare: { value: number }
  /** 换灯光时，新的一种从塔脚往上铺，此刻铺到 uSwitch 这么高；再往上还是原来的 */
  uMode: { value: number }
  uFrom: { value: number }
  uSwitch: { value: number }
  /** 读秒时塔先暗下去，灯再一节一节往上爬，此刻爬到 uClimb 这么高。uHush 是有多暗 */
  uHush: { value: number }
  uClimb: { value: number }
  uAt: { value: THREE.Vector2 }
  uKey: { value: THREE.Vector3 }
  uRim: { value: THREE.Vector3 }
}

function tvMaterial(uniforms: TvUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms },
    vertexShader: `
      attribute vec3 aFace;
      attribute vec3 aCell;
      attribute vec4 aSkin;
      varying vec3 vWorld;
      varying vec3 vSmooth;
      varying vec3 vFacet;
      varying vec3 vCell;
      varying vec4 vSkin;
      void main() {
        vWorld = position;
        vSmooth = normal;
        vFacet = aFace;
        vCell = aCell;
        vSkin = aSkin;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uCity;
      uniform float uBeat;
      uniform float uGlow;
      uniform float uFlare;
      uniform float uMode;
      uniform float uFrom;
      uniform float uSwitch;
      uniform float uHush;
      uniform float uClimb;
      uniform vec2 uAt;
      uniform vec3 uKey;
      uniform vec3 uRim;
      uniform vec3 uFlashAt[${FLASHES}];
      uniform vec3 uFlash[${FLASHES}];
      varying vec3 vWorld;
      varying vec3 vSmooth;
      varying vec3 vFacet;
      varying vec3 vCell;
      varying vec4 vSkin;
      ${AIR}
      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      vec3 hue(float h) {
        return clamp(abs(fract(h + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
      }
      /** 三种灯光，都顺着塔往上流 */
      vec3 scheme(float mode, float high, float around) {
        if (mode < 0.5) {
          // 霓虹：玫红、紫、蓝
          float s = 0.5 + 0.5 * sin(high * 0.075 - uBeat * 0.6 + 0.6 * sin(around * 6.2832));
          return mix(mix(vec3(1.0, 0.1, 0.4), vec3(0.6, 0.14, 1.0), smoothstep(0.05, 0.55, s)), vec3(0.1, 0.42, 1.0), smoothstep(0.6, 1.0, s));
        }
        if (mode < 1.5) {
          // 金红
          float s = 0.5 + 0.5 * sin(high * 0.12 - uBeat * 0.9);
          return mix(vec3(1.0, 0.09, 0.03), vec3(1.0, 0.44, 0.05), smoothstep(0.15, 0.85, s));
        }
        // 彩虹绕着塔往上盘
        return mix(hue(high * 0.012 + around - uBeat * 0.09), vec3(1.0), 0.12);
      }
      void main() {
        int kind = int(vSkin.x + 0.5);
        float high = vWorld.y - ${QUAY.toFixed(2)};
        float dist = distance(cameraPosition, vWorld);
        vec3 v = (cameraPosition - vWorld) / dist;
        vec3 n = normalize(vSmooth);
        float facing = clamp(dot(n, v), 0.0, 1.0);
        float edge = 1.0 - facing;
        float around = atan(vWorld.x - uAt.x, vWorld.z - uAt.y) / 6.2831853;

        vec3 tint = scheme(high < uSwitch ? uMode : uFrom, high, around);
        // 正在往上铺的那一道光
        float front = exp(-abs(high - uSwitch) * 0.45) * step(uSwitch, ${(TOP + 6).toFixed(1)});
        float climb = (1.0 - smoothstep(uClimb - 1.5, uClimb + 0.5, high)) * 1.25 + 2.2 * exp(-abs(high - uClimb) * 0.6);
        float power = uGlow * mix(1.0, climb, uHush) + front * 1.6 + uFlare * 1.8;
        // 平时每隔几秒，有一道光从塔脚跑到塔尖
        float pulse = exp(-abs(high - mod(uBeat * 26.0, 190.0)) * 0.3) * (1.0 - uHush);

        // 左前方一盏主光、右后方一道冷光，圆的东西才看得出圆
        float key = dot(n, uKey) * 0.5 + 0.5;
        key *= key;
        float rim = edge * edge * clamp(dot(n, uRim) * 0.7 + 0.3, 0.0, 1.0);
        vec3 wall = vec3(0.4);
        vec3 light = vec3(0.0);

        if (kind == ${SKIN.glass}) {
          vec3 facet = normalize(vFacet);
          float seed = vSkin.y;
          // 玻璃映着的：天边一线灯火，头顶是夜空，脚下是城。每块歪得不一样，映到的也不一样
          vec3 back = reflect(-v, facet);
          vec3 sky = mix(vec3(0.62, 0.32, 0.22), vec3(0.02, 0.03, 0.12), smoothstep(-0.06, 0.3, back.y));
          sky = mix(vec3(0.05, 0.035, 0.07), sky, smoothstep(-0.42, -0.1, back.y));
          float mirror = 0.16 + 0.65 * edge * edge * edge;
          // 玻璃后面的彩灯：一圈圈往上荡，每块玻璃透出来的深浅不同；背光的一侧暗下去，球才是圆的
          vec3 glow = mix(vec3(1.0, 0.07, 0.32), tint, uMode + uFrom < 0.5 ? 0.42 : 0.9);
          float wave = 0.5 + 0.5 * sin(vSkin.z * 7.0 - uBeat * 1.5 + sin(around * 18.85 + uBeat * 0.4) * 0.8);
          float body = 0.1 + 1.05 * key;
          light = glow * (0.05 + 0.34 * seed * seed + 0.2 * wave) * body * power;
          // 腰上那圈窗和灯带的光，漫到旁边的玻璃上
          light += mix(vec3(1.0, 0.6, 0.35), glow, 0.6) * 0.3 * exp(-abs(vSkin.z) * 5.5) * step(3.0, vSkin.w) * (0.4 + 0.6 * key);
          light += sky * mirror;
          // 骨架：细到不足一个像素时就按比例变淡
          float near = min(min(vCell.x, vCell.y), vCell.z);
          float w = fwidth(near) + 0.0001;
          float thick = max(0.05, w);
          float rib = (1.0 - smoothstep(thick - w * 0.5, thick + w * 0.5, near)) * (0.05 / thick);
          light = mix(light, glow * (0.55 + 0.8 * wave) * (0.2 + 1.0 * key) * power + vec3(0.03, 0.03, 0.06), rib * 0.9);
          // 每个交点上一盏灯
          vec3 c = vCell * vCell + vCell.yzx * vCell.yzx + vCell * vCell.yzx;
          float lamp = 1.0 - smoothstep(0.008, 0.03, min(min(c.x, c.y), c.z));
          float spark = 0.5 + 0.5 * sin(around * 50.27 + vSkin.z * 21.0 - uBeat * 2.6);
          light += mix(glow, vec3(1.0, 0.9, 0.95), 0.4) * lamp * (0.45 + 1.9 * spark * spark + 1.8 * pulse) * (0.4 + 0.7 * key) * power;
          // 光滑的一点高光，和恰好把主光反过来的那几块玻璃
          vec3 h = normalize(uKey + v);
          light += vec3(1.0, 0.86, 0.78) * (pow(clamp(dot(n, h), 0.0, 1.0), 30.0) * 0.2 + pow(clamp(dot(facet, h), 0.0, 1.0), 200.0) * 1.1);
          light += vec3(0.25, 0.4, 1.0) * rim * 0.7;
          wall = vec3(0.3, 0.24, 0.34);
        } else if (kind == ${SKIN.tube}) {
          float rise = vCell.y;
          float left = vCell.z - rise;
          wall = vec3(0.56, 0.54, 0.62);
          // 一截一截浇起来的混凝土，接缝处一道暗线
          float seam = abs(fract(rise / 1.2 + 0.5) - 0.5) * 1.2;
          float px = fwidth(rise) + 0.0001;
          wall *= 1.0 - 0.4 * (1.0 - smoothstep(0.03, 0.03 + px, seam)) * min(1.0, 0.12 / px);
          if (vSkin.z > 0.5) wall = mix(vec3(0.7, 0.05, 0.035), vec3(0.78, 0.78, 0.82), step(0.5, fract(rise / 2.9 + 0.02)));
          // 这一节脚下的射灯往上打，越往上越暗；上一层平台底下也有一圈灯
          float flood = 0.07 + 1.25 * exp(-rise * 0.55) + 0.3 * exp(-left * 1.3);
          vec3 wash = mix(tint, vec3(0.75, 0.78, 1.0), vSkin.z > 0.5 ? 0.6 : 0.08);
          light = wall * wash * flood * (0.06 + 1.2 * key) * power;
          light += vec3(0.22, 0.36, 1.0) * rim * 0.4;
          if (vSkin.w > 0.5) {
            // 两道竖着的灯条，光一截一截往上走
            float u = abs(fract(vCell.x + 0.5) - 0.5);
            float ux = fwidth(vCell.x);
            ux = min(ux, 0.05) + 0.0001;
            float strip = 1.0 - smoothstep(0.014, 0.014 + ux * 1.5, abs(u - 0.15));
            float run = 0.5 + 0.5 * sin(high * 0.55 - uBeat * 3.0);
            light += mix(tint, vec3(1.0), 0.18) * strip * (0.4 + 0.9 * run * run + 2.0 * pulse) * power * min(1.0, 0.02 / ux + 0.4);
            // 观光电梯：玻璃井道里一格格的灯，轿厢上上下下
            if (vSkin.y > 0.5) {
              float shaft = 1.0 - smoothstep(0.085 - ux, 0.085 + ux, u);
              float at = 9.0 + 51.0 * (0.5 - 0.5 * cos(uTime * 0.13 + vSkin.y * 2.1));
              float cabin = 1.0 - smoothstep(0.75, 0.95, abs(high - at));
              light = mix(light, light * 0.3 + vec3(0.02, 0.024, 0.05), shaft);
              light += vec3(1.0, 0.8, 0.5) * shaft * (cabin * 2.2 + 0.16 * step(0.62, fract(rise * 1.6)));
            }
          }
        } else if (kind == ${SKIN.window}) {
          vec2 cell = vec2(vCell.x + vSkin.y, vCell.y);
          vec2 px = fwidth(vCell.xy) * 0.75 + 0.0001;
          vec2 id = floor(cell);
          vec2 d = 1.0 - smoothstep(vec2(0.42, 0.38) - px, vec2(0.42, 0.38) + px, abs(cell - id - 0.5));
          float r = hash(id + 5.0);
          wall = vec3(0.3, 0.3, 0.36);
          // 屋里的灯：有亮有暗，靠天花板的上半截亮
          float room = 0.34 + 0.8 * r * r;
          light = mix(vec3(1.0, 0.36, 0.07), vec3(1.0, 0.66, 0.3), r) * d.x * d.y * room * mix(0.55, 1.0, cell.y - id.y) * vSkin.z * (0.4 + 0.75 * key) * uCity;
          light += tint * (1.0 - d.x * d.y) * 0.1 * power;
        } else if (kind == ${SKIN.trim}) {
          float chase = 0.7 + 0.3 * sin(vCell.x * 37.7 - uBeat * 2.4);
          light = mix(vec3(1.0, 0.6, 0.28), tint, vSkin.z) * vSkin.w * (chase + 1.2 * pulse) * (0.3 + 0.9 * key) * mix(1.0, power, 0.35 + 0.65 * vSkin.z);
        } else if (kind == ${SKIN.slab}) {
          // 朝下的一面被底下的射灯照亮，朝上的一面落了薄薄一层雪
          bool top = n.y > 0.4;
          float px = fwidth(vCell.x) * 40.0;
          px = min(px, 0.4) + 0.001;
          float ridge = top ? 1.0 - smoothstep(0.05, 0.05 + px, 0.5 - abs(fract(vCell.x * 40.0) - 0.5)) : 0.0;
          wall = (top ? vec3(0.36, 0.38, 0.5) : vec3(0.42, 0.41, 0.48)) * (1.0 - 0.55 * ridge);
          light = wall * mix(tint, vec3(0.8, 0.82, 1.0), 0.25) * (n.y < -0.4 ? 0.62 : top ? 0.12 : 0.26) * (0.3 + 0.8 * key) * power;
        } else {
          // 广场：一圈一圈的铺地，进厅的灯光洒出来，越远越暗
          float r = vCell.x;
          float ring = abs(fract(r / 1.7) - 0.5) * 1.7;
          float px = fwidth(r) + 0.0001;
          wall = vec3(0.3, 0.28, 0.32) * (0.75 + 0.25 * smoothstep(0.06, 0.06 + px, ring));
          light = wall * (vec3(1.0, 0.66, 0.34) * 1.5 * exp(-abs(r - 10.5) * 0.22) + tint * 0.35 * exp(-abs(r - 13.4) * 0.5) * power);
        }

        // 天光，和街灯在塔脚映出来的一片暖
        vec3 col = light + wall * vec3(0.036, 0.04, 0.085) + wall * vec3(1.0, 0.55, 0.24) * exp(-max(high, 0.0) * 0.26) * 0.3 * uCity;
        for (int i = 0; i < ${FLASHES}; i++) {
          vec3 l = uFlashAt[i] - vWorld;
          float d = length(l);
          col += wall * uFlash[i] * max(dot(n, l) / d, 0.0) * pow(max(d, 1.0), -1.4) * 0.06;
        }
        gl_FragColor = vec4(throughAir(col, dist * 0.62, high), 1.0);
        ${TONE}
      }
    `,
  })
}

const SCHEMES = ['霓虹', '金红', '彩虹'] as const
/** 每种灯光在球周围晕开的颜色 */
const HALOS = [new THREE.Color(0.95, 0.2, 0.62), new THREE.Color(1, 0.42, 0.12), new THREE.Color(0.5, 0.55, 1)]

export function buildTvTower({ low, dot, steady, beacons, uniforms }: Shared, facade: FacadeUniforms) {
  const group = new THREE.Group()
  const at = polar(ANGLE, SHORE + 34, QUAY)
  const place = new THREE.Matrix4().makeRotationY(ANGLE + Math.PI).setPosition(at)
  const from = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(place)
  const toward = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(place)

  const own: TvUniforms = {
    uTime: uniforms.uTime,
    uCity: facade.uCity,
    uFlashAt: facade.uFlashAt,
    uFlash: facade.uFlash,
    uBeat: { value: 0 },
    uGlow: { value: 1 },
    uFlare: { value: 0 },
    uMode: { value: 0 },
    uFrom: { value: 0 },
    uSwitch: { value: TOP + 40 },
    uHush: { value: 0 },
    uClimb: { value: 0 },
    uAt: { value: new THREE.Vector2(at.x, at.z) },
    uKey: { value: toward(-0.62, 0.34, 0.7) },
    uRim: { value: toward(0.86, 0.3, -0.4) },
  }
  group.add(new THREE.Mesh(assemble(low, seeded(468)).build(place), tvMaterial(own)))

  // 球周围晕开的一团光
  const halos = [
    { y: LOWER.y, size: 40 },
    { y: UPPER.y, size: 34 },
    { y: CAPSULE.y, size: 15 },
  ].map(({ y, size }) => {
    const halo = glowSprite(dot, 0xffffff, 0, size)
    halo.position.copy(from(0, y, 0))
    halo.raycast = () => {}
    group.add(halo)
    return halo
  })
  const aura = HALOS[0].clone()

  // 广场边上的一圈地灯，天线上的航标灯
  for (let k = 0; k < 20; k++) steady.push({ p: from(Math.sin((k / 20) * TAU) * 16.4, 0.9, Math.cos((k / 20) * TAU) * 16.4), color: 0xffd9a0, size: 1.5 })
  beacons.push({ p: from(0, TOP + 0.3, 0), color: 0xff3a3a, size: 3.6 })
  for (const [y, r] of [
    [84.6, 1.6],
    [96.9, 0.9],
  ]) {
    for (const side of [-1, 1]) beacons.push({ p: from(side * r, y, 0), color: 0xff3a3a, size: 1.8 })
  }

  // 点击时算不算点中：塔太细，套一根粗一些的柱子
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(5, 9, 90, 10, 1).translate(0, 45, 0), new THREE.MeshBasicMaterial())
  hit.applyMatrix4(place)
  hit.visible = false
  group.add(hit)

  return {
    group,
    hit,
    /** 换一种灯光，新的颜色从塔脚一路铺到塔尖 */
    next(): string {
      own.uFrom.value = own.uMode.value
      own.uMode.value = (own.uMode.value + 1) % SCHEMES.length
      own.uSwitch.value = 0
      return SCHEMES[own.uMode.value]
    },
    /** 零点到了：全塔一闪 */
    flare() {
      own.uFlare.value = 1
    },
    /** countdown 是离零点还有几秒，只在最后十秒里有 */
    update(dt: number, hush: number, lively: number, countdown: number | null) {
      own.uBeat.value += dt * (1 + 1.8 * lively)
      own.uSwitch.value = Math.min(TOP + 40, own.uSwitch.value + dt * 85)
      own.uHush.value = hush
      // 十秒从塔脚爬到塔尖，零点正好到顶
      if (countdown !== null) own.uClimb.value = (1 - countdown / 10) * TOP
      else own.uClimb.value = TOP * 1.2
      own.uGlow.value = 1 + 0.45 * lively
      own.uFlare.value *= Math.exp(-dt * 1.7)
      aura.lerp(HALOS[own.uMode.value], Math.min(1, dt * 1.6))
      for (const halo of halos) halo.material.color.copy(aura).multiplyScalar(0.13 * (own.uGlow.value + own.uFlare.value * 2) * (1 - 0.8 * hush))
    },
  }
}
