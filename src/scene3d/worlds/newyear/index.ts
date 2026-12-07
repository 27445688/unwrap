import * as THREE from 'three'
import { now } from '../../../lib/clock'
import { emitSceneEvent } from '../../../scene/events'
import { seeded } from '../../../scene/util'
import { SnowField, TAU, TONE, cloudLayer, disposeScene, glowPoints, glowSprite, gradientDome, polar, starField, type GlowSpot } from '../../common'
import { BurstLights, Fireworks3D, type FireworkKind } from '../../fireworks'
import { frameHero, type FrameContext, type Framing, type ViewInfo, type World, type WorldEnv } from '../../stage'
import { softDot } from '../../textures'
import { makeWater } from '../../water'
import { buildCity } from './city'
import { BARGES, buildLake } from './lake'
import { GROUND, ORBIT, SHORE } from './layout'
import { buildPlaza } from './plaza'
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
  const shared = { low: env.low, rng, dot, steady, twinkle, beacons, uniforms }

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
  const clouds = cloudLayer(17, new THREE.Color(0.42, 0.34, 0.5), 0.3, env.low)
  scene.add(stars, clouds)
  // 四面的天边都被城市的灯光映亮
  for (let k = 0; k < 6; k++) {
    const haze = glowSprite(dot, 0xff9a58, 0.12, 1)
    haze.position.copy(polar((k / 6) * TAU, 390, 12))
    haze.scale.set(420, 110, 1)
    haze.renderOrder = -6
    scene.add(haze)
  }
  const beams = Array.from({ length: env.low ? 3 : 5 }, (_, k) => {
    const beam = searchlight()
    beam.position.copy(polar(0.4 + (k / 5) * TAU, SHORE + 34, 24))
    scene.add(beam)
    return beam
  })

  // ---------- 岛、城、湖 ----------
  const tower = buildTower(steady, beacons)
  const plaza = buildPlaza(env.low, rng, dot, steady, twinkle)
  const city = buildCity(shared)
  const lake = buildLake(shared)
  scene.add(tower.group, plaza, city.group, lake.group)
  scene.add(makeWater(1000, 1000, 0x02040b, time, env.low))
  scene.add(glowPoints(steady, dot, uniforms), glowPoints(twinkle, dot, uniforms, 0.75), glowPoints(beacons, dot, uniforms, 1))

  // ---------- 烟花和雪 ----------
  const fireworks = new Fireworks3D(dot, PALETTE, env.low)
  const flashes = new BurstLights(env.low ? 2 : 3, 340)
  fireworks.onBurst = (x, y, z, color) => flashes.flash(x, y, z, color, 1500)
  const snow = new SnowField(env.low ? 700 : 1500, new THREE.Vector3(70, 40, 70), dot)
  scene.add(fireworks.sparks.points, ...flashes.lights, snow.points)

  const from = new THREE.Vector3()
  const to = new THREE.Vector3()
  /** 从离得最近的驳船上放一发，在 target 炸开 */
  const launch = (target: THREE.Vector3, scale: number, kind: FireworkKind | null = null) => {
    let best = BARGES[0]
    for (const barge of BARGES) if (barge.distanceToSquared(target) < best.distanceToSquared(target)) best = barge
    from.set(best.x + (Math.random() - 0.5) * 8, best.y, best.z + (Math.random() - 0.5) * 4)
    fireworks.launch(from, target, scale, kind)
  }
  /** 画面上的一点（-1..1）对应的方向上，离镜头 distance 远的地方 */
  const skyPoint = (camera: THREE.PerspectiveCamera, x: number, y: number, distance: number) => {
    to.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(distance).add(camera.position)
    to.y = THREE.MathUtils.clamp(to.y, 44, 112)
    return to
  }
  let launchIn = 0.8
  let volleyIn = 7
  const queue: { at: number; x: number; y: number; distance: number; scale: number; kind: FireworkKind }[] = []
  const volleyKinds: FireworkKind[] = ['chrysanthemum', 'willow', 'palm', 'double', 'saturn', 'peony']
  const gold = new THREE.Color(1.9, 1.3, 0.5)
  const silver = new THREE.Color(1.5, 1.6, 1.9)
  const spot = new THREE.Vector3()

  return {
    scene,
    exposure: 1,
    bloom: { strength: 0.4, radius: 0.55, threshold: 1 },

    frame(view: ViewInfo): Framing {
      // 钟楼连同脚下的广场。竖屏时镜头先绕到摩天轮落在钟楼旁边的角度
      return frameHero(view, { width: 36, up: 32.5, down: 31.5, lookY: GROUND + 28, eyeY: 21, orbit: ORBIT, tallAzimuth: 0.62 })
    },

    update(dt: number, t: number, ctx: FrameContext) {
      time.value = t
      uniforms.uScale.value = ctx.pointScale
      const starUniforms = (stars.material as THREE.ShaderMaterial).uniforms
      starUniforms.uTime.value = t
      starUniforms.uPixelRatio.value = ctx.pixelRatio
      clouds.rotation.y = t * 0.0025

      tower.update(dt, t)
      city.update(dt)
      lake.update(dt)
      beams.forEach((beam, k) => beam.rotation.set(0.5 * Math.sin(t * 0.21 + k * 1.3), 0, 0.5 * Math.sin(t * 0.17 + k * 2.1)))

      if (!ctx.quiet && dt > 0) {
        // 零星的烟花：落在画面上半部随便哪里
        launchIn -= dt
        if (launchIn <= 0) {
          launch(skyPoint(ctx.camera, Math.random() * 1.8 - 0.9, 0.1 + Math.random() * 0.8, 170 + Math.random() * 110), 1.5 + Math.random() * 0.9)
          launchIn = (0.5 + Math.random() * 1.1) * (env.low ? 1.7 : 1)
        }
        // 隔一阵来一排齐射：同一种花型，从左到右依次炸开
        volleyIn -= dt
        if (volleyIn <= 0) {
          const kind = volleyKinds[Math.floor(Math.random() * volleyKinds.length)]
          const shells = env.low ? 4 : 6
          const height = 0.35 + Math.random() * 0.35
          for (let i = 0; i < shells; i++) {
            queue.push({ at: t + i * 0.22, x: ((i + 0.5) / shells) * 1.7 - 0.85, y: height + Math.sin((i / (shells - 1)) * Math.PI) * 0.18, distance: 230, scale: 1.9, kind })
          }
          volleyIn = 10 + Math.random() * 7
        }
        while (queue.length && queue[0].at <= t) {
          const shell = queue.shift()!
          launch(skyPoint(ctx.camera, shell.x, shell.y, shell.distance), shell.scale, shell.kind)
        }
        // 驳船上轮流喷起金色和银色的火树
        BARGES.forEach((barge, k) => {
          if (Math.sin(t * 0.45 + k * 1.05) > 0.6) fireworks.spout(barge, k % 2 ? silver : gold, 15, env.low ? 1 : 2)
        })
      }
      fireworks.update(dt, ctx.pointScale)
      flashes.update(dt)
      snow.update(dt, t, 0.4 + ctx.wind * 0.02, 0.1, 0.8, ctx.camera.position, ctx.pointScale)
    },

    tap(ray: THREE.Raycaster) {
      // 点钟楼：报时
      if (ray.intersectObjects(tower.solid, false).length) {
        const beijing = new Date(now() + 8 * 3_600_000)
        emitSceneEvent({ type: 'notice', text: `当——现在是北京时间 ${beijing.getUTCHours()}:${String(beijing.getUTCMinutes()).padStart(2, '0')}` })
        tower.chime()
        for (let i = 0; i < 80; i++) {
          const a = (i / 80) * TAU
          fireworks.sparks.emit(spot.set(0, tower.dialY, 0), Math.sin(a) * 22, Math.random() * 3, Math.cos(a) * 22, gold, 1, 0.7, 1, 1, 1.4)
        }
        return
      }
      // 点摩天轮：换一种灯光
      if (ray.intersectObject(city.wheel.hit, false).length) {
        emitSceneEvent({ type: 'notice', text: `摩天轮：${city.wheel.next()}` })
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

    dispose() {
      disposeScene(scene)
    },
  }
}
