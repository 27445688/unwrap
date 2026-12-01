import * as THREE from 'three'
import { seeded } from '../../scene/util'
import { SnowField, TAU, disposeScene, glowPoints, glowSprite, gradientDome, starField, type GlowSpot } from '../common'
import { BurstLights, Fireworks3D } from '../fireworks'
import type { FrameContext, Framing, ViewInfo, World, WorldEnv } from '../stage'
import { softDot } from '../textures'
import { makeWater } from '../water'

// 跨年夜的江边：对岸是城市的灯火，烟花在江心升起，倒映在水里

const PALETTE = [0xffc857, 0xffe7a8, 0x6fb3ff, 0xb28dff, 0xff7eb6, 0x5fffd2, 0xff5a4a]
const BURST_Z = -76
const TOWER_X = 96
/** 横屏时镜头偏右，画面中心对着的是江心的这个位置 */
const SIDE_SHIFT = 28
const COLS = 16
const ROWS = 32
/** 一扇窗在世界里的宽和高 */
const CELL_W = 1.3
const CELL_H = 1.7

/** 楼的窗：多数黑着，亮着的有暖有冷 */
function windowsTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = COLS * 16
  canvas.height = ROWS * 16
  const g = canvas.getContext('2d')!
  const rng = seeded(101)
  g.fillStyle = '#000'
  g.fillRect(0, 0, canvas.width, canvas.height)
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (rng() > 0.26) continue
      const tone = rng()
      g.fillStyle = tone < 0.62 ? '#ffc874' : tone < 0.85 ? '#ffe9c2' : '#bcd8ff'
      g.globalAlpha = 0.35 + rng() * 0.65
      g.fillRect(x * 16 + 3, y * 16 + 3, 10, 9)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

const DIGITS: Record<string, string[]> = {
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
}

/** 一整面楼的窗灯拼出“2027” */
function yearTexture(): THREE.CanvasTexture {
  const cols = 27
  const rows = 11
  const canvas = document.createElement('canvas')
  canvas.width = cols * 16
  canvas.height = rows * 16
  const g = canvas.getContext('2d')!
  const rng = seeded(7)
  g.fillStyle = '#04050a'
  g.fillRect(0, 0, canvas.width, canvas.height)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const digit = Math.floor((x - 2) / 6)
      const dx = (x - 2) % 6
      const on = x >= 2 && digit < 4 && dx < 5 && y >= 2 && y < 9 && DIGITS['2027'[digit]][y - 2][dx] === '1'
      g.fillStyle = on ? '#ffd27a' : '#1c170c'
      g.globalAlpha = on ? 1 : 0.3 + rng() * 0.4
      g.fillRect(x * 16 + 3, y * 16 + 3, 10, 10)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

interface Block {
  x: number
  z: number
  w: number
  d: number
  h: number
}

/** 把所有楼合成一个网格。每面墙的贴图坐标按墙的尺寸算，窗的大小才一致 */
function cityGeometry(blocks: Block[], rng: () => number): THREE.BufferGeometry {
  const position: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const wall = (ax: number, az: number, bx: number, bz: number, h: number, nx: number, nz: number) => {
    const width = Math.hypot(bx - ax, bz - az)
    const u0 = Math.floor(rng() * COLS) / COLS
    const v0 = Math.floor(rng() * ROWS) / ROWS
    const u1 = u0 + Math.round(width / CELL_W) / COLS
    const v1 = v0 + Math.round(h / CELL_H) / ROWS
    const base = position.length / 3
    position.push(ax, 0, az, bx, 0, bz, ax, h, az, bx, h, bz)
    uv.push(u0, v0, u1, v0, u0, v1, u1, v1)
    for (let i = 0; i < 4; i++) normal.push(nx, 0, nz)
    index.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
  }
  for (const b of blocks) {
    const x0 = b.x - b.w / 2
    const x1 = b.x + b.w / 2
    const z0 = b.z - b.d / 2
    const z1 = b.z + b.d / 2
    wall(x0, z1, x1, z1, b.h, 0, 1)
    wall(x0, z0, x0, z1, b.h, -1, 0)
    wall(x1, z1, x1, z0, b.h, 1, 0)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  return geometry
}

export default function createNewYear(env: WorldEnv): World {
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0x080b20, 0.0042)
  const rng = seeded(202)
  const dot = softDot()
  const time = { value: 0 }
  const glowUniforms = { uTime: time, uScale: { value: 1 } }

  scene.add(new THREE.HemisphereLight(0x2a3566, 0x06070c, 0.55))
  scene.add(
    gradientDome([
      [0, '#01020a'],
      [0.3, '#040716'],
      [0.44, '#0c1234'],
      [0.5, '#241c4c'],
      [0.51, '#080b20'],
      [1, '#080b20'],
    ]),
  )
  const stars = starField(env.low ? 500 : 900, 31, ['#ffffff', '#cdd9ff'])
  scene.add(stars)
  // 城市的灯光把天边映亮
  const haze = glowSprite(dot, 0xff9a58, 0.16, 1)
  haze.position.set(0, 14, -210)
  haze.scale.set(460, 110, 1)
  haze.renderOrder = -6
  scene.add(haze)

  // ---------- 对岸的城市 ----------
  const blocks: Block[] = []
  const spots: GlowSpot[] = []
  const beacons: GlowSpot[] = []
  // 前排矮、后排高，整片城市压在画面下方三分之一，上面留给烟花和倒计时
  const rows: [z: number, low: number, high: number][] = [
    [-150, 14, 46],
    [-126, 10, 30],
    [-104, 5, 15],
  ]
  for (const [z, lowest, highest] of rows) {
    for (let x = -210; x < 210; ) {
      const w = 7 + rng() * 11
      const h = lowest + Math.pow(rng(), 2.2) * (highest - lowest)
      // 正中留给拼出“2027”的那栋楼
      if (z !== -104 || Math.abs(x + w / 2) > 21) {
        blocks.push({ x: x + w / 2, z: z + rng() * 4, w, d: 8 + rng() * 6, h })
        if (h > highest * 0.72) beacons.push({ p: new THREE.Vector3(x + w / 2, h + 1, z), color: 0xff3a3a, size: 2.2 })
      }
      x += w + 0.6 + rng() * 2.4
    }
  }
  blocks.push({ x: 0, z: -102, w: 35.1, d: 10, h: 21 })
  const city = new THREE.Mesh(
    cityGeometry(blocks, rng),
    new THREE.MeshStandardMaterial({
      color: 0x0c1020,
      roughness: 0.82,
      metalness: 0.15,
      emissive: 0xffffff,
      emissiveMap: windowsTexture(),
      emissiveIntensity: 0.9,
    }),
  )
  scene.add(city)

  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(35.1, 14.3),
    new THREE.MeshBasicMaterial({ map: yearTexture(), color: new THREE.Color(1.3, 1.3, 1.3) }),
  )
  sign.position.set(0, 13, -96.9)
  scene.add(sign)

  // 电视塔
  const steel = new THREE.MeshStandardMaterial({ color: 0x141a30, roughness: 0.6, metalness: 0.5 })
  const tower = new THREE.Group()
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.7, 38, 12), steel)
  shaft.position.y = 19
  const pod = new THREE.Mesh(new THREE.SphereGeometry(3.3, 20, 14), steel)
  pod.position.y = 37
  pod.scale.y = 0.62
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.7, 2, 16), steel)
  deck.position.y = 40.5
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.5, 19, 8), steel)
  spire.position.y = 51
  tower.add(shaft, pod, deck, spire)
  tower.position.set(TOWER_X, 0, -112)
  scene.add(tower)
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU
    spots.push({ p: new THREE.Vector3(TOWER_X + Math.cos(a) * 3.4, 37, -112 + Math.sin(a) * 3.4), color: 0xc86bff, size: 1.6 })
  }
  for (const y of [9, 17, 25]) spots.push({ p: new THREE.Vector3(TOWER_X, y, -110.3), color: 0x6fa8ff, size: 1.4 })
  beacons.push({ p: new THREE.Vector3(TOWER_X, 61, -112), color: 0xff3a3a, size: 3 })

  // 江堤和一排路灯
  const stone = new THREE.MeshStandardMaterial({ color: 0x0a0d16, roughness: 0.9 })
  const quay = new THREE.Mesh(new THREE.BoxGeometry(460, 2.4, 6), stone)
  quay.position.set(0, 1.2, -95)
  scene.add(quay)
  for (let x = -200; x <= 200; x += 7) spots.push({ p: new THREE.Vector3(x, 4.2, -92.4), color: 0xffc27a, size: 1.5 })
  scene.add(glowPoints(spots, dot, glowUniforms), glowPoints(beacons, dot, glowUniforms, 1))

  // ---------- 江面 ----------
  const water = makeWater(620, 130, 0x02040b, time, env.low)
  water.position.set(0, 0, -28)
  scene.add(water)

  // ---------- 烟花 ----------
  const fireworks = new Fireworks3D(dot, PALETTE, env.low)
  const flashes = new BurstLights(3, 190)
  fireworks.onBurst = (x, y, z, color) => flashes.flash(x, y, z, color, 600)
  scene.add(fireworks.sparks.points, ...flashes.lights)

  const snow = new SnowField(env.low ? 800 : 1600, new THREE.Vector3(44, 26, 44), dot)
  scene.add(snow.points)

  // 自动放的烟花避开倒计时：横屏放在文字两侧，竖屏放在文字下方、楼群上方
  let tall = false
  let spreadX = 40
  let topY = 34
  let launchIn = 0.6
  const from = new THREE.Vector3()
  const to = new THREE.Vector3()
  const launch = (x: number, y: number) => {
    to.set(x, y, BURST_Z + (Math.random() - 0.5) * 16)
    from.set(x + (Math.random() - 0.5) * 8, 0.6, to.z + 4)
    fireworks.launch(from, to)
  }

  return {
    scene,
    exposure: 1,
    bloom: { strength: 0.38, radius: 0.5, threshold: 1 },

    frame(view: ViewInfo): Framing {
      const aspect = view.width / view.height
      tall = aspect < 0.8
      const fov = tall ? 62 : 46
      // 镜头抬高，把对岸的水线压到画面四分之三处
      const lookY = tall ? 26.5 : 22.2
      const pitch = Math.atan2(lookY - 3.2, 110)
      const half = THREE.MathUtils.degToRad(fov) / 2
      const distance = 10 - BURST_Z
      spreadX = Math.tan(half) * aspect * distance
      topY = 3.2 + Math.tan(pitch + half - 0.2) * distance
      return {
        fov,
        pivot: new THREE.Vector3(0, 3.2, 10),
        eye: new THREE.Vector3(0, 0, 0),
        look: new THREE.Vector3(0, lookY - 3.2, -110),
        shiftX: 0,
        shiftY: 0,
        // 横屏时镜头略偏右：拼着“2027”的那栋楼落在文字左侧，电视塔在右侧
        azimuth: tall ? 0 : -0.32,
        range: 0.42,
      }
    },

    update(dt: number, t: number, ctx: FrameContext) {
      time.value = t
      glowUniforms.uScale.value = ctx.pointScale
      const starUniforms = (stars.material as THREE.ShaderMaterial).uniforms
      starUniforms.uTime.value = t
      starUniforms.uPixelRatio.value = ctx.pixelRatio

      if (!ctx.quiet && dt > 0) {
        launchIn -= dt
        if (launchIn <= 0) {
          const side = Math.random() < 0.5 ? -1 : 1
          if (tall) launch((Math.random() * 2 - 1) * spreadX * 0.7, 15 + Math.random() * 9)
          else launch(SIDE_SHIFT + side * spreadX * (0.34 + Math.random() * 0.5), 20 + Math.random() * (topY - 20))
          if (!tall && Math.random() < 0.3) {
            launch(SIDE_SHIFT - side * spreadX * (0.34 + Math.random() * 0.5), 20 + Math.random() * (topY - 20))
          }
          launchIn = (0.7 + Math.random() * 1.3) * (env.low ? 1.5 : 1)
        }
      }
      fireworks.update(dt, ctx.pointScale)
      flashes.update(dt)
      snow.update(dt, t, 0.4 + ctx.wind * 0.02, 0.1, 0.8, ctx.camera.position, ctx.pointScale)
    },

    tap(ray: THREE.Raycaster) {
      // 点哪里，烟花就在那个方向上炸开
      const { origin, direction } = ray.ray
      if (direction.z >= -0.05) return
      const k = (BURST_Z - origin.z) / direction.z
      launch(origin.x + direction.x * k, THREE.MathUtils.clamp(origin.y + direction.y * k, 12, 80))
    },

    dispose() {
      disposeScene(scene)
    },
  }
}
