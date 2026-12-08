import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, polar, type GlowSpot } from '../../common'
import { stoneTexture } from '../../textures'
import { GROUND, TERRACE } from './layout'
import { ROOF_PROFILE, roofGeometry } from './roofs'

function blank(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return { canvas, g: canvas.getContext('2d')! }
}

function textureOf(canvas: HTMLCanvasElement, repeat = 1): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.repeat.x = repeat
  texture.anisotropy = 4
  return texture
}

/**
 * 殿身的一间：两侧红柱，中间三扇透着灯光的格子门窗，上面一道青绿描金的额枋。
 * 左右首尾相接，repeat 是一圈（或一面墙）铺几间。
 */
export function bayMaterial(repeat: number): THREE.MeshStandardMaterial {
  const W = 256
  const H = 192
  const { canvas, g } = blank(W, H)
  const lit = blank(W, H)
  g.fillStyle = '#7a1a10'
  g.fillRect(0, 0, W, H)
  // 整面墙被灯映着，微微发红
  lit.g.fillStyle = '#220604'
  lit.g.fillRect(0, 0, W, H)

  g.fillStyle = '#1d5750'
  g.fillRect(0, 0, W, 36)
  lit.g.fillStyle = '#0a2622'
  lit.g.fillRect(0, 0, W, 36)
  const paints: [CanvasRenderingContext2D, string, string][] = [
    [g, '#e3b450', '#2c5fa8'],
    [lit.g, '#7a5a1c', '#12284a'],
  ]
  for (const [ctx, gold, blue] of paints) {
    for (let x = 4; x < W; x += 36) {
      ctx.fillStyle = blue
      ctx.fillRect(x, 6, 28, 24)
      ctx.strokeStyle = gold
      ctx.lineWidth = 2
      ctx.strokeRect(x, 6, 28, 24)
      ctx.beginPath()
      ctx.moveTo(x + 14, 8)
      ctx.lineTo(x + 26, 18)
      ctx.lineTo(x + 14, 28)
      ctx.lineTo(x + 2, 18)
      ctx.closePath()
      ctx.stroke()
    }
    ctx.fillStyle = gold
    ctx.fillRect(0, 34, W, 3)
  }

  // 格子门窗：糊着纸，里面点着灯
  const panels: [x: number, w: number, bottom: number][] = [
    [30, 52, 150],
    [90, 76, 186],
    [174, 52, 150],
  ]
  const top = 46
  for (const [x, w, bottom] of panels) {
    g.fillStyle = '#e0a04a'
    g.fillRect(x, top, w, bottom - top)
    const warm = lit.g.createLinearGradient(0, top, 0, bottom)
    warm.addColorStop(0, '#ffd890')
    warm.addColorStop(1, '#ff9a3c')
    lit.g.fillStyle = warm
    lit.g.fillRect(x, top, w, bottom - top)
    for (const ctx of [g, lit.g]) {
      ctx.strokeStyle = ctx === g ? '#5a1a0c' : '#200804'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      const columns = Math.round(w / 13)
      const rows = Math.round((bottom - top) / 13)
      for (let i = 1; i < columns; i++) {
        ctx.moveTo(x + (i * w) / columns, top)
        ctx.lineTo(x + (i * w) / columns, bottom)
      }
      for (let i = 1; i < rows; i++) {
        ctx.moveTo(x, top + (i * (bottom - top)) / rows)
        ctx.lineTo(x + w, top + (i * (bottom - top)) / rows)
      }
      ctx.stroke()
      ctx.lineWidth = 4
      ctx.strokeRect(x, top, w, bottom - top)
    }
  }
  for (const x of [0, W - 22]) {
    const column = g.createLinearGradient(x, 0, x + 22, 0)
    column.addColorStop(0, '#5e120a')
    column.addColorStop(0.45, '#b02a18')
    column.addColorStop(1, '#5e120a')
    g.fillStyle = column
    g.fillRect(x, 36, 22, H - 36)
    lit.g.fillStyle = '#3a0a05'
    lit.g.fillRect(x, 36, 22, H - 36)
  }
  return new THREE.MeshStandardMaterial({
    map: textureOf(canvas, repeat),
    emissiveMap: textureOf(lit.canvas, repeat),
    emissive: 0xffffff,
    emissiveIntensity: 0.9,
    roughness: 0.6,
  })
}

/** 筒瓦屋面：一垄一垄的瓦，檐口一排金色的瓦当。repeat 是绕一圈有多少垄 */
export function tileMaterial(repeat: number): THREE.MeshStandardMaterial {
  const { canvas, g } = blank(64, 128)
  g.fillStyle = '#1a2226'
  g.fillRect(0, 0, 64, 128)
  const ridge = g.createLinearGradient(14, 0, 50, 0)
  ridge.addColorStop(0, '#1a2226')
  ridge.addColorStop(0.5, '#4d5f66')
  ridge.addColorStop(1, '#1a2226')
  g.fillStyle = ridge
  g.fillRect(14, 0, 36, 128)
  g.fillStyle = 'rgba(0, 0, 0, 0.35)'
  for (let y = 0; y < 128; y += 16) g.fillRect(0, y, 64, 2)
  // 贴图最上面一行对应檐口
  g.fillStyle = '#d9a94a'
  g.beginPath()
  g.arc(32, 7, 7, 0, TAU)
  g.fill()
  return new THREE.MeshStandardMaterial({ map: textureOf(canvas, repeat), roughness: 0.55, metalness: 0.15, emissive: 0x0a0d0e })
}

/** 屋檐的底面：被灯光映成橙红的一根根椽子 */
function rafterMaterial(repeat: number): THREE.MeshBasicMaterial {
  const { canvas, g } = blank(32, 8)
  g.fillStyle = '#c2521c'
  g.fillRect(0, 0, 32, 8)
  g.fillStyle = '#5a1d08'
  g.fillRect(0, 0, 11, 8)
  return new THREE.MeshBasicMaterial({ map: textureOf(canvas, repeat), color: new THREE.Color(0.95, 0.8, 0.66), side: THREE.BackSide })
}

/** 檐下的斗拱：一朵朵下小上大的金色木块，垫在青绿的底上 */
function corbelMaterial(repeat: number): THREE.MeshStandardMaterial {
  const paint = (dim: boolean) => {
    const { canvas, g } = blank(64, 48)
    g.fillStyle = '#143c38'
    g.fillRect(0, 0, 64, 48)
    g.fillStyle = '#e0ae4c'
    g.strokeStyle = '#5a3a10'
    g.lineWidth = 1.5
    const rows: [y: number, count: number, w: number][] = [
      [34, 1, 14],
      [20, 3, 13],
      [5, 5, 10.5],
    ]
    for (const [y, count, w] of rows) {
      const pitch = w + 2
      for (let i = 0; i < count; i++) {
        const x = 32 + (i - (count - 1) / 2) * pitch - w / 2
        g.fillRect(x, y, w, 12)
        g.strokeRect(x, y, w, 12)
      }
    }
    if (dim) {
      g.fillStyle = 'rgba(0, 0, 0, 0.6)'
      g.fillRect(0, 0, 64, 48)
    }
    return textureOf(canvas, repeat)
  }
  return new THREE.MeshStandardMaterial({ map: paint(false), emissiveMap: paint(true), emissive: 0xffffff, roughness: 0.6 })
}

/** 栏杆：望柱、扶手和中间的棂条。白底镂空，颜色由材质决定（朱红的木栏杆，或汉白玉的石栏杆） */
export function railMaterial(color: number, repeat: number): THREE.MeshStandardMaterial {
  const { canvas, g } = blank(128, 64)
  g.fillStyle = '#fff'
  g.fillRect(0, 2, 128, 9)
  g.fillRect(0, 50, 128, 9)
  g.fillRect(0, 0, 9, 64)
  g.fillRect(119, 0, 9, 64)
  g.fillRect(9, 27, 110, 5)
  for (let x = 30; x < 110; x += 22) g.fillRect(x, 11, 5, 39)
  return new THREE.MeshStandardMaterial({
    map: textureOf(canvas, repeat),
    color,
    emissive: new THREE.Color(color).multiplyScalar(0.12),
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    roughness: 0.7,
  })
}

/** 八角的一圈墙（或栏杆）：有一个面正对 +z */
const prism = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 8, 1, true).rotateY(Math.PI / 8)

const STOREYS = 5
const WALL = 3.6
const PITCH = 4.25

/**
 * 楼阁式的八角塔：石台、五层带平座栏杆的塔身、层层翘角的瓦檐、鎏金的塔刹。
 * 檐口和屋脊上有灯带，檐角挂着灯笼。原点在湖心，有一个面正对 +z。
 */
export function buildPagoda(steady: GlowSpot[]) {
  const group = new THREE.Group()
  const base = GROUND + TERRACE
  const walls: THREE.BufferGeometry[] = []
  const roofs: THREE.BufferGeometry[] = []
  const corbels: THREE.BufferGeometry[] = []
  const rails: THREE.BufferGeometry[] = []
  const decks: THREE.BufferGeometry[] = []
  const trim: THREE.Vector3[] = []
  /** 第二层檐角的位置：从这里往岛边拉灯笼串 */
  const eaveTips: THREE.Vector3[] = []

  let y = base
  let crest = base
  for (let i = 0; i < STOREYS; i++) {
    const r = 6.2 - i * 0.62
    // 平座和栏杆（底层直接坐在石台上）
    if (i > 0) {
      decks.push(new THREE.CylinderGeometry(r + 1.05, r + 0.85, 0.24, 8).rotateY(Math.PI / 8).translate(0, y - 0.12, 0))
      rails.push(prism(r + 1, 0.85).translate(0, y + 0.42, 0))
    }
    walls.push(prism(r, WALL).translate(0, y + WALL / 2, 0))
    corbels.push(new THREE.CylinderGeometry(r + 1.5, r + 0.05, 0.95, 8, 1, true).rotateY(Math.PI / 8).translate(0, y + WALL - 0.35, 0))
    const top = i === STOREYS - 1
    const reach = r + (top ? 3 : 3.4)
    const rise = top ? 4 : 1.9
    const roofY = y + WALL + 0.1
    roofs.push(roofGeometry(8).scale(reach, rise, reach).translate(0, roofY, 0))
    crest = roofY + rise
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + (k / 8) * TAU
      // 屋脊上的灯带：沿着翘起来的那条棱
      let last: THREE.Vector3 | null = null
      for (const [pr, py] of ROOF_PROFILE.slice(top ? 0 : 2)) {
        const p = polar(a, pr * reach, roofY + py * rise + 0.06)
        if (last) trim.push(last, p)
        last = p
      }
      // 檐口的灯带，和檐角的灯笼
      const tip = polar(a, 1.16 * reach, roofY + 0.13 * rise + 0.06)
      trim.push(tip, polar(a + TAU / 8, 1.16 * reach, tip.y))
      steady.push({ p: tip.clone().setY(tip.y - 0.75), color: 0xff3a22, size: 1.5 })
      if (i === 1) eaveTips.push(tip)
    }
    y += PITCH
  }

  const bays = bayMaterial(8)
  group.add(new THREE.Mesh(mergeGeometries(walls), bays))
  const eaves = mergeGeometries(roofs)
  group.add(new THREE.Mesh(eaves, tileMaterial(80)), new THREE.Mesh(eaves, rafterMaterial(96)))
  group.add(new THREE.Mesh(mergeGeometries(corbels), corbelMaterial(40)))
  group.add(new THREE.Mesh(mergeGeometries(rails), railMaterial(0xc0301e, 24)))
  group.add(new THREE.Mesh(mergeGeometries(decks), new THREE.MeshStandardMaterial({ color: 0x4a1810, roughness: 0.8 })))
  const led = new THREE.LineBasicMaterial({ color: new THREE.Color(1.9, 1.35, 0.55) })
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(trim), led))

  // 塔刹：覆钵、五重相轮、宝珠
  const gold: THREE.BufferGeometry[] = [
    new THREE.SphereGeometry(0.95, 16, 10).scale(1, 0.6, 1).translate(0, crest + 0.25, 0),
    new THREE.ConeGeometry(0.3, 2.6, 8).translate(0, crest + 4.3, 0),
    new THREE.SphereGeometry(0.34, 12, 8).translate(0, crest + 5.8, 0),
  ]
  for (let j = 0; j < 5; j++) gold.push(new THREE.TorusGeometry(0.78 - j * 0.08, 0.15, 6, 20).rotateX(Math.PI / 2).translate(0, crest + 1 + j * 0.45, 0))
  group.add(
    new THREE.Mesh(mergeGeometries(gold), new THREE.MeshStandardMaterial({ color: 0xe0b04a, roughness: 0.3, metalness: 0.9, emissive: 0x7a4a0c })),
  )
  const top = crest + 6.1
  steady.push({ p: new THREE.Vector3(0, top, 0), color: 0xffd27a, size: 2.2 })

  // 石台、栏杆和四面的台阶
  const masonry = stoneTexture()
  masonry.repeat.set(18, 0.8)
  const stone = new THREE.MeshStandardMaterial({ map: masonry, color: 0xb0a898, roughness: 0.9 })
  const terrace = new THREE.Mesh(new THREE.CylinderGeometry(12.6, 13.1, TERRACE, 8).rotateY(Math.PI / 8), stone)
  terrace.position.y = GROUND + TERRACE / 2
  const steps: THREE.BufferGeometry[] = []
  for (let side = 0; side < 4; side++) {
    for (let k = 0; k < 5; k++) {
      const h = TERRACE * (1 - k / 5)
      const at = polar((side / 4) * TAU, 11.9 + k * 0.55, GROUND + h / 2)
      steps.push(new THREE.BoxGeometry(4.6, h, 0.56).rotateY((side / 4) * TAU).translate(at.x, at.y, at.z))
    }
  }
  const balustrade = new THREE.Mesh(prism(12.35, 1).translate(0, base + 0.5, 0), railMaterial(0xd8d2c4, 40))
  group.add(terrace, new THREE.Mesh(mergeGeometries(steps), new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 0.9 })), balustrade)

  // 把塔照亮的射灯
  for (let k = 0; k < 4; k++) {
    const spot = new THREE.SpotLight(0xffc088, 150, 0, 0.62, 0.8, 1.25)
    spot.position.copy(polar(Math.PI / 4 + (k / 4) * TAU, 11.2, base + 0.4))
    spot.target.position.set(0, base + 13, 0)
    group.add(spot, spot.target)
  }

  // 点得到的范围：比塔身胖一圈的一个看不见的筒
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(6, 9.5, top - base, 8), new THREE.MeshBasicMaterial())
  hull.position.y = (top + base) / 2
  hull.visible = false
  group.add(hull)

  let flash = 0
  return {
    group,
    hull,
    top,
    eaveTips,
    /** 敲钟：满塔的灯带亮一下 */
    ring() {
      flash = 1
    },
    /** 读秒：灯带轻轻亮一下 */
    tick() {
      flash = Math.max(flash, 0.35)
    },
    update(dt: number) {
      flash *= Math.exp(-dt * 1.4)
      led.color.setRGB(1.9 + flash * 2.2, 1.35 + flash * 1.5, 0.55 + flash * 0.7)
      bays.emissiveIntensity = 0.9 + flash * 0.5
    },
  }
}
