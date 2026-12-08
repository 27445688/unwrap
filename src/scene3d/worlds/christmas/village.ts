import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, polar, tinted, type GlowSpot } from '../../common'

// 林间空地上的小村子

const SNOW = 0xe9f0f8
/** 亮着灯的窗：不受光照，颜色大于 1，会泛出光晕 */
const LIT = new THREE.Color(1.5, 0.85, 0.34)

/** 村子在哪个方向、占多宽（弧度）。这一片的树林要清出来 */
export const VILLAGE = { at: 0.35, half: 0.62, near: 30, far: 47 }

/** 一栋木屋，正面朝 +z：屋顶的坡朝着前后，积满了雪。返回墙和屋顶、亮着的窗 */
function cottage(w: number, h: number, d: number, wall: number): { solid: THREE.BufferGeometry[]; lit: THREE.BufferGeometry[] } {
  const rise = d * 0.42
  const roof = new THREE.Shape()
  roof.moveTo(-d / 2 - 0.4, -0.05)
  roof.lineTo(d / 2 + 0.4, -0.05)
  roof.lineTo(0, rise)
  roof.closePath()
  const solid = [
    tinted(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), wall),
    // 轮廓画在 z-y 平面里，沿 x 拉出屋顶的长度
    tinted(new THREE.ExtrudeGeometry(roof, { depth: w + 0.6, bevelEnabled: false }).translate(0, h, -(w + 0.6) / 2).rotateY(Math.PI / 2), SNOW),
    tinted(new THREE.BoxGeometry(0.45, 1, 0.45).translate(w * 0.27, h + rise * 0.75, -d * 0.12), 0x4a342c),
    tinted(new THREE.BoxGeometry(0.58, 0.12, 0.58).translate(w * 0.27, h + rise * 0.75 + 0.55, -d * 0.12), SNOW),
    tinted(new THREE.BoxGeometry(0.7, 1.25, 0.06).translate(-w * 0.12, 0.62, d / 2 + 0.02), 0x2a1a12),
    // 墙脚的雪堆
    tinted(new THREE.SphereGeometry(1, 10, 6).scale(w * 0.62, 0.28, d * 0.62).translate(0, 0, 0), SNOW),
  ]
  const lit = [
    tinted(new THREE.PlaneGeometry(0.7, 0.7).translate(w * 0.27, h * 0.56, d / 2 + 0.03), LIT),
    tinted(new THREE.PlaneGeometry(0.55, 0.7).translate(-w * 0.36, h * 0.56, d / 2 + 0.03), LIT),
    tinted(new THREE.PlaneGeometry(0.7, 0.7).rotateY(Math.PI / 2).translate(w / 2 + 0.03, h * 0.56, 0), LIT),
    tinted(new THREE.PlaneGeometry(0.7, 0.7).rotateY(-Math.PI / 2).translate(-w / 2 - 0.03, h * 0.56, 0), LIT),
  ]
  return { solid, lit }
}

/** 小教堂，正面朝 +z：前面一座带尖顶的钟楼，侧面是彩色玻璃窗 */
function chapel(): { solid: THREE.BufferGeometry[]; lit: THREE.BufferGeometry[] } {
  const stone = 0x5c5852
  const roof = new THREE.Shape()
  roof.moveTo(-2.1, -0.05)
  roof.lineTo(2.1, -0.05)
  roof.lineTo(0, 2.1)
  roof.closePath()
  const solid = [
    tinted(new THREE.BoxGeometry(3.4, 3, 6).translate(0, 1.5, 0), stone),
    tinted(new THREE.ExtrudeGeometry(roof, { depth: 6.5, bevelEnabled: false }).translate(0, 3, -3.25), SNOW),
    tinted(new THREE.BoxGeometry(1.9, 6.4, 1.9).translate(0, 3.2, 3.3), stone),
    tinted(new THREE.BoxGeometry(2.2, 0.16, 2.2).translate(0, 6.45, 3.3), SNOW),
    tinted(new THREE.ConeGeometry(1.5, 3.8, 4).rotateY(Math.PI / 4).translate(0, 8.4, 3.3), 0xc8d6e6),
    tinted(new THREE.BoxGeometry(0.08, 0.8, 0.08).translate(0, 10.6, 3.3), 0xd9a441),
    tinted(new THREE.BoxGeometry(0.46, 0.08, 0.08).translate(0, 10.72, 3.3), 0xd9a441),
    tinted(new THREE.BoxGeometry(0.9, 1.5, 0.06).translate(0, 0.75, 4.27), 0x2a1a12),
    tinted(new THREE.SphereGeometry(1, 10, 6).scale(2.6, 0.3, 4.4).translate(0, 0, 0.4), SNOW),
  ]
  const lit = [
    tinted(new THREE.CircleGeometry(0.5, 16).translate(0, 4.5, 4.27), LIT),
    tinted(new THREE.PlaneGeometry(0.5, 0.9).translate(0, 2.4, 4.27), LIT),
  ]
  const glass = [new THREE.Color(1.5, 0.8, 0.3), new THREE.Color(0.5, 0.8, 1.5), new THREE.Color(1.5, 0.45, 0.4)]
  for (const side of [-1, 1]) {
    ;[-1.8, 0, 1.6].forEach((z, k) => lit.push(tinted(new THREE.PlaneGeometry(0.5, 1.4).rotateY((side * Math.PI) / 2).translate(side * 1.73, 1.7, z), glass[k])))
    // 钟楼上的百叶窗
    lit.push(tinted(new THREE.PlaneGeometry(0.5, 0.8).rotateY((side * Math.PI) / 2).translate(side * 0.97, 5.6, 3.3), LIT))
  }
  lit.push(tinted(new THREE.PlaneGeometry(0.5, 0.8).translate(0, 5.6, 4.27), LIT))
  return { solid, lit }
}

/** 村子中间的一棵大圣诞树：三层积雪的树冠，挂满彩灯 */
function villageTree(at: THREE.Vector3, rng: () => number, twinkle: GlowSpot[], steady: GlowSpot[]): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [tinted(new THREE.CylinderGeometry(0.16, 0.2, 0.9, 6).translate(at.x, at.y + 0.45, at.z), 0x3a2618)]
  const colors = [0xff5a4a, 0xffd27a, 0x58d68a, 0x5aa0ff, 0xfff1c9]
  const tiers: [r: number, h: number, y: number][] = [
    [1.7, 2, 0.7],
    [1.3, 1.8, 1.9],
    [0.9, 1.6, 3],
  ]
  for (const [r, h, y] of tiers) {
    parts.push(tinted(new THREE.ConeGeometry(r, h, 10).translate(at.x, at.y + y + h / 2, at.z), 0x1f4a36))
    parts.push(tinted(new THREE.ConeGeometry(r * 0.8, h * 0.72, 10).translate(at.x, at.y + y + h * 0.66, at.z), SNOW))
    for (let i = 0; i < 12; i++) {
      const u = rng()
      const p = polar(rng() * TAU, r * (1 - u) * 1.02, y + h * u)
      twinkle.push({ p: p.add(at), color: colors[i % colors.length], size: 0.5 })
    }
  }
  steady.push({ p: at.clone().setY(at.y + 4.75), color: 0xffd98a, size: 1.6 })
  return parts
}

/** 林间空地上的小村子：几栋亮着灯的木屋、一座小教堂、一棵挂满灯的树 */
export function makeVillage(hill: (x: number, z: number) => number, rng: () => number, steady: GlowSpot[], twinkle: GlowSpot[]): THREE.Group {
  const group = new THREE.Group()
  const solid: THREE.BufferGeometry[] = []
  const lit: THREE.BufferGeometry[] = []
  /** 把一栋房子摆到村里：angle 是相对村子中线的偏角，房子正面朝着圣诞树 */
  const place = (parts: { solid: THREE.BufferGeometry[]; lit: THREE.BufferGeometry[] }, angle: number, r: number) => {
    const a = VILLAGE.at + angle
    const at = polar(a, r)
    at.y = hill(at.x, at.z) - 0.15
    for (const geometry of parts.solid) solid.push(geometry.rotateY(a + Math.PI).translate(at.x, at.y, at.z))
    for (const geometry of parts.lit) lit.push(geometry.rotateY(a + Math.PI).translate(at.x, at.y, at.z))
    return at
  }
  const walls = [0x5a3a2a, 0x6a4030, 0x4a3a34, 0x63402a]
  const lots: [angle: number, r: number][] = [
    [-0.42, 37],
    [-0.21, 34.5],
    [0.22, 35],
    [0.44, 38],
    [-0.3, 44],
    [0.32, 44.5],
  ]
  const eaveColors = [0xff5a4a, 0xffd27a, 0x58d68a, 0x5aa0ff]
  lots.forEach(([angle, r], i) => {
    const w = 3.4 + rng() * 1.2
    const h = 2.1 + rng() * 0.4
    const d = 3 + rng() * 0.5
    const at = place(cottage(w, h, d, walls[i % walls.length]), angle, r)
    const a = VILLAGE.at + angle
    const front = polar(a, -d / 2 - 0.45)
    const right = new THREE.Vector3(Math.cos(a + Math.PI), 0, -Math.sin(a + Math.PI))
    // 窗里透出来的一团暖光，和檐下的一串彩灯
    steady.push({ p: at.clone().add(front).setY(at.y + 1.2), color: 0x7a3c14, size: 5 })
    for (let k = 0; k <= 8; k++) {
      twinkle.push({ p: at.clone().add(front).addScaledVector(right, (k / 8 - 0.5) * (w + 0.4)).setY(at.y + h + 0.02), color: eaveColors[(k + i) % 4], size: 0.42 })
    }
  })
  const church = place(chapel(), 0, 45)
  steady.push({ p: church.clone().add(polar(VILLAGE.at, -4.6)).setY(church.y + 4.5), color: 0x8a4a18, size: 5 })
  steady.push({ p: church.clone().add(polar(VILLAGE.at, -3.3)).setY(church.y + 10.75), color: 0xffd98a, size: 1.1 })

  const tree = polar(VILLAGE.at, 37.5)
  tree.y = hill(tree.x, tree.z) - 0.1
  solid.push(...villageTree(tree, rng, twinkle, steady))
  // 村里的几盏路灯
  for (const [angle, r] of [
    [-0.12, 39.5],
    [0.13, 39],
    [0.33, 41],
    [-0.33, 40.5],
  ]) {
    const at = polar(VILLAGE.at + angle, r)
    at.y = hill(at.x, at.z)
    solid.push(tinted(new THREE.CylinderGeometry(0.05, 0.07, 2.6, 6).translate(at.x, at.y + 1.3, at.z), 0x1b1e22))
    steady.push({ p: at.clone().setY(at.y + 2.7), color: 0xffb866, size: 1.5 }, { p: at.clone().setY(at.y + 2.7), color: 0x5a3414, size: 6 })
  }
  group.add(
    new THREE.Mesh(mergeGeometries(solid), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })),
    new THREE.Mesh(mergeGeometries(lit), new THREE.MeshBasicMaterial({ vertexColors: true })),
  )
  return group
}
