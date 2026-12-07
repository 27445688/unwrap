import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, polar, type GlowSpot } from '../../common'
import { BRIDGES, DRUM_AT, FAR, GATE_AT, GROUND, HALL_AT, SHORE, apart } from './layout'
import { bayMaterial, tileMaterial } from './pagoda'
import { gableGeometry, roofGeometry } from './roofs'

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
 * 民居临水的一面，一张图是两间：左边一间开着门、贴着春联，右边一间是亮着灯的花窗。
 * 檐下各挂一只灯笼。
 */
function facadeMaterial(): THREE.MeshStandardMaterial {
  const W = 256
  const H = 192
  const { canvas, g } = blank(W, H)
  const lit = blank(W, H)
  g.fillStyle = '#cfc8b8'
  g.fillRect(0, 0, W, H)
  // 墙脚的水渍和石基
  const stain = g.createLinearGradient(0, 110, 0, H)
  stain.addColorStop(0, 'rgba(90, 84, 76, 0)')
  stain.addColorStop(1, 'rgba(90, 84, 76, 0.55)')
  g.fillStyle = stain
  g.fillRect(0, 110, W, H - 110)
  g.fillStyle = '#5c5852'
  g.fillRect(0, H - 16, W, 16)
  // 粉墙被灯笼映成暖色
  lit.g.fillStyle = '#3a2416'
  lit.g.fillRect(0, 0, W, H)
  lit.g.fillStyle = '#120a06'
  lit.g.fillRect(0, H - 16, W, 16)

  // 门：两扇木门，门缝里透着光，两边贴着春联，门楣上一块匾
  g.fillStyle = '#4a2416'
  g.fillRect(36, 66, 56, 110)
  lit.g.fillStyle = '#1c0d06'
  lit.g.fillRect(36, 66, 56, 110)
  lit.g.fillStyle = '#ffb45a'
  lit.g.fillRect(62.5, 68, 3, 106)
  for (const x of [22, 96]) {
    g.fillStyle = '#c8281c'
    g.fillRect(x, 72, 10, 92)
    lit.g.fillStyle = '#7a140c'
    lit.g.fillRect(x, 72, 10, 92)
  }
  g.fillStyle = '#2a1a12'
  g.fillRect(44, 50, 40, 13)
  for (const ctx of [g, lit.g]) {
    // 门上的“福”：一块斜着贴的红方纸
    ctx.save()
    ctx.translate(64, 112)
    ctx.rotate(Math.PI / 4)
    ctx.fillStyle = ctx === g ? '#d62a1c' : '#8a160c'
    ctx.fillRect(-10, -10, 20, 20)
    ctx.restore()
  }

  // 花窗：糊着纸，里面点着灯
  const warm = lit.g.createLinearGradient(0, 72, 0, 132)
  warm.addColorStop(0, '#ffd890')
  warm.addColorStop(1, '#ff9a3c')
  g.fillStyle = '#e0a04a'
  g.fillRect(160, 72, 64, 60)
  lit.g.fillStyle = warm
  lit.g.fillRect(160, 72, 64, 60)
  for (const ctx of [g, lit.g]) {
    ctx.strokeStyle = ctx === g ? '#3a1c10' : '#1a0a04'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    for (let i = 1; i < 5; i++) {
      ctx.moveTo(160 + i * 12.8, 72)
      ctx.lineTo(160 + i * 12.8, 132)
      ctx.moveTo(160, 72 + i * 12)
      ctx.lineTo(224, 72 + i * 12)
    }
    ctx.stroke()
    ctx.lineWidth = 5
    ctx.strokeRect(160, 72, 64, 60)
    // 檐下的灯笼
    for (const x of [64, 192]) {
      ctx.fillStyle = ctx === g ? '#d62a1c' : '#ff3a20'
      ctx.beginPath()
      ctx.ellipse(x, 30, 11, 13, 0, 0, TAU)
      ctx.fill()
      ctx.fillStyle = ctx === g ? '#d9a94a' : '#8a6420'
      ctx.fillRect(x - 5, 15, 10, 3)
      ctx.fillRect(x - 5, 42, 10, 3)
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  const glow = new THREE.CanvasTexture(lit.canvas)
  for (const texture of [map, glow]) {
    texture.colorSpace = THREE.SRGBColorSpace
    texture.wrapS = THREE.RepeatWrapping
    texture.anisotropy = 4
  }
  return new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.9 })
}

/** 城台的青砖 */
function brickMaterial(): THREE.MeshStandardMaterial {
  const { canvas, g } = blank(128, 64)
  g.fillStyle = '#3c4044'
  g.fillRect(0, 0, 128, 64)
  for (let row = 0; row < 8; row++) {
    for (let x = row % 2 ? -8 : 0; x < 128; x += 16) {
      const tone = 84 + ((row * 37 + x * 13) % 30)
      g.fillStyle = `rgb(${tone}, ${tone + 4}, ${tone + 8})`
      g.fillRect(x + 1, row * 8 + 1, 14, 6)
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 4
  return new THREE.MeshStandardMaterial({ map, roughness: 0.9, emissive: 0x3a2820 })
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

interface Shared {
  low: boolean
  rng: () => number
  steady: GlowSpot[]
  twinkle: GlowSpot[]
}

export function buildTown({ low, rng, steady, twinkle }: Shared): THREE.Group {
  const group = new THREE.Group()
  const stone = new THREE.MeshStandardMaterial({ color: 0x241c1a, roughness: 0.95 })
  const plaster = new THREE.MeshStandardMaterial({ color: 0xa69e90, roughness: 0.9, emissive: 0x2a1a10 })
  const darkTile = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.65, side: THREE.DoubleSide })
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const size = new THREE.Vector3()
  const along = (angle: number, offset: number) => new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)).multiplyScalar(offset)

  // ---------- 岸 ----------
  const land = new THREE.Mesh(new THREE.RingGeometry(SHORE, 420, 96).rotateX(-Math.PI / 2), stone)
  land.position.y = QUAY
  const wallSide = stone.clone()
  wallSide.side = THREE.BackSide
  const quay = new THREE.Mesh(new THREE.CylinderGeometry(SHORE, SHORE, QUAY + 1, 96, 1, true), wallSide)
  quay.position.y = (QUAY - 1) / 2
  group.add(land, quay)

  // ---------- 殿堂：城楼、鼓楼、大殿都用同一套殿身和屋顶 ----------
  const halls: THREE.BufferGeometry[] = []
  const gables: THREE.BufferGeometry[] = []
  const bricks: THREE.BufferGeometry[] = []
  const eaves: THREE.BufferGeometry[] = []
  const trim: THREE.Vector3[] = []
  /** 一层殿身加一个两坡的屋顶。at 是殿身底面的中心。返回屋脊的高度 */
  const tier = (at: THREE.Vector3, angle: number, w: number, h: number, d: number, bays: number, rise: number) => {
    halls.push(tiledBox(w, h, d, bays / w).rotateY(angle).translate(at.x, at.y + h / 2, at.z))
    gables.push(gableGeometry().scale(w * 1.2, rise, d * 1.5).rotateY(angle).translate(at.x, at.y + h - 0.05, at.z))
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
      steady.push({ p: at.clone().add(along(angle, (i / (count - 1) - 0.5) * span)).addScaledVector(polar(angle, 1), -out), color: 0xff3a22, size: 3 })
    }
  }

  // 城楼：青砖的城台，正中一个门洞，上面两层城楼
  {
    const at = polar(GATE_AT, SHORE + 13, QUAY)
    bricks.push(tiledBox(40, 9, 11, 0.25, 2).rotateY(GATE_AT).translate(at.x, at.y + 4.5, at.z))
    // 垛口
    for (let x = -19.2; x <= 19.21; x += 2.4) {
      const merlon = at.clone().add(along(GATE_AT, x)).addScaledVector(polar(GATE_AT, 1), -5.2)
      bricks.push(new THREE.BoxGeometry(1.3, 1, 0.7).rotateY(GATE_AT).translate(merlon.x, at.y + 9.5, merlon.z))
    }
    const ridge = tier(at.clone().setY(at.y + 9), GATE_AT, 27, 4.2, 7, 7, 2.6)
    tier(at.clone().setY(ridge - 1), GATE_AT, 17, 3.4, 5, 5, 3)
    lanternRow(at.clone().setY(at.y + 12.2), GATE_AT, 22, 5, 4.4)
    // 城门洞，两边各挂一只大灯笼
    const door = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 7), gateDoorMaterial())
    door.position.copy(at).addScaledVector(polar(GATE_AT, 1), -5.56).setY(at.y + 3.5)
    door.rotation.y = GATE_AT + Math.PI
    group.add(door)
    for (const side of [-4.4, 4.4]) {
      steady.push({ p: at.clone().add(along(GATE_AT, side)).addScaledVector(polar(GATE_AT, 1), -6).setY(at.y + 5.4), color: 0xff3a22, size: 3.4 })
    }
  }

  // 大殿：石台上一座重檐的殿
  {
    const at = polar(HALL_AT, SHORE + 15, QUAY)
    bricks.push(tiledBox(34, 1.6, 17, 0.25).rotateY(HALL_AT).translate(at.x, at.y + 0.8, at.z))
    const ridge = tier(at.clone().setY(at.y + 1.6), HALL_AT, 26, 5.2, 10, 7, 3.2)
    tier(at.clone().setY(ridge - 1.4), HALL_AT, 15, 3, 6, 5, 3.4)
    lanternRow(at.clone().setY(at.y + 5.4), HALL_AT, 21, 5, 6)
  }

  // 鼓楼：砖台上三层收进去的方楼，四角翘起来
  {
    const at = polar(DRUM_AT, SHORE + 13, QUAY)
    bricks.push(tiledBox(15, 6, 15, 0.25, 2).rotateY(DRUM_AT).translate(at.x, at.y + 3, at.z))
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
        steady.push({ p: corner.clone().setY(y + h - 0.5), color: 0xff3a22, size: 2 })
      }
      y += h + 0.7
    }
    steady.push({ p: at.clone().setY(y + 3.2), color: 0xffd27a, size: 2.4 })
  }
  group.add(new THREE.Mesh(mergeGeometries(halls), bayMaterial(1)), new THREE.Mesh(mergeGeometries(gables), darkTile))
  group.add(new THREE.Mesh(mergeGeometries(bricks), brickMaterial()), new THREE.Mesh(mergeGeometries(eaves), tileMaterial(40)))
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(trim), new THREE.LineBasicMaterial({ color: new THREE.Color(1.7, 1.2, 0.5) })))

  // ---------- 民居：前排临水，后排高一些 ----------
  const taken = (angle: number, half: number) =>
    apart(angle, GATE_AT) < 0.19 + half || apart(angle, HALL_AT) < 0.17 + half || apart(angle, DRUM_AT) < 0.09 + half || BRIDGES.some((bridge) => apart(angle, bridge) < 0.022 + half)
  const fronts: THREE.BufferGeometry[] = []
  const bodies: THREE.BufferGeometry[] = []
  const roofs: { at: THREE.Vector3; angle: number; w: number; h: number; d: number }[] = []
  const gableEnds: { at: THREE.Vector3; angle: number; h: number; d: number }[] = []
  for (let angle = 0; angle < TAU; ) {
    const bays = rng() < 0.5 ? 3 : 4
    const w = bays * 4
    const r = SHORE + 9 + rng() * 3
    const half = w / r / 2
    const mid = angle + half
    angle += (w + 0.6 + (rng() < 0.2 ? 3 + rng() * 3 : 0)) / r
    if (taken(mid, half)) continue
    const h = 5 + rng() * 1.6
    const d = 8
    const at = polar(mid, r, QUAY)
    const face = new THREE.PlaneGeometry(w, h)
    for (let i = 0; i < 4; i++) face.attributes.uv.setX(i, face.attributes.uv.getX(i) * (bays / 2))
    const front = at.clone().addScaledVector(polar(mid, 1), -d / 2 - 0.03)
    fronts.push(face.rotateY(mid + Math.PI).translate(front.x, QUAY + h / 2, front.z))
    bodies.push(new THREE.BoxGeometry(w, h, d).rotateY(mid).translate(at.x, QUAY + h / 2, at.z))
    roofs.push({ at: at.clone().setY(QUAY + h), angle: mid, w, h, d })
    // 门前的一团暖光
    steady.push({ p: front.clone().addScaledVector(polar(mid, 1), -1.5).setY(QUAY + 2.2), color: 0x8a3c12, size: 11 })
    for (const side of [-1, 1]) gableEnds.push({ at: at.clone().add(along(mid, side * (w / 2 + 0.1))).setY(QUAY + h), angle: mid, h, d })
  }
  // 后排：只是剪影，零星几扇亮着的窗
  for (let angle = 0; angle < TAU; ) {
    const w = 10 + rng() * 8
    const r = SHORE + 25 + rng() * 5
    const half = w / r / 2
    const mid = angle + half
    angle += (w + 1 + rng() * 4) / r
    if (apart(mid, GATE_AT) < 0.1 + half || apart(mid, HALL_AT) < 0.12 + half) continue
    const h = 7 + rng() * 4
    const at = polar(mid, r, QUAY)
    bodies.push(new THREE.BoxGeometry(w, h, 9).rotateY(mid).translate(at.x, QUAY + h / 2, at.z))
    roofs.push({ at: at.clone().setY(QUAY + h), angle: mid, w, h, d: 9 })
    if (rng() < 0.7) steady.push({ p: at.clone().add(along(mid, (rng() - 0.5) * w * 0.6)).addScaledVector(polar(mid, 1), -4.7).setY(QUAY + h * 0.7), color: 0xffb45a, size: 1.8 })
  }
  group.add(new THREE.Mesh(mergeGeometries(fronts), facadeMaterial()), new THREE.Mesh(mergeGeometries(bodies), plaster))
  const tiles = new THREE.InstancedMesh(gableGeometry(), darkTile, roofs.length)
  roofs.forEach((roof, i) => {
    tiles.setMatrixAt(i, matrix.compose(roof.at, turn.setFromAxisAngle(up, roof.angle), size.set(roof.w * 1.08, 1.5 + roof.h * 0.2, roof.d * 1.25)))
  })
  // 马头墙：山墙高出屋面，一级一级跌下来，墙头压着一道黑瓦
  const steps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), plaster, gableEnds.length * 2)
  const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), darkTile, gableEnds.length * 2)
  gableEnds.forEach((end, i) => {
    turn.setFromAxisAngle(up, end.angle)
    const levels: [depth: number, height: number][] = [
      [end.d * 0.96, 1.5],
      [end.d * 0.5, 2.7],
    ]
    levels.forEach(([depth, height], k) => {
      steps.setMatrixAt(i * 2 + k, matrix.compose(end.at.clone().setY(end.at.y + height / 2), turn, size.set(0.5, height, depth)))
      caps.setMatrixAt(i * 2 + k, matrix.compose(end.at.clone().setY(end.at.y + height + 0.1), turn, size.set(0.85, 0.2, depth + 0.5)))
    })
  })
  tiles.frustumCulled = steps.frustumCulled = caps.frustumCulled = false
  group.add(tiles, steps, caps)

  // ---------- 沿岸：一整圈灯笼串、小摊、挂满灯的树 ----------
  const spans = Math.round((TAU * SHORE) / 15)
  for (let k = 0; k < spans; k++) {
    for (let i = 0; i < 11; i++) {
      const u = i / 11
      steady.push({ p: polar(((k + u) / spans) * TAU, SHORE + 1.2, QUAY + 5 - Math.sin(u * Math.PI) * 1.3), color: 0xff3a22, size: 1.3 })
    }
  }
  // 小摊：城门和桥头前面不摆
  const stallAngles: number[] = []
  for (let k = 0; k < (low ? 20 : 44); k++) {
    const angle = ((k + rng() * 0.5) / (low ? 20 : 44)) * TAU
    if (apart(angle, GATE_AT) > 0.045 && BRIDGES.every((bridge) => apart(angle, bridge) > 0.03)) stallAngles.push(angle)
  }
  const stalls = new THREE.InstancedMesh(new THREE.ConeGeometry(1.9, 1.2, 4).rotateY(Math.PI / 4), new THREE.MeshLambertMaterial(), stallAngles.length)
  const cloth = new THREE.Color()
  stallAngles.forEach((angle, k) => {
    const at = polar(angle, SHORE + 3.6, QUAY + 2.9)
    stalls.setMatrixAt(k, matrix.compose(at, turn.setFromAxisAngle(up, angle), size.setScalar(1)))
    stalls.setColorAt(k, cloth.set(k % 3 === 0 ? 0xb8862a : 0x9a1a12))
    steady.push({ p: at.clone().setY(QUAY + 1.9), color: 0xffc27a, size: 2.2 })
  })
  group.add(stalls)
  for (let k = 0; k < (low ? 14 : 30); k++) {
    const foot = polar(((k + rng() * 0.6) / (low ? 14 : 30)) * TAU, SHORE + 6, QUAY + 5.5)
    for (let i = 0; i < (low ? 9 : 16); i++) {
      twinkle.push({ p: foot.clone().add(new THREE.Vector3(rng() - 0.5, rng() - 0.4, rng() - 0.5).multiplyScalar(5)), color: i % 3 ? 0xff3a22 : 0xffd9a0, size: 1 })
    }
  }

  // ---------- 远山上的一座塔：起始的视角里，它在城楼背后 ----------
  {
    const angle = FAR + 0.75
    const at = polar(angle, 318)
    const hill = new THREE.Mesh(new THREE.ConeGeometry(80, 40, 16), new THREE.MeshBasicMaterial({ color: 0x1a0907 }))
    hill.position.copy(at).setY(18)
    const tiersGeometry: THREE.BufferGeometry[] = []
    for (let i = 0; i < 7; i++) {
      const r = 5.6 - i * 0.55
      tiersGeometry.push(new THREE.CylinderGeometry(r * 0.62, r * 0.66, 3.4, 8).translate(0, 39 + i * 3.6, 0))
      tiersGeometry.push(new THREE.ConeGeometry(r * 1.25, 1.2, 8).translate(0, 41.2 + i * 3.6, 0))
      for (let k = 0; k < 8; k++) steady.push({ p: at.clone().add(polar((k / 8) * TAU, r * 1.25, 40.6 + i * 3.6)), color: 0xffb45a, size: 2 })
    }
    const far = new THREE.Mesh(mergeGeometries(tiersGeometry), new THREE.MeshBasicMaterial({ color: 0x2a0e0a }))
    far.position.copy(at)
    group.add(hill, far)
  }
  return group
}
