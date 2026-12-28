import * as THREE from 'three'
import { now } from '../../../lib/clock'
import { emitSceneEvent } from '../../../scene/events'
import { seeded } from '../../../scene/util'
import {
  Cues,
  SnowField,
  TAU,
  UNREFLECTED,
  TONE,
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
import { inkRange } from '../../range'
import { burstSound, soundAt } from '../../sfx'
import { frameHero, type FrameContext, type Framing, type ViewInfo, type World, type WorldEnv } from '../../stage'
import { softDot } from '../../textures'
import { makeWater } from '../../water'
import { BARGES } from './boats'
import { buildCity } from './city'
import { buildLake } from './lake'
import { GROUND, ORBIT, SHORE } from './layout'
import { buildPlaza } from './plaza'
import type { Shared } from './shared'
import { buildTower } from './tower'

// 跨年夜：湖心岛上一座钟楼，四周一圈城市的灯火。镜头绕着钟楼走，烟花从湖上的驳船升起，倒映在水里

const PALETTE = [0xffc857, 0xffe7a8, 0x6fb3ff, 0xb28dff, 0xff7eb6, 0x5fffd2, 0xff5a4a]

/** 一道扫过夜空的探照灯光柱：从原点往上伸出去的一个细长的锥 */
function searchlight(): THREE.Mesh {
  const length = 300
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(11, length, 20, 1, true).translate(0, -length / 2, 0).rotateX(Math.PI),
    new THREE.ShaderMaterial({
      vertexShader: `
        varying float vAlong;
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          vAlong = uv.y;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalMatrix * normal;
          vView = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying float vAlong;
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          // 正对着看的地方最亮，边缘淡掉，看起来像一柱有厚度的光
          float core = abs(dot(normalize(vNormal), normalize(vView)));
          float fade = clamp(vAlong, 0.0, 1.0);
          gl_FragColor = vec4(vec3(0.5, 0.62, 1.0) * core * core * fade * sqrt(fade) * 0.16, 1.0);
          ${TONE}
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  )
  beam.frustumCulled = false
  return beam
}

export default function createNewYear(env: WorldEnv): World {
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0x070a1c, 0.0016)
  const rng = seeded(202)
  const dot = softDot()
  const time = { value: 0 }
  const uniforms = { uTime: time, uScale: { value: 1 } }
  const steady: GlowSpot[] = []
  const twinkle: GlowSpot[] = []
  const beacons: GlowSpot[] = []
  const year = String(env.year)
  const shared: Shared = { low: env.low, year, rng, dot, steady, twinkle, beacons, uniforms }

  // ---------- 天 ----------
  scene.add(new THREE.HemisphereLight(0x33407a, 0x0a0c14, 0.75))
  scene.add(
    gradientDome([
      [0, '#01020a'],
      [0.3, '#040716'],
      [0.43, '#0c1234'],
      [0.495, '#2a2054'],
      [0.505, '#070a1c'],
      [1, '#070a1c'],
    ]),
  )
  const stars = starField(env.low ? 700 : 1300, 31, ['#ffffff', '#cdd9ff'])
  const clouds = cloudLayer(17, new THREE.Color(0.46, 0.37, 0.52), 0.42, env.low)
  scene.add(stars, clouds)
  // 四面的天边都被城市的灯光映亮
  for (let k = 0; k < 6; k++) {
    const haze = glowSprite(dot, 0xff9a58, 0.12, 1)
    haze.position.copy(polar((k / 6) * TAU, 390, 12))
    haze.scale.set(420, 110, 1)
    haze.renderOrder = -6
    haze.layers.set(UNREFLECTED)
    scene.add(haze)
  }
  // 城市背后的山，隐隐约约的两层
  scene.add(
    inkRange(
      [
        { radius: 620, foot: -10, peak: 96, ridge: new THREE.Color(0.014, 0.012, 0.045), mist: new THREE.Color(0.05, 0.03, 0.075) },
        { radius: 540, foot: -10, peak: 62, ridge: new THREE.Color(0.008, 0.008, 0.03), mist: new THREE.Color(0.055, 0.032, 0.07) },
      ],
      23,
      env.low,
    ),
  )
  const beams = Array.from({ length: env.low ? 3 : 5 }, (_, k) => {
    const beam = searchlight()
    beam.position.copy(polar(0.4 + (k / 5) * TAU, SHORE + 34, 24))
    scene.add(beam)
    return beam
  })

  // ---------- 岛、城、湖 ----------
  const signs: GlowSpot[] = []
  const tower = buildTower(year, steady, beacons)
  const plaza = buildPlaza(shared, signs)
  const city = buildCity(shared)
  const lake = buildLake(shared)
  scene.add(tower.group, plaza.group, city.group, lake.group)
  scene.add(makeWater(1000, 1000, 0x02040b, time, env.low))
  const signLights = glowPoints(signs, dot, uniforms)
  const signGain = gainOf(signLights)
  scene.add(glowPoints(steady, dot, uniforms), glowPoints(twinkle, dot, uniforms, 0.75), glowPoints(beacons, dot, uniforms, 1), signLights)

  // ---------- 烟花和雪 ----------
  const fireworks = new Fireworks3D(dot, PALETTE, env.low)
  const flashes = new BurstLights(env.low ? 2 : 3, 340)
  fireworks.onBurst = (x, y, z, color, scale) => {
    flashes.flash(x, y, z, color, 1500)
    burstSound(x, y, z, scale, view, 150)
  }
  const snow = new SnowField(env.low ? 700 : 1500, new THREE.Vector3(70, 40, 70), dot)
  scene.add(fireworks.sparks.points, ...flashes.lights, snow.points)

  const from = new THREE.Vector3()
  const to = new THREE.Vector3()
  /** 离 target 最近的那条驳船 */
  const nearestBarge = (target: THREE.Vector3) => {
    let best = BARGES[0]
    for (const barge of BARGES) if (barge.distanceToSquared(target) < best.distanceToSquared(target)) best = barge
    return from.set(best.x + (Math.random() - 0.5) * 8, best.y, best.z + (Math.random() - 0.5) * 4)
  }
  /** 从离得最近的驳船上放一发，在 target 炸开 */
  const launch = (target: THREE.Vector3, scale: number, kind: FireworkKind | null = null) => fireworks.launch(nearestBarge(target), target, scale, kind)
  /** 画面上的一点（-1..1）对应的方向上，离镜头 distance 远的地方 */
  const skyPoint = (camera: THREE.PerspectiveCamera, x: number, y: number, distance: number) => {
    to.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(distance).add(camera.position)
    to.y = THREE.MathUtils.clamp(to.y, 44, 112)
    return to
  }
  /** 在画面上的一点放一发拼图案的烟花。share 是图案的高度占画面高度的几成 */
  const launchPattern = (camera: THREE.PerspectiveCamera, x: number, y: number, dots: [number, number][], share: number, color: number) => {
    const target = skyPoint(camera, x, y, 235)
    fireworks.launchPattern(nearestBarge(target), target, dots, camera, patternSize(camera, 235, dots, share), new THREE.Color(color).multiplyScalar(1.35))
  }
  /** 一排齐射：同一种花型，从左到右依次炸开。返回值是给时间表用的 */
  const volley = (camera: THREE.PerspectiveCamera, at: number, kind: FireworkKind, shells: number, height: number, scale: number): [number, () => void][] =>
    Array.from({ length: shells }, (_, i) => [
      at + i * 0.2,
      () => launch(skyPoint(camera, ((i + 0.5) / shells) * 1.7 - 0.85, height + Math.sin((i / Math.max(1, shells - 1)) * Math.PI) * 0.18, 230), scale, kind),
    ])

  let launchIn = 0.8
  let volleyIn = 7
  /** 正在放的一排齐射 */
  let salvo: Cues | null = null
  let view: THREE.PerspectiveCamera | null = null
  const volleyKinds: FireworkKind[] = ['chrysanthemum', 'willow', 'palm', 'double', 'saturn', 'peony']
  const gold = new THREE.Color(1.9, 1.3, 0.5)
  const silver = new THREE.Color(1.5, 1.6, 1.9)
  const spot = new THREE.Vector3()

  // ---------- 零点 ----------
  /** 最后十秒的“屏住呼吸”有多深、终场的余兴还剩多少（都是 0 到 1） */
  let hush = 0
  let glory = 0
  let cues: Cues | null = null
  /** 上一帧读秒读到几，用来在每一秒开头敲一下 */
  let lastDigit = 0
  /** 悬索桥上的火瀑布还要淌多久 */
  let fallsLeft = 0
  const sans = "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Helvetica Neue', Arial, sans-serif"
  const patterns = {
    year: textDots(year, 900, "'Arial Black', 'Helvetica Neue', Arial, sans-serif", 9),
    words: [...'新年快乐'].map((char) => textDots(char, 600, sans, 16)),
    heart: shapeDots('heart'),
    star: shapeDots('star'),
  }
  /** 敲一下钟：钟面一亮，一圈金色的火星从钟室荡开 */
  const toll = (power: number) => {
    tower.chime()
    soundAt('bell', spot.set(0, tower.dialY, 0), view, 150, power)
    const count = env.low ? 36 : 70
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU
      fireworks.sparks.emit(spot.set(0, tower.dialY, 0), Math.sin(a) * 24 * power, Math.random() * 3, Math.cos(a) * 24 * power, gold, 1, 0.7, 1, 1, 1.4)
    }
  }
  /** 钟楼顶上朝四面八方喷出一圈彗星 */
  const crown = (count: number, color: THREE.Color, lean: number) => {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * TAU + lean
      fireworks.comet(spot.set(Math.sin(a) * 4.6, tower.top - 14, Math.cos(a) * 4.6), Math.sin(a) * 15, 25 + Math.random() * 4, Math.cos(a) * 15, color, 2.3)
    }
  }

  return {
    scene,
    exposure: 1,
    bloom: { strength: 0.4, radius: 0.55, threshold: 1 },

    frame(view: ViewInfo): Framing {
      // 钟楼连同脚下的广场。竖屏时镜头先绕到摩天轮落在钟楼旁边的角度
      return frameHero(view, { width: 36, up: 32.5, down: 31.5, lookY: GROUND + 28, eyeY: 21, orbit: ORBIT, tallAzimuth: 0.62 })
    },

    update(dt: number, t: number, ctx: FrameContext) {
      view = ctx.camera
      time.value = t
      uniforms.uScale.value = ctx.pointScale
      const starUniforms = (stars.material as THREE.ShaderMaterial).uniforms
      starUniforms.uTime.value = t
      starUniforms.uPixelRatio.value = ctx.pixelRatio
      clouds.rotation.y = t * 0.0025

      // ---- 零点前后的气氛 ----
      // 最后十秒全城屏住呼吸：烟花停了，喷泉落下去，探照灯一齐打向钟楼，大屏幕上是读秒
      hush += ((ctx.countdown !== null ? 1 : 0) - hush) * Math.min(1, dt * 2.5)
      cues?.update(dt)
      salvo?.update(dt)
      glory = cues?.running ? 1 : Math.max(0, glory - dt / 10)
      const lively = Math.max(glory, ctx.party ? 0.5 : 0)
      const digit = ctx.countdown === null ? 0 : Math.ceil(ctx.countdown)
      if (digit !== lastDigit) {
        lastDigit = digit
        city.showOnScreen(digit ? String(digit) : null)
        if (digit) tower.tick()
      }
      // 写着年份的灯牌：零点前暗着，零点一到亮起来，之后随着节拍明灭
      signGain.value = (1 - 0.88 * hush) * (1 + lively * (0.7 + 0.5 * Math.sin(t * 6)))
      lake.lift = -0.5 * hush + 0.3 * lively

      tower.update(dt, t)
      city.update(dt, hush, lively, ctx.countdown, flashes)
      // 人群跟着场面走：平时三三两两举着手机，零点一到都举起手来
      plaza.cheer.value += (Math.max(glory, ctx.party ? 0.35 : 0) - plaza.cheer.value) * Math.min(1, dt * 2)
      lake.update(dt)
      beams.forEach((beam, k) => {
        // 平时各自慢慢地扫；读秒时都收拢，打向钟楼的上空；零点之后扫得飞快
        const speed = 1 + 2.4 * lively
        const swingX = 0.5 * Math.sin(t * 0.21 * speed + k * 1.3)
        const swingZ = 0.5 * Math.sin(t * 0.17 * speed + k * 2.1)
        // 光柱沿着自己的 +y 伸出去：先朝后仰（绕 x 轴），再转到背对湖心的方向（绕 y 轴），就指向钟楼的上空
        const inward = Math.atan2(beam.position.x, beam.position.z)
        beam.rotation.set(THREE.MathUtils.lerp(swingX, -1.2, hush), inward * hush, THREE.MathUtils.lerp(swingZ, 0, hush), 'YXZ')
      })

      if (!ctx.quiet && dt > 0 && hush < 0.3) {
        if (!cues?.running) {
          // 零星的烟花：落在画面上半部随便哪里。节日当天放得更勤
          launchIn -= dt
          if (launchIn <= 0) {
            launch(skyPoint(ctx.camera, Math.random() * 1.8 - 0.9, 0.1 + Math.random() * 0.8, 170 + Math.random() * 110), 1.5 + Math.random() * 0.9)
            launchIn = (0.5 + Math.random() * 1.1) * (env.low ? 1.7 : 1) * (ctx.party ? 0.6 : 1)
          }
          // 隔一阵来一排齐射
          volleyIn -= dt
          if (volleyIn <= 0) {
            salvo = new Cues(volley(ctx.camera, 0, volleyKinds[Math.floor(Math.random() * volleyKinds.length)], env.low ? 4 : 6, 0.35 + Math.random() * 0.35, 1.9))
            salvo.start()
            volleyIn = (10 + Math.random() * 7) * (ctx.party ? 0.6 : 1)
          }
        }
        // 驳船上轮流喷起金色和银色的火树；终场时一齐喷
        BARGES.forEach((barge, k) => {
          if (glory > 0.5 || Math.sin(t * 0.45 + k * 1.05) > 0.6) fireworks.spout(barge, k % 2 ? silver : gold, glory > 0.5 ? 22 : 15, env.low ? 1 : 2)
        })
      }
      // 悬索桥上淌下来的火瀑布
      if (fallsLeft > 0 && dt > 0) {
        fallsLeft -= dt
        fireworks.curtain(city.bridgeSpan[0], city.bridgeSpan[1], gold, env.low ? 6 : 16)
      }
      fireworks.update(dt, ctx.pointScale)
      flashes.update(dt)
      snow.update(dt, t, 0.4 + ctx.wind * 0.02, 0.1, 0.8 - 0.5 * hush, ctx.camera.position, ctx.pointScale)
    },

    tap(ray: THREE.Raycaster) {
      // 点钟楼：报时
      if (ray.intersectObjects(tower.solid, false).length) {
        const beijing = new Date(now() + 8 * 3_600_000)
        emitSceneEvent({ type: 'notice', text: `当——现在是北京时间 ${beijing.getUTCHours()}:${String(beijing.getUTCMinutes()).padStart(2, '0')}` })
        toll(0.92)
        return
      }
      // 点摩天轮：换一种灯光
      if (ray.intersectObject(city.wheel.hit, false).length) {
        emitSceneEvent({ type: 'notice', text: `摩天轮：${city.wheel.next()}` })
        return
      }
      // 点电视塔：也换一种灯光，从塔脚一路铺到塔尖
      if (ray.intersectObject(city.tv.hit, false).length) {
        emitSceneEvent({ type: 'notice', text: `电视塔：${city.tv.next()}` })
        return
      }
      const { origin, direction } = ray.ray
      // 点湖面：喷泉蹿高一阵
      if (direction.y < -0.03 && Math.hypot(origin.x - (direction.x * origin.y) / direction.y, origin.z - (direction.z * origin.y) / direction.y) < SHORE) {
        lake.surge()
        return
      }
      // 点夜空：烟花就在那个方向上炸开
      ray.ray.at(ORBIT + 40 + Math.random() * 90, to)
      to.y = THREE.MathUtils.clamp(to.y, 44, 112)
      launch(to, 1.7 + Math.random() * 0.6)
    },

    finale() {
      const camera = view
      if (!camera) return
      const few = env.low ? 0.5 : 1
      const list: [number, () => void][] = [
        // 零点整：钟声响起，灯牌亮起，喷泉冲天，湖上的驳船一齐开火
        [
          0,
          () => {
            glory = 1
            fallsLeft = 0
            // 广场上的人群欢呼起来
            playSound('cheer')
            lake.surge()
            city.wheel.next()
            city.tv.flare()
            crown(env.low ? 8 : 16, gold, 0)
            for (const barge of BARGES) {
              fireworks.launch(spot.copy(barge), to.set(barge.x * 0.9, 70 + Math.random() * 18, barge.z * 0.9), 2.3, 'chrysanthemum')
            }
          },
        ],
        // 拼出来的年份
        [1.4, () => launchPattern(camera, 0, 0.56, patterns.year, 0.2, 0xffc857)],
        // 悬索桥上的火瀑布淌十几秒
        [3, () => (fallsLeft = 13)],
        [9.5, () => launchPattern(camera, -0.45, 0.6, patterns.heart, 0.2, 0xff7eb6)],
        [9.9, () => launchPattern(camera, 0.45, 0.6, patterns.star, 0.2, 0xffe7a8)],
        ...volley(camera, 6, 'willow', Math.round(7 * few) + 1, 0.42, 2),
        ...volley(camera, 12.5, 'saturn', Math.round(6 * few) + 1, 0.5, 1.9),
        ...volley(camera, 18, 'palm', Math.round(7 * few) + 1, 0.4, 2.1),
        [21, () => launchPattern(camera, 0, 0.6, patterns.year, 0.22, 0x6fb3ff)],
        [13, () => playSound('cheer', { volume: 0.7 })],
        [34, () => playSound('cheer', { volume: 0.9 })],
        ...volley(camera, 24, 'double', Math.round(7 * few) + 1, 0.46, 2),
        ...volley(camera, 29, 'chrysanthemum', Math.round(8 * few) + 1, 0.4, 2.2),
        [37, () => crown(env.low ? 8 : 16, gold, 0.2)],
        [38.5, () => launchPattern(camera, 0, 0.58, patterns.year, 0.24, 0xffc857)],
        [45, () => (volleyIn = 6)],
      ]
      // 十二下钟声，一秒一下；钟楼顶上跟着喷出一圈圈彗星，金银相间
      for (let k = 0; k < 12; k++) {
        list.push([k, () => toll(1)])
        if (k > 0) list.push([k + 0.5, () => crown(env.low ? 4 : 8, k % 2 ? silver : gold, k * 0.39)])
      }
      // “新年快乐”：宽屏上四个字一字排开，手机上一个字一个字地放
      patterns.words.forEach((dots, i) => {
        if (env.low) list.push([14.5 + i * 1.5, () => launchPattern(camera, 0, 0.6, dots, 0.2, 0xffc857)])
        else list.push([4 + i * 0.3, () => launchPattern(camera, (i - 1.5) * 0.36, 0.62, dots, 0.15, 0xffc857)])
      })
      // 喷泉一阵一阵地蹿高，摩天轮和电视塔轮着换花样
      for (let at = 2.5; at < 40; at += 2.5) list.push([at, () => lake.surge()])
      for (let at = 5; at < 40; at += 5) list.push([at, () => void city.wheel.next()])
      for (let at = 7.5; at < 40; at += 5) list.push([at, () => void city.tv.next()])
      // 满天零星的烟花，越到后面越密
      for (let at = 2; at < 33; at += (at < 20 ? 0.7 : 0.45) / few) {
        list.push([at + Math.random() * 0.3, () => launch(skyPoint(camera, Math.random() * 1.9 - 0.95, 0.1 + Math.random() * 0.85, 170 + Math.random() * 110), 1.5 + Math.random() * 0.9)])
      }
      // 压轴：四秒里几十发金色的菊花和垂柳一齐升空
      for (let i = 0; i < Math.round(34 * few); i++) {
        list.push([
          33.5 + Math.random() * 4,
          () => launch(skyPoint(camera, Math.random() * 1.9 - 0.95, 0.15 + Math.random() * 0.8, 180 + Math.random() * 100), 2 + Math.random() * 0.7, i % 3 ? 'chrysanthemum' : i % 2 ? 'willow' : 'strobe'),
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
