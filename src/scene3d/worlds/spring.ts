import * as THREE from 'three'
import { seeded } from '../../scene/util'
import { TAU, disposeScene, glowPoints, glowSprite, gradientDome, starField, type GlowSpot } from '../common'
import { BurstLights, Fireworks3D } from '../fireworks'
import type { FrameContext, Framing, ViewInfo, World, WorldEnv } from '../stage'
import { mountainTexture, softDot } from '../textures'
import { makeWater } from '../water'

// 除夕夜的水乡：对岸是挂满灯笼的老街和一座塔，烟花升起，孔明灯慢慢飘上天

const PALETTE = [0xffc83d, 0xff4530, 0xff8a2a, 0xffe9b0, 0xff3b7a]
const BURST_Z = -80
const CAMERA_Y = 3.2
const CAMERA_Z = 10
/** 近处那几只大灯笼离镜头多远 */
const LANTERN_DEPTH = 6.5

/** 翘角的屋顶：一条先陡后缓、末端上翘的曲线绕一圈。sides 为 4 是四坡顶，8 是八角塔檐 */
function roofGeometry(sides: number): THREE.BufferGeometry {
  const profile = [
    [0.02, 1],
    [0.2, 0.74],
    [0.45, 0.42],
    [0.72, 0.16],
    [0.94, 0.02],
    [1.08, 0.05],
    [1.16, 0.13],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  const geometry = new THREE.LatheGeometry(profile, sides)
  geometry.rotateY(Math.PI / sides)
  return geometry
}

/** 民居的屋顶：两面坡，中间一条正脊，檐口上翘。沿 x 方向长 1，进深和高度都是 1，用时再缩放 */
function gableGeometry(): THREE.BufferGeometry {
  const slope: [number, number][] = [
    [0.58, 0.11],
    [0.53, 0.03],
    [0.46, 0],
    [0.34, 0.12],
    [0.2, 0.4],
    [0.07, 0.78],
    [0, 1],
  ]
  const shape = new THREE.Shape()
  shape.moveTo(slope[0][0], slope[0][1])
  for (const [z, y] of slope.slice(1)) shape.lineTo(z, y)
  for (const [z, y] of slope.slice(0, -1).reverse()) shape.lineTo(-z, y)
  // 屋面有厚度：沿原路往回走，整体低一截
  for (const [z, y] of slope.slice(1, -1)) shape.lineTo(-z, y - 0.1)
  shape.lineTo(0, 0.86)
  for (const [z, y] of slope.slice(1, -1).reverse()) shape.lineTo(z, y - 0.1)
  shape.closePath()
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false })
  // 拉伸出来是沿 z 的，转成沿 x，并把中心挪到原点
  geometry.translate(0, 0, -0.5)
  geometry.rotateY(Math.PI / 2)
  return geometry
}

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

interface HangingLantern {
  group: THREE.Group
  body: THREE.Object3D
  angle: number
  speed: number
  phase: number
}

export default function createSpring(env: WorldEnv): World {
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0x1c0706, 0.0042)
  const rng = seeded(303)
  const dot = softDot()
  const time = { value: 0 }
  const glowUniforms = { uTime: time, uScale: { value: 1 } }

  scene.add(new THREE.HemisphereLight(0x5a2a22, 0x0c0404, 0.7))
  scene.add(
    gradientDome([
      [0, '#030106'],
      [0.3, '#0d0408'],
      [0.44, '#2c0a0c'],
      [0.5, '#5c1a10'],
      [0.51, '#140404'],
      [1, '#140404'],
    ]),
  )
  const stars = starField(env.low ? 400 : 700, 64, ['#ffe2b0', '#ffffff'])
  scene.add(stars)
  const haze = glowSprite(dot, 0xff7a3a, 0.2, 1)
  haze.position.set(0, 12, -210)
  haze.scale.set(460, 100, 1)
  haze.renderOrder = -6
  scene.add(haze)

  const hills = new THREE.Mesh(
    new THREE.CylinderGeometry(300, 300, 60, 96, 1, true),
    new THREE.MeshBasicMaterial({
      map: mountainTexture(),
      color: new THREE.Color(0.5, 0.26, 0.24),
      transparent: true,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    }),
  )
  hills.position.y = 20
  hills.renderOrder = -2
  scene.add(hills)

  // ---------- 对岸 ----------
  const spots: GlowSpot[] = []
  // 墙面带一点自发光：被满街的灯笼映成暖色
  const wall = new THREE.MeshStandardMaterial({ color: 0x6e5d52, roughness: 0.9, emissive: 0x3a1c10, emissiveIntensity: 0.55 })
  const tile = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.65, side: THREE.DoubleSide })
  const stone = new THREE.MeshStandardMaterial({ color: 0x191312, roughness: 0.95 })
  const gable = gableGeometry()
  const box = new THREE.BoxGeometry(1, 1, 1)

  const quay = new THREE.Mesh(new THREE.BoxGeometry(460, 2.2, 8), stone)
  quay.position.set(0, 1.1, -98)
  scene.add(quay)

  // 一栋翘角屋檐的房子：亮着灯的窗，檐下挂红灯笼
  const house = (x: number, z: number, w: number, d: number, h: number, lit: boolean) => {
    const body = new THREE.Mesh(box, wall)
    body.position.set(x, 2.2 + h / 2, z)
    body.scale.set(w, h, d)
    const roof = new THREE.Mesh(gable, tile)
    roof.position.set(x, 2.2 + h, z)
    roof.scale.set(w * 1.1, 1.6 + h * 0.22, d * 1.25)
    scene.add(body, roof)
    if (!lit) return
    const front = z + d / 2 + 0.2
    const windows = Math.max(1, Math.round(w / 4.5))
    for (let k = 0; k < windows; k++) {
      spots.push({ p: new THREE.Vector3(x + ((k + 0.5) / windows - 0.5) * w * 0.8, 2.2 + h * 0.5, front), color: 0xffb45a, size: 2 })
    }
    for (const side of [-1, 1]) {
      spots.push({ p: new THREE.Vector3(x + side * w * 0.5, 2.2 + h * 0.86, z + d * 0.68), color: 0xff3020, size: 1.5 })
    }
  }
  for (let x = -200; x < 200; ) {
    const w = 10 + rng() * 9
    house(x + w / 2, -122 - rng() * 5, w, 9, 6 + rng() * 4, false)
    x += w + 1 + rng() * 3
  }
  for (let x = -200; x < 200; ) {
    const w = 9 + rng() * 8
    // 给塔和桥留出位置
    house(x + w / 2, -104 - rng() * 3, w, 8, 3.6 + rng() * 2.4, true)
    // （塔在更靠前的小岛上，不占这一排的位置）
    x += w + 1.2 + rng() * 3.5
  }

  // 沿岸一串串红灯笼，两根杆子之间微微下垂
  for (let x = -198; x < 198; x += 18) {
    for (let k = 0; k <= 12; k++) {
      const u = k / 12
      spots.push({ p: new THREE.Vector3(x + u * 18, 6.6 - Math.sin(u * Math.PI) * 1.3, -94.6), color: 0xff3a22, size: 1.15 })
    }
  }

  // 八角塔，立在离岸不远的一座小岛上
  const TX = 28
  const TZ = -84
  const TS = 1.15
  const tower = new THREE.Group()
  const eave = roofGeometry(8)
  const red = new THREE.MeshStandardMaterial({ color: 0x6a1812, roughness: 0.8, emissive: 0x3a0a06, emissiveIntensity: 0.9 })
  const base = new THREE.Mesh(new THREE.CylinderGeometry(8.4, 9.4, 1.6, 12), stone)
  base.position.y = 0.8
  tower.add(base)
  let y = 1.6
  for (let i = 0; i < 6; i++) {
    const r = 4.6 * (1 - i * 0.1)
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r * 0.86, 2.5, 8), red)
    body.position.y = y + 1.25
    const roof = new THREE.Mesh(eave, tile)
    roof.position.y = y + 2.5
    roof.scale.set(r * 1.18, 1.25, r * 1.18)
    tower.add(body, roof)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU
      // 每层八个檐角各挂一盏小灯笼，每面一扇亮着的窗
      spots.push({
        p: new THREE.Vector3(TX + Math.cos(a) * r * 1.34 * TS, (y + 2.56) * TS, TZ + Math.sin(a) * r * 1.34 * TS),
        color: 0xff3a22,
        size: 1.25,
      })
      const b = a + Math.PI / 8
      spots.push({
        p: new THREE.Vector3(TX + Math.cos(b) * r * 0.86 * TS, (y + 1.2) * TS, TZ + Math.sin(b) * r * 0.86 * TS),
        color: 0xffb45a,
        size: 1.1,
      })
    }
    y += 3.25
  }
  const finial = new THREE.Mesh(
    new THREE.ConeGeometry(0.5, 4.2, 8),
    new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.35, metalness: 0.9, emissive: 0x6a3a08 }),
  )
  finial.position.y = y + 1.8
  tower.add(finial)
  tower.position.set(TX, 0, TZ)
  tower.scale.setScalar(TS)
  scene.add(tower)

  // 石拱桥，桥栏上一溜灯笼
  const arch = new THREE.Mesh(new THREE.TorusGeometry(10, 1.1, 6, 28, Math.PI), stone)
  arch.position.set(-34, 0.4, -88)
  arch.scale.set(1.5, 0.62, 1.6)
  scene.add(arch)
  for (let k = 1; k < 12; k++) {
    const a = (k / 12) * Math.PI
    spots.push({ p: new THREE.Vector3(-34 + Math.cos(a) * 15, 0.4 + Math.sin(a) * 6.2 + 1.9, -86.4), color: 0xff3a22, size: 1.15 })
  }
  scene.add(glowPoints(spots, dot, glowUniforms))

  const water = makeWater(620, 134, 0x0b0303, time, env.low)
  water.position.set(0, 0, -27)
  scene.add(water)

  // ---------- 近处垂下来的大灯笼 ----------
  const lanternRed = new THREE.MeshStandardMaterial({ color: 0xd92a16, roughness: 0.55, emissive: 0xff2a10, emissiveIntensity: 1.1 })
  const brass = new THREE.MeshStandardMaterial({ color: 0xe0b04a, roughness: 0.35, metalness: 0.9, emissive: 0x5a3408 })
  const ribs = new THREE.LineBasicMaterial({ color: 0x8a1408 })
  const fu = new THREE.MeshBasicMaterial({ map: fuTexture(), transparent: true, depthWrite: false, color: new THREE.Color(1.5, 1.3, 0.8) })
  const hanging: HangingLantern[] = []
  const makeLantern = (size: number): HangingLantern => {
    const group = new THREE.Group()
    const body = new THREE.Group()
    const shell = new THREE.Mesh(new THREE.SphereGeometry(size, 24, 16), lanternRed)
    shell.scale.y = 0.84
    body.add(shell)
    for (let k = 0; k < 6; k++) {
      // 竖着的几道竹篾
      const rib = new THREE.Line(new THREE.BufferGeometry().setFromPoints(new THREE.EllipseCurve(0, 0, size * 1.005, size * 0.845).getPoints(24).map((p) => new THREE.Vector3(p.x, p.y, 0))), ribs)
      rib.rotation.y = (k / 6) * Math.PI
      body.add(rib)
    }
    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.36, size * 0.36, size * 0.14, 16), brass)
      cap.position.y = side * size * 0.84
      body.add(cap)
    }
    const tassel = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.035, size * 0.11, size * 0.95, 8), new THREE.MeshStandardMaterial({ color: 0xc81e12, roughness: 0.8 }))
    tassel.position.y = -size * 1.45
    const knot = new THREE.Mesh(new THREE.SphereGeometry(size * 0.1, 8, 6), brass)
    knot.position.y = -size * 0.98
    const label = new THREE.Mesh(new THREE.PlaneGeometry(size * 1.05, size * 1.05), fu)
    label.position.z = size * 1.01
    const glow = glowSprite(dot, 0xff4a22, 0.42, size * 5.2)
    glow.renderOrder = 2
    body.add(tassel, knot, label, glow)
    const rope = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -1, 0)]),
      new THREE.LineBasicMaterial({ color: 0xc89a48 }),
    )
    group.add(rope, body)
    group.userData.rope = rope
    scene.add(group)
    return { group, body, angle: 0, speed: 0, phase: rng() * TAU }
  }
  for (let i = 0; i < 4; i++) hanging.push(makeLantern(i < 2 ? 0.46 : 0.36))

  // ---------- 孔明灯 ----------
  const skyCount = env.low ? 16 : 30
  const skyLanterns = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.62, 0.46, 1.15, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 0.5, 0.14), side: THREE.DoubleSide }),
    skyCount + 24,
  )
  skyLanterns.frustumCulled = false
  const floaters: { p: THREE.Vector3; rise: number; phase: number }[] = []
  for (let i = 0; i < skyCount; i++) {
    floaters.push({
      p: new THREE.Vector3((rng() - 0.5) * 170, 6 + rng() * 70, -70 - rng() * 70),
      rise: 0.7 + rng() * 0.8,
      phase: rng() * TAU,
    })
  }
  scene.add(skyLanterns)
  const matrix = new THREE.Matrix4()

  // ---------- 烟花 ----------
  const fireworks = new Fireworks3D(dot, PALETTE, env.low)
  const flashes = new BurstLights(3, 190)
  fireworks.onBurst = (x, fy, z, color) => flashes.flash(x, fy, z, color, 600)
  scene.add(fireworks.sparks.points, ...flashes.lights)

  let tall = false
  let spreadX = 40
  let topY = 34
  let launchIn = 0.8
  const from = new THREE.Vector3()
  const to = new THREE.Vector3()
  const launch = (x: number, burstY: number) => {
    to.set(x, burstY, BURST_Z + (Math.random() - 0.5) * 16)
    from.set(x + (Math.random() - 0.5) * 8, 3, -112)
    fireworks.launch(from, to)
  }
  const hit = new THREE.Vector3()
  const pickable = hanging.map((lantern) => lantern.body)

  return {
    scene,
    exposure: 1,
    bloom: { strength: 0.42, radius: 0.55, threshold: 1 },

    frame(view: ViewInfo): Framing {
      const aspect = view.width / view.height
      tall = aspect < 0.8
      const fov = tall ? 62 : 46
      const lookY = tall ? 26.5 : 22.2
      const pitch = Math.atan2(lookY - CAMERA_Y, 110)
      const half = THREE.MathUtils.degToRad(fov) / 2
      const distance = CAMERA_Z - BURST_Z
      spreadX = Math.tan(half) * aspect * distance
      topY = CAMERA_Y + Math.tan(pitch + half - 0.2) * distance
      // 竖屏时镜头略偏右，塔才进得了画面
      const azimuth = tall ? -0.17 : 0

      // 大灯笼挂在画面上方两侧：按当前视野算出它们在世界里的位置
      const halfWidth = Math.tan(half) * aspect * LANTERN_DEPTH
      // 竖屏只留两只，缩小后挂在节日名两侧的空处；另外两只挪到画面外
      const layout: [x: number, top: number][] = tall
        ? [
            [-0.97, 0.2],
            [0.97, 0.165],
            [-9, 0],
            [9, 0],
          ]
        : [
            [-0.86, 0.3],
            [0.86, 0.24],
            [-0.66, 0.15],
            [0.67, 0.13],
          ]
      hanging.forEach((lantern, i) => {
        const [fx, top] = layout[i]
        // 屏幕上自上而下 top 处，对应的仰角
        const elevation = pitch + (0.5 - top) * THREE.MathUtils.degToRad(fov)
        const x = fx * halfWidth
        const bodyY = CAMERA_Y + Math.tan(elevation) * LANTERN_DEPTH
        const hook = bodyY + 5
        // 先放在镜头正前方，再跟着镜头的朝向转过去
        lantern.group.position.set(
          x * Math.cos(azimuth) - LANTERN_DEPTH * Math.sin(azimuth),
          hook,
          CAMERA_Z - LANTERN_DEPTH * Math.cos(azimuth) - x * Math.sin(azimuth),
        )
        lantern.group.rotation.y = azimuth
        lantern.body.scale.setScalar(tall ? 0.62 : 1)
        lantern.body.position.y = bodyY - hook
        ;(lantern.group.userData.rope as THREE.Line).scale.y = hook - bodyY
      })

      return {
        fov,
        pivot: new THREE.Vector3(0, CAMERA_Y, CAMERA_Z),
        eye: new THREE.Vector3(0, 0, 0),
        look: new THREE.Vector3(0, lookY - CAMERA_Y, -110),
        shiftX: 0,
        shiftY: 0,
        azimuth,
        range: 0.36,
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
          if (tall) launch(18 + (Math.random() * 2 - 1) * spreadX * 0.7, 16 + Math.random() * 9)
          else launch(side * spreadX * (0.34 + Math.random() * 0.5), 20 + Math.random() * (topY - 20))
          launchIn = (0.9 + Math.random() * 1.6) * (env.low ? 1.5 : 1)
        }
      }
      fireworks.update(dt, ctx.pointScale)
      flashes.update(dt)

      // 孔明灯慢慢往上飘，飘出画面的从岸边重新放
      floaters.forEach((f, i) => {
        f.p.y += f.rise * dt
        f.p.x += Math.sin(t * 0.3 + f.phase) * 0.25 * dt + ctx.wind * 0.004 * dt
        if (f.p.y > 82) {
          f.p.set((Math.random() - 0.5) * 170, 4, -70 - Math.random() * 70)
        }
        skyLanterns.setMatrixAt(i, matrix.makeTranslation(f.p.x, f.p.y, f.p.z))
      })
      skyLanterns.count = floaters.length
      skyLanterns.instanceMatrix.needsUpdate = true

      for (const lantern of hanging) {
        lantern.speed += (-lantern.angle * 9 - lantern.speed * 0.7) * dt
        lantern.angle += lantern.speed * dt
        lantern.group.rotation.z = lantern.angle + 0.035 * Math.sin(t * 0.9 + lantern.phase) + ctx.wind * 0.0009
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
        if (lantern) lantern.speed += Math.random() < 0.5 ? 2.4 : -2.4
        return
      }
      const { origin, direction } = ray.ray
      if (direction.z >= -0.05) return
      if (direction.y > 0.1) {
        // 点夜空：放烟花
        const k = (BURST_Z - origin.z) / direction.z
        launch(origin.x + direction.x * k, THREE.MathUtils.clamp(origin.y + direction.y * k, 12, 80))
      } else if (floaters.length < skyCount + 24) {
        // 点水面或岸边：从那里放起三盏孔明灯
        const k = direction.y < -0.001 ? -origin.y / direction.y : 90
        hit.copy(origin).addScaledVector(direction, Math.min(k, 100))
        for (let i = 0; i < 3; i++) {
          floaters.push({
            p: new THREE.Vector3(hit.x + (Math.random() - 0.5) * 6, 1.5 + i * 1.6, hit.z + (Math.random() - 0.5) * 6),
            rise: 1.3 + Math.random() * 0.8,
            phase: Math.random() * TAU,
          })
        }
      }
    },

    dispose() {
      disposeScene(scene)
    },
  }
}
