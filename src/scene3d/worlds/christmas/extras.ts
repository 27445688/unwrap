import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, glowSprite, polar, stick, tinted, type GlowSpot, type Sparks } from '../../common'

// 树四周的小东西：绕着树跑的玩具火车、邮筒、篝火、凉亭、雪橇和驯鹿

const SNOW = 0xe9f0f8
const RED = 0xc21824
const GREEN = 0x0e6a4f
const GOLD = 0xd9a441
const BLACK = 0x15161a

/** 上了色、拼成一块的小物件用的材质 */
const painted = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** 一节车的轮子：每侧 count 个，沿 z 均匀排开 */
function wheels(count: number, span: number, radius: number): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = []
  for (const side of [-1, 1]) {
    for (let k = 0; k < count; k++) {
      const z = count === 1 ? 0 : (k / (count - 1) - 0.5) * span
      parts.push(tinted(new THREE.CylinderGeometry(radius, radius, 0.025, 12).rotateZ(Math.PI / 2).translate(side * 0.125, radius, z), BLACK))
      parts.push(tinted(new THREE.CylinderGeometry(radius * 0.4, radius * 0.4, 0.03, 8).rotateZ(Math.PI / 2).translate(side * 0.13, radius, z), GOLD))
    }
  }
  return parts
}

/** 火车头，车头朝 +z */
function locomotive(): THREE.BufferGeometry {
  return mergeGeometries([
    tinted(new THREE.BoxGeometry(0.24, 0.05, 0.62).translate(0, 0.1, 0), BLACK),
    tinted(new THREE.CylinderGeometry(0.09, 0.09, 0.36, 14).rotateX(Math.PI / 2).translate(0, 0.215, 0.1), RED),
    tinted(new THREE.CylinderGeometry(0.095, 0.095, 0.04, 14).rotateX(Math.PI / 2).translate(0, 0.215, 0.3), BLACK),
    tinted(new THREE.CylinderGeometry(0.042, 0.03, 0.13, 8).translate(0, 0.36, 0.22), BLACK),
    tinted(new THREE.SphereGeometry(0.042, 8, 6).translate(0, 0.305, 0.08), GOLD),
    tinted(new THREE.BoxGeometry(0.2, 0.2, 0.17).translate(0, 0.225, -0.2), GREEN),
    tinted(new THREE.BoxGeometry(0.25, 0.025, 0.22).translate(0, 0.34, -0.2), RED),
    tinted(new THREE.BoxGeometry(0.22, 0.02, 0.19).translate(0, 0.362, -0.2), SNOW),
    tinted(new THREE.BoxGeometry(0.2, 0.05, 0.04).translate(0, 0.07, 0.32), GOLD),
    ...wheels(3, 0.42, 0.058),
  ])
}

/** 一节敞口的货车，装着煤、礼物或雪 */
function wagon(color: number, load: 'coal' | 'gifts' | 'snow'): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    tinted(new THREE.BoxGeometry(0.22, 0.03, 0.4).translate(0, 0.095, 0), BLACK),
    tinted(new THREE.BoxGeometry(0.22, 0.12, 0.36).translate(0, 0.17, 0), color),
    ...wheels(2, 0.22, 0.045),
  ]
  if (load === 'coal') {
    for (let k = 0; k < 5; k++) parts.push(tinted(new THREE.SphereGeometry(0.055, 6, 5).translate(((k % 2) - 0.5) * 0.09, 0.24, (k / 4 - 0.5) * 0.24), 0x101114))
  } else if (load === 'snow') {
    parts.push(tinted(new THREE.SphereGeometry(0.13, 10, 8).scale(0.8, 0.6, 1.3).translate(0, 0.23, 0), SNOW))
  } else {
    const wraps = [RED, 0xf1ede2, GREEN, 0x1f3f7a]
    for (let k = 0; k < 4; k++) {
      const s = 0.07 + (k % 2) * 0.025
      parts.push(tinted(new THREE.BoxGeometry(s, s, s).rotateY(k).translate(((k % 2) - 0.5) * 0.09, 0.23 + s / 2, (k / 3 - 0.5) * 0.22), wraps[k]))
    }
  }
  return mergeGeometries(parts)
}

/** 守车：火车的最后一节 */
function caboose(): THREE.BufferGeometry {
  return mergeGeometries([
    tinted(new THREE.BoxGeometry(0.22, 0.03, 0.4).translate(0, 0.095, 0), BLACK),
    tinted(new THREE.BoxGeometry(0.2, 0.19, 0.34).translate(0, 0.205, 0), RED),
    tinted(new THREE.BoxGeometry(0.24, 0.025, 0.4).translate(0, 0.31, 0), 0x3a2618),
    tinted(new THREE.BoxGeometry(0.21, 0.02, 0.36).translate(0, 0.332, 0), SNOW),
    tinted(new THREE.BoxGeometry(0.12, 0.07, 0.12).translate(0, 0.36, 0), RED),
    ...wheels(2, 0.22, 0.045),
  ])
}

/** 火车比照着画的尺寸放大多少 */
const TRAIN_SCALE = 1.35

/** 绕着圣诞树跑的玩具火车。点一下拉响汽笛，跑快一阵 */
export function makeTrain(radius: number, dot: THREE.Texture) {
  const group = new THREE.Group()
  const material = painted()
  const S = TRAIN_SCALE

  // 轨道：两根铁轨和一圈枕木
  const steel = new THREE.MeshStandardMaterial({ color: 0x8a909c, roughness: 0.35, metalness: 0.8 })
  for (const offset of [-0.105 * S, 0.105 * S]) {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(radius + offset, 0.014, 4, 120).rotateX(Math.PI / 2), steel)
    rail.position.y = 0.035
    group.add(rail)
  }
  const count = 84
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.02, 0.32 * S), new THREE.MeshStandardMaterial({ color: 0x7a5638, roughness: 0.9 }), count)
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = V(0, 1, 0)
  const one = V(1, 1, 1)
  for (let k = 0; k < count; k++) {
    const a = (k / count) * TAU
    sleepers.setMatrixAt(k, matrix.compose(polar(a, radius, 0.012), turn.setFromAxisAngle(up, a), one))
  }
  group.add(sleepers)

  // 车：车头在最前面，后面依次挂着煤车、两节货车和守车
  const cars = [locomotive(), wagon(0x2a2c34, 'coal'), wagon(GREEN, 'gifts'), wagon(0x1f3f7a, 'snow'), caboose()].map((geometry, i) => {
    const car = new THREE.Group()
    car.scale.setScalar(S)
    car.add(new THREE.Mesh(geometry, material))
    // 车太小不好点，各套一个看不见的大盒子
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.56, 0.62), new THREE.MeshBasicMaterial())
    hit.position.y = 0.28
    hit.visible = false
    car.add(hit)
    group.add(car)
    return { car, behind: (i === 0 ? 0 : 0.6 + (i - 1) * 0.47) * S }
  })
  const headlight = glowSprite(dot, 0xffe2a0, 0.9, 0.5)
  headlight.position.set(0, 0.215, 0.34)
  cars[0].car.add(headlight)

  const gray = new THREE.Color(0.75, 0.78, 0.84)
  const chimney = V(0, 0, 0)
  let angle = 0.6
  let rush = 0
  let puffIn = 0
  return {
    group,
    /** 拉响汽笛 */
    whistle() {
      rush = 1
    },
    update(dt: number, smoke: Sparks) {
      rush *= Math.exp(-dt * 0.5)
      angle += dt * (0.3 + rush * 0.9)
      for (const { car, behind } of cars) {
        const a = angle - behind / radius
        car.position.copy(polar(a, radius, 0.04))
        car.rotation.y = a + Math.PI / 2
      }
      // 烟囱里一口一口喷出来的烟
      puffIn -= dt
      if (puffIn <= 0 && dt > 0) {
        puffIn = rush > 0.3 ? 0.07 : 0.2
        cars[0].car.updateWorldMatrix(true, false)
        cars[0].car.localToWorld(chimney.set(0, 0.44, 0.22))
        smoke.emit(chimney, (Math.random() - 0.5) * 0.1, 0.35 + Math.random() * 0.2, (Math.random() - 0.5) * 0.1, gray, 0.5, 0.12 + rush * 0.08, 1.3, -0.25, 1.2)
      }
    },
  }
}

/** 一只红色的邮筒，顶上积着雪。正面朝 +z */
export function makeMailbox(dot: THREE.Texture): THREE.Group {
  const group = new THREE.Group()
  group.add(
    new THREE.Mesh(
      mergeGeometries([
        tinted(new THREE.CylinderGeometry(0.25, 0.27, 0.14, 16).translate(0, 0.07, 0), BLACK),
        tinted(new THREE.CylinderGeometry(0.21, 0.21, 0.95, 16).translate(0, 0.6, 0), RED),
        tinted(new THREE.CylinderGeometry(0.265, 0.265, 0.06, 16).translate(0, 1.07, 0), 0x8e1018),
        tinted(new THREE.SphereGeometry(0.26, 16, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.55, 1).translate(0, 1.1, 0), RED),
        tinted(new THREE.BoxGeometry(0.2, 0.035, 0.04).translate(0, 0.88, 0.2), BLACK),
        tinted(new THREE.BoxGeometry(0.25, 0.022, 0.08).translate(0, 0.915, 0.21), 0x8e1018),
        tinted(new THREE.BoxGeometry(0.15, 0.2, 0.012).translate(0, 0.56, 0.212), GOLD),
        // 投信口里露出半截信封
        tinted(new THREE.BoxGeometry(0.13, 0.012, 0.09).rotateX(-0.5).translate(0.02, 0.87, 0.235), 0xf4efe2),
        tinted(new THREE.SphereGeometry(0.25, 14, 8).scale(1, 0.34, 1).translate(0, 1.235, 0), SNOW),
      ]),
      painted(),
    ),
  )
  // 头上一点柔光，提示可以点
  const hint = glowSprite(dot, 0xffd98a, 0.8, 0.55)
  hint.position.y = 1.62
  hint.name = 'hint'
  group.add(hint)
  return group
}

/** 篝火：石头围成一圈，柴火架成锥形，两边各一根当凳子的原木。点一下火会蹿起来 */
export function makeCampfire(dot: THREE.Texture, withLight: boolean) {
  const group = new THREE.Group()
  const parts: THREE.BufferGeometry[] = []
  for (let k = 0; k < 9; k++) {
    const p = polar((k / 9) * TAU, 0.62, 0.07)
    parts.push(tinted(new THREE.SphereGeometry(0.17, 7, 5).scale(1, 0.6, 1).translate(p.x, p.y, p.z), k % 2 ? 0x6a6a70 : 0x55555c))
  }
  for (let k = 0; k < 6; k++) parts.push(tinted(stick(polar((k / 6) * TAU + 0.3, 0.42, 0.04), V(0, 0.62, 0), 0.065, 0.05), 0x24160e))
  for (const side of [-1, 1]) {
    parts.push(tinted(new THREE.CylinderGeometry(0.23, 0.23, 1.7, 10).rotateZ(Math.PI / 2).rotateY(side * 0.5).translate(side * 0.4, 0.23, 1.75 * side), 0x5a3a24))
    parts.push(tinted(new THREE.BoxGeometry(1.6, 0.09, 0.32).rotateY(side * 0.5).translate(side * 0.4, 0.47, 1.75 * side), SNOW))
  }
  group.add(new THREE.Mesh(mergeGeometries(parts), painted()))

  // 火焰：三层由红到黄的光，各自跳动
  const flames = [
    { color: new THREE.Color(1.5, 0.36, 0.06), w: 1.15, h: 1.7 },
    { color: new THREE.Color(2, 0.9, 0.2), w: 0.75, h: 1.25 },
    { color: new THREE.Color(2.4, 1.9, 0.9), w: 0.4, h: 0.7 },
  ].map(({ color, w, h }) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
    group.add(sprite)
    return { sprite, w, h }
  })
  // 映在雪地上的火光
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: dot, color: 0, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
  )
  pool.position.y = 0.04
  pool.renderOrder = 1
  group.add(pool)
  const light = withLight ? new THREE.PointLight(0xff8a3a, 7, 10, 2) : null
  if (light) {
    light.position.y = 0.9
    group.add(light)
  }

  const ember = new THREE.Color(2.4, 1.1, 0.3)
  const at = V(0, 0, 0)
  let flare = 0
  let emberIn = 0
  return {
    group,
    /** 添一把柴 */
    stoke() {
      flare = 1
    },
    update(dt: number, t: number, sparks: Sparks) {
      flare *= Math.exp(-dt * 0.9)
      const flicker = 1 + 0.12 * Math.sin(t * 11) + 0.08 * Math.sin(t * 17.3) + flare * 0.7
      flames.forEach(({ sprite, w, h }, k) => {
        const lick = 1 + 0.16 * Math.sin(t * (9 + k * 3.1) + k * 2) + flare * 0.6
        sprite.scale.set(w * (1 + 0.08 * Math.sin(t * 13 + k)), h * lick, 1)
        sprite.position.set(0.05 * Math.sin(t * 7 + k), 0.3 + (h * lick) / 2 - 0.15, 0)
      })
      pool.material.color.setRGB(0.42 * flicker, 0.2 * flicker, 0.06 * flicker)
      if (light) light.intensity = 7 * flicker
      // 火星往上飘
      emberIn -= dt
      if (emberIn <= 0 && dt > 0) {
        emberIn = flare > 0.2 ? 0.02 : 0.11
        group.updateWorldMatrix(true, false)
        group.localToWorld(at.set((Math.random() - 0.5) * 0.4, 0.6, (Math.random() - 0.5) * 0.4))
        sparks.emit(at, (Math.random() - 0.5) * 0.7, 1 + Math.random() * 1.6 + flare * 2, (Math.random() - 0.5) * 0.7, ember, 1, 0.05 + Math.random() * 0.04, 1 + Math.random() * 1.2, -0.4, 0.8)
      }
    },
  }
}

/** 八角凉亭：白柱子、红屋顶上压着雪，檐下一圈彩灯，中间吊着一盏灯。入口朝 +z */
export function makeGazebo(dot: THREE.Texture, withLight: boolean) {
  const group = new THREE.Group()
  const white = 0xe8e2d4
  const parts: THREE.BufferGeometry[] = [
    tinted(new THREE.CylinderGeometry(2.3, 2.4, 0.18, 8).rotateY(Math.PI / 8).translate(0, 0.09, 0), 0x6e4c35),
    tinted(new THREE.ConeGeometry(2.9, 1.35, 8).rotateY(Math.PI / 8).translate(0, 3.17, 0), 0x8e1b1b),
    tinted(new THREE.ConeGeometry(2.5, 1.22, 8).rotateY(Math.PI / 8).translate(0, 3.33, 0), SNOW),
    tinted(new THREE.TorusGeometry(2.62, 0.075, 6, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8).translate(0, 2.47, 0), 0x1f5a36),
    tinted(new THREE.SphereGeometry(0.13, 10, 8).translate(0, 4.02, 0), GOLD),
    tinted(new THREE.CylinderGeometry(0.012, 0.012, 0.75, 4).translate(0, 2.87, 0), BLACK),
  ]
  /** 檐下的彩灯，位置是相对亭子的 */
  const bulbs: GlowSpot[] = []
  const colors = [0xff5a4a, 0xffd27a, 0x58d68a, 0x5aa0ff]
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + (k / 8) * TAU
    const next = a + TAU / 8
    const post = polar(a, 2.1, 0.18)
    parts.push(tinted(stick(post, polar(a, 2.1, 2.5), 0.08, 0.07, 8), white))
    parts.push(tinted(new THREE.SphereGeometry(0.1, 8, 6).translate(post.x * 1.24, 2.42, post.z * 1.24), RED))
    // 入口那一面不装栏杆
    if (k !== 7) {
      parts.push(tinted(stick(polar(a, 2.1, 0.95), polar(next, 2.1, 0.95), 0.045), white))
      parts.push(tinted(stick(polar(a, 2.1, 0.55), polar(next, 2.1, 0.55), 0.03), white))
    }
    for (let i = 1; i <= 5; i++) {
      const u = i / 6
      const p = polar(a, 2.72, 2.4).lerp(polar(next, 2.72, 2.4), u)
      p.y -= Math.sin(u * Math.PI) * 0.22
      bulbs.push({ p, color: colors[(k + i) % 4], size: 0.5 })
    }
  }
  group.add(new THREE.Mesh(mergeGeometries(parts), painted()))

  // 中间吊着的灯，和它洒在地上的光
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 1.35, 0.6) }))
  lantern.position.y = 2.35
  const halo = glowSprite(dot, 0xffb866, 0.5, 2.6)
  halo.position.y = 2.35
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: dot, color: new THREE.Color(0.34, 0.2, 0.08), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
  )
  pool.position.y = 0.2
  pool.renderOrder = 1
  group.add(lantern, halo, pool)
  if (withLight) {
    const light = new THREE.PointLight(0xffc27a, 6, 9, 2)
    light.position.y = 2.2
    group.add(light)
  }
  return { group, bulbs }
}

/** 鹿腿的尺寸：髋关节在身上的位置、大腿和小腿各多长。站着的鹿和会跑的驯鹿共用 */
export const DEER_LEG = { hipX: 0.13, hipY: 0.68, hipZ: 0.36, upper: 0.33, lower: 0.35 }

/** 一头鹿除了腿以外的部分，头朝 +z。harness：套着红色的项圈和鞍垫，挂着铃铛；graze：低头在雪里找吃的 */
export function deerTorso(harness: boolean, graze = false): THREE.BufferGeometry[] {
  const coat = 0x7a5236
  const pale = 0xd9c9a6
  const cream = 0xf0e6d2
  const head = graze ? V(0, 0.4, 0.82) : V(0, 1.36, 0.72)
  // 脸朝哪边：抬着头时略微朝下，吃草时几乎朝着地面
  const tilt = graze ? 1.1 : 0.15
  const face = V(0, -Math.sin(tilt), Math.cos(tilt))
  const along = (distance: number) => head.clone().addScaledVector(face, distance)
  const snout = along(0.15)
  const nose = along(0.26)
  const parts: THREE.BufferGeometry[] = [
    // 身子：前胸厚一些，肚皮和胸前的毛颜色浅
    tinted(new THREE.SphereGeometry(0.28, 14, 10).scale(1, 0.86, 1.85).translate(0, 0.8, 0), coat),
    tinted(new THREE.SphereGeometry(0.27, 12, 10).scale(0.98, 0.98, 0.9).translate(0, 0.84, 0.3), coat),
    tinted(new THREE.SphereGeometry(0.22, 12, 8).scale(0.9, 0.6, 1.6).translate(0, 0.66, 0), cream),
    tinted(new THREE.SphereGeometry(0.16, 10, 8).scale(1, 1.2, 0.7).translate(0, 0.86, 0.5), cream),
    tinted(new THREE.SphereGeometry(0.085, 8, 6).scale(1, 1.3, 1).translate(0, 0.93, -0.53), cream),
    tinted(stick(V(0, 0.92, 0.42), head, 0.14, 0.09, 8), coat),
    // 头：脑袋、往前收窄的口鼻、黑鼻头
    tinted(new THREE.SphereGeometry(0.105, 10, 8).scale(1, 1, 1.25).rotateX(tilt).translate(head.x, head.y + 0.02, head.z + 0.03), coat),
    tinted(new THREE.CylinderGeometry(0.05, 0.078, 0.2, 8).rotateX(Math.PI / 2 + tilt).translate(snout.x, snout.y, snout.z), coat),
    tinted(new THREE.SphereGeometry(0.042, 8, 6).translate(nose.x, nose.y, nose.z), 0x1a1210),
  ]
  const crown = V(0, head.y + (graze ? 0.02 : 0.1), head.z + (graze ? -0.02 : 0.02))
  for (const side of [-1, 1]) {
    const eye = along(0.07)
    parts.push(tinted(new THREE.SphereGeometry(0.022, 6, 5).translate(side * 0.088, eye.y + 0.05, eye.z), 0x0c0a0a))
    parts.push(tinted(new THREE.ConeGeometry(0.035, 0.13, 5).rotateZ(-side * 1).translate(crown.x + side * 0.11, crown.y, crown.z - 0.03), coat))
    // 角：一根主干往上往外，分出三个杈
    const root = V(side * 0.05, crown.y + 0.02, crown.z)
    const tip = V(side * 0.25, crown.y + 0.56, crown.z - 0.16)
    parts.push(tinted(stick(root, tip, 0.024, 0.015, 5), pale))
    const tines: [at: number, to: THREE.Vector3][] = [
      [0.35, V(side * 0.15, crown.y + 0.4, crown.z + 0.14)],
      [0.7, V(side * 0.4, crown.y + 0.56, crown.z - 0.05)],
      [1, V(side * 0.16, crown.y + 0.72, crown.z - 0.27)],
    ]
    for (const [at, to] of tines) parts.push(tinted(stick(root.clone().lerp(tip, at), to, 0.016, 0.009, 4), pale))
  }
  if (harness) {
    parts.push(tinted(new THREE.TorusGeometry(0.275, 0.034, 6, 18).scale(1, 0.92, 1).translate(0, 0.83, 0.3), RED))
    for (const x of [-0.17, 0, 0.17]) parts.push(tinted(new THREE.SphereGeometry(0.036, 6, 5).translate(x, 0.585 + Math.abs(x) * 0.32, 0.31), GOLD))
    // 搭在背上的红鞍垫，两边各缀一排小铃铛
    parts.push(tinted(new THREE.CylinderGeometry(0.292, 0.292, 0.46, 12, 1, true, Math.PI - 1.15, 2.3).rotateX(Math.PI / 2).scale(1, 0.88, 1).translate(0, 0.8, -0.06), 0xa8141c))
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) parts.push(tinted(new THREE.SphereGeometry(0.024, 6, 5).translate(side * 0.268, 0.69, -0.24 + k * 0.12), GOLD))
    }
  }
  return parts
}

/** 一头站着的鹿：身子加上四条直立的腿 */
function deerParts(harness: boolean, graze = false): THREE.BufferGeometry[] {
  const parts = deerTorso(harness, graze)
  const { hipX, hipY, hipZ } = DEER_LEG
  for (const side of [-1, 1]) {
    for (const z of [-hipZ, hipZ]) {
      parts.push(tinted(stick(V(side * hipX, hipY, z), V(side * hipX, 0.05, z), 0.055, 0.035), 0x7a5236))
      parts.push(tinted(new THREE.CylinderGeometry(0.04, 0.045, 0.07, 6).translate(side * hipX, 0.035, z), 0x2a1c14))
    }
  }
  return parts
}

/** 林子边上的两头鹿：一头抬头张望，一头低头找吃的 */
export function makeDeer(): THREE.Group {
  const group = new THREE.Group()
  const material = painted()
  const watching = new THREE.Mesh(mergeGeometries(deerParts(false)), material)
  const grazing = new THREE.Mesh(mergeGeometries(deerParts(false, true)), material)
  grazing.position.set(1.5, 0, 0.5)
  grazing.rotation.y = -0.7
  grazing.scale.setScalar(0.85)
  group.add(watching, grazing)
  return group
}

/** 北极点的路标：红白相间的柱子，顶上一颗金球，牌子指着圣诞老人家的方向。正面朝 +z */
export function makeNorthPole(dot: THREE.Texture): THREE.Group {
  const group = new THREE.Group()
  const parts: THREE.BufferGeometry[] = [
    tinted(new THREE.SphereGeometry(0.7, 12, 8).scale(1, 0.3, 1), SNOW),
    tinted(new THREE.SphereGeometry(0.17, 12, 10).translate(0, 2.78, 0), GOLD),
    tinted(new THREE.SphereGeometry(0.15, 10, 6).scale(1, 0.4, 1).translate(0, 2.93, 0), SNOW),
    tinted(new THREE.BoxGeometry(1.36, 0.42, 0.06).translate(0.42, 2.08, 0), 0x6e4c35),
    tinted(new THREE.BoxGeometry(1.4, 0.07, 0.12).translate(0.42, 2.31, 0), SNOW),
  ]
  for (let k = 0; k < 9; k++) parts.push(tinted(new THREE.CylinderGeometry(0.085, 0.085, 0.3, 12).translate(0, 0.15 + k * 0.3, 0), k % 2 ? 0xf1ede2 : RED))
  group.add(new THREE.Mesh(mergeGeometries(parts), painted()))

  // 牌子上的字
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 80
  const g = canvas.getContext('2d')!
  g.fillStyle = '#f4efe2'
  g.font = "700 40px 'DM Serif Display', Georgia, 'Times New Roman', serif"
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('NORTH POLE', 128, 42)
  const label = new THREE.CanvasTexture(canvas)
  label.colorSpace = THREE.SRGBColorSpace
  for (const side of [1, -1]) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.38), new THREE.MeshBasicMaterial({ map: label, transparent: true, depthWrite: false }))
    face.position.set(0.42, 2.08, side * 0.034)
    if (side < 0) face.rotation.y = Math.PI
    group.add(face)
  }
  const glow = glowSprite(dot, 0xffd98a, 0.5, 1.2)
  glow.position.y = 2.8
  group.add(glow)
  return group
}
