import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { seeded } from '../../../scene/util'
import { TAU, graded, polar, snowTopped, tinted } from '../../common'
import { litTree, makeCrowd, type Person } from '../../props'
import { BRIDGES, DRUM_AT, FAR, GATE_AT, GROUND, HALL_AT, SHORE, apart } from './layout'
import { bayMaterial } from './pagoda'
import { RIDGES, gableGeometry, roofGeometry, tileMaterial } from './roofs'
import { LANTERN, type Shared } from './shared'

// 环湖的水乡：一圈粉墙黛瓦的民居，夹着城楼、鼓楼和大殿；沿岸是灯笼、小摊和挂满灯的树

/** 岸上的地面比水面高多少 */
const QUAY = GROUND + 0.6

function blank(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return { canvas, g: canvas.getContext('2d')! }
}

/**
 * 民居临水的一面，一张图是两间：左边一间开着门，贴着春联和横批；右边一间是亮着灯的花窗。
 * 返回底色，和自发光图：窗、门缝里的光，加上檐下灯笼映在粉墙上的一片暖色
 */
function facadeMaterial(): THREE.MeshStandardMaterial {
  const W = 512
  const H = 384
  const { canvas, g } = blank(W, H)
  const rng = seeded(55)
  g.fillStyle = '#d9d2c4'
  g.fillRect(0, 0, W, H)
  // 粉墙上深浅不匀的水渍
  for (let k = 0; k < 60; k++) {
    const x = rng() * W
    const y = rng() * H
    const r = 20 + rng() * 60
    const stain = g.createRadialGradient(x, y, 0, x, y, r)
    stain.addColorStop(0, `rgba(${rng() < 0.5 ? '120, 112, 104' : '240, 236, 226'}, 0.16)`)
    stain.addColorStop(1, 'rgba(120, 112, 104, 0)')
    g.fillStyle = stain
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const damp = g.createLinearGradient(0, 250, 0, H)
  damp.addColorStop(0, 'rgba(84, 78, 72, 0)')
  damp.addColorStop(1, 'rgba(84, 78, 72, 0.6)')
  g.fillStyle = damp
  g.fillRect(0, 250, W, H - 250)
  // 檐下的木枋，和墙脚的石基，石基上落着一点雪
  g.fillStyle = '#3a2116'
  g.fillRect(0, 0, W, 22)
  g.fillStyle = '#24130c'
  for (let x = 0; x < W; x += 21) g.fillRect(x, 0, 9, 16)
  g.fillStyle = '#5a564f'
  g.fillRect(0, H - 30, W, 30)
  g.fillStyle = 'rgba(20, 18, 16, 0.5)'
  for (let x = 0; x < W; x += 43) g.fillRect(x, H - 30, 2, 30)
  g.fillStyle = '#e4e9f2'
  for (let x = 0; x < W; x += 6) g.fillRect(x, H - 33 - rng() * 4, 7, 5)

  // 门：两扇木门，门上各贴一个福字，两边是春联，上面是横批
  const door = { x: 72, y: 128, w: 112, h: 226 }
  g.fillStyle = '#2a140c'
  g.fillRect(door.x - 8, door.y - 10, door.w + 16, door.h + 10)
  g.fillStyle = '#5b2a18'
  g.fillRect(door.x, door.y, door.w, door.h)
  g.strokeStyle = 'rgba(20, 8, 4, 0.7)'
  g.lineWidth = 3
  for (const x of [door.x + 7, door.x + door.w / 2 + 6]) for (const [y, h] of [[10, 86], [106, 108]]) g.strokeRect(x, door.y + y, door.w / 2 - 13, h)
  const red = (x: number, y: number, w: number, h: number) => {
    g.fillStyle = '#c81f14'
    g.fillRect(x, y, w, h)
    g.strokeStyle = '#e8b04a'
    g.lineWidth = 1.5
    g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3)
  }
  const write = (text: string, x: number, y: number, size: number, step: number, down: boolean) => {
    g.fillStyle = '#1c0a04'
    g.font = `700 ${size}px 'STKaiti', 'KaiTi', 'Songti SC', 'Noto Serif SC', serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    ;[...text].forEach((char, i) => g.fillText(char, x + (down ? 0 : i * step), y + (down ? i * step : 0)))
  }
  red(36, 138, 25, 196)
  red(195, 138, 25, 196)
  write('天增岁月人增寿', 207.5, 154, 21, 27, true)
  write('春满人间福满门', 48.5, 154, 21, 27, true)
  red(78, 86, 100, 26)
  write('万象更新', 92, 100, 21, 24, false)
  for (const x of [door.x + door.w * 0.25, door.x + door.w * 0.75]) {
    g.save()
    g.translate(x, door.y + 74)
    g.rotate(Math.PI / 4)
    g.fillStyle = '#d2281a'
    g.fillRect(-15, -15, 30, 30)
    g.rotate(-Math.PI / 4)
    write('福', 0, 1, 24, 0, false)
    g.restore()
  }

  // 花窗：木格子，中间贴一张红窗花
  const win = { x: 300, y: 130, w: 150, h: 124 }
  g.fillStyle = '#2e180e'
  g.fillRect(win.x - 12, win.y - 12, win.w + 24, win.h + 24)
  g.fillStyle = '#e8a850'
  g.fillRect(win.x, win.y, win.w, win.h)
  g.fillStyle = '#e4e9f2'
  g.fillRect(win.x - 16, win.y + win.h + 9, win.w + 32, 5)

  // ---------- 发光的部分 ----------
  const lit = blank(W, H)
  // 檐下灯笼的光照在墙上：先画光，再乘上墙本来的颜色
  lit.g.fillStyle = '#2b1710'
  lit.g.fillRect(0, 0, W, H)
  for (const x of [128, 375]) {
    const pool = lit.g.createRadialGradient(x, 52, 4, x, 90, 230)
    pool.addColorStop(0, 'rgba(255, 150, 80, 0.95)')
    pool.addColorStop(0.35, 'rgba(210, 88, 40, 0.6)')
    pool.addColorStop(1, 'rgba(120, 40, 18, 0)')
    lit.g.fillStyle = pool
    lit.g.fillRect(0, 0, W, H)
  }
  lit.g.globalCompositeOperation = 'multiply'
  lit.g.drawImage(canvas, 0, 0)
  lit.g.globalCompositeOperation = 'source-over'
  // 门缝里透出来的光
  lit.g.fillStyle = '#ffb45a'
  lit.g.fillRect(door.x + door.w / 2 - 2.5, door.y + 3, 5, door.h - 6)
  const warm = lit.g.createRadialGradient(win.x + win.w / 2, win.y + win.h * 0.55, 8, win.x + win.w / 2, win.y + win.h / 2, 110)
  warm.addColorStop(0, '#ffe2a4')
  warm.addColorStop(1, '#ff8f36')
  lit.g.fillStyle = warm
  lit.g.fillRect(win.x, win.y, win.w, win.h)
  for (const ctx of [g, lit.g]) {
    ctx.fillStyle = ctx === g ? '#c81f14' : '#d8301a'
    ctx.beginPath()
    for (let k = 0; k <= 32; k++) {
      const r = 25 + 6 * Math.cos((k / 32) * TAU * 8)
      ctx.lineTo(win.x + win.w / 2 + Math.cos((k / 32) * TAU) * r, win.y + win.h / 2 + Math.sin((k / 32) * TAU) * r)
    }
    ctx.arc(win.x + win.w / 2, win.y + win.h / 2, 9, 0, TAU, true)
    ctx.fill()
    ctx.strokeStyle = ctx === g ? '#3a1c10' : '#1a0a04'
    ctx.lineWidth = 3.5
    ctx.beginPath()
    for (let i = 1; i < 8; i++) {
      ctx.moveTo(win.x + (i * win.w) / 8, win.y)
      ctx.lineTo(win.x + (i * win.w) / 8, win.y + win.h)
    }
    for (let i = 1; i < 6; i++) {
      ctx.moveTo(win.x, win.y + (i * win.h) / 6)
      ctx.lineTo(win.x + win.w, win.y + (i * win.h) / 6)
    }
    ctx.stroke()
  }
  return litMaterial(canvas, lit.canvas, 1.15)
}

/** 后面一排两层小楼的正面：上半截是木板墙和一长排格子窗，有的亮着，有的黑着。前排的屋顶挡着，只看得见楼上 */
function upstairsMaterial(): THREE.MeshStandardMaterial {
  const W = 512
  const H = 256
  const { canvas, g } = blank(W, H)
  const rng = seeded(66)
  g.fillStyle = '#4a2a1c'
  g.fillRect(0, 0, W, H)
  for (let x = 0; x < W; x += 12) {
    g.fillStyle = `rgba(${rng() < 0.5 ? '20, 10, 6' : '120, 76, 50'}, 0.28)`
    g.fillRect(x, 0, 11, H)
  }
  const lit = blank(W, H)
  lit.g.fillStyle = '#2a140c'
  lit.g.fillRect(0, 0, W, H)
  lit.g.globalCompositeOperation = 'multiply'
  lit.g.drawImage(canvas, 0, 0)
  lit.g.globalCompositeOperation = 'source-over'
  for (let k = 0; k < 8; k++) {
    const x = k * 64 + 9
    const on = rng() < 0.62
    g.fillStyle = on ? '#e8a850' : '#2a221e'
    g.fillRect(x, 34, 46, 74)
    if (on) {
      const warm = lit.g.createLinearGradient(0, 34, 0, 108)
      warm.addColorStop(0, '#ffd890')
      warm.addColorStop(1, '#f08030')
      lit.g.fillStyle = warm
      lit.g.globalAlpha = 0.55 + rng() * 0.45
      lit.g.fillRect(x, 34, 46, 74)
      lit.g.globalAlpha = 1
    }
    for (const ctx of [g, lit.g]) {
      ctx.strokeStyle = '#1a0a04'
      ctx.lineWidth = 2.5
      ctx.strokeRect(x, 34, 46, 74)
      ctx.beginPath()
      for (let i = 1; i < 4; i++) {
        ctx.moveTo(x + i * 11.5, 34)
        ctx.lineTo(x + i * 11.5, 108)
      }
      for (let i = 1; i < 6; i++) {
        ctx.moveTo(x, 34 + i * 12.3)
        ctx.lineTo(x + 46, 34 + i * 12.3)
      }
      ctx.stroke()
    }
  }
  return litMaterial(canvas, lit.canvas, 0.95)
}

function litMaterial(base: HTMLCanvasElement, light: HTMLCanvasElement, intensity: number): THREE.MeshStandardMaterial {
  const [map, glow] = [base, light].map((source) => {
    const texture = new THREE.CanvasTexture(source)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.wrapS = THREE.RepeatWrapping
    texture.anisotropy = 4
    return texture
  })
  return new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: intensity, roughness: 0.9 })
}

/** 城台的青砖。灯光画在顶点颜色里：城脚的灯从下往上打 */
function brickMaterial(): THREE.MeshBasicMaterial {
  const { canvas, g } = blank(256, 128)
  const rng = seeded(12)
  g.fillStyle = '#4c4a4a'
  g.fillRect(0, 0, 256, 128)
  for (let row = 0; row < 8; row++) {
    for (let x = row % 2 ? -16 : 0; x < 256; x += 32) {
      const tone = 150 + rng() * 70
      g.fillStyle = `rgb(${tone}, ${tone * 0.97}, ${tone * 0.95})`
      g.fillRect(x + 1, row * 16 + 1, 30, 14)
      if (rng() < 0.3) {
        g.fillStyle = 'rgba(240, 244, 252, 0.55)'
        g.fillRect(x + 2, row * 16 + 1, 28, 2 + rng() * 2)
      }
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 4
  return new THREE.MeshBasicMaterial({ map, vertexColors: true })
}

/** 城门洞：两扇半开的朱漆大门，门缝里透出满街的灯火 */
function gateDoorMaterial(): THREE.MeshBasicMaterial {
  const { canvas, g } = blank(128, 160)
  g.beginPath()
  g.moveTo(0, 160)
  g.lineTo(0, 64)
  g.arc(64, 64, 64, Math.PI, 0)
  g.lineTo(128, 160)
  g.closePath()
  g.clip()
  const glow = g.createRadialGradient(64, 150, 6, 64, 110, 120)
  glow.addColorStop(0, '#ffd28a')
  glow.addColorStop(0.45, '#e0621c')
  glow.addColorStop(1, '#3a0c04')
  g.fillStyle = glow
  g.fillRect(0, 0, 128, 160)
  for (const x of [0, 92]) {
    g.fillStyle = '#5a100a'
    g.fillRect(x, 0, 36, 160)
    g.fillStyle = '#d9a94a'
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 3; col++) {
        g.beginPath()
        g.arc(x + 7 + col * 11, 44 + row * 20, 2.2, 0, TAU)
        g.fill()
      }
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
}

/** 一块方盒子，四面的贴图按尺寸重复 */
function tiledBox(w: number, h: number, d: number, perUnit: number, rows = 1): THREE.BoxGeometry {
  const box = new THREE.BoxGeometry(w, h, d)
  const uv = box.attributes.uv
  for (let i = 0; i < 24; i++) {
    if (i >= 8 && i < 16) continue
    uv.setXY(i, uv.getX(i) * Math.max(1, Math.round((i < 8 ? d : w) * perUnit)), uv.getY(i) * rows)
  }
  return box
}

/** 沿岸的小摊：四角的布棚，棚里点着灯，把棚布从里面映亮；下面一张摆满东西的桌子 */
function stallGeometry(): THREE.BufferGeometry {
  const parts = [
    graded(new THREE.ConeGeometry(2, 1.1, 4, 3, true).rotateY(Math.PI / 4).translate(0, 2.95, 0), [1.15, 1.05, 0.9], [0.32, 0.28, 0.26], 2.4, 3.5),
    graded(new THREE.BoxGeometry(2.2, 0.85, 0.9).translate(0, 0.5, -0.5), [0.16, 0.14, 0.12], [0.75, 0.68, 0.55], 0, 0.95),
  ]
  for (const x of [-1.25, 1.25]) for (const z of [-1.25, 1.25]) parts.push(tinted(new THREE.BoxGeometry(0.09, 2.5, 0.09).translate(x, 1.25, z), new THREE.Color(0.1, 0.07, 0.05)))
  // 桌上一排红红黄黄的年货
  for (let k = 0; k < 6; k++) parts.push(tinted(new THREE.BoxGeometry(0.28, 0.2 + (k % 3) * 0.1, 0.5).translate(-0.9 + k * 0.36, 1.05, -0.5), new THREE.Color(1.1, k % 2 ? 0.7 : 0.35, 0.25)))
  return mergeGeometries(parts)
}

export function buildTown({ low, rng, steady, twinkle, lanterns, uniforms }: Shared) {
  const group = new THREE.Group()
  const stone = new THREE.MeshStandardMaterial({ color: 0x2c2422, roughness: 0.95 })
  const plaster = new THREE.MeshStandardMaterial({ color: 0xa69e90, roughness: 0.9, emissive: 0x2a1a12 })
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const size = new THREE.Vector3()
  const along = (angle: number, offset: number) => new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)).multiplyScalar(offset)

  // ---------- 岸：石板步道被灯笼映得发红，路边和屋后积着雪 ----------
  const ground = new THREE.RingGeometry(SHORE, 420, 120, 14).rotateX(-Math.PI / 2)
  {
    const { position } = ground.attributes
    const tints = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i++) {
      const inland = Math.hypot(position.getX(i), position.getZ(i)) - SHORE
      // 环形几何体的格子是均匀的，把靠岸的几圈挤近一些，步道上的明暗才细
      const near = Math.exp(-inland * 0.11)
      tints.set([0.035 + 0.2 * near, 0.022 + 0.078 * near, 0.026 + 0.034 * near], i * 3)
    }
    ground.setAttribute('color', new THREE.BufferAttribute(tints, 3))
  }
  const land = new THREE.Mesh(ground, new THREE.MeshBasicMaterial({ vertexColors: true }))
  land.position.y = QUAY
  const wallSide = stone.clone()
  wallSide.side = THREE.BackSide
  const quay = new THREE.Mesh(new THREE.CylinderGeometry(SHORE, SHORE, QUAY + 1, 120, 1, true), wallSide)
  quay.position.y = (QUAY - 1) / 2
  // 驳岸的压顶石，上面一道雪
  const coping = new THREE.Mesh(
    new THREE.CylinderGeometry(SHORE - 0.1, SHORE - 0.1, 0.34, 120, 1, true),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.33, 0.24, 0.24), side: THREE.BackSide }),
  )
  coping.position.y = QUAY - 0.05
  group.add(land, quay, coping)

  // ---------- 殿堂：城楼、鼓楼、大殿都用同一套殿身和屋顶 ----------
  const halls: THREE.BufferGeometry[] = []
  const gables: THREE.BufferGeometry[] = []
  const bricks: THREE.BufferGeometry[] = []
  const eaves: THREE.BufferGeometry[] = []
  const trim: THREE.Vector3[] = []
  /** 砖墙：城脚的灯从 y0 往上打，到 y1 就暗下去了 */
  const brick = (geometry: THREE.BufferGeometry, y0: number, y1: number) => bricks.push(graded(geometry, [0.62, 0.33, 0.17], [0.15, 0.075, 0.06], y0, y1))
  /** 一层殿身加一个两坡的屋顶。at 是殿身底面的中心。返回屋脊的高度 */
  const tier = (at: THREE.Vector3, angle: number, w: number, h: number, d: number, bays: number, rise: number) => {
    halls.push(tiledBox(w, h, d, bays / w).rotateY(angle).translate(at.x, at.y + h / 2, at.z))
    gables.push(gableGeometry((w * 1.2) / (RIDGES * 0.6)).scale(w * 1.2, rise, d * 1.5).rotateY(angle).translate(at.x, at.y + h - 0.05, at.z))
    // 正脊和前后檐口的灯带
    const lines: [out: number, lift: number][] = [
      [0, rise + 0.05],
      [-0.46 * d * 1.5, 0.05],
      [0.46 * d * 1.5, 0.05],
    ]
    for (const [out, lift] of lines) {
      const mid = at.clone().addScaledVector(polar(angle, 1), out).setY(at.y + h + lift)
      trim.push(mid.clone().add(along(angle, -w * 0.6)), mid.clone().add(along(angle, w * 0.6)))
    }
    return at.y + h + rise
  }
  /** 檐下挂的一排大灯笼 */
  const lanternRow = (at: THREE.Vector3, angle: number, span: number, count: number, out: number) => {
    for (let i = 0; i < count; i++) {
      lanterns.push({ p: at.clone().add(along(angle, (i / (count - 1) - 0.5) * span)).addScaledVector(polar(angle, 1), -out), color: LANTERN, size: 2.6 })
    }
  }

  // 城楼：青砖的城台，正中一个门洞，上面两层城楼
  {
    const at = polar(GATE_AT, SHORE + 13, QUAY)
    brick(tiledBox(40, 9, 11, 0.125, 2).rotateY(GATE_AT).translate(at.x, at.y + 4.5, at.z), at.y, at.y + 9)
    // 垛口
    for (let x = -19.2; x <= 19.21; x += 2.4) {
      const merlon = at.clone().add(along(GATE_AT, x)).addScaledVector(polar(GATE_AT, 1), -5.2)
      bricks.push(snowTopped(new THREE.BoxGeometry(1.3, 1, 0.7).rotateY(GATE_AT).translate(merlon.x, at.y + 9.5, merlon.z), new THREE.Color(0.2, 0.1, 0.075), new THREE.Color(0.55, 0.52, 0.62)))
    }
    const ridge = tier(at.clone().setY(at.y + 9), GATE_AT, 27, 4.2, 7, 7, 2.6)
    tier(at.clone().setY(ridge - 1), GATE_AT, 17, 3.4, 5, 5, 3)
    lanternRow(at.clone().setY(at.y + 12), GATE_AT, 22, 5, 4.6)
    // 城门洞，两边各挂一只大灯笼
    const door = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 7), gateDoorMaterial())
    door.position.copy(at).addScaledVector(polar(GATE_AT, 1), -5.56).setY(at.y + 3.5)
    door.rotation.y = GATE_AT + Math.PI
    group.add(door)
    for (const side of [-4.4, 4.4]) {
      lanterns.push({ p: at.clone().add(along(GATE_AT, side)).addScaledVector(polar(GATE_AT, 1), -6).setY(at.y + 5.2), color: LANTERN, size: 3.4 })
    }
  }

  // 大殿：石台上一座重檐的殿
  {
    const at = polar(HALL_AT, SHORE + 15, QUAY)
    brick(tiledBox(34, 1.6, 17, 0.125).rotateY(HALL_AT).translate(at.x, at.y + 0.8, at.z), at.y, at.y + 4)
    const ridge = tier(at.clone().setY(at.y + 1.6), HALL_AT, 26, 5.2, 10, 7, 3.2)
    tier(at.clone().setY(ridge - 1.4), HALL_AT, 15, 3, 6, 5, 3.4)
    lanternRow(at.clone().setY(at.y + 5.2), HALL_AT, 21, 5, 6.2)
  }

  // 鼓楼：砖台上三层收进去的方楼，四角翘起来
  {
    const at = polar(DRUM_AT, SHORE + 13, QUAY)
    brick(tiledBox(15, 6, 15, 0.125, 2).rotateY(DRUM_AT).translate(at.x, at.y + 3, at.z), at.y, at.y + 6)
    let y = at.y + 6
    for (const [w, h] of [
      [11.5, 4.2],
      [9, 3.6],
      [6.6, 3.4],
    ]) {
      halls.push(tiledBox(w, h, w, 3 / w).rotateY(DRUM_AT).translate(at.x, y + h / 2, at.z))
      const reach = (w / 2 + 2.3) * Math.SQRT2
      eaves.push(roofGeometry(4).scale(reach, w === 6.6 ? 3.4 : 1.8, reach).rotateY(DRUM_AT).translate(at.x, y + h - 0.05, at.z))
      for (let k = 0; k < 4; k++) {
        const corner = at.clone().add(polar(DRUM_AT + Math.PI / 4 + (k / 4) * TAU, reach * 1.16, y + h + 0.2))
        trim.push(corner, at.clone().add(polar(DRUM_AT + Math.PI / 4 + ((k + 1) / 4) * TAU, reach * 1.16, y + h + 0.2)))
        lanterns.push({ p: corner.clone().setY(y + h - 0.7), color: LANTERN, size: 2 })
      }
      y += h + 0.7
    }
    steady.push({ p: at.clone().setY(y + 3.2), color: 0xffd27a, size: 2.4 })
  }
  const roofTiles = tileMaterial(true, 40 / RIDGES)
  group.add(new THREE.Mesh(mergeGeometries(halls), bayMaterial(1)), new THREE.Mesh(mergeGeometries(gables), tileMaterial(true, 1, true)))
  group.add(new THREE.Mesh(mergeGeometries(bricks), brickMaterial()), new THREE.Mesh(mergeGeometries(eaves), roofTiles))
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(trim), new THREE.LineBasicMaterial({ color: new THREE.Color(1.7, 1.2, 0.5) })))

  // ---------- 民居：前排临水的平房，后排高出一截的木楼 ----------
  const taken = (angle: number, half: number) =>
    apart(angle, GATE_AT) < 0.19 + half || apart(angle, HALL_AT) < 0.17 + half || apart(angle, DRUM_AT) < 0.09 + half || BRIDGES.some((bridge) => apart(angle, bridge) < 0.022 + half)
  const fronts: THREE.BufferGeometry[] = []
  const upstairs: THREE.BufferGeometry[] = []
  const bodies: THREE.BufferGeometry[] = []
  const roofs: { at: THREE.Vector3; angle: number; w: number; h: number; d: number; rise: number }[] = []
  const gableEnds: { at: THREE.Vector3; angle: number; h: number; d: number }[] = []
  /** 一面贴图的墙，朝着湖心。repeat 是横着铺几张 */
  const wall = (list: THREE.BufferGeometry[], at: THREE.Vector3, angle: number, w: number, h: number, d: number, repeat: number) => {
    const face = new THREE.PlaneGeometry(w, h)
    for (let i = 0; i < 4; i++) face.attributes.uv.setX(i, face.attributes.uv.getX(i) * repeat)
    const front = at.clone().addScaledVector(polar(angle, 1), -d / 2 - 0.03)
    list.push(face.rotateY(angle + Math.PI).translate(front.x, QUAY + h / 2, front.z))
    return front
  }
  for (let angle = 0; angle < TAU; ) {
    const bays = rng() < 0.5 ? 3 : 4
    const w = bays * 4
    const r = SHORE + 10 + rng() * 3
    const half = w / r / 2
    const mid = angle + half
    angle += (w + 0.6 + (rng() < 0.2 ? 3 + rng() * 3 : 0)) / r
    if (taken(mid, half)) continue
    const h = 5 + rng() * 1.6
    const d = 8
    const at = polar(mid, r, QUAY)
    const front = wall(fronts, at, mid, w, h, d, bays / 2)
    bodies.push(new THREE.BoxGeometry(w, h, d).rotateY(mid).translate(at.x, QUAY + h / 2, at.z))
    roofs.push({ at: at.clone().setY(QUAY + h), angle: mid, w, h, d, rise: 1.7 + h * 0.2 })
    // 檐下一间挂一只灯笼
    for (let bay = 0; bay < bays; bay++) {
      lanterns.push({ p: front.clone().add(along(mid, ((bay + 0.5) / bays - 0.5) * w)).addScaledVector(polar(mid, 1), -0.75).setY(QUAY + h - 0.95), color: LANTERN, size: 1.35 })
    }
    for (const side of [-1, 1]) gableEnds.push({ at: at.clone().add(along(mid, side * (w / 2 + 0.1))).setY(QUAY + h), angle: mid, h, d })
  }
  for (let angle = 0; angle < TAU; ) {
    const w = 10 + rng() * 8
    const r = SHORE + 26 + rng() * 5
    const half = w / r / 2
    const mid = angle + half
    angle += (w + 1 + rng() * 4) / r
    if (apart(mid, GATE_AT) < 0.1 + half || apart(mid, HALL_AT) < 0.12 + half) continue
    const h = 10 + rng() * 4
    const at = polar(mid, r, QUAY)
    wall(upstairs, at, mid, w, h, 9, w / 16)
    bodies.push(new THREE.BoxGeometry(w, h, 9).rotateY(mid).translate(at.x, QUAY + h / 2, at.z))
    roofs.push({ at: at.clone().setY(QUAY + h), angle: mid, w, h, d: 9, rise: 3 })
  }
  group.add(new THREE.Mesh(mergeGeometries(fronts), facadeMaterial()), new THREE.Mesh(mergeGeometries(upstairs), upstairsMaterial()), new THREE.Mesh(mergeGeometries(bodies), plaster))
  const tiles = new THREE.InstancedMesh(gableGeometry(4), tileMaterial(false, 1, true), roofs.length)
  // 屋脊和马头墙的墙头都压着黑瓦，瓦上是雪
  const capped = new THREE.InstancedMesh(
    snowTopped(new THREE.BoxGeometry(1, 1, 1), new THREE.Color(0.05, 0.048, 0.06)),
    new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x221e2a }),
    roofs.length + gableEnds.length * 2,
  )
  roofs.forEach((roof, i) => {
    turn.setFromAxisAngle(up, roof.angle)
    tiles.setMatrixAt(i, matrix.compose(roof.at, turn, size.set(roof.w * 1.08, roof.rise, roof.d * 1.25)))
    capped.setMatrixAt(i, matrix.compose(roof.at.clone().setY(roof.at.y + roof.rise + 0.08), turn, size.set(roof.w * 1.1, 0.42, 0.5)))
  })
  // 马头墙：山墙高出屋面，一级一级跌下来
  const steps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), plaster, gableEnds.length * 2)
  gableEnds.forEach((end, i) => {
    turn.setFromAxisAngle(up, end.angle)
    const levels: [depth: number, height: number][] = [
      [end.d * 0.96, 1.5],
      [end.d * 0.5, 2.9],
    ]
    levels.forEach(([depth, height], k) => {
      steps.setMatrixAt(i * 2 + k, matrix.compose(end.at.clone().setY(end.at.y + height / 2), turn, size.set(0.5, height, depth)))
      capped.setMatrixAt(roofs.length + i * 2 + k, matrix.compose(end.at.clone().setY(end.at.y + height + 0.12), turn, size.set(0.9, 0.26, depth + 0.6)))
    })
  })
  tiles.frustumCulled = steps.frustumCulled = capped.frustumCulled = false
  group.add(tiles, steps, capped)

  // ---------- 沿岸：一整圈灯笼串、小摊、挂满灯的树、逛街的人 ----------
  const spans = Math.round((TAU * SHORE) / 15)
  for (let k = 0; k < spans; k++) {
    for (let i = 0; i < 9; i++) {
      const u = i / 9
      lanterns.push({ p: polar(((k + u) / spans) * TAU, SHORE + 1.2, QUAY + 5.4 - Math.sin(u * Math.PI) * 1.4), color: LANTERN, size: 1.25 })
    }
  }
  // 小摊：城门和桥头前面不摆
  const stallAngles: number[] = []
  for (let k = 0; k < (low ? 20 : 44); k++) {
    const angle = ((k + rng() * 0.5) / (low ? 20 : 44)) * TAU
    if (apart(angle, GATE_AT) > 0.045 && BRIDGES.every((bridge) => apart(angle, bridge) > 0.03)) stallAngles.push(angle)
  }
  const stalls = new THREE.InstancedMesh(stallGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }), stallAngles.length)
  const cloth = new THREE.Color()
  stallAngles.forEach((angle, k) => {
    const at = polar(angle, SHORE + 4, QUAY)
    stalls.setMatrixAt(k, matrix.compose(at, turn.setFromAxisAngle(up, angle), size.setScalar(1)))
    stalls.setColorAt(k, cloth.set([0xb03018, 0xc07a22, 0x8a2a3a][k % 3]))
    steady.push({ p: at.clone().setY(QUAY + 2.2), color: 0xffb868, size: 2 })
  })
  stalls.frustumCulled = false
  group.add(stalls)
  const samples = Array.from({ length: 3 }, () => litTree(rng, 1.7, low ? 0.8 : 0.5))
  const twigs: THREE.Vector3[] = []
  for (let k = 0; k < (low ? 16 : 36); k++) {
    const angle = ((k + rng() * 0.6) / (low ? 16 : 36)) * TAU
    if (apart(angle, GATE_AT) < 0.03) continue
    const sample = samples[k % samples.length]
    const place = new THREE.Matrix4().compose(polar(angle, SHORE + 2.4, QUAY), new THREE.Quaternion().setFromAxisAngle(up, rng() * TAU), new THREE.Vector3(1, 1, 1).multiplyScalar(1 + rng() * 0.4))
    for (const p of sample.twigs) twigs.push(p.clone().applyMatrix4(place))
    sample.lights.forEach((p, i) => {
      const at = p.clone().applyMatrix4(place)
      if (i % 7 === 3) lanterns.push({ p: at, color: LANTERN, size: 0.85 })
      else twinkle.push({ p: at, color: 0xffc27a, size: 0.55 })
    })
  }
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(twigs), new THREE.LineBasicMaterial({ color: 0x4a2c1c })))

  const people: Person[] = []
  while (people.length < (low ? 50 : 150)) {
    const angle = rng() * TAU
    people.push({ at: polar(angle, SHORE + 1.6 + rng() * 4, QUAY), tall: 0.92 + rng() * 0.2, facing: angle + Math.PI + (rng() - 0.5) * 3 })
  }
  const crowd = makeCrowd(people, rng, uniforms.uTime, new THREE.Color(0.5, 0.2, 0.1))
  group.add(crowd.group)

  // ---------- 远处山头上的一座塔：起始的视角里，它在城楼背后 ----------
  {
    const at = polar(FAR + 0.75, 300)
    // 山头：馒头似的一座，山脚化在雾里，和背后的远山接得上
    const slope = Array.from({ length: 14 }, (_, i) => {
      const u = i / 13
      return new THREE.Vector2(74 * u + 0.01, 30 * (1 - u) ** 1.7 * (1 + 0.08 * Math.sin(u * 19)))
    }).reverse()
    const hill = graded(new THREE.LatheGeometry(slope, 40).scale(1.3, 1, 1), [0.07, 0.02, 0.016], [0.026, 0.0085, 0.012], 0, 24)
    const parts: THREE.BufferGeometry[] = [hill]
    for (let i = 0; i < 7; i++) {
      const r = 5.6 - i * 0.55
      const y = 29 + i * 3.6
      parts.push(graded(new THREE.CylinderGeometry(r * 0.62, r * 0.66, 2.7, 8, 1, true).translate(0, y + 1.3, 0), [0.75, 0.32, 0.1], [0.3, 0.09, 0.03], y, y + 2.6))
      parts.push(graded(new THREE.CylinderGeometry(r * 0.55, r * 1.28, 1.1, 8, 1, true).translate(0, y + 3.1, 0), [0.32, 0.15, 0.06], [0.09, 0.05, 0.05], y + 2.6, y + 3.6))
      if (i % 2 === 0) for (let k = 0; k < 8; k++) steady.push({ p: at.clone().add(polar((k / 8) * TAU, r * 1.3, y + 2.5)), color: 0xff8a3a, size: 1.3 })
    }
    parts.push(graded(new THREE.ConeGeometry(0.7, 7, 6).translate(0, 57.6, 0), [0.8, 0.45, 0.15], [0.4, 0.2, 0.06], 54, 61))
    const far = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }))
    far.position.copy(at).setY(-1)
    group.add(far)
  }
  return {
    group,
    /** 岸上的人有多起劲（0 到 1） */
    cheer: crowd.cheer,
  }
}
