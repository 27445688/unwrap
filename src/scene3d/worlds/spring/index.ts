import * as THREE from 'three'
import { emitSceneEvent } from '../../../scene/events'
import { seeded } from '../../../scene/util'
import {
  Cues,
  SnowField,
  Sparks,
  TAU,
  cloudLayer,
  disposeScene,
  gainOf,
  glowPoints,
  glowSprite,
  gradientDome,
  polar,
  shapeDots,
  starField,
  textDots,
  type GlowSpot,
} from '../../common'
import { playSound } from '../../../lib/sound'
import { BurstLights, Fireworks3D, patternSize, type FireworkKind } from '../../fireworks'
import { burstSound, soundAt } from '../../sfx'
import { frameHero, type FrameContext, type Framing, type ViewInfo, type World, type WorldEnv } from '../../stage'
import { mountainTexture, softDot } from '../../textures'
import { makeWater } from '../../water'
import { buildDragon } from './dragon'
import { buildIsland } from './island'
import { buildLake } from './lake'
import { GROUND, ISLAND, ORBIT, SHORE, TERRACE } from './layout'
import { buildPagoda } from './pagoda'
import { buildTown } from './town'

// 除夕夜的水乡：湖心岛上一座八角塔，龙灯绕着塔跑，四周一圈挂满灯笼的老街。
// 镜头绕着塔走，烟花升起，孔明灯慢慢飘上天

const PALETTE = [0xffc83d, 0xff4530, 0xff8a2a, 0xffe9b0, 0xff3b7a, 0xffc83d, 0xff4530]
/** 近处那几只大灯笼离镜头多远 */
const LANTERN_DEPTH = 6.5
const ROPE = 5

/** 灯笼正面的金色“福”字 */
function fuTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const g = canvas.getContext('2d')!
  const font = "600 96px 'Unwrap Title', 'Songti SC', 'Noto Serif SC', 'STSong', 'SimSun', serif"
  const draw = () => {
    g.clearRect(0, 0, 128, 128)
    g.fillStyle = '#ffd66b'
    g.font = font
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('福', 64, 70)
  }
  draw()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  // 标题字体可能还没下载完：先用系统字体画，下载好了重画一遍
  void document.fonts.load(font, '福').then(() => {
    draw()
    texture.needsUpdate = true
  })
  return texture
}

/** 孔明灯：下面敞着口，火光把纸罩映得下亮上暗 */
function skyLanternMesh(count: number): THREE.InstancedMesh {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 64
  const g = canvas.getContext('2d')!
  const paper = g.createLinearGradient(0, 64, 0, 0)
  paper.addColorStop(0, '#ffc45a')
  paper.addColorStop(0.3, '#ff7a26')
  paper.addColorStop(1, '#a8320f')
  g.fillStyle = paper
  g.fillRect(0, 0, 4, 64)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const profile = [
    [0.5, -0.8],
    [0.82, -0.3],
    [0.95, 0.25],
    [0.8, 0.75],
    [0.45, 0.95],
    [0.001, 1],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  const mesh = new THREE.InstancedMesh(
    new THREE.LatheGeometry(profile, 14),
    new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }),
    count,
  )
  mesh.frustumCulled = false
  return mesh
}

interface HangingLantern {
  group: THREE.Group
  body: THREE.Object3D
  /** 挂点相对镜头的位置：右、上、前 */
  hook: THREE.Vector3
  angle: number
  speed: number
  phase: number
}

export default function createSpring(env: WorldEnv): World {
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0x1c0706, 0.0024)
  const rng = seeded(303)
  const dot = softDot()
  const time = { value: 0 }
  const uniforms = { uTime: time, uScale: { value: 1 } }
  const steady: GlowSpot[] = []
  const twinkle: GlowSpot[] = []

  // ---------- 天和远山 ----------
  scene.add(new THREE.HemisphereLight(0x6a3228, 0x100606, 0.8))
  scene.add(
    gradientDome([
      [0, '#030106'],
      [0.3, '#0d0408'],
      [0.44, '#2c0a0c'],
      [0.495, '#5c1a10'],
      [0.505, '#140404'],
      [1, '#140404'],
    ]),
  )
  const stars = starField(env.low ? 500 : 900, 64, ['#ffe2b0', '#ffffff'])
  const clouds = cloudLayer(41, new THREE.Color(0.55, 0.22, 0.15), 0.34, env.low)
  scene.add(stars, clouds)
  for (let k = 0; k < 6; k++) {
    const haze = glowSprite(dot, 0xff7a3a, 0.14, 1)
    haze.position.copy(polar((k / 6) * TAU, 390, 12))
    haze.scale.set(420, 100, 1)
    haze.renderOrder = -6
    scene.add(haze)
  }
  const hillMap = mountainTexture()
  hillMap.repeat.x = 2
  const hills = new THREE.Mesh(
    new THREE.CylinderGeometry(330, 330, 70, 96, 1, true),
    new THREE.MeshBasicMaterial({ map: hillMap, color: new THREE.Color(0.5, 0.26, 0.24), transparent: true, side: THREE.BackSide, fog: false, depthWrite: false }),
  )
  hills.position.y = 24
  hills.renderOrder = -2
  scene.add(hills)

  // ---------- 塔、岛、龙、镇、湖 ----------
  const pagoda = buildPagoda(steady)
  const island = buildIsland(env.low, rng, steady, twinkle, pagoda.eaveTips)
  const dragon = buildDragon(dot)
  // 第二条是金龙：零点一到才出场，节日当天两条龙一起绕着塔跑
  const goldDragon = buildDragon(dot, true, 55)
  goldDragon.group.visible = false
  const lake = buildLake({ low: env.low, rng, dot, steady, uniforms })
  scene.add(pagoda.group, island.group, dragon.group, goldDragon.group, buildTown({ low: env.low, rng, steady, twinkle }), lake.group)
  scene.add(makeWater(1000, 1000, 0x0b0303, time, env.low))
  const lanternLights = glowPoints(steady, dot, uniforms)
  const lanternGain = gainOf(lanternLights)
  scene.add(lanternLights, glowPoints(twinkle, dot, uniforms, 0.6))

  // ---------- 近处垂下来的大灯笼：挂在“眼前”，跟着镜头走 ----------
  const lanternRed = new THREE.MeshStandardMaterial({ color: 0xd92a16, roughness: 0.55, emissive: 0xff2a10, emissiveIntensity: 1.1 })
  const brass = new THREE.MeshStandardMaterial({ color: 0xe0b04a, roughness: 0.35, metalness: 0.9, emissive: 0x5a3408 })
  const ribs = new THREE.LineBasicMaterial({ color: 0x8a1408 })
  const fu = new THREE.MeshBasicMaterial({ map: fuTexture(), transparent: true, depthWrite: false, color: new THREE.Color(1.5, 1.3, 0.8) })
  const tasselRed = new THREE.MeshStandardMaterial({ color: 0xc81e12, roughness: 0.8 })
  const hanging: HangingLantern[] = []
  for (let n = 0; n < 4; n++) {
    const s = n < 2 ? 0.46 : 0.36
    const group = new THREE.Group()
    const body = new THREE.Group()
    const shell = new THREE.Mesh(new THREE.SphereGeometry(s, 24, 16), lanternRed)
    shell.scale.y = 0.84
    body.add(shell)
    const hoop = new THREE.EllipseCurve(0, 0, s * 1.005, s * 0.845).getPoints(24).map((q) => new THREE.Vector3(q.x, q.y, 0))
    for (let k = 0; k < 6; k++) {
      const rib = new THREE.Line(new THREE.BufferGeometry().setFromPoints(hoop), ribs)
      rib.rotation.y = (k / 6) * Math.PI
      body.add(rib)
    }
    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.36, s * 0.36, s * 0.14, 16), brass)
      cap.position.y = side * s * 0.84
      body.add(cap)
    }
    const tassel = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.035, s * 0.11, s * 0.95, 8), tasselRed)
    tassel.position.y = -s * 1.45
    const label = new THREE.Mesh(new THREE.PlaneGeometry(s * 1.05, s * 1.05), fu)
    label.position.z = s * 1.01
    const glow = glowSprite(dot, 0xff4a22, 0.42, s * 5.2)
    glow.renderOrder = 2
    body.add(tassel, label, glow)
    const rope = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -ROPE, 0)]),
      new THREE.LineBasicMaterial({ color: 0xc89a48 }),
    )
    body.position.y = -ROPE
    group.add(rope, body)
    scene.add(group)
    hanging.push({ group, body, hook: new THREE.Vector3(), angle: 0, speed: 0, phase: rng() * TAU })
  }
  const pickable = hanging.map((lantern) => lantern.body)

  // ---------- 孔明灯 ----------
  const drifting = env.low ? 30 : 64
  const released = 30
  /** 零点时一齐放飞的那一批 */
  const mass = env.low ? 70 : 190
  const capacity = drifting + released + mass
  const skyLanterns = skyLanternMesh(capacity)
  /** 孔明灯从哪里升起来：湖面上随便哪里，但让开镜头绕行的那一圈，免得一盏灯糊在眼前 */
  const adrift = (random: () => number, y: number) => polar(random() * TAU, random() < 0.55 ? 20 + random() * 62 : ORBIT + 20 + random() * 60, y)
  const floaters = Array.from({ length: drifting }, () => ({
    p: adrift(rng, 6 + rng() * 100),
    rise: 0.9 + rng(),
    phase: rng() * TAU,
    size: 0.8 + rng() * 0.7,
  }))
  const lanternGlow = glowPoints(
    Array.from({ length: capacity }, () => ({ p: new THREE.Vector3(0, -50, 0), color: 0xff7a2a, size: 4.6 })),
    dot,
    uniforms,
  )
  scene.add(skyLanterns, lanternGlow)

  // ---------- 烟花和雪 ----------
  const fireworks = new Fireworks3D(dot, PALETTE, env.low)
  const flashes = new BurstLights(env.low ? 2 : 3, 300)
  fireworks.onBurst = (x, y, z, color, scale) => {
    flashes.flash(x, y, z, color, 1100)
    burstSound(x, y, z, scale, view, 130)
  }
  const snow = new SnowField(env.low ? 500 : 1100, new THREE.Vector3(60, 36, 60), dot)
  // 鞭炮炸起来的红纸屑
  const paper = new Sparks(env.low ? 500 : 1400, dot, false)
  scene.add(fireworks.sparks.points, paper.points, ...flashes.lights, snow.points)

  const from = new THREE.Vector3()
  const to = new THREE.Vector3()
  const launch = (target: THREE.Vector3, scale: number, kind: FireworkKind | null = null) => {
    from.set(target.x + (Math.random() - 0.5) * 10, 0.6, target.z + (Math.random() - 0.5) * 10)
    fireworks.launch(from, target, scale, kind)
  }
  /** 画面上的一点（-1..1）对应的方向上，离镜头 distance 远的地方 */
  const skyPoint = (camera: THREE.PerspectiveCamera, x: number, y: number, distance: number) => {
    to.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(distance).add(camera.position)
    to.y = THREE.MathUtils.clamp(to.y, 36, 96)
    return to
  }
  /** 在画面上的一点放一发拼图案的烟花。share 是图案的高度占画面高度的几成 */
  const launchPattern = (camera: THREE.PerspectiveCamera, x: number, y: number, dots: [number, number][], share: number, color: number) => {
    const target = skyPoint(camera, x, y, 200)
    from.set(target.x, 0.6, target.z)
    fireworks.launchPattern(from, target, dots, camera, patternSize(camera, 200, dots, share), new THREE.Color(color).multiplyScalar(1.35))
  }
  /** 一排齐射：同一种花型，从左到右依次炸开。返回值是给时间表用的 */
  const volley = (camera: THREE.PerspectiveCamera, at: number, kind: FireworkKind, shells: number, height: number, scale: number): [number, () => void][] =>
    Array.from({ length: shells }, (_, i) => [
      at + i * 0.22,
      () => launch(skyPoint(camera, ((i + 0.5) / shells) * 1.6 - 0.8, height + Math.sin((i / Math.max(1, shells - 1)) * Math.PI) * 0.16, 200), scale, kind),
    ])
  let launchIn = 1
  let volleyIn = 9
  /** 正在放的一排齐射 */
  let salvo: Cues | null = null
  const volleyKinds: FireworkKind[] = ['chrysanthemum', 'willow', 'palm', 'peony', 'crackle']
  const gold = new THREE.Color(1.9, 1.3, 0.5)
  const fire = new THREE.Color(2.2, 1, 0.3)
  const scarlet = new THREE.Color(0.85, 0.08, 0.04)

  // ---------- 零点 ----------
  /** 最后十秒的“屏住呼吸”有多深、终场的余兴还剩多少（都是 0 到 1） */
  let hush = 0
  let glory = 0
  let cues: Cues | null = null
  let view: THREE.PerspectiveCamera | null = null
  let lastDigit = 0
  /** 塔檐上的金雨还要下多久、岛上的铁花还要打多久 */
  let rainLeft = 0
  let ironLeft = 0
  /** 节日当天隔一阵自己响一挂鞭炮 */
  let crackerIn = 12
  const sans = "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Helvetica Neue', Arial, sans-serif"
  const patterns = {
    fu: textDots('福', 600, sans, 17),
    chun: textDots('春', 600, sans, 17),
    words: [...'新春快乐'].map((char) => textDots(char, 600, sans, 16)),
    heart: shapeDots('heart'),
  }
  /** 敲一下钟：满塔的灯带一亮，一圈金色的火星从塔身荡开 */
  const toll = () => {
    pagoda.ring()
    // 塔上的钟：用锣声放慢一点，低沉些
    soundAt('gong', spot.set(0, GROUND + TERRACE + 10, 0), view, 110, 0.8, 0.8)
    const count = env.low ? 36 : 72
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU
      fireworks.sparks.emit(spot.set(0, GROUND + TERRACE + 10, 0), Math.sin(a) * 20, Math.random() * 3, Math.cos(a) * 20, gold, 0.8, 0.4, 0.9, 1, 1.4)
    }
  }
  /** 点一挂鞭炮，红纸屑炸得满地都是 */
  const crack = (n: number) => {
    if (!island.crackers.light(n)) return false
    soundAt('firecrackers', island.crackers.hits[n].position, view, 110, 1, 0.95 + Math.random() * 0.1)
    const at = island.crackers.hits[n].position
    for (let i = 0; i < (env.low ? 50 : 120); i++) {
      const a = Math.random() * TAU
      const v = 1 + Math.random() * 5
      paper.emit(at, Math.cos(a) * v, 2 + Math.random() * 7, Math.sin(a) * v, scarlet, 0.95, 0.16 + Math.random() * 0.14, 2 + Math.random() * 2.2, 4.5, 1.6)
    }
    return true
  }
  /** 一齐放飞 count 盏孔明灯：从岛上、湖面上和岸边升起来 */
  const releaseLanterns = (count: number) => {
    for (let i = 0; i < count && floaters.length < capacity; i++) {
      // 让开镜头绕行的那一圈：离镜头太近的灯会糊住半个画面
      const where = Math.random()
      const r = where < 0.3 ? ISLAND - 4 + Math.random() * 3 : where < 0.75 ? ISLAND + 6 + Math.random() * 30 : SHORE + 2 + Math.random() * 5
      floaters.push({ p: polar(Math.random() * TAU, r, 2 + Math.random() * 3), rise: 1.5 + Math.random() * 1.6, phase: Math.random() * TAU, size: 0.8 + Math.random() * 0.5 })
    }
  }
  /** 龙嘴里喷出一把火星 */
  const breathe = (which: typeof dragon) => {
    for (let i = 0; i < (env.low ? 24 : 46); i++) {
      fireworks.sparks.emit(which.mouth, (Math.random() - 0.5) * 9, 2 + Math.random() * 7, (Math.random() - 0.5) * 9, i % 3 ? fire : gold, 1, 0.3, 0.5 + Math.random() * 0.7, 6, 1.5)
    }
  }

  const matrix = new THREE.Matrix4()
  const still = new THREE.Quaternion()
  const size = new THREE.Vector3()
  const forward = new THREE.Vector3()
  const spot = new THREE.Vector3()
  const glowAt = lanternGlow.geometry.attributes.position

  return {
    scene,
    exposure: 1,
    bloom: { strength: 0.42, radius: 0.55, threshold: 1 },

    frame(view: ViewInfo): Framing {
      // 塔连同脚下的石台。岛比这个框宽，两边溢出去没关系
      const framing = frameHero(view, { width: 26, up: 17.5, down: 21, lookY: 18, eyeY: 15, orbit: ORBIT, tallAzimuth: 0.62 })
      const tall = view.width / view.height < 0.8
      const half = THREE.MathUtils.degToRad(framing.fov) / 2
      const halfWidth = Math.tan(half) * (view.width / view.height) * LANTERN_DEPTH
      const pitch = Math.atan2(18 - 15, ORBIT)
      // 大灯笼挂在画面上方两侧：宽屏左边两只、右边一只（塔在右边），竖屏左右各一只、缩小后挂在节日名两侧的空处。
      // 用不上的挪到画面外
      const layout: [x: number, top: number][] = tall
        ? [
            [-0.87, 0.235],
            [0.87, 0.215],
            [-9, 0],
            [9, 0],
          ]
        : [
            [-0.87, 0.3],
            [0.88, 0.22],
            [-0.67, 0.15],
            [9, 0],
          ]
      hanging.forEach((lantern, i) => {
        const [fx, top] = layout[i]
        // 画面整体被挪动过（主角不在正中），灯笼的位置要把这个挪动扣掉，才贴得住屏幕的边
        const elevation = pitch + (0.5 + framing.shiftY - top) * 2 * half
        lantern.hook.set((fx - framing.shiftX * 2) * halfWidth, Math.tan(elevation) * LANTERN_DEPTH + ROPE, LANTERN_DEPTH)
        // 视角宽窄不一，灯笼在屏幕上的大小保持不变
        lantern.body.scale.setScalar((tall ? 0.5 : 1) * (Math.tan(half) / 0.47))
      })
      return framing
    },

    update(dt: number, t: number, ctx: FrameContext) {
      time.value = t
      uniforms.uScale.value = ctx.pointScale
      const starUniforms = (stars.material as THREE.ShaderMaterial).uniforms
      starUniforms.uTime.value = t
      starUniforms.uPixelRatio.value = ctx.pixelRatio
      clouds.rotation.y = t * 0.0025
      ctx.camera.getWorldDirection(forward)
      view = ctx.camera

      // ---- 零点前后的气氛 ----
      // 最后十秒屏住呼吸：烟花停了，满城的灯笼暗下去，龙灯慢下来，只有塔上的灯带随着读秒一下一下地亮
      hush += ((ctx.countdown !== null ? 1 : 0) - hush) * Math.min(1, dt * 2.5)
      cues?.update(dt)
      salvo?.update(dt)
      glory = cues?.running ? 1 : Math.max(0, glory - dt / 10)
      const lively = Math.max(glory, ctx.party ? 0.5 : 0)
      const digit = ctx.countdown === null ? 0 : Math.ceil(ctx.countdown)
      if (digit !== lastDigit) {
        lastDigit = digit
        if (digit) pagoda.tick()
      }
      lanternGain.value = (1 - 0.7 * hush) * (1 + 0.45 * lively)
      // 金龙在零点出场，节日当天一直在
      goldDragon.group.visible = glory > 0 || ctx.party

      pagoda.update(dt)
      const pace = dt * (1 - 0.85 * hush)
      dragon.update(pace, t)
      if (goldDragon.group.visible) goldDragon.update(pace, t)
      lake.update(dt, t)
      island.crackers.update(dt, fireworks.sparks)
      paper.update(dt, ctx.pointScale)

      if (!ctx.quiet && dt > 0 && hush < 0.3 && !cues?.running) {
        // 零星的烟花和隔一阵的一排齐射。节日当天放得更勤，隔一阵还自己响一挂鞭炮
        launchIn -= dt
        if (launchIn <= 0) {
          launch(skyPoint(ctx.camera, Math.random() * 1.8 - 0.9, 0.15 + Math.random() * 0.75, 140 + Math.random() * 100), 1.3 + Math.random() * 0.8)
          launchIn = (0.8 + Math.random() * 1.5) * (env.low ? 1.6 : 1) * (ctx.party ? 0.6 : 1)
        }
        volleyIn -= dt
        if (volleyIn <= 0) {
          salvo = new Cues(volley(ctx.camera, 0, volleyKinds[Math.floor(Math.random() * volleyKinds.length)], env.low ? 3 : 5, 0.4 + Math.random() * 0.3, 1.7))
          salvo.start()
          volleyIn = (14 + Math.random() * 9) * (ctx.party ? 0.6 : 1)
        }
        if (ctx.party) {
          crackerIn -= dt
          if (crackerIn <= 0) {
            crackerIn = 22 + Math.random() * 16
            crack(Math.random() < 0.5 ? 0 : 1)
          }
        }
      }
      if (dt > 0) {
        // 塔檐上淌下来的金雨
        if (rainLeft > 0) {
          rainLeft -= dt
          pagoda.eaveTips.forEach((tip, k) => {
            if (!env.low || (k + Math.round(t * 30)) % 2) fireworks.curtain(tip, pagoda.eaveTips[(k + 1) % pagoda.eaveTips.length], gold, 1)
          })
        }
        // 打铁花：岛上四处轮流泼起一树金色的火星
        if (ironLeft > 0) {
          ironLeft -= dt
          for (let k = 0; k < 4; k++) {
            if (Math.sin(t * 1.9 + k * 1.57) > 0.25) fireworks.spout(spot.copy(polar(Math.PI / 4 + (k / 4) * TAU, 20.6, GROUND + 0.4)), gold, 16, env.low ? 1 : 2)
          }
        }
      }
      fireworks.update(dt, ctx.pointScale)
      flashes.update(dt)
      snow.update(dt, t, 0.3 + ctx.wind * 0.02, 0.1, 0.7 - 0.45 * hush, ctx.camera.position, ctx.pointScale)

      // 孔明灯慢慢往上飘，飘高了的回到湖边重新放。读秒的时候也慢下来
      floaters.forEach((f, i) => {
        f.p.y += f.rise * dt * (1 - 0.7 * hush)
        f.p.x += Math.sin(t * 0.3 + f.phase) * 0.3 * dt
        if (f.p.y > 120 && i < drifting) f.p.copy(adrift(Math.random, 3))
        skyLanterns.setMatrixAt(i, matrix.compose(f.p, still, size.setScalar(f.size)))
        glowAt.setXYZ(i, f.p.x, f.p.y - 0.3 * f.size, f.p.z)
      })
      // 访客放的那几盏飘出视野就收走
      while (floaters.length > drifting && floaters[drifting].p.y > 150) floaters.splice(drifting, 1)
      for (let i = floaters.length; i < capacity; i++) glowAt.setY(i, -50)
      skyLanterns.count = floaters.length
      skyLanterns.instanceMatrix.needsUpdate = true
      glowAt.needsUpdate = true

      // 大灯笼挂在“眼前”：每帧跟着镜头走。转动画面、移动鼠标时它们都留在屏幕上的原处，只是自己轻轻地晃
      const yaw = Math.atan2(-forward.x, -forward.z)
      const cos = Math.cos(yaw)
      const sin = Math.sin(yaw)
      for (const lantern of hanging) {
        lantern.speed += (-lantern.angle * 6 - lantern.speed * 1.2) * dt
        lantern.angle = THREE.MathUtils.clamp(lantern.angle + lantern.speed * dt, -0.3, 0.3)
        const { x, y, z } = lantern.hook
        lantern.group.position.set(ctx.camera.position.x + x * cos - z * sin, ctx.camera.position.y + y, ctx.camera.position.z - x * sin - z * cos)
        lantern.group.rotation.set(0, yaw, lantern.angle + 0.012 * Math.sin(t * 0.9 + lantern.phase))
      }
    },

    tap(ray: THREE.Raycaster) {
      // 点到近处的灯笼：推它一下
      const picked = ray.intersectObjects(pickable, true)[0]
      if (picked) {
        const lantern = hanging.find((l) => {
          for (let o: THREE.Object3D | null = picked.object; o; o = o.parent) if (o === l.body) return true
          return false
        })
        if (lantern) lantern.speed += Math.random() < 0.5 ? 0.3 : -0.3
        return
      }
      // 点鞭炮：噼里啪啦炸一挂
      const cracker = ray.intersectObjects(island.crackers.hits, false)[0]
      if (cracker) {
        if (crack(island.crackers.hits.indexOf(cracker.object as THREE.Mesh))) emitSceneEvent({ type: 'notice', text: '噼里啪啦——爆竹声中一岁除' })
        return
      }
      // 点龙头：龙跑快一阵，嘴里喷出一把火星
      for (const which of [dragon, goldDragon]) {
        if (!which.group.visible || !ray.intersectObject(which.hit, false).length) continue
        which.cheer()
        playSound('drums', { volume: 0.8 })
        breathe(which)
        emitSceneEvent({ type: 'notice', text: '好——龙灯舞起来了' })
        return
      }
      // 点塔：敲一下钟
      if (ray.intersectObject(pagoda.hull, false).length) {
        toll()
        emitSceneEvent({ type: 'notice', text: '咚——新年的钟声敲响了' })
        return
      }
      const { origin, direction } = ray.ray
      if (direction.y > 0.02) {
        // 点夜空：烟花就在那个方向上炸开
        ray.ray.at(ORBIT + 20 + Math.random() * 80, to)
        to.y = THREE.MathUtils.clamp(to.y, 36, 96)
        launch(to, 1.5 + Math.random() * 0.5)
        return
      }
      // 点水面：从那里放起三盏孔明灯。放满了就把最早放的那几盏收回来重放
      const reach = direction.y < -0.001 ? -origin.y / direction.y : 150
      spot.copy(origin).addScaledVector(direction, Math.min(reach, 170))
      if (Math.hypot(spot.x, spot.z) > SHORE) return
      if (floaters.length >= capacity) floaters.splice(drifting, 3)
      for (let i = 0; i < 3; i++) {
        floaters.push({
          p: new THREE.Vector3(spot.x + (Math.random() - 0.5) * 8, 1.5 + i * 2, spot.z + (Math.random() - 0.5) * 8),
          rise: 1.6 + Math.random(),
          phase: Math.random() * TAU,
          size: 1 + Math.random() * 0.5,
        })
      }
    },

    finale() {
      const camera = view
      if (!camera) return
      const few = env.low ? 0.5 : 1
      const list: [number, () => void][] = [
        // 零点整：钟声响起，满城的灯笼一齐亮起来，两挂鞭炮同时点着，金龙出场
        [
          0,
          () => {
            glory = 1
            rainLeft = 0
            ironLeft = 0
            toll()
            crack(0)
            crack(1)
            dragon.cheer(3)
            // 锣鼓开场
            playSound('drums')
            goldDragon.cheer(3)
            breathe(dragon)
            for (const lantern of hanging) lantern.speed += Math.random() < 0.5 ? 0.22 : -0.22
            releaseLanterns(Math.round(mass * 0.25))
          },
        ],
        // 塔檐上淌下金雨，岛上打起铁花
        [1, () => (rainLeft = 11)],
        [2.5, () => (ironLeft = 14)],
        // 天上拼出来的“福”和“春”
        [1.6, () => launchPattern(camera, 0, 0.56, patterns.fu, 0.26, 0xffc83d)],
        [9.5, () => launchPattern(camera, 0, 0.58, patterns.chun, 0.26, 0xff4530)],
        ...volley(camera, 5.5, 'peony', Math.round(6 * few) + 1, 0.42, 1.9),
        ...volley(camera, 13, 'willow', Math.round(6 * few) + 1, 0.46, 1.9),
        ...volley(camera, 19, 'crackle', Math.round(7 * few) + 1, 0.4, 2),
        ...volley(camera, 25.5, 'palm', Math.round(7 * few) + 1, 0.44, 2),
        ...volley(camera, 30, 'chrysanthemum', Math.round(8 * few) + 1, 0.4, 2.1),
        [27, () => launchPattern(camera, 0.45, 0.62, patterns.heart, 0.18, 0xff3b7a)],
        [38, () => launchPattern(camera, 0, 0.58, patterns.fu, 0.28, 0xffc83d)],
        [45, () => (volleyIn = 7)],
      ]
      // 钟敲十二下
      for (let k = 1; k < 12; k++) list.push([k, toll])
      for (const at of [6, 14, 24, 33]) list.push([at, () => playSound('drums', { volume: 0.85 })])
      // 孔明灯一批一批地放飞，满天都是
      for (let k = 1; k <= 6; k++) list.push([k * 2.2, () => releaseLanterns(Math.round(mass * 0.125))])
      // 鞭炮一挂接一挂；两条龙轮流喷火
      for (const at of [10.5, 21, 32]) list.push([at, () => void crack(0)], [at + 0.8, () => void crack(1)])
      for (let at = 3; at < 36; at += 3) list.push([at, () => breathe(at % 6 ? goldDragon : dragon)])
      // “新春快乐”：宽屏上四个字一字排开，手机上一个字一个字地放
      patterns.words.forEach((dots, i) => {
        if (env.low) list.push([15.5 + i * 1.5, () => launchPattern(camera, 0, 0.6, dots, 0.2, 0xffc83d)])
        else list.push([16 + i * 0.3, () => launchPattern(camera, (i - 1.5) * 0.36, 0.62, dots, 0.15, 0xffc83d)])
      })
      // 满天零星的烟花，越到后面越密
      for (let at = 2; at < 33; at += (at < 20 ? 0.8 : 0.5) / few) {
        list.push([at + Math.random() * 0.3, () => launch(skyPoint(camera, Math.random() * 1.9 - 0.95, 0.15 + Math.random() * 0.8, 140 + Math.random() * 100), 1.3 + Math.random() * 0.8)])
      }
      // 压轴：四秒里几十发红的金的一齐升空
      for (let i = 0; i < Math.round(30 * few); i++) {
        list.push([
          33.5 + Math.random() * 4,
          () => launch(skyPoint(camera, Math.random() * 1.9 - 0.95, 0.2 + Math.random() * 0.75, 150 + Math.random() * 90), 1.8 + Math.random() * 0.6, i % 3 ? 'chrysanthemum' : i % 2 ? 'willow' : 'peony'),
        ])
      }
      cues = new Cues(list)
      cues.start()
    },

    dispose() {
      disposeScene(scene)
    },
  }
}
