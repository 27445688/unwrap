import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { seeded } from '../scene/util'

export const TAU = Math.PI * 2

/**
 * 不画进水面倒影里的东西放在这一层。倒影要把整个场景再画一遍，是最费的一项；
 * 星星、云、雪花、人群在晃动的水里本来就看不清，画了白费
 */
export const UNREFLECTED = 1

const TONE = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

/** 把 dotMatrix 排出来的字换算成拼图案烟花用的坐标：中心为原点，y 向上，字高为 2 */
export function textDots(text: string, weight: number, family: string, rows: number): [x: number, y: number][] {
  const { dots, cols } = dotMatrix(text, weight, family, rows)
  return dots.map(([col, row]) => [((col - (cols - 1) / 2) / rows) * 2, (((rows - 1) / 2 - row) / rows) * 2])
}

/** 以场景中心为原点的极坐标：angle 为 0 时在 +z 方向（镜头起始的一侧），往 +x 方向转 */
export function polar(angle: number, r: number, y = 0): THREE.Vector3 {
  return new THREE.Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r)
}

/**
 * 给一块几何体整体上一个颜色，好和别的拼成一个网格（材质要开 vertexColors）。
 * 颜色的分量可以大于 1：配不受光照的材质时就是一块发光的面
 */
export function tinted(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  // 拉伸出来的几何体没有索引，和别的拼不到一起，先补上
  const indexed = geometry.index ? geometry : mergeVertices(geometry)
  const tint = new THREE.Color(color)
  const count = indexed.attributes.position.count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) colors.set([tint.r, tint.g, tint.b], i * 3)
  indexed.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return indexed
}

/**
 * 给一块几何体上一层从下到上渐变的颜色：y0 处是 low，y1 处是 high（颜色是线性值，可以大于 1）。
 * 用来画被脚下的灯打亮的东西：灯光是画上去的，不用真的加一盏灯
 */
export function graded(
  geometry: THREE.BufferGeometry,
  low: readonly [number, number, number],
  high: readonly [number, number, number],
  y0: number,
  y1: number,
): THREE.BufferGeometry {
  const done = tinted(geometry, 0xffffff)
  const { position, color } = done.attributes
  for (let i = 0; i < position.count; i++) {
    const t = THREE.MathUtils.clamp((position.getY(i) - y0) / (y1 - y0), 0, 1)
    color.setXYZ(i, low[0] + (high[0] - low[0]) * t, low[1] + (high[1] - low[1]) * t, low[2] + (high[2] - low[2]) * t)
  }
  return done
}

/**
 * 给上好色的几何体按朝向压一压明暗：朝着 light 的一面照原样，背着它的一面暗到 dark 倍。
 * 不受光照的材质没有明暗，圆的方的看着都是一片平的颜色，全靠它显出体积
 */
export function shaded(geometry: THREE.BufferGeometry, light: THREE.Vector3, dark = 0.35): THREE.BufferGeometry {
  const { normal, color } = geometry.attributes
  const toward = light.clone().normalize()
  for (let i = 0; i < normal.count; i++) {
    const facing = (normal.getX(i) * toward.x + normal.getY(i) * toward.y + normal.getZ(i) * toward.z) * 0.5 + 0.5
    const k = dark + (1 - dark) * facing * facing
    color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k)
  }
  return geometry
}

/** 给一块几何体上色，朝上的面盖着雪 */
export function snowTopped(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, snow: THREE.ColorRepresentation = 0xc9d3e6): THREE.BufferGeometry {
  // 顶面和侧面的顶点不能共用，否则雪的颜色会顺着侧面渗下来
  const done = tinted(geometry, color)
  const white = new THREE.Color(snow)
  const { normal, color: tint } = done.attributes
  for (let i = 0; i < normal.count; i++) if (normal.getY(i) > 0.62) tint.setXYZ(i, white.r, white.g, white.b)
  return done
}

const UP = new THREE.Vector3(0, 1, 0)

/** 一根从 a 到 b 的棍子，a 端粗 r0、b 端粗 r1 */
export function stick(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1 = r0, sides = 6): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), sides)
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()))
  return geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
}

/**
 * 按时间表依次触发的一串动作，终场的编排用它：每一项是“开始后第几秒”和“做什么”。
 * start() 之后每帧调 update(dt)，到点的动作各执行一次
 */
export class Cues {
  /** 开始后过了多久；没在放的时候是 -1 */
  time = -1
  private list: [at: number, run: () => void][]
  private next = 0

  constructor(list: [at: number, run: () => void][]) {
    this.list = [...list].sort((a, b) => a[0] - b[0])
  }

  get running(): boolean {
    return this.time >= 0
  }

  start() {
    this.time = 0
    this.next = 0
  }

  update(dt: number) {
    if (this.time < 0) return
    this.time += dt
    while (this.next < this.list.length && this.list[this.next][0] <= this.time) this.list[this.next++][1]()
    if (this.next >= this.list.length) this.time = -1
  }
}

/** 几种简单图案的点阵，给拼图案的烟花用。坐标以图案中心为原点，大致在 -1 到 1 之间，y 向上 */
export function shapeDots(shape: 'star' | 'tree' | 'heart'): [x: number, y: number][] {
  const dots: [number, number][] = []
  const line = (ax: number, ay: number, bx: number, by: number, n: number) => {
    for (let i = 0; i < n; i++) dots.push([ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n])
  }
  if (shape === 'star') {
    // 五角星的轮廓
    for (let k = 0; k < 10; k++) {
      const a = Math.PI / 2 + (k * Math.PI) / 5
      const b = a + Math.PI / 5
      const ra = k % 2 ? 0.4 : 1
      const rb = k % 2 ? 1 : 0.4
      line(Math.cos(a) * ra, Math.sin(a) * ra, Math.cos(b) * rb, Math.sin(b) * rb, 7)
    }
  } else if (shape === 'tree') {
    // 三层树冠、一截树干、顶上一颗星
    const tiers: [top: number, bottom: number, half: number][] = [
      [0.9, 0.35, 0.42],
      [0.5, -0.1, 0.62],
      [0.05, -0.6, 0.85],
    ]
    for (const [top, bottom, half] of tiers) {
      line(0, top, -half, bottom, 7)
      line(0, top, half, bottom, 7)
      line(-half, bottom, half, bottom, 9)
    }
    line(-0.12, -0.6, -0.12, -0.95, 3)
    line(0.12, -0.6, 0.12, -0.95, 3)
    dots.push([0, 1.05], [0, 0.97])
  } else {
    for (let i = 0; i < 64; i++) {
      const t = (i / 64) * TAU
      dots.push([(16 * Math.sin(t) ** 3) / 17, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17 + 0.1])
    }
  }
  return dots
}

/** 把一行字变成点阵：每个亮点的列、行（行从上往下数），和总列数。用来排灯泡招牌 */
export function dotMatrix(
  text: string,
  weight: number,
  family: string,
  rows: number,
): { dots: [col: number, row: number][]; cols: number } {
  const cell = 8
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d')!
  g.font = `${weight} 100px ${family}`
  const m = g.measureText(text)
  // 把字缩放到正好 rows 行高
  const scale = (rows * cell) / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)
  const cols = Math.ceil(((m.actualBoundingBoxLeft + m.actualBoundingBoxRight) * scale) / cell)
  canvas.width = cols * cell
  canvas.height = rows * cell
  g.font = `${weight} ${100 * scale}px ${family}`
  g.fillStyle = '#fff'
  g.fillText(text, m.actualBoundingBoxLeft * scale, m.actualBoundingBoxAscent * scale)
  const data = g.getImageData(0, 0, canvas.width, canvas.height).data
  const dots: [number, number][] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      // 取格子正中 4×4 像素的平均覆盖率
      let sum = 0
      for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) sum += data[((row * cell + y) * canvas.width + col * cell + x) * 4 + 3]
      if (sum > 16 * 120) dots.push([col, row])
    }
  }
  return { dots, cols }
}

/** 释放一个场景占用的显存：几何体、材质、贴图 */
export function disposeScene(scene: THREE.Scene) {
  const textures = new Set<THREE.Texture>()
  const collect = (value: unknown) => {
    if (value instanceof THREE.Texture) textures.add(value)
  }
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh
    mesh.geometry?.dispose()
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
    // 实例化的网格、水面这样的物体自己还占着缓冲和画布，要单独释放
    ;(object as { dispose?: () => void }).dispose?.()
    for (const material of materials) {
      Object.values(material).forEach(collect)
      const uniforms = (material as THREE.ShaderMaterial).uniforms
      if (uniforms) Object.values(uniforms).forEach((u) => collect(u.value))
      material.dispose()
    }
  })
  textures.forEach((t) => t.dispose())
}

/** 天穹：一个从天顶到地平线渐变的大球。stops 的位置 0 是天顶，0.5 是地平线，1 是脚下 */
export function gradientDome(stops: [number, string][]): THREE.Mesh {
  // 用浮点数存渐变：夜空的颜色极暗，每种颜色只有 256 级的贴图存不下，会显出一条条色带
  const rows = 512
  const data = new Uint16Array(rows * 4)
  const from = new THREE.Color()
  const to = new THREE.Color()
  for (let i = 0; i < rows; i++) {
    const at = 1 - i / (rows - 1)
    const next = Math.max(1, stops.findIndex(([stop]) => stop >= at))
    const [a, colorA] = stops[next - 1]
    const [b, colorB] = stops[next]
    // 在屏幕的颜色空间里过渡，再换算成场景里用的线性值
    from.set(colorA).convertLinearToSRGB().lerp(to.set(colorB).convertLinearToSRGB(), THREE.MathUtils.clamp((at - a) / Math.max(1e-6, b - a), 0, 1))
    from.convertSRGBToLinear()
    data.set([from.r, from.g, from.b, 1].map((value) => THREE.DataUtils.toHalfFloat(value)), i * 4)
  }
  const map = new THREE.DataTexture(data, 1, rows, THREE.RGBAFormat, THREE.HalfFloatType)
  map.minFilter = map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(420, 32, 32),
    new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false, depthWrite: false }),
  )
  dome.renderOrder = -10
  return dome
}

/**
 * 被地面的灯光映亮的云：贴在天穹内侧的一圈，地平线附近最浓，往天顶渐渐散开。
 * 返回的网格可以绕竖轴慢慢转，云就在飘。
 */
export function cloudLayer(seed: number, tint: THREE.ColorRepresentation, opacity: number, low: boolean): THREE.Mesh {
  const W = low ? 768 : 1536
  const H = low ? 192 : 384
  const rng = seeded(seed)
  // 几层粗细不同的随机格点叠起来就是云的形状，横向首尾相接。
  // 每一列、每一行落在哪个格子里先算好，逐个像素就只剩乘法和加法
  const density = new Float32Array(W * H)
  let weight = 0.5
  let total = 0
  for (let octave = 0; octave < (low ? 6 : 7); octave++) {
    const cols = 12 << octave
    const rows = (3 << octave) + 1
    const values = Float32Array.from({ length: cols * rows }, () => rng())
    const left = new Int32Array(W)
    const slide = new Float32Array(W)
    for (let x = 0; x < W; x++) {
      const at = (x / W) * cols
      left[x] = Math.floor(at)
      slide[x] = THREE.MathUtils.smoothstep(at - left[x], 0, 1)
    }
    for (let y = 0; y < H; y++) {
      const at = (y / (H - 1)) * (rows - 1)
      const row = Math.min(rows - 2, Math.floor(at))
      const fy = THREE.MathUtils.smoothstep(at - row, 0, 1)
      const upper = row * cols
      for (let x = 0; x < W; x++) {
        const a = left[x]
        const b = (a + 1) % cols
        const top = values[upper + a] + (values[upper + b] - values[upper + a]) * slide[x]
        const bottom = values[upper + cols + a] + (values[upper + cols + b] - values[upper + cols + a]) * slide[x]
        density[y * W + x] += (top + (bottom - top) * fy) * weight
      }
    }
    total += weight
    weight *= 0.54
  }
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')!
  const image = g.createImageData(W, H)
  const step = low ? 4 : 8
  for (let y = 0; y < H; y++) {
    // 贴图的最下面一行是地平线
    const v = 1 - y / (H - 1)
    const band = Math.min(1, v / 0.1) * (1 - THREE.MathUtils.smoothstep(v, 0.45, 1))
    const under = Math.min(H - 1, y + step) * W
    for (let x = 0; x < W; x++) {
      const n = density[y * W + x] / total
      const thick = THREE.MathUtils.smoothstep(n, 0.47, 0.72)
      // 光从下面的城里照上来：云底朝下的一面亮，背后的暗，云才有厚薄
      const lit = THREE.MathUtils.clamp(0.5 + (n - density[under + x] / total) * 4.5, 0, 1)
      const light = 255 * Math.min(1, (0.3 + 0.7 * lit) * (1.12 - v * 0.6))
      const i = (y * W + x) * 4
      image.data[i] = image.data[i + 1] = image.data[i + 2] = light
      image.data[i + 3] = 255 * thick * (0.72 + 0.28 * lit) * band
    }
  }
  g.putImageData(image, 0, 0)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  // 从仰角 2 度到 52 度的一圈
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(408, 48, 10, 0, TAU, THREE.MathUtils.degToRad(38), THREE.MathUtils.degToRad(50)),
    new THREE.MeshBasicMaterial({ map, color: tint, transparent: true, opacity, side: THREE.BackSide, fog: false, depthWrite: false }),
  )
  mesh.renderOrder = -7
  mesh.layers.set(UNREFLECTED)
  return mesh
}

/** 星空：只在地平线以上，各自闪烁 */
export function starField(count: number, seed: number, tints: readonly string[]): THREE.Points {
  const rng = seeded(seed)
  const position = new Float32Array(count * 3)
  const color = new Float32Array(count * 3)
  const star = new Float32Array(count * 3)
  const tint = new THREE.Color()
  for (let i = 0; i < count; i++) {
    const azimuth = rng() * TAU
    const elevation = Math.asin(0.03 + rng() * 0.97)
    position[i * 3] = Math.cos(azimuth) * Math.cos(elevation) * 400
    position[i * 3 + 1] = Math.sin(elevation) * 400
    position[i * 3 + 2] = Math.sin(azimuth) * Math.cos(elevation) * 400
    // 大多数星星又小又暗，少数几颗亮
    const magnitude = Math.pow(rng(), 3.2)
    tint.set(tints[Math.floor(rng() * tints.length)]).multiplyScalar(0.35 + magnitude * 1.9)
    color[i * 3] = tint.r
    color[i * 3 + 1] = tint.g
    color[i * 3 + 2] = tint.b
    star[i * 3] = 1.3 + magnitude * 2.6
    star[i * 3 + 1] = rng() * TAU
    star[i * 3 + 2] = 0.5 + rng() * 2.2
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('aColor', new THREE.BufferAttribute(color, 3))
  geometry.setAttribute('aStar', new THREE.BufferAttribute(star, 3))
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
    vertexShader: `
      attribute vec3 aColor;
      attribute vec3 aStar;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      void main() {
        vColor = aColor * (0.6 + 0.4 * sin(uTime * aStar.z + aStar.y));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aStar.x * uPixelRatio;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vColor * (1.0 - smoothstep(0.0, 1.0, d)), 1.0);
        ${TONE}
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = -8
  points.layers.set(UNREFLECTED)
  return points
}

/** 一团加色混合的柔光 */
export function glowSprite(map: THREE.Texture, color: THREE.ColorRepresentation, intensity: number, size: number): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map,
      color: new THREE.Color(color).multiplyScalar(intensity),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  )
  sprite.scale.setScalar(size)
  return sprite
}

export interface GlowSpot {
  p: THREE.Vector3
  color: THREE.ColorRepresentation
  /** 光晕的直径（世界单位） */
  size: number
}

/**
 * 一批固定位置的光点：路灯、檐下的灯笼、楼顶的航标灯。blink 为 1 时各自明灭。
 * 整体的亮度可以用材质的 uGain 调（见 gainOf）
 */
export function glowPoints(
  spots: GlowSpot[],
  map: THREE.Texture,
  uniforms: { uTime: { value: number }; uScale: { value: number } },
  blink = 0,
): THREE.Points {
  const position = new Float32Array(spots.length * 3)
  const color = new Float32Array(spots.length * 3)
  const extra = new Float32Array(spots.length * 3)
  const tint = new THREE.Color()
  spots.forEach((spot, i) => {
    position.set([spot.p.x, spot.p.y, spot.p.z], i * 3)
    tint.set(spot.color)
    color.set([tint.r, tint.g, tint.b], i * 3)
    extra.set([spot.size, Math.random() * TAU, 0.8 + Math.random() * 1.6], i * 3)
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('aColor', new THREE.BufferAttribute(color, 3))
  geometry.setAttribute('aExtra', new THREE.BufferAttribute(extra, 3))
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uMap: { value: map }, uBlink: { value: blink }, uGain: { value: 1 } },
      vertexShader: `
        attribute vec3 aColor;
        attribute vec3 aExtra;
        uniform float uTime;
        uniform float uScale;
        uniform float uBlink;
        uniform float uGain;
        varying vec3 vColor;
        void main() {
          vColor = aColor * uGain * (1.0 - uBlink * (0.5 + 0.5 * sin(uTime * aExtra.z + aExtra.y)));
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aExtra.x * uScale / max(0.1, -mv.z), 2.0, 96.0);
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
  points.frustumCulled = false
  points.renderOrder = 3
  return points
}

/** glowPoints 画出来的一批光点的整体亮度：读写它的 value */
export function gainOf(points: THREE.Points): { value: number } {
  return (points.material as THREE.ShaderMaterial).uniforms.uGain
}

/** 飘雪：位置全在显卡里算，围着镜头循环，不占 CPU */
export class SnowField {
  readonly points: THREE.Points
  private uniforms: {
    uTime: { value: number }
    uBox: { value: THREE.Vector3 }
    uCenter: { value: THREE.Vector3 }
    uDrift: { value: THREE.Vector3 }
    uScale: { value: number }
  }

  constructor(count: number, box: THREE.Vector3, map: THREE.Texture) {
    const seed = new Float32Array(count * 3)
    const size = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      seed[i * 3] = Math.random()
      seed[i * 3 + 1] = Math.random()
      seed[i * 3 + 2] = Math.random()
      size[i] = 0.035 + Math.pow(Math.random(), 3) * 0.07
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(seed, 3))
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    this.uniforms = {
      uTime: { value: 0 },
      uBox: { value: box },
      uCenter: { value: new THREE.Vector3() },
      uDrift: { value: new THREE.Vector3() },
      uScale: { value: 1 },
    }
    const material = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uMap: { value: map } },
      vertexShader: `
        attribute float aSize;
        uniform float uTime;
        uniform vec3 uBox;
        uniform vec3 uCenter;
        uniform vec3 uDrift;
        uniform float uScale;
        varying float vAlpha;
        void main() {
          vec3 seed = position;
          vec3 p = seed * uBox;
          float k = 0.5 + seed.y;
          p.y -= uDrift.y * (0.6 + seed.x * 0.8);
          p.x += uDrift.x * k + sin(uTime * (0.5 + seed.z) + seed.x * 40.0) * 0.3;
          p.z += uDrift.z * k + cos(uTime * (0.4 + seed.y) + seed.z * 40.0) * 0.3;
          p = uCenter + mod(p - uCenter + 0.5 * uBox, uBox) - 0.5 * uBox;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float size = aSize * uScale / max(0.1, -mv.z);
          // 贴着镜头的雪花是虚的：越大越淡，不然像一个个灰球；太远的小于一个像素，也淡掉
          vAlpha = smoothstep(0.4, 2.5, -mv.z) * min(1.0, size / 1.6) * 0.9 * min(1.0, 11.0 / size);
          gl_PointSize = min(size, 48.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(vec3(0.9, 0.95, 1.0), texture2D(uMap, gl_PointCoord).a * vAlpha);
          ${TONE}
        }
      `,
      transparent: true,
      depthWrite: false,
    })
    this.points = new THREE.Points(geometry, material)
    this.points.frustumCulled = false
    this.points.renderOrder = 5
    this.points.layers.set(UNREFLECTED)
  }

  update(dt: number, t: number, windX: number, windZ: number, fall: number, center: THREE.Vector3, scale: number) {
    const u = this.uniforms
    u.uTime.value = t
    u.uDrift.value.x += windX * dt
    u.uDrift.value.z += windZ * dt
    u.uDrift.value.y += fall * dt
    u.uCenter.value.copy(center)
    u.uScale.value = scale
  }
}

/** 一小池由 CPU 推进的粒子：抖落的雪、迸出的火花 */
export class Sparks {
  readonly points: THREE.Points
  private capacity: number
  private count = 0
  private position: Float32Array
  private color: Float32Array
  private size: Float32Array
  private velocity: Float32Array
  /** 每个粒子：已存活时间、寿命、重力、阻力 */
  private state: Float32Array
  private alpha: Float32Array
  private scale = { value: 1 }

  constructor(capacity: number, map: THREE.Texture, additive: boolean) {
    this.capacity = capacity
    this.position = new Float32Array(capacity * 3)
    this.color = new Float32Array(capacity * 4)
    this.size = new Float32Array(capacity)
    this.velocity = new Float32Array(capacity * 3)
    this.state = new Float32Array(capacity * 4)
    this.alpha = new Float32Array(capacity)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3))
    geometry.setAttribute('aColor', new THREE.BufferAttribute(this.color, 4))
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1))
    geometry.setDrawRange(0, 0)
    const material = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: map }, uScale: this.scale },
      vertexShader: `
        attribute vec4 aColor;
        attribute float aSize;
        uniform float uScale;
        varying vec4 vColor;
        void main() {
          vColor = aColor;
          vec4 mv = viewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min(aSize * uScale / max(0.1, -mv.z), 96.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec4 vColor;
        void main() {
          gl_FragColor = vec4(vColor.rgb, texture2D(uMap, gl_PointCoord).a * vColor.a);
          ${TONE}
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    })
    this.points = new THREE.Points(geometry, material)
    this.points.frustumCulled = false
    this.points.renderOrder = 6
  }

  /** 粒子池用掉了几成 */
  get load(): number {
    return this.count / this.capacity
  }

  emit(
    p: THREE.Vector3,
    vx: number,
    vy: number,
    vz: number,
    color: THREE.Color,
    alpha: number,
    size: number,
    ttl: number,
    gravity: number,
    drag: number,
  ) {
    if (this.count >= this.capacity) return
    const i = this.count++
    this.position.set([p.x, p.y, p.z], i * 3)
    this.velocity.set([vx, vy, vz], i * 3)
    this.color.set([color.r, color.g, color.b, alpha], i * 4)
    this.state.set([0, ttl, gravity, drag], i * 4)
    this.alpha[i] = alpha
    this.size[i] = size
  }

  update(dt: number, scale: number) {
    this.scale.value = scale
    if (!this.count) return
    const { position, velocity, state, color, size, alpha } = this
    for (let i = this.count - 1; i >= 0; i--) {
      state[i * 4] += dt
      if (state[i * 4] >= state[i * 4 + 1]) {
        // 把最后一个粒子挪到这个空位上
        const last = --this.count
        if (i !== last) {
          position.copyWithin(i * 3, last * 3, last * 3 + 3)
          velocity.copyWithin(i * 3, last * 3, last * 3 + 3)
          state.copyWithin(i * 4, last * 4, last * 4 + 4)
          color.copyWithin(i * 4, last * 4, last * 4 + 4)
          size[i] = size[last]
          alpha[i] = alpha[last]
        }
        continue
      }
      const drag = Math.exp(-state[i * 4 + 3] * dt)
      velocity[i * 3] *= drag
      velocity[i * 3 + 1] = velocity[i * 3 + 1] * drag - state[i * 4 + 2] * dt
      velocity[i * 3 + 2] *= drag
      position[i * 3] += velocity[i * 3] * dt
      position[i * 3 + 1] += velocity[i * 3 + 1] * dt
      position[i * 3 + 2] += velocity[i * 3 + 2] * dt
      const life = state[i * 4] / state[i * 4 + 1]
      color[i * 4 + 3] = alpha[i] * (life < 0.6 ? 1 : (1 - life) / 0.4)
    }
    const geometry = this.points.geometry
    geometry.attributes.position.needsUpdate = true
    geometry.attributes.aColor.needsUpdate = true
    geometry.attributes.aSize.needsUpdate = true
    geometry.setDrawRange(0, this.count)
  }
}

export { TONE }
