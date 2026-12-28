import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { now } from '../../../lib/clock'
import { seeded } from '../../../scene/util'
import { TAU, polar, stick, tinted, type GlowSpot } from '../../common'
import { GROUND } from './layout'

/** 贴图上每个世界单位画多少像素 */
const PX = 32

/** 墙上的一个拱形洞口：位置和大小都是世界单位，y 从墙脚往上量 */
interface Opening {
  x: number
  y: number
  w: number
  h: number
  lit: boolean
  /** 钟室的百叶 */
  louver?: boolean
}

function blank(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return { canvas, g: canvas.getContext('2d')! }
}

function arch(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = w / 2
  g.beginPath()
  g.moveTo(x, y + h)
  g.lineTo(x, y + r)
  g.arc(x + r, y + r, r, Math.PI, 0)
  g.lineTo(x + w, y + h)
  g.closePath()
}

/**
 * 一面石墙：错缝砌的方石，两侧是隅石，墙上开着拱窗。
 * 返回两张图：底色，和自发光图：亮着的窗，加上灯照在石头上的光（从墙脚往上打的，和 lamps 里壁灯照出来的）。
 */
function wallTextures(w: number, h: number, openings: Opening[], seed: number, course = 16, lamps: [x: number, y: number, reach: number][] = []) {
  const W = w * PX
  const H = h * PX
  const rng = seeded(seed)
  const { canvas, g } = blank(W, H)
  const lit = blank(W, H)
  g.fillStyle = '#5d564c'
  g.fillRect(0, 0, W, H)
  for (let y = 0, row = 0; y < H; y += course, row++) {
    let x = row % 2 ? -course * 0.8 : 0
    while (x < W) {
      const bw = course * (1.6 + rng())
      const tone = 158 + rng() * 30
      g.fillStyle = `rgb(${tone}, ${tone - 9}, ${tone - 26})`
      g.fillRect(x + 1, y + 1, bw - 2, course - 2)
      // 每块石头上沿亮一线、下沿暗一线，看得出是一块块凸出来的
      g.fillStyle = 'rgba(255, 244, 220, 0.22)'
      g.fillRect(x + 1, y + 1, bw - 2, 1.5)
      g.fillStyle = 'rgba(30, 22, 12, 0.25)'
      g.fillRect(x + 1, y + course - 2.5, bw - 2, 1.5)
      x += bw
    }
    // 两侧的隅石：一长一短交替
    const quoin = row % 2 ? 30 : 20
    g.fillStyle = `rgb(${206 + rng() * 14}, ${196 + rng() * 10}, 170)`
    g.fillRect(1, y + 1, quoin, course - 2)
    g.fillRect(W - quoin - 1, y + 1, quoin, course - 2)
  }
  // 灯光照着的石头：先把石墙抄一份，再按光的浓淡抠出来，石缝就都还在
  const wash = blank(W, H)
  const rise = wash.g.createLinearGradient(0, H, 0, H * 0.35)
  rise.addColorStop(0, 'rgba(255, 190, 110, 0.42)')
  rise.addColorStop(1, 'rgba(255, 170, 90, 0)')
  wash.g.fillStyle = rise
  wash.g.fillRect(0, 0, W, H)
  for (const [x, y, reach] of lamps) {
    const pool = wash.g.createRadialGradient(x * PX, H - y * PX, 0, x * PX, H - y * PX, reach * PX)
    pool.addColorStop(0, 'rgba(255, 205, 135, 0.75)')
    pool.addColorStop(0.4, 'rgba(255, 180, 100, 0.34)')
    pool.addColorStop(1, 'rgba(255, 160, 80, 0)')
    wash.g.fillStyle = pool
    wash.g.fillRect(0, 0, W, H)
  }
  lit.g.fillStyle = '#000'
  lit.g.fillRect(0, 0, W, H)
  lit.g.drawImage(wash.canvas, 0, 0)
  lit.g.globalCompositeOperation = 'multiply'
  lit.g.drawImage(canvas, 0, 0)
  lit.g.globalCompositeOperation = 'source-over'
  for (const o of openings) {
    const x = o.x * PX
    const ow = o.w * PX
    const oh = o.h * PX
    const y = H - (o.y + o.h) * PX
    // 石头窗套
    arch(g, x - 5, y - 5, ow + 10, oh + 5)
    g.fillStyle = '#d8ccb0'
    g.fill()
    arch(g, x, y, ow, oh)
    g.fillStyle = o.lit ? '#3a2a14' : '#141a26'
    g.fill()
    if (!o.lit) continue
    const warm = lit.g.createLinearGradient(0, y, 0, y + oh)
    warm.addColorStop(0, '#ffe2a8')
    warm.addColorStop(1, '#ff9e40')
    lit.g.globalAlpha = 0.65 + rng() * 0.35
    arch(lit.g, x, y, ow, oh)
    lit.g.fillStyle = warm
    lit.g.fill()
    lit.g.globalAlpha = 1
    lit.g.fillStyle = '#000'
    if (o.louver) {
      for (let ly = y + ow / 2; ly < y + oh; ly += 7) lit.g.fillRect(x, ly, ow, 3.5)
    } else {
      // 窗棂
      lit.g.fillRect(x + ow / 2 - 1.5, y, 3, oh)
      for (let ly = y + ow / 2; ly < y + oh; ly += 22) lit.g.fillRect(x, ly, ow, 2.5)
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const glow = new THREE.CanvasTexture(lit.canvas)
  glow.colorSpace = THREE.SRGBColorSpace
  glow.anisotropy = 4
  return new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1.15, roughness: 0.86 })
}

/** 尖顶的石板瓦：一排压一排，瓦缝里落着雪。返回底色，和被檐口的灯从下往上照亮的样子 */
function slateMaterial(): THREE.MeshStandardMaterial {
  const { canvas, g } = blank(256, 512)
  const rng = seeded(91)
  g.fillStyle = '#141a24'
  g.fillRect(0, 0, 256, 512)
  const rows = 26
  const h = 512 / rows
  for (let row = 0; row < rows; row++) {
    for (let k = -1; k < 9; k++) {
      const x = k * 32 + (row % 2 ? 16 : 0)
      const tone = 74 + rng() * 44
      g.fillStyle = `rgb(${tone * 0.82}, ${tone * 0.95}, ${tone * 1.14})`
      g.beginPath()
      g.moveTo(x + 1, row * h)
      g.lineTo(x + 31, row * h)
      g.lineTo(x + 31, row * h + h - 6)
      g.lineTo(x + 16, row * h + h - 1)
      g.lineTo(x + 1, row * h + h - 6)
      g.closePath()
      g.fill()
      if (rng() < 0.55) {
        g.fillStyle = `rgba(226, 236, 250, ${0.25 + rng() * 0.45})`
        g.fillRect(x + 2 + rng() * 8, row * h, 10 + rng() * 14, 2 + rng() * 3.5)
      }
    }
  }
  const glow = blank(256, 512)
  const rise = glow.g.createLinearGradient(0, 512, 0, 60)
  rise.addColorStop(0, '#ffcf92')
  rise.addColorStop(0.35, '#8a6648')
  rise.addColorStop(1, '#1c1a28')
  glow.g.fillStyle = rise
  glow.g.fillRect(0, 0, 256, 512)
  glow.g.globalCompositeOperation = 'multiply'
  glow.g.drawImage(canvas, 0, 0)
  const [map, light] = [canvas, glow.canvas].map((source) => {
    const texture = new THREE.CanvasTexture(source)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.wrapS = THREE.RepeatWrapping
    texture.repeat.x = 8
    texture.anisotropy = 4
    return texture
  })
  return new THREE.MeshStandardMaterial({ map, emissiveMap: light, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.6 })
}

/** 钟面：奶白的底，罗马数字脚朝圆心 */
function dialTexture(): THREE.CanvasTexture {
  const { canvas, g } = blank(512, 512)
  g.translate(256, 256)
  const face = g.createRadialGradient(0, 0, 20, 0, 0, 252)
  face.addColorStop(0, '#fff8e2')
  face.addColorStop(0.75, '#f6e7bd')
  face.addColorStop(1, '#d9c18a')
  g.fillStyle = face
  g.beginPath()
  g.arc(0, 0, 255, 0, TAU)
  g.fill()
  g.strokeStyle = '#3a2a12'
  for (const [r, width] of [
    [246, 10],
    [228, 3],
    [150, 3],
  ]) {
    g.lineWidth = width
    g.beginPath()
    g.arc(0, 0, r, 0, TAU)
    g.stroke()
  }
  g.fillStyle = '#2a1c08'
  for (let i = 0; i < 60; i++) {
    g.save()
    g.rotate((i / 60) * TAU)
    if (i % 5) g.fillRect(-1.5, -226, 3, 12)
    else g.fillRect(-5, -226, 10, 22)
    g.restore()
  }
  g.font = "700 46px 'DM Serif Display', 'Times New Roman', Georgia, serif"
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#1c1206'
  ;['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((numeral, i) => {
    g.save()
    g.rotate((i / 12) * TAU)
    g.fillText(numeral, 0, -178)
    g.restore()
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

/** 绕着钟楼底座滚动的灯珠字幕。先用小字号画出来，再把每个像素放大成一颗灯珠 */
function tickerTexture(year: string): { map: THREE.CanvasTexture; cols: number; rows: number } {
  const rows = 20
  const bead = 5
  const text = `${year} 新年快乐 ✦ HAPPY NEW YEAR ✦ 万事如意 ✦ 岁岁平安 ✦ `
  const font = "700 17px 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Helvetica Neue', Arial, sans-serif"
  const measure = blank(1, 1).g
  measure.font = font
  const cols = Math.ceil(measure.measureText(text).width)
  const small = blank(cols, rows)
  small.g.font = font
  small.g.fillStyle = '#fff'
  small.g.textBaseline = 'middle'
  small.g.fillText(text, 0, rows / 2 + 1)
  const data = small.g.getImageData(0, 0, cols, rows).data
  const { canvas, g } = blank(cols * bead, rows * bead)
  g.fillStyle = '#0b0803'
  g.fillRect(0, 0, canvas.width, canvas.height)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const on = data[(row * cols + col) * 4 + 3] / 255
      g.fillStyle = on > 0.35 ? `rgba(255, 200, 96, ${0.55 + 0.45 * on})` : 'rgba(255, 170, 60, 0.07)'
      g.beginPath()
      g.arc((col + 0.5) * bead, (row + 0.5) * bead, bead * 0.36, 0, TAU)
      g.fill()
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.anisotropy = 4
  return { map, cols, rows }
}

/** 各段从地面算起的高度：两级台基、底座、塔身、钟楼层、钟室、尖顶 */
const BASE = 2
const SHAFT = BASE + 11
const STAGE = SHAFT + 12.1
const BELFRY = STAGE + 11.8
const ROOF = BELFRY + 7.1
/** 钟面的中心有多高、离钟楼的中轴多远 */
const DIAL_Y = GROUND + STAGE + 5.5
const DIAL_OUT = 6.03
const TOP = GROUND + ROOF + 14.4
/** 从钟楼拉到广场的彩灯系在多高 */
export const EAVE_Y = GROUND + BELFRY - 0.6

/**
 * 钟楼：台基、开着拱门的底座、带窗的塔身、四面钟、钟室、尖顶。
 * 指针走的是北京时间。原点在湖心，正面朝 +z。
 */
export function buildTower(year: string, spots: GlowSpot[], beacons: GlowSpot[]) {
  const group = new THREE.Group()
  const rng = seeded(404)
  const Y = GROUND

  const plain: THREE.BufferGeometry[] = []
  const slab = (w: number, h: number, y: number) => plain.push(new THREE.BoxGeometry(w, h, w).translate(0, Y + y + h / 2, 0))
  const walled = (w: number, h: number, y: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), material)
    mesh.position.y = Y + y + h / 2
    group.add(mesh)
    return mesh
  }

  // 两级台基
  slab(19, 1, 0)
  slab(16.4, 1, 1)
  // 底座：正中一道拱门，两侧各一扇窗
  const base = walled(
    14,
    9,
    BASE,
    wallTextures(
      14,
      9,
      [
        { x: 5.4, y: 0, w: 3.2, h: 6.2, lit: true },
        { x: 1.7, y: 2.2, w: 1.6, h: 3.4, lit: true },
        { x: 10.7, y: 2.2, w: 1.6, h: 3.4, lit: true },
      ],
      1,
      24,
      // 拱门两侧的壁灯
      [
        [4.3, 5.4, 4],
        [9.7, 5.4, 4],
        [7, 7.6, 4.4],
      ],
    ),
  )
  slab(15.2, 0.6, BASE + 10.4)
  // 塔身：每面三列三排窄窗，有的亮着
  const windows: Opening[] = []
  for (const x of [1.65, 4.45, 7.25]) {
    for (const y of [0.9, 4.5, 8.1]) windows.push({ x, y, w: 1.1, h: 2.3, lit: rng() < 0.68 })
  }
  const shaft = walled(10, 11.4, SHAFT, wallTextures(10, 11.4, windows, 2))
  slab(11.2, 0.7, SHAFT + 11.4)
  const stage = walled(12, 11, STAGE, wallTextures(12, 11, [], 3))
  slab(13.4, 0.8, STAGE + 11)
  // 钟室：三个带百叶的拱洞，里面亮着灯
  const belfry = walled(
    9,
    6.5,
    BELFRY,
    wallTextures(
      9,
      6.5,
      [1.15, 3.65, 6.15].map((x) => ({ x, y: 0.8, w: 1.7, h: 4.6, lit: true, louver: true })),
      4,
    ),
  )
  slab(10, 0.6, BELFRY + 6.5)
  for (const x of [-5.9, 5.9]) for (const z of [-5.9, 5.9]) plain.push(new THREE.BoxGeometry(1.3, 2.4, 1.3).translate(x, Y + BELFRY + 1.2, z))
  group.add(new THREE.Mesh(mergeGeometries(plain), new THREE.MeshStandardMaterial({ color: 0xb3a78f, roughness: 0.85 })))

  // 尖顶和四角的小尖塔
  const slate: THREE.BufferGeometry[] = [new THREE.ConeGeometry(6.8, 9, 4).rotateY(Math.PI / 4).translate(0, Y + ROOF + 4.5, 0)]
  for (const x of [-5.9, 5.9]) {
    for (const z of [-5.9, 5.9]) {
      slate.push(new THREE.ConeGeometry(0.95, 3.2, 4).rotateY(Math.PI / 4).translate(x, Y + BELFRY + 4, z))
      spots.push({ p: new THREE.Vector3(x, Y + BELFRY + 5.9, z), color: 0xffe2b0, size: 1.6 })
      spots.push({ p: new THREE.Vector3(x * 1.06, Y + BELFRY - 1.3, z * 1.06), color: 0xffd9a0, size: 1.3 })
    }
  }
  group.add(new THREE.Mesh(mergeGeometries(slate), slateMaterial()))
  // 描金的屋脊和檐口，四面坡上各开一扇亮着灯的老虎窗
  const gilt = new THREE.Color(1.15, 0.72, 0.26)
  const trim: THREE.BufferGeometry[] = []
  const apex = new THREE.Vector3(0, Y + ROOF + 9, 0)
  for (let k = 0; k < 4; k++) {
    const a = polar(Math.PI / 4 + (k / 4) * TAU, 4.85 * Math.SQRT2, Y + ROOF + 0.05)
    const b = polar(Math.PI / 4 + ((k + 1) / 4) * TAU, 4.85 * Math.SQRT2, Y + ROOF + 0.05)
    trim.push(tinted(stick(a, apex, 0.12, 0.05, 5), gilt), tinted(stick(a, b, 0.12, 0.12, 5), gilt))
    const turn = (k / 4) * TAU
    const put = (geometry: THREE.BufferGeometry, color: THREE.Color, y: number, out: number) => {
      const at = polar(turn, out, Y + ROOF + y)
      trim.push(tinted(geometry.rotateY(turn).translate(at.x, at.y, at.z), color))
    }
    put(new THREE.BoxGeometry(1.7, 1.7, 1.6), new THREE.Color(0.42, 0.33, 0.22), 2.1, 3.35)
    put(new THREE.CylinderGeometry(0.01, 1.32, 1.1, 4, 1).rotateY(Math.PI / 4), new THREE.Color(0.16, 0.17, 0.22), 3.5, 3.35)
    put(new THREE.PlaneGeometry(0.9, 1.1), new THREE.Color(1.5, 0.92, 0.42), 2.05, 4.17)
    put(new THREE.BoxGeometry(0.09, 1.1, 0.04), new THREE.Color(0.1, 0.07, 0.04), 2.05, 4.19)
    put(new THREE.BoxGeometry(0.9, 0.09, 0.04), new THREE.Color(0.1, 0.07, 0.04), 2.15, 4.19)
  }
  group.add(new THREE.Mesh(mergeGeometries(trim), new THREE.MeshBasicMaterial({ vertexColors: true })))

  // 四面钟：钟面、铜圈，尖顶上的金球和旗杆
  const dials: THREE.BufferGeometry[] = []
  const gold: THREE.BufferGeometry[] = [
    new THREE.SphereGeometry(0.6, 12, 10).translate(0, Y + ROOF + 9.4, 0),
    new THREE.CylinderGeometry(0.07, 0.12, 5, 6).translate(0, Y + ROOF + 11.9, 0),
  ]
  for (let k = 0; k < 4; k++) {
    const turn = (k / 4) * TAU
    const at = polar(turn, DIAL_OUT, DIAL_Y)
    dials.push(new THREE.CircleGeometry(4.8, 48).rotateY(turn).translate(at.x, at.y, at.z))
    gold.push(new THREE.TorusGeometry(4.86, 0.2, 8, 48).rotateY(turn).translate(at.x, at.y, at.z))
    gold.push(new THREE.CylinderGeometry(0.34, 0.34, 0.5, 12).rotateX(Math.PI / 2).rotateY(turn).translate(at.x, at.y, at.z))
    // 拱门两侧的壁灯
    for (const side of [-2.7, 2.7]) {
      const lamp = polar(turn, 7.2, Y + BASE + 5.4)
      lamp.x += Math.cos(turn) * side
      lamp.z -= Math.sin(turn) * side
      spots.push({ p: lamp, color: 0xffc27a, size: 1.5 })
    }
  }
  const face = new THREE.MeshBasicMaterial({ map: dialTexture(), color: new THREE.Color(0.92, 0.88, 0.78) })
  group.add(new THREE.Mesh(mergeGeometries(dials), face))
  group.add(
    new THREE.Mesh(
      mergeGeometries(gold),
      new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.35, metalness: 0.9, emissive: 0x4a2e06 }),
    ),
  )
  beacons.push({ p: new THREE.Vector3(0, TOP + 0.3, 0), color: 0xff3a3a, size: 3.2 })

  // 指针：时针、分针、秒针，四面各一套
  const ink = new THREE.MeshBasicMaterial({ color: 0x17100a })
  const hands = [
    new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 2.9, 0.1).translate(0, 0.95, 0), ink, 4),
    new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 4.3, 0.1).translate(0, 1.55, 0), ink, 4),
    new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 4.6, 0.08).translate(0, 1.4, 0), new THREE.MeshBasicMaterial({ color: 0xb01818 }), 4),
  ]
  group.add(...hands)

  // 底座上方一圈滚动的灯珠字幕
  const ticker = tickerTexture(year)
  const band = 1.4
  ticker.map.repeat.x = Math.max(1, Math.round((14.5 * 4 * ticker.rows) / (ticker.cols * band)))
  const marquee = new THREE.Mesh(
    new THREE.CylinderGeometry(14.5 / Math.SQRT2, 14.5 / Math.SQRT2, band, 4, 1, true).rotateY(Math.PI / 4),
    new THREE.MeshBasicMaterial({ map: ticker.map, color: new THREE.Color(1.5, 1.5, 1.5) }),
  )
  marquee.position.y = Y + BASE + 9.7
  group.add(marquee)

  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const facing = new THREE.Quaternion()
  const swing = new THREE.Quaternion()
  const one = new THREE.Vector3(1, 1, 1)
  const up = new THREE.Vector3(0, 1, 0)
  const out = new THREE.Vector3(0, 0, 1)
  let ring = 0

  return {
    group,
    /** 点得到的部分 */
    solid: [base, shaft, stage, belfry] as THREE.Object3D[],
    top: TOP,
    dialY: DIAL_Y,
    /** 敲钟：钟面亮一下 */
    chime() {
      ring = 1
    },
    /** 读秒：钟面轻轻亮一下 */
    tick() {
      ring = Math.max(ring, 0.4)
    },
    update(dt: number, t: number) {
      const beijing = now() + 8 * 3_600_000
      const seconds = (beijing % 60_000) / 1000
      const minutes = (beijing % 3_600_000) / 60_000
      const hours = (beijing % 43_200_000) / 3_600_000
      const turns = [hours / 12, minutes / 60, Math.floor(seconds) / 60]
      for (let k = 0; k < 4; k++) {
        const turn = (k / 4) * TAU
        facing.setFromAxisAngle(up, turn)
        hands.forEach((hand, i) => {
          // 从外面看是顺时针走
          swing.setFromAxisAngle(out, -turns[i] * TAU).premultiply(facing)
          hand.setMatrixAt(k, matrix.compose(position.copy(polar(turn, DIAL_OUT + 0.12 + i * 0.07, DIAL_Y)), swing, one))
        })
      }
      for (const hand of hands) hand.instanceMatrix.needsUpdate = true
      ticker.map.offset.x = t * 0.012
      ring *= Math.exp(-dt * 1.6)
      face.color.setRGB(0.92 + ring * 0.9, 0.88 + ring * 0.8, 0.78 + ring * 0.5)
    },
  }
}
