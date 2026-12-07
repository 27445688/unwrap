import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { seeded } from '../../../scene/util'
import { TAU, glowSprite } from '../../common'
import { stoneTexture, windowTexture, woodTexture, wrapTexture } from '../../textures'

export const snowMaterial = () => new THREE.MeshStandardMaterial({ color: 0xe9f0f8, roughness: 0.95 })

function scaleUv<T extends THREE.BufferGeometry>(geometry: T, factor: number): T {
  const uv = geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * factor, uv.getY(i) * factor)
  return geometry
}

const PAPERS: [kind: 'stripe' | 'dot' | 'star' | 'plain', base: string, accent: string, ribbon: number][] = [
  ['stripe', '#b3121d', '#ead9ad', 0xe2b040],
  ['dot', '#0e5a3c', '#f4efe2', 0xc21824],
  ['star', '#f1ede2', '#c21824', 0x0e6a4f],
  ['plain', '#1f3f7a', '#1f3f7a', 0xd9d9de],
  ['stripe', '#f1ede2', '#0e6a4f', 0xc21824],
  ['dot', '#b3121d', '#f4efe2', 0xe2b040],
  ['plain', '#caa24a', '#caa24a', 0xb3121d],
]

/** 一摞包装纸，按序号循环取用 */
export function giftWraps() {
  const papers = PAPERS.map(([kind, base, accent]) => wrapTexture(kind, base, accent))
  return (index: number) => ({ paper: papers[index % PAPERS.length], ribbon: PAPERS[index % PAPERS.length][3] })
}

/** 一个礼物盒：盒身、盒盖、十字丝带、蝴蝶结。原点在盒底中心 */
export function makeGift(w: number, h: number, d: number, paper: THREE.Texture, ribbon: number): THREE.Group {
  const group = new THREE.Group()
  const paperMaterial = new THREE.MeshStandardMaterial({ map: paper, roughness: 0.62 })
  const ribbonMaterial = new THREE.MeshStandardMaterial({ color: ribbon, roughness: 0.32, metalness: 0.45 })
  const repeat = Math.max(w, h, d) * 2.4

  const body = new THREE.Mesh(scaleUv(new THREE.BoxGeometry(w, h, d), repeat), paperMaterial)
  body.position.y = h / 2
  const lid = new THREE.Mesh(scaleUv(new THREE.BoxGeometry(w + 0.03, h * 0.2, d + 0.03), repeat), paperMaterial)
  lid.position.y = h * 0.9 + 0.004
  const across = new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, h + 0.016, d + 0.042), ribbonMaterial)
  across.position.y = h / 2 + 0.004
  const along = new THREE.Mesh(new THREE.BoxGeometry(w + 0.042, h + 0.016, d * 0.16), ribbonMaterial)
  along.position.y = h / 2 + 0.004
  group.add(body, lid, across, along)

  const s = Math.min(w, d)
  const loop = new THREE.TorusGeometry(s * 0.17, s * 0.045, 8, 16)
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(loop, ribbonMaterial)
    wing.position.set(side * s * 0.16, h + s * 0.11, 0)
    wing.rotation.y = side * 0.6
    wing.scale.set(1, 0.7, 1)
    group.add(wing)
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(s * 0.065, 10, 8), ribbonMaterial)
  knot.position.y = h + s * 0.06
  group.add(knot)
  return group
}

/**
 * 小木屋：原木墙、积雪的屋顶、冰凌、冒烟的烟囱、挂着花环的门、亮灯的窗。
 * 正面朝 +z。点一下可以开关屋里的灯。
 */
export function makeCabin(dot: THREE.Texture) {
  const group = new THREE.Group()
  const rng = seeded(40)
  const W = 4.4
  const D = 3.2
  const wall = 2
  const r = 0.125
  const front = D / 2 + r

  const wood = woodTexture()
  const logMaterial = new THREE.MeshStandardMaterial({ map: wood, color: 0xb89572, roughness: 0.92 })
  const darkWood = new THREE.MeshStandardMaterial({ map: wood, color: 0x6e4c35, roughness: 0.92, side: THREE.DoubleSide })
  const trim = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.85 })
  const snow = snowMaterial()

  const matrix = new THREE.Matrix4()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  const q = new THREE.Quaternion()
  const add = (mesh: THREE.Object3D, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z)
    group.add(mesh)
    return mesh
  }

  // 原木：前后墙的沿 x 方向，两侧的沿 z 方向，错开半根，两头探出墙角
  const rows = Math.round(wall / (2 * r))
  const logs = new THREE.InstancedMesh(new THREE.CylinderGeometry(r, r, 1, 10), logMaterial, rows * 4)
  const alongX = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2))
  const alongZ = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))
  let n = 0
  for (let i = 0; i < rows; i++) {
    const y = r + i * 2 * r
    for (const z of [-D / 2, D / 2]) logs.setMatrixAt(n++, matrix.compose(p.set(0, y, z), alongX, s.set(1, W + 0.5, 1)))
    for (const x of [-W / 2, W / 2]) logs.setMatrixAt(n++, matrix.compose(p.set(x, y - r, 0), alongZ, s.set(1, D + 0.5, 1)))
  }
  group.add(logs)

  // 山墙
  const rise = 1.45
  const gable = new THREE.Shape()
  gable.moveTo(-W / 2 - 0.05, 0)
  gable.lineTo(W / 2 + 0.05, 0)
  gable.lineTo(0, rise)
  gable.closePath()
  const gableGeometry = new THREE.ShapeGeometry(gable)
  for (const z of [-D / 2, D / 2]) add(new THREE.Mesh(gableGeometry, darkWood), 0, wall - 0.02, z)

  // 屋顶和上面厚厚的雪
  const span = W / 2 + 0.5
  const pitch = Math.atan2(rise, W / 2)
  const slope = span / Math.cos(pitch)
  const ridge = wall + rise + 0.08
  const eaveY = ridge - slope * Math.sin(pitch)
  const lumps = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), snow, 18)
  const icicles = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.035, 1, 5),
    new THREE.MeshStandardMaterial({ color: 0xd6ecff, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82 }),
    24,
  )
  const down = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0))
  let lump = 0
  let icicle = 0
  for (const side of [-1, 1]) {
    const cx = side * (slope / 2) * Math.cos(pitch)
    const cy = ridge - (slope / 2) * Math.sin(pitch)
    const slab = add(new THREE.Mesh(new THREE.BoxGeometry(slope, 0.1, D + 1), darkWood), cx, cy, 0)
    slab.rotation.z = -side * pitch
    const cover = add(
      new THREE.Mesh(new RoundedBoxGeometry(slope + 0.12, 0.24, D + 1.12, 3, 0.11), snow),
      cx + side * Math.sin(pitch) * 0.17,
      cy + Math.cos(pitch) * 0.17,
      0,
    )
    cover.rotation.z = -side * pitch
    for (let k = 0; k < 9; k++) {
      const z = (k / 8 - 0.5) * (D + 1)
      lumps.setMatrixAt(lump++, matrix.compose(p.set(side * (span + 0.05), eaveY + 0.12, z), q.identity(), s.set(0.27, 0.15, 0.32)))
    }
    for (let k = 0; k < 12; k++) {
      const length = 0.16 + rng() * 0.34
      const z = (rng() - 0.5) * (D + 0.9)
      icicles.setMatrixAt(icicle++, matrix.compose(p.set(side * (span + 0.02), eaveY - length / 2, z), down, s.set(1, length, 1)))
    }
  }
  group.add(lumps, icicles)
  const cap = add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, D + 1.12, 10), snow), 0, ridge + 0.2, 0)
  cap.rotation.x = Math.PI / 2

  // 烟囱
  const stone = new THREE.MeshStandardMaterial({ map: stoneTexture(), roughness: 0.95 })
  add(new THREE.Mesh(scaleUv(new THREE.BoxGeometry(0.6, 1.7, 0.6), 2), stone), 1.25, wall + 1.25, -0.35)
  add(new THREE.Mesh(new RoundedBoxGeometry(0.74, 0.18, 0.74, 3, 0.08), snow), 1.25, wall + 2.16, -0.35)
  const smokeAt = new THREE.Vector3(1.25, wall + 2.3, -0.35)

  // 门和花环
  add(new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.74, 0.1), trim), -0.75, 0.87, front)
  add(new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.6, 0.08), new THREE.MeshStandardMaterial({ map: wood, color: 0x8a5a38, roughness: 0.8 })), -0.75, 0.82, front + 0.04)
  add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshStandardMaterial({ color: 0xd9b45a, metalness: 1, roughness: 0.3 })), -0.42, 0.82, front + 0.1)
  add(
    new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.065, 8, 20), new THREE.MeshStandardMaterial({ color: 0x1f5a36, roughness: 0.95 })),
    -0.75,
    1.2,
    front + 0.1,
  )
  const berry = new THREE.MeshStandardMaterial({ color: 0xd41f2c, roughness: 0.4 })
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU + 0.3
    add(new THREE.Mesh(new THREE.SphereGeometry(k === 0 ? 0.05 : 0.024, 8, 6), berry), -0.75 + Math.cos(a) * 0.21, 1.2 + Math.sin(a) * 0.21, front + 0.16)
  }
  add(new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.14, 0.5, 2, 0.06), snow), -0.75, 0.05, front + 0.3)

  // 窗：正面一扇，两侧各一扇。玻璃是自发光的，再各打一盏射灯把暖光洒到雪地上
  const glassMap = windowTexture()
  const panes: THREE.MeshBasicMaterial[] = []
  const lamps: { light: THREE.Light; power: number }[] = []
  const windowAt = (x: number, z: number, turn: number) => {
    const frame = new THREE.Group()
    const glass = new THREE.MeshBasicMaterial({ map: glassMap })
    panes.push(glass)
    frame.add(new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.85), glass))
    const bars: [number, number, number, number][] = [
      [0, 0.45, 1.09, 0.08],
      [0, -0.45, 1.09, 0.08],
      [-0.5, 0, 0.08, 0.98],
      [0.5, 0, 0.08, 0.98],
      [0, 0, 0.05, 0.85],
      [0, 0, 0.95, 0.05],
    ]
    for (const [bx, by, bw, bh] of bars) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.07), trim)
      bar.position.set(bx, by, 0.02)
      frame.add(bar)
    }
    const sill = new THREE.Mesh(new RoundedBoxGeometry(1.16, 0.11, 0.22, 2, 0.05), snow)
    sill.position.set(0, -0.53, 0.1)
    frame.add(sill)
    frame.position.set(x, 1.22, z)
    frame.rotation.y = turn
    group.add(frame)

    const spot = new THREE.SpotLight(0xffb060, 16, 11, 0.8, 0.9, 1.6)
    const out = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn))
    spot.position.set(x + out.x * 0.2, 1.35, z + out.z * 0.2)
    spot.target.position.set(x + out.x * 3.4, 0, z + out.z * 3.4)
    group.add(spot, spot.target)
    lamps.push({ light: spot, power: 16 })
  }
  windowAt(1, front + 0.015, 0)
  windowAt(W / 2 + r + 0.015, 0.3, Math.PI / 2)
  windowAt(-W / 2 - r - 0.015, 0.3, -Math.PI / 2)

  // 门边的小灯
  const porch = new THREE.PointLight(0xffc27a, 2.2, 6, 2)
  porch.position.set(-1.5, 1.85, front + 0.25)
  group.add(porch)
  lamps.push({ light: porch, power: 2.2 })
  const porchBulb = add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, 1) })), -1.5, 1.85, front + 0.12)
  const porchGlow = add(glowSprite(dot, 0xffb866, 0.7, 1.1), -1.5, 1.85, front + 0.16)

  // 屋檐下的一串小彩灯
  const eaveColors = [0xff5a4a, 0xffd27a, 0x58d68a, 0x5aa0ff]
  for (const side of [-1, 1]) {
    for (let k = 1; k <= 8; k++) {
      const along = (k / 9) * slope
      const x = side * along * Math.cos(pitch)
      const y = ridge - along * Math.sin(pitch) - 0.16
      const color = new THREE.Color(eaveColors[(k + (side > 0 ? 2 : 0)) % 4])
      add(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2) })), x, y, D / 2 + 0.5)
      add(glowSprite(dot, color, 0.35, 0.42), x, y, D / 2 + 0.52)
    }
  }

  // 墙脚的雪堆
  for (const [x, z, w] of [
    [-1.9, front + 0.2, 1.5],
    [1.4, front + 0.25, 1.9],
    [W / 2 + 0.4, -0.6, 1.4],
    [-W / 2 - 0.4, 0.4, 1.5],
  ]) {
    const drift = add(new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), snow), x, -0.05, z)
    drift.scale.set(w, 0.34, 0.8)
  }

  // 炊烟
  const puffs: THREE.Sprite[] = []
  for (let k = 0; k < 7; k++) {
    const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0x9aa6b4, transparent: true, depthWrite: false, opacity: 0 }))
    puffs.push(puff)
    group.add(puff)
  }

  let lit = true
  let level = 1
  return {
    group,
    toggle() {
      lit = !lit
    },
    update(dt: number, t: number, wind: number) {
      level += ((lit ? 1 : 0) - level) * Math.min(1, dt * 5)
      // 壁炉的火光轻轻跳动
      const flicker = 1 + 0.05 * Math.sin(t * 7.3) + 0.03 * Math.sin(t * 13.1)
      for (const glass of panes) glass.color.setScalar((0.1 + 1.25 * level) * flicker)
      for (const lamp of lamps) lamp.light.intensity = lamp.power * level * flicker
      ;(porchBulb as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.color.setRGB(3 * level + 0.1, 2.1 * level + 0.1, level + 0.1)
      ;(porchGlow as THREE.Sprite).material.opacity = level
      puffs.forEach((puff, k) => {
        const life = (t * 0.1 + k / puffs.length) % 1
        puff.position.set(
          smokeAt.x + life * life * 0.9 + Math.sin(t * 0.7 + k) * 0.12 * life + wind * 0.004 * life,
          smokeAt.y + life * 2.6,
          smokeAt.z + life * 0.3,
        )
        puff.scale.setScalar(0.4 + life * 1.4)
        puff.material.opacity = (1 - life) * 0.2 * Math.min(1, life * 8)
      })
    },
  }
}

/** 雪人。点一下会摇晃，帽子跳一跳 */
export function makeSnowman() {
  const group = new THREE.Group()
  const snow = snowMaterial()
  const coal = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.7 })
  const red = new THREE.MeshStandardMaterial({ color: 0xc21824, roughness: 0.85 })
  const twig = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.9 })
  const ball = (radius: number, y: number, squash = 1) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 16), snow)
    mesh.position.y = y
    mesh.scale.y = squash
    group.add(mesh)
  }
  const dotAt = (material: THREE.Material, radius: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 6), material)
    mesh.position.set(x, y, z)
    group.add(mesh)
  }
  ball(0.5, 0.42, 0.9)
  ball(0.36, 1.05)
  ball(0.26, 1.55)
  dotAt(coal, 0.03, -0.09, 1.61, 0.235)
  dotAt(coal, 0.03, 0.09, 1.61, 0.235)
  for (let k = -2; k <= 2; k++) dotAt(coal, 0.018, k * 0.045, 1.48 + Math.abs(k) * 0.014, 0.245 - Math.abs(k) * 0.008)
  for (const y of [0.92, 1.06, 1.2]) dotAt(coal, 0.03, 0, y, 0.35)

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.26, 8), new THREE.MeshStandardMaterial({ color: 0xf07a1a, roughness: 0.6 }))
  nose.position.set(0, 1.55, 0.36)
  nose.rotation.x = Math.PI / 2
  group.add(nose)

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.065, 8, 18), red)
  scarf.position.y = 1.36
  scarf.rotation.x = Math.PI / 2
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.05), red)
  tail.position.set(0.17, 1.2, 0.2)
  tail.rotation.z = -0.2
  group.add(scarf, tail)

  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.62, 6), twig)
    arm.position.set(side * 0.56, 1.22, 0)
    arm.rotation.z = -side * 1.05
    group.add(arm)
  }

  const hat = new THREE.Group()
  const black = new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.6 })
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 20), black)
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.175, 0.27, 20), black)
  crown.position.y = 0.15
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 20), red)
  band.position.y = 0.05
  hat.add(brim, crown, band)
  hat.position.y = 1.77
  hat.rotation.z = 0.12
  group.add(hat)

  let wobble = 0
  return {
    group,
    poke() {
      wobble = 1
    },
    update(dt: number, t: number) {
      wobble = Math.max(0, wobble - dt * 0.9)
      group.rotation.z = Math.sin(t * 11) * 0.09 * wobble
      hat.position.y = 1.77 + Math.abs(Math.sin(t * 9)) * 0.2 * wobble
    },
  }
}

/** 一盏老式路灯。withLight 为 false 时只有光晕，不真的照亮四周（灯多了费性能） */
export function makeLamp(dot: THREE.Texture, withLight = true): THREE.Group {
  const group = new THREE.Group()
  const iron = new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.55, metalness: 0.6 })
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 2.7, 10), iron)
  pole.position.y = 1.35
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.3, 10), iron)
  foot.position.y = 0.15
  const cage = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.3), iron)
  cage.position.y = 2.72
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.64, 0.28) }))
  glass.position.y = 2.9
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.18, 4), iron)
  roof.position.y = 3.15
  roof.rotation.y = Math.PI / 4
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), snowMaterial())
  cap.position.y = 3.2
  cap.scale.y = 0.45
  const glow = glowSprite(dot, 0xffb866, 0.3, 1.5)
  glow.position.y = 2.9
  group.add(pole, foot, cage, glass, roof, cap, glow)
  if (withLight) {
    const light = new THREE.PointLight(0xffb866, 5, 11, 2)
    light.position.y = 2.9
    group.add(light)
  }
  return group
}
