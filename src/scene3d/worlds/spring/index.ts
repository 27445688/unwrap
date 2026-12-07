import * as THREE from 'three'
import { emitSceneEvent } from '../../../scene/events'
import { seeded } from '../../../scene/util'
import { SnowField, TAU, cloudLayer, disposeScene, glowPoints, glowSprite, gradientDome, polar, starField, type GlowSpot } from '../../common'
import { BurstLights, Fireworks3D, type FireworkKind } from '../../fireworks'
import { frameHero, type FrameContext, type Framing, type ViewInfo, type World, type WorldEnv } from '../../stage'
import { mountainTexture, softDot } from '../../textures'
import { makeWater } from '../../water'
import { buildDragon } from './dragon'
import { buildIsland } from './island'
import { buildLake } from './lake'
import { GROUND, ORBIT, SHORE, TERRACE } from './layout'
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
  const lake = buildLake({ low: env.low, rng, dot, steady, uniforms })
  scene.add(pagoda.group, island.group, dragon.group, buildTown({ low: env.low, rng, steady, twinkle }), lake.group)
  scene.add(makeWater(1000, 1000, 0x0b0303, time, env.low))
  scene.add(glowPoints(steady, dot, uniforms), glowPoints(twinkle, dot, uniforms, 0.6))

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
  const skyLanterns = skyLanternMesh(drifting + released)
  /** 孔明灯从哪里升起来：湖面上随便哪里，但让开镜头绕行的那一圈，免得一盏灯糊在眼前 */
  const adrift = (random: () => number, y: number) => polar(random() * TAU, random() < 0.55 ? 20 + random() * 62 : ORBIT + 20 + random() * 60, y)
  const floaters = Array.from({ length: drifting }, () => ({
    p: adrift(rng, 6 + rng() * 100),
    rise: 0.9 + rng(),
    phase: rng() * TAU,
    size: 0.8 + rng() * 0.7,
  }))
  const lanternGlow = glowPoints(
    Array.from({ length: drifting + released }, () => ({ p: new THREE.Vector3(0, -50, 0), color: 0xff7a2a, size: 4.6 })),
    dot,
    uniforms,
  )
  scene.add(skyLanterns, lanternGlow)

  // ---------- 烟花和雪 ----------
  const fireworks = new Fireworks3D(dot, PALETTE, env.low)
  const flashes = new BurstLights(env.low ? 2 : 3, 300)
  fireworks.onBurst = (x, y, z, color) => flashes.flash(x, y, z, color, 1100)
  const snow = new SnowField(env.low ? 500 : 1100, new THREE.Vector3(60, 36, 60), dot)
  scene.add(fireworks.sparks.points, ...flashes.lights, snow.points)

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
  let launchIn = 1
  let volleyIn = 9
  const queue: { at: number; x: number; y: number; kind: FireworkKind }[] = []
  const volleyKinds: FireworkKind[] = ['chrysanthemum', 'willow', 'palm', 'peony', 'crackle']
  const gold = new THREE.Color(1.9, 1.3, 0.5)
  const fire = new THREE.Color(2.2, 1, 0.3)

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

      pagoda.update(dt)
      dragon.update(dt, t)
      lake.update(dt, t)
      island.crackers.update(dt, fireworks.sparks)

      if (!ctx.quiet && dt > 0) {
        launchIn -= dt
        if (launchIn <= 0) {
          launch(skyPoint(ctx.camera, Math.random() * 1.8 - 0.9, 0.15 + Math.random() * 0.75, 140 + Math.random() * 100), 1.3 + Math.random() * 0.8)
          launchIn = (0.8 + Math.random() * 1.5) * (env.low ? 1.6 : 1)
        }
        volleyIn -= dt
        if (volleyIn <= 0) {
          const kind = volleyKinds[Math.floor(Math.random() * volleyKinds.length)]
          const shells = env.low ? 3 : 5
          const height = 0.4 + Math.random() * 0.3
          for (let i = 0; i < shells; i++) queue.push({ at: t + i * 0.25, x: ((i + 0.5) / shells) * 1.6 - 0.8, y: height + Math.sin((i / (shells - 1)) * Math.PI) * 0.16, kind })
          volleyIn = 14 + Math.random() * 9
        }
        while (queue.length && queue[0].at <= t) {
          const shell = queue.shift()!
          launch(skyPoint(ctx.camera, shell.x, shell.y, 200), 1.7, shell.kind)
        }
      }
      fireworks.update(dt, ctx.pointScale)
      flashes.update(dt)
      snow.update(dt, t, 0.3 + ctx.wind * 0.02, 0.1, 0.7, ctx.camera.position, ctx.pointScale)

      // 孔明灯慢慢往上飘，飘高了的回到湖边重新放
      floaters.forEach((f, i) => {
        f.p.y += f.rise * dt
        f.p.x += Math.sin(t * 0.3 + f.phase) * 0.3 * dt
        if (f.p.y > 120 && i < drifting) f.p.copy(adrift(Math.random, 3))
        skyLanterns.setMatrixAt(i, matrix.compose(f.p, still, size.setScalar(f.size)))
        glowAt.setXYZ(i, f.p.x, f.p.y - 0.3 * f.size, f.p.z)
      })
      // 访客放的那几盏飘出视野就收走
      while (floaters.length > drifting && floaters[drifting].p.y > 150) floaters.splice(drifting, 1)
      for (let i = floaters.length; i < drifting + released; i++) glowAt.setY(i, -50)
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
        if (island.crackers.light(island.crackers.hits.indexOf(cracker.object as THREE.Mesh))) emitSceneEvent({ type: 'notice', text: '噼里啪啦——爆竹声中一岁除' })
        return
      }
      // 点龙头：龙跑快一阵，嘴里喷出一把火星
      if (ray.intersectObject(dragon.hit, false).length) {
        dragon.cheer()
        for (let i = 0; i < 46; i++) {
          fireworks.sparks.emit(dragon.mouth, (Math.random() - 0.5) * 9, 2 + Math.random() * 7, (Math.random() - 0.5) * 9, i % 3 ? fire : gold, 1, 0.3, 0.5 + Math.random() * 0.7, 6, 1.5)
        }
        emitSceneEvent({ type: 'notice', text: '好——龙灯舞起来了' })
        return
      }
      // 点塔：敲一下钟
      if (ray.intersectObject(pagoda.hull, false).length) {
        pagoda.ring()
        for (let i = 0; i < 90; i++) {
          const a = (i / 90) * TAU
          fireworks.sparks.emit(spot.set(0, GROUND + TERRACE + 10, 0), Math.sin(a) * 20, Math.random() * 3, Math.cos(a) * 20, gold, 1, 0.6, 1, 1, 1.4)
        }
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
      if (floaters.length >= drifting + released) floaters.splice(drifting, 3)
      for (let i = 0; i < 3; i++) {
        floaters.push({
          p: new THREE.Vector3(spot.x + (Math.random() - 0.5) * 8, 1.5 + i * 2, spot.z + (Math.random() - 0.5) * 8),
          rise: 1.6 + Math.random(),
          phase: Math.random() * TAU,
          size: 1 + Math.random() * 0.5,
        })
      }
    },

    dispose() {
      disposeScene(scene)
    },
  }
}
