import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, TONE, glowPoints, glowSprite, polar, type GlowSpot } from '../../common'
import { FAR, GROUND, RIVER, SHORE, WHEEL_AT, apart } from './layout'

// 环湖的城市：三圈高低错落的楼、几座地标、摩天轮，和河口的悬索桥

const COLS = 16
const ROWS = 32
/** 一扇窗在世界里的宽和高 */
const CELL_W = 2
const CELL_H = 2.6
/** 岸上的地面比水面高多少 */
const QUAY = GROUND + 0.2

/** 楼的窗。0：住宅和酒店，零星的暖色窗；1：写字楼，整层整层地亮着；2：玻璃幕墙，竖条的冷光 */
function facadeTexture(style: number, rng: () => number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = COLS * 16
  canvas.height = ROWS * 16
  const g = canvas.getContext('2d')!
  g.fillStyle = style === 2 ? '#060a14' : '#000'
  g.fillRect(0, 0, canvas.width, canvas.height)
  for (let y = 0; y < ROWS; y++) {
    const floor = style === 1 && rng() < 0.34
    for (let x = 0; x < COLS; x++) {
      if (style === 0) {
        if (rng() > 0.3) continue
        const tone = rng()
        g.fillStyle = tone < 0.62 ? '#ffc874' : tone < 0.85 ? '#ffe9c2' : '#bcd8ff'
        g.globalAlpha = 0.35 + rng() * 0.65
        g.fillRect(x * 16 + 3, y * 16 + 3, 10, 9)
      } else if (style === 1) {
        if (floor ? rng() < 0.08 : rng() > 0.07) continue
        g.fillStyle = rng() < 0.8 ? '#e4ecff' : '#ffe2b0'
        g.globalAlpha = floor ? 0.5 + rng() * 0.45 : 0.3 + rng() * 0.4
        g.fillRect(x * 16 + 1, y * 16 + 4, 14, 8)
      } else {
        if (rng() > 0.24) continue
        g.fillStyle = ['#9fd8ff', '#7ff0e0', '#ffe6b0'][Math.floor(rng() * 3)]
        g.globalAlpha = 0.35 + rng() * 0.55
        g.fillRect(x * 16 + 5, y * 16 + 1, 6, 14)
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

/** 把许多栋楼的墙攒成一个网格。每面墙的贴图坐标按墙的尺寸算，窗的大小才一致 */
class Blocks {
  private position: number[] = []
  private normal: number[] = []
  private uv: number[] = []
  private index: number[] = []
  private roofs: number[] = []
  private rng: () => number

  constructor(rng: () => number) {
    this.rng = rng
  }

  /** 一栋楼：中心在 at，宽 w（沿湖岸）、进深 d，从 y0 到 y1，正面朝着湖心 */
  add(at: THREE.Vector3, angle: number, w: number, d: number, y0: number, y1: number) {
    const sin = Math.sin(angle)
    const cos = Math.cos(angle)
    const walls: [nx: number, nz: number, out: number, length: number][] = [
      [-sin, -cos, d / 2, w],
      [sin, cos, d / 2, w],
      [cos, -sin, w / 2, d],
      [-cos, sin, w / 2, d],
    ]
    for (const [nx, nz, out, length] of walls) {
      // 从墙外看过去，墙从左到右的方向
      const rx = nz
      const rz = -nx
      const cx = at.x + nx * out
      const cz = at.z + nz * out
      const u0 = Math.floor(this.rng() * COLS) / COLS
      const v0 = Math.floor(this.rng() * ROWS) / ROWS
      const u1 = u0 + Math.max(1, Math.round(length / CELL_W)) / COLS
      const v1 = v0 + Math.max(1, Math.round((y1 - y0) / CELL_H)) / ROWS
      const base = this.position.length / 3
      const half = length / 2
      this.position.push(cx - rx * half, y0, cz - rz * half, cx + rx * half, y0, cz + rz * half, cx - rx * half, y1, cz - rz * half, cx + rx * half, y1, cz + rz * half)
      this.uv.push(u0, v0, u1, v0, u0, v1, u1, v1)
      for (let i = 0; i < 4; i++) this.normal.push(nx, 0, nz)
      this.index.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
    }
    // 屋顶
    for (const [u, v] of [
      [-1, -1],
      [-1, 1],
      [1, 1],
      [1, -1],
    ]) {
      this.roofs.push(at.x + (cos * u * w) / 2 + (sin * v * d) / 2, y1, at.z - (sin * u * w) / 2 + (cos * v * d) / 2)
    }
  }

  walls(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    geometry.setIndex(this.index)
    return geometry
  }

  tops(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.roofs, 3))
    const index: number[] = []
    for (let i = 0; i < this.roofs.length / 3; i += 4) index.push(i, i + 1, i + 2, i, i + 2, i + 3)
    geometry.setIndex(index)
    geometry.computeVertexNormals()
    return geometry
  }
}

/** 临湖大楼上的大屏幕：平时是年份和“新年快乐”，读秒时显示数字 */
function makeScreen(year: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const g = canvas.getContext('2d')!
  const font = (size: number) => `900 ${size}px 'Arial Black', 'PingFang SC', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif`
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  let showing: string | null | undefined
  /** digit 给了就显示这个数字，不给就是平时的画面 */
  const show = (digit: string | null) => {
    if (digit === showing) return
    showing = digit
    const sky = g.createLinearGradient(0, 0, 512, 256)
    sky.addColorStop(0, digit ? '#1a0a3a' : '#ff2f8e')
    sky.addColorStop(0.5, digit ? '#3a1466' : '#7a3cff')
    sky.addColorStop(1, digit ? '#0a1a4a' : '#1f7bff')
    g.fillStyle = sky
    g.fillRect(0, 0, 512, 256)
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    if (digit) {
      g.font = font(230)
      g.fillText(digit, 256, 138)
    } else {
      g.font = font(128)
      g.fillText(year, 256, 100)
      g.font = font(44)
      g.fillText('新年快乐', 256, 200)
    }
    texture.needsUpdate = true
  }
  show(null)
  return { texture, show }
}

interface Shared {
  low: boolean
  /** 大屏幕上写的年份 */
  year: string
  rng: () => number
  dot: THREE.Texture
  /** 常亮的灯、各自明灭的灯、楼顶的红色航标灯：往里放，最后由场景一起画 */
  steady: GlowSpot[]
  twinkle: GlowSpot[]
  beacons: GlowSpot[]
  uniforms: { uTime: { value: number }; uScale: { value: number } }
}

/** 摩天轮：轮圈和辐条上的灯会变换花样，点一下换一种 */
function buildWheel({ low, dot, uniforms }: Shared) {
  const R = 24
  const group = new THREE.Group()
  group.position.copy(polar(WHEEL_AT, SHORE + 10, QUAY + R + 4))
  group.rotation.y = WHEEL_AT
  const steel = new THREE.MeshLambertMaterial({ color: 0x39425e })

  const frame: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(1.6, 1.6, 4.4, 16).rotateX(Math.PI / 2)]
  for (const z of [-1.3, 1.3]) frame.push(new THREE.TorusGeometry(R, 0.28, 6, 72).translate(0, 0, z))
  // 人字形的支架
  for (const z of [-2.4, 2.4]) {
    for (const side of [-1, 1]) {
      frame.push(new THREE.BoxGeometry(0.9, R + 6, 0.9).rotateZ(side * 0.3).translate(side * (R + 4) * 0.5 * Math.tan(0.3), -(R + 4) / 2, z))
    }
  }
  group.add(new THREE.Mesh(mergeGeometries(frame), steel))

  const spokeCount = 18
  const spokes: THREE.Vector3[] = []
  const polarAt: number[] = []
  const position: number[] = []
  const kind: number[] = []
  const size: number[] = []
  for (let k = 0; k < spokeCount; k++) {
    const a = (k / spokeCount) * TAU
    spokes.push(new THREE.Vector3(), new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0))
    for (let i = 1; i <= (low ? 7 : 12); i++) {
      polarAt.push((i / (low ? 7.5 : 12.5)) * R, a)
      position.push(0, 0, 0)
      kind.push(1)
      size.push(1.2)
    }
  }
  const rimLights = low ? 54 : 90
  for (const z of [-1.3, 1.3]) {
    for (let k = 0; k < rimLights; k++) {
      polarAt.push(R, (k / rimLights) * TAU)
      position.push(0, 0, z)
      kind.push(0)
      size.push(1.7)
    }
  }
  const wheel = new THREE.Group()
  wheel.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(spokes), new THREE.LineBasicMaterial({ color: 0x55628e })))
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('aPolar', new THREE.Float32BufferAttribute(polarAt, 2))
  geometry.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1))
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1))
  const mode = { value: 0 }
  const lights = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uMap: { value: dot }, uMode: mode },
      vertexShader: `
        attribute vec2 aPolar;
        attribute float aKind;
        attribute float aSize;
        uniform float uTime;
        uniform float uScale;
        uniform float uMode;
        varying vec3 vColor;
        vec3 hue(float h) {
          return clamp(abs(fract(h + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
        }
        void main() {
          vec3 p = vec3(cos(aPolar.y) * aPolar.x, sin(aPolar.y) * aPolar.x, position.z);
          vec3 col;
          if (uMode < 0.5) {
            // 彩虹沿着轮圈流动，辐条从轴心往外一波波亮起来
            col = hue(aPolar.y / 6.2832 + uTime * 0.04 + aKind * aPolar.x * 0.012);
            col *= mix(1.0, 0.3 + 0.7 * smoothstep(0.2, 0.8, sin(aPolar.x * 0.5 - uTime * 2.4) * 0.5 + 0.5), aKind);
          } else if (uMode < 1.5) {
            // 金色，一段段追着跑
            float chase = smoothstep(0.35, 0.65, sin(aPolar.y * 6.0 - uTime * 2.0 + aKind * aPolar.x * 0.3) * 0.5 + 0.5);
            col = mix(vec3(1.0, 0.72, 0.3), vec3(1.0, 0.95, 0.85), chase) * (0.3 + 0.7 * chase);
          } else {
            // 蓝和粉，从轴心往外一圈圈荡开
            col = mix(vec3(0.25, 0.55, 1.0), vec3(1.0, 0.3, 0.7), sin(aPolar.x * 0.42 - uTime * 2.2) * 0.5 + 0.5);
          }
          vColor = col * 1.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 2.0, 64.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        void main() {
          gl_FragColor = vec4(vColor * texture2D(uMap, gl_PointCoord).a, 1.0);
          ${TONE}
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  lights.frustumCulled = false
  lights.renderOrder = 3
  wheel.add(lights)
  group.add(wheel)

  // 轿厢：挂在轮圈上，始终是正的
  const cabins = new THREE.InstancedMesh(new THREE.BoxGeometry(2.3, 2.5, 1.9), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.33, 0.17) }), spokeCount)
  cabins.frustumCulled = false
  group.add(cabins)
  const hub = glowSprite(dot, 0xffffff, 0.8, 7)
  group.add(hub)

  const hit = new THREE.Mesh(new THREE.CircleGeometry(R + 2, 20), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  hit.visible = false
  group.add(hit)

  const matrix = new THREE.Matrix4()
  let spin = 0
  let boost = 0
  return {
    group,
    hit,
    /** 换一种灯光花样，轮子转快一阵 */
    next(): string {
      mode.value = (mode.value + 1) % 3
      boost = 1
      return ['彩虹', '流金', '蓝粉'][mode.value]
    },
    update(dt: number) {
      boost *= Math.exp(-dt * 0.7)
      spin += dt * (0.05 + boost * 0.5)
      wheel.rotation.z = spin
      for (let k = 0; k < spokeCount; k++) {
        const a = (k / spokeCount) * TAU + spin
        cabins.setMatrixAt(k, matrix.makeTranslation(Math.cos(a) * R, Math.sin(a) * R - 1.7, 0))
      }
      cabins.instanceMatrix.needsUpdate = true
    },
  }
}

/** 河口的悬索桥：两座桥塔，主缆上一串灯，桥面上车来车往 */
function buildBridge({ dot, steady, beacons, uniforms }: Shared) {
  const group = new THREE.Group()
  const R = 206
  group.position.copy(polar(RIVER.at, R * Math.cos(RIVER.half)))
  group.rotation.y = RIVER.at
  group.updateMatrix()
  const DECK = 10
  const TOWER = 46
  const SPAN = 25
  const END = 50
  // 主缆在 x 处有多高：两塔之间是一条垂下来的抛物线，塔外是拉到桥头的直线
  const cable = (x: number) =>
    Math.abs(x) <= SPAN ? DECK + 4 + (TOWER - DECK - 4) * (x / SPAN) ** 2 : THREE.MathUtils.mapLinear(Math.abs(x), SPAN, END, TOWER, DECK + 0.6)

  const parts: THREE.BufferGeometry[] = [new THREE.BoxGeometry(END * 2 + 6, 0.9, 5.6).translate(0, DECK, 0)]
  for (const x of [-SPAN, SPAN]) {
    for (const z of [-3.2, 3.2]) parts.push(new THREE.BoxGeometry(1.4, TOWER + 2, 1.4).translate(x, TOWER / 2 - 1, z))
    for (const y of [DECK + 5, 30, TOWER - 1]) parts.push(new THREE.BoxGeometry(1.1, 1.5, 7.6).translate(x, y, 0))
    beacons.push({ p: new THREE.Vector3(x, TOWER + 1.6, 0).applyMatrix4(group.matrix), color: 0xff3a3a, size: 3 })
    const wash = glowSprite(dot, 0xffc27a, 0.22, 26)
    wash.position.set(x, DECK + 12, 0)
    group.add(wash)
  }
  group.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ color: 0x8a90a2, emissive: 0x1c2030 })))

  const lines: THREE.Vector3[] = []
  for (const z of [-3.2, 3.2]) {
    for (let x = -END; x < END; x += 1.25) {
      lines.push(new THREE.Vector3(x, cable(x), z), new THREE.Vector3(x + 1.25, cable(x + 1.25), z))
      if (Math.round(x / 1.25) % 2 === 0) {
        lines.push(new THREE.Vector3(x, cable(x), z), new THREE.Vector3(x, DECK + 0.4, z))
        steady.push({ p: new THREE.Vector3(x, cable(x), z).applyMatrix4(group.matrix), color: 0xfff1d8, size: 1.7 })
      }
      if (Math.round(x / 1.25) % 4 === 0) steady.push({ p: new THREE.Vector3(x, DECK + 2.4, z * 0.9).applyMatrix4(group.matrix), color: 0xffc27a, size: 2.1 })
    }
  }
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: 0x6a7392 })))

  // 桥上的车：朝这边开的亮着白色的前灯，往那边去的是红色的尾灯
  const cars = Array.from({ length: 22 }, (_, i) => ({ x: (i / 22) * END * 2 - END, speed: 7 + ((i * 7) % 5), lane: i % 2 ? 1 : -1 }))
  const traffic = glowPoints(
    cars.map((car) => ({ p: new THREE.Vector3(), color: car.lane > 0 ? 0xfff6e6 : 0xff3626, size: 1.6 })),
    dot,
    uniforms,
  )
  group.add(traffic)
  const at = traffic.geometry.attributes.position
  return {
    group,
    /** 桥面的两端：零点时火瀑布从这条线上淌下来 */
    span: [new THREE.Vector3(-END, DECK - 0.6, 0).applyMatrix4(group.matrix), new THREE.Vector3(END, DECK - 0.6, 0).applyMatrix4(group.matrix)] as const,
    update(dt: number) {
      cars.forEach((car, i) => {
        car.x += car.speed * car.lane * dt
        if (Math.abs(car.x) > END) car.x = -END * car.lane
        at.setXYZ(i, car.x, DECK + 1, car.lane * 1.4)
      })
      at.needsUpdate = true
    },
  }
}

export function buildCity(shared: Shared) {
  const { low, year, rng, dot, steady, twinkle, beacons } = shared
  const group = new THREE.Group()
  const stone = new THREE.MeshStandardMaterial({ color: 0x1a1d2a, roughness: 0.9 })
  const display = makeScreen(year)

  // ---------- 岸：河口那一段是断开的 ----------
  const gapEnd = RIVER.at + RIVER.half
  const landArc = TAU - RIVER.half * 2
  const land = new THREE.Mesh(new THREE.RingGeometry(SHORE, 420, 96, 1, gapEnd - Math.PI / 2, landArc).rotateX(-Math.PI / 2), stone)
  land.position.y = QUAY
  const quay = new THREE.Mesh(new THREE.CylinderGeometry(SHORE, SHORE, QUAY + 1, 96, 1, true, gapEnd, landArc), stone)
  quay.material = stone.clone()
  quay.material.side = THREE.BackSide
  quay.position.y = (QUAY - 1) / 2
  group.add(land, quay)
  for (const side of [-1, 1]) {
    const angle = RIVER.at + side * RIVER.half
    const bank = new THREE.Mesh(new THREE.PlaneGeometry(420 - SHORE, QUAY + 1), quay.material)
    bank.material = stone.clone()
    bank.material.side = THREE.DoubleSide
    bank.position.copy(polar(angle, (420 + SHORE) / 2, (QUAY - 1) / 2))
    bank.rotation.y = angle - Math.PI / 2
    group.add(bank)
    // 沿河的路灯
    for (let r = SHORE + 6; r < 400; r += 9) steady.push({ p: polar(angle + (side * 1.5) / r, r, QUAY + 3), color: 0xffc27a, size: 2 })
  }
  // 河往远处去，两岸还有灯火
  for (let i = 0; i < 46; i++) {
    const r = 290 + rng() * 120
    const spread = (rng() - 0.5) * 2 * (RIVER.half - 0.03)
    steady.push({ p: polar(RIVER.at + spread, r, 2 + rng() * 14), color: rng() < 0.7 ? 0xffc27a : 0xe4ecff, size: 2.4 })
  }

  // 沿湖的路灯
  for (let k = 0; k < 190; k++) {
    const angle = (k / 190) * TAU
    if (apart(angle, RIVER.at) > RIVER.half + 0.01) steady.push({ p: polar(angle, SHORE + 1.2, QUAY + 3.4), color: 0xffc27a, size: 2.1 })
  }
  // 湖边缠着灯串的行道树
  for (let k = 0; k < (low ? 30 : 64); k++) {
    const angle = ((k + rng() * 0.6) / (low ? 30 : 64)) * TAU
    if (apart(angle, RIVER.at) < RIVER.half + 0.03 || apart(angle, WHEEL_AT) < 0.06) continue
    const foot = polar(angle, SHORE + 5.5, QUAY + 4)
    const color = k % 4 === 0 ? 0xcfe4ff : 0xffd9a0
    for (let i = 0; i < (low ? 10 : 18); i++) {
      twinkle.push({ p: foot.clone().add(new THREE.Vector3(rng() - 0.5, rng() - 0.3, rng() - 0.5).multiplyScalar(5.5)), color, size: 0.9 })
    }
  }

  // ---------- 三圈楼 ----------
  const blocks = [new Blocks(rng), new Blocks(rng), new Blocks(rng)]
  const rings: [r: number, lowest: number, highest: number][] = [
    [SHORE + 16, 8, 22],
    [SHORE + 47, 15, 36],
    [SHORE + 83, 24, 52],
  ]
  /** 给地标留出来的位置：角度、半宽、哪一圈 */
  const reserved: [angle: number, half: number, ring: number][] = [
    [WHEEL_AT, 0.17, 0],
    [FAR + 1.32, 0.07, 0],
    [FAR + 1.32, 0.06, 1],
    [FAR + 2, 0.14, 0],
    [FAR + 2.7, 0.07, 1],
    [0.6, 0.06, 1],
    [FAR - 1.6, 0.1, 1],
    [FAR - 0.75, 0.075, 1],
  ]
  const crowns: { at: THREE.Vector3; angle: number; w: number; d: number; color: number }[] = []
  const signs: { at: THREE.Vector3; angle: number; w: number; color: number }[] = []
  const crownColors = [0xdfe9ff, 0xffc860, 0xff7ab8, 0x6fe0ff, 0xdfe9ff]
  const neon = [0xff3a8c, 0x3ad8ff, 0xff4030, 0xffb030, 0x40ff9a, 0xb070ff]
  rings.forEach(([r, lowest, highest], ring) => {
    for (let angle = 0; angle < TAU; ) {
      const w = 12 + rng() * 16
      const half = w / r / 2
      const mid = angle + half
      angle += (w + 1.5 + rng() * 5) / r
      if (apart(mid, RIVER.at) < RIVER.half + half + 0.015) continue
      if (reserved.some(([a, room, on]) => on === ring && apart(mid, a) < room + half)) continue
      const h = lowest + Math.pow(rng(), 2.2) * (highest - lowest)
      const d = 12 + rng() * 10
      const tall = h > lowest + (highest - lowest) * 0.5
      const style = tall ? (rng() < 0.5 ? 1 : 2) : rng() < 0.7 ? 0 : 1
      const at = polar(mid, r + rng() * 8)
      const roof = QUAY + h
      blocks[style].add(at, mid, w, d, 0, roof)
      if (tall && rng() < 0.6) beacons.push({ p: at.clone().setY(roof + 2.6), color: 0xff3a3a, size: 2.6 })
      // 有的楼顶上亮着一道灯带，有的立着霓虹招牌
      if (tall && rng() < 0.45) crowns.push({ at: at.clone().setY(roof - 0.9), angle: mid, w, d, color: crownColors[Math.floor(rng() * crownColors.length)] })
      else if (ring === 0 && rng() < 0.35) {
        signs.push({ at: at.clone().addScaledVector(polar(mid, 1), -d / 2 + 0.3).setY(roof + 1.5), angle: mid, w: w * (0.4 + rng() * 0.3), color: neon[Math.floor(rng() * neon.length)] })
      }
      // 楼和楼之间的街口透出来的灯光
      if (ring === 0) steady.push({ p: polar(angle - 2 / r, r - 4, QUAY + 3), color: 0xffb46a, size: 8 })
    }
  })

  // ---------- 地标 ----------
  const extras: THREE.BufferGeometry[] = []
  const glowing = (color: THREE.Color) => new THREE.MeshBasicMaterial({ color })
  const along = (angle: number, offset: number) => new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)).multiplyScalar(offset)

  // 层层收进去的尖顶大厦
  {
    const angle = FAR - 0.75
    const at = polar(angle, rings[1][0] + 4)
    const tiers: [w: number, y0: number, y1: number, style: number][] = [
      [20, 0, 46, 1],
      [15, 46, 62, 1],
      [11, 62, 72, 0],
      [7, 72, 78, 0],
    ]
    for (const [w, y0, y1, style] of tiers) {
      blocks[style].add(at, angle, w, w, y0 + (y0 ? QUAY : 0), y1 + QUAY)
      for (const [u, v] of [
        [-1, -1],
        [-1, 1],
        [1, 1],
        [1, -1],
      ]) {
        steady.push({ p: at.clone().add(along(angle, (u * w) / 2)).addScaledVector(polar(angle, 1), (v * w) / 2).setY(y1 + QUAY + 0.6), color: 0xffc860, size: 2.2 })
      }
    }
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.4, 15, 8), glowing(new THREE.Color(1.5, 1.1, 0.5)))
    spire.position.copy(at).setY(QUAY + 85.5)
    const halo = glowSprite(dot, 0xffc860, 0.3, 34)
    halo.position.copy(at).setY(QUAY + 80)
    group.add(spire, halo)
    beacons.push({ p: at.clone().setY(QUAY + 94), color: 0xff3a3a, size: 3 })
  }

  // 双子塔，中间一道连廊，棱上有灯带
  {
    const angle = FAR - 1.6
    const center = polar(angle, rings[1][0] + 4)
    for (const side of [-1, 1]) {
      const at = center.clone().add(along(angle, side * 10))
      blocks[2].add(at, angle, 13, 13, 0, QUAY + 64)
      const cap = new THREE.ConeGeometry(9.2, 9, 4).rotateY(Math.PI / 4 + angle).translate(at.x, QUAY + 68.5, at.z)
      extras.push(cap)
      for (const [u, v] of [
        [-1, -1],
        [-1, 1],
        [1, 1],
        [1, -1],
      ]) {
        const corner = at.clone().add(along(angle, u * 6.6)).addScaledVector(polar(angle, 1), v * 6.6)
        for (let y = 4; y < 64; y += 4) steady.push({ p: corner.clone().setY(QUAY + y), color: 0x4fe0ff, size: 1.4 })
      }
      beacons.push({ p: at.clone().setY(QUAY + 74.5), color: 0xff3a3a, size: 3 })
    }
    blocks[1].add(center, angle, 8, 4, QUAY + 36, QUAY + 39.5)
  }

  // 楼顶是金色金字塔的大厦
  {
    const angle = 0.6
    const at = polar(angle, rings[1][0] + 4)
    blocks[0].add(at, angle, 16, 16, 0, QUAY + 56)
    const crown = new THREE.Mesh(new THREE.ConeGeometry(11.4, 13, 4).rotateY(Math.PI / 4 + angle), glowing(new THREE.Color(1.25, 0.82, 0.3)))
    crown.position.copy(at).setY(QUAY + 62.5)
    const halo = glowSprite(dot, 0xffb040, 0.3, 40)
    halo.position.copy(at).setY(QUAY + 62)
    group.add(crown, halo)
  }

  // 圆柱形的玻璃塔，一圈圈灯往上盘
  const facades = [0, 1, 2].map((style) => facadeTexture(style, rng))
  {
    const angle = FAR + 2.7
    const at = polar(angle, rings[1][0] + 4)
    const glass = facades[2].clone()
    glass.repeat.set(Math.round((TAU * 8.5) / CELL_W) / COLS, Math.round(72 / CELL_H) / ROWS)
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 8.5, 72, 32, 1, true),
      new THREE.MeshLambertMaterial({ color: 0x0c1122, emissive: 0xffffff, emissiveMap: glass }),
    )
    tower.position.copy(at).setY(QUAY + 36)
    const lid = new THREE.Mesh(new THREE.SphereGeometry(8.5, 24, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.45, 1), new THREE.MeshLambertMaterial({ color: 0x141a30 }))
    lid.position.copy(at).setY(QUAY + 72)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(8.7, 0.45, 8, 40).rotateX(Math.PI / 2), glowing(new THREE.Color(2, 0.5, 1.5)))
    ring.position.copy(at).setY(QUAY + 72)
    group.add(tower, lid, ring)
    for (let i = 0; i < 96; i++) {
      const u = i / 96
      twinkle.push({ p: at.clone().add(polar(u * TAU * 4, 8.8, QUAY + 3 + u * 67)), color: u < 0.5 ? 0x4fe0ff : 0xff5ac8, size: 1.6 })
    }
    beacons.push({ p: at.clone().setY(QUAY + 78), color: 0xff3a3a, size: 3 })
  }

  // 电视塔：三条腿，两个球
  {
    const angle = FAR + 1.32
    const at = polar(angle, SHORE + 30)
    const parts: THREE.BufferGeometry[] = [
      new THREE.CylinderGeometry(1.1, 2.2, 84, 12).translate(0, 42, 0),
      new THREE.CylinderGeometry(0.12, 0.7, 24, 8).translate(0, 96, 0),
    ]
    for (let k = 0; k < 3; k++) {
      const foot = polar((k / 3) * TAU + angle, 11)
      parts.push(new THREE.CylinderGeometry(0.8, 1.1, 28.6, 8).rotateZ(Math.atan2(11, 26)).rotateY((k / 3) * TAU + angle - Math.PI / 2).translate(foot.x / 2, 13, foot.z / 2))
    }
    const mast = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ color: 0x4a5270, emissive: 0x14182a }))
    mast.position.copy(at).setY(QUAY)
    group.add(mast)
    const balls: [y: number, r: number][] = [
      [27, 7.5],
      [62, 5.5],
      [80, 2.4],
    ]
    for (const [y, r] of balls) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), new THREE.MeshStandardMaterial({ color: 0x4a3a6a, roughness: 0.35, metalness: 0.6, emissive: new THREE.Color(0.2, 0.03, 0.26) }))
      ball.position.copy(at).setY(QUAY + y)
      group.add(ball)
      // 球上三圈灯：赤道一圈，上下各一圈小的
      for (const [lift, shrink] of [
        [0, 1],
        [0.6, 0.8],
        [-0.6, 0.8],
      ]) {
        const count = Math.round(r * 3.2 * shrink)
        for (let k = 0; k < count; k++) twinkle.push({ p: at.clone().add(polar((k / count) * TAU, (r + 0.2) * shrink, QUAY + y + lift * r)), color: 0xff7ae0, size: 1.5 })
      }
    }
    beacons.push({ p: at.clone().setY(QUAY + 108.5), color: 0xff3a3a, size: 3.6 })
  }

  // 临湖的一栋楼，正面一整块大屏幕
  {
    const angle = FAR + 2
    const at = polar(angle, rings[0][0] + 6)
    blocks[1].add(at, angle, 40, 16, 0, QUAY + 34)
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(34, 17), new THREE.MeshBasicMaterial({ map: display.texture, color: new THREE.Color(1.05, 1.05, 1.05) }))
    screen.position.copy(at).addScaledVector(polar(angle, 1), -8.15).setY(QUAY + 21)
    screen.rotation.y = angle + Math.PI
    group.add(screen)
  }

  const windows = (style: number) => new THREE.MeshLambertMaterial({ color: 0x0d1122, emissive: 0xffffff, emissiveMap: facades[style] })
  blocks.forEach((block, style) => group.add(new THREE.Mesh(block.walls(), windows(style))))
  group.add(new THREE.Mesh(mergeGeometries(blocks.map((block) => block.tops())), new THREE.MeshLambertMaterial({ color: 0x0b0e18 })))
  if (extras.length) group.add(new THREE.Mesh(mergeGeometries(extras), glowing(new THREE.Color(0.35, 0.9, 1.1))))

  // 楼顶的灯带和霓虹招牌
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const size = new THREE.Vector3()
  const tint = new THREE.Color()
  const bands = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), crowns.length)
  crowns.forEach((crown, i) => {
    bands.setMatrixAt(i, matrix.compose(crown.at, turn.setFromAxisAngle(up, crown.angle), size.set(crown.w + 0.4, 0.45, crown.d + 0.4)))
    bands.setColorAt(i, tint.set(crown.color).multiplyScalar(1.5))
  })
  const boards = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(), signs.length)
  signs.forEach((sign, i) => {
    boards.setMatrixAt(i, matrix.compose(sign.at, turn.setFromAxisAngle(up, sign.angle + Math.PI), size.set(sign.w, 1.7, 1)))
    boards.setColorAt(i, tint.set(sign.color).multiplyScalar(1.3))
  })
  bands.frustumCulled = boards.frustumCulled = false
  group.add(bands, boards)

  const wheel = buildWheel(shared)
  const bridge = buildBridge(shared)
  group.add(wheel.group, bridge.group)

  return {
    group,
    wheel,
    /** 悬索桥桥面的两端 */
    bridgeSpan: bridge.span,
    /** 大屏幕上显示什么：一个数字，或者 null（平时的画面） */
    showOnScreen: display.show,
    update(dt: number) {
      wheel.update(dt)
      bridge.update(dt)
    },
  }
}
