import * as THREE from 'three'
import { seeded } from '../../../scene/util'

/** 翘角屋顶的剖面：从屋脊往外先陡后缓，檐口上翘。横向是到中轴的距离，纵向是高度，都按 1 归一 */
export const ROOF_PROFILE: readonly [r: number, y: number][] = [
  [0.02, 1],
  [0.2, 0.74],
  [0.45, 0.42],
  [0.72, 0.16],
  [0.94, 0.02],
  [1.08, 0.05],
  [1.16, 0.13],
]

/** 瓦面贴图一张画几垄瓦 */
export const RIDGES = 8

/**
 * 翘角的屋顶：剖面绕一圈。sides 为 4 是四坡顶，8 是八角的塔檐。有一个面正对 +z。
 * 正面朝上（瓦），背面朝下（檐底的椽子）。贴图的纵向 0 是屋脊、1 是檐口
 */
export function roofGeometry(sides: number): THREE.BufferGeometry {
  // LatheGeometry 的正反面跟着点的顺序走：从檐口往屋脊排，正面才朝外朝上
  const geometry = new THREE.LatheGeometry(
    [...ROOF_PROFILE].reverse().map(([r, y]) => new THREE.Vector2(r, y)),
    sides,
  )
  const { uv } = geometry.attributes
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
  geometry.rotateY(Math.PI / sides)
  return geometry
}

/**
 * 民居和殿堂的屋顶：两面坡，中间一条正脊，檐口上翘。沿 x 方向长 1，进深和高度都是 1，用时再缩放。
 * columns 是横着铺几张瓦面贴图。山墙头和檐底压暗（顶点颜色），材质要开 vertexColors
 */
export function gableGeometry(columns = 1): THREE.BufferGeometry {
  const slope: [z: number, y: number][] = [
    [0, 1],
    [0.07, 0.78],
    [0.2, 0.4],
    [0.34, 0.12],
    [0.46, 0],
    [0.53, 0.03],
    [0.58, 0.11],
  ]
  const position: number[] = []
  const uv: number[] = []
  const color: number[] = []
  const index: number[] = []
  /** 一张网格：rows 行，每行左右两个点 */
  const sheet = (rows: [z: number, y: number, v: number][], flip: boolean, shade: number) => {
    const base = position.length / 3
    for (const [z, y, v] of rows) {
      for (const x of [-0.5, 0.5]) {
        position.push(x, y, z)
        uv.push((x + 0.5) * columns, v)
        color.push(shade, shade, shade)
      }
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const [a, b, c, d] = [base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 3]
      if (flip) index.push(a, b, c, c, b, d)
      else index.push(a, c, b, c, d, b)
    }
  }
  const thick = 0.1
  for (const side of [1, -1]) {
    const at = (drop: number) => slope.map(([z, y], i): [number, number, number] => [z * side, y - drop * (i ? 1 : 1.4), i / (slope.length - 1)])
    // 瓦面、檐底
    sheet(at(0), side < 0, 1)
    sheet(at(thick), side > 0, 0.4)
    // 檐口的断面，和两头的山墙
    const [z, y] = slope[slope.length - 1]
    sheet([[z * side, y, 1], [z * side, y - thick, 1]], side < 0, 0.7)
    for (const x of [-0.5, 0.5]) {
      const base = position.length / 3
      slope.forEach(([gz, gy]) => {
        for (const drop of [0, thick]) {
          position.push(x, gy - drop, gz * side)
          uv.push(0, 0.5)
          color.push(0.5, 0.5, 0.5)
        }
      })
      for (let i = 0; i < slope.length - 1; i++) {
        const [a, b, c, d] = [base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 3]
        if (side * x > 0) index.push(a, c, b, c, d, b)
        else index.push(a, b, c, c, b, d)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * 落了雪的瓦面：一垄一垄的筒瓦，雪积在瓦垄之间，靠近屋脊厚、檐口薄，檐口露出一排瓦当。
 * glazed 是琉璃瓦（塔、城楼、大殿），否则是民居的青瓦。columns 是横着铺几张贴图；
 * shaded 给 gableGeometry 用：檐底和山墙头按顶点颜色压暗
 */
export function tileMaterial(glazed: boolean, columns: number, shaded = false): THREE.MeshStandardMaterial {
  const W = RIDGES * 48
  const H = 256
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')!
  const rng = seeded(glazed ? 29 : 37)
  const [dark, bright] = glazed ? ['#5a1f0a', '#e08a34'] : ['#14181d', '#5d666f']
  for (let i = 0; i < RIDGES; i++) {
    const x = i * 48
    const tube = g.createLinearGradient(x, 0, x + 48, 0)
    tube.addColorStop(0, dark)
    tube.addColorStop(0.2, dark)
    tube.addColorStop(0.5, bright)
    tube.addColorStop(0.8, dark)
    tube.addColorStop(1, dark)
    g.fillStyle = tube
    g.fillRect(x, 0, 48, H)
    // 一片压一片的接缝
    g.fillStyle = 'rgba(0, 0, 0, 0.3)'
    for (let y = 6 + rng() * 6; y < H; y += 17) g.fillRect(x + 8, y, 32, 2)
  }
  // 雪：先填满瓦垄之间的沟，再在瓦上零零碎碎地盖几处。画布的最上面是檐口
  for (let i = 0; i <= RIDGES; i++) {
    for (let y = 26; y < H; y += 5) {
      const deep = (glazed ? 0.45 : 0.62) + 0.4 * (y / H)
      if (rng() > deep + 0.2) continue
      const half = (4 + rng() * 6) * deep + 2
      g.fillStyle = `rgba(${226 + rng() * 18}, ${232 + rng() * 14}, 246, ${0.62 + rng() * 0.3})`
      g.fillRect(i * 48 - half, y, half * 2, 6)
    }
  }
  for (let k = 0; k < (glazed ? 46 : 90); k++) {
    const y = 30 + Math.pow(rng(), 0.6) * (H - 30)
    g.fillStyle = `rgba(236, 240, 250, ${0.35 + rng() * 0.45})`
    g.beginPath()
    g.ellipse(rng() * W, y, 8 + rng() * 22, 4 + rng() * 9, 0, 0, Math.PI * 2)
    g.fill()
  }
  // 檐口的瓦当
  for (let i = 0; i < RIDGES; i++) {
    g.fillStyle = glazed ? '#f0b84e' : '#8a8f94'
    g.beginPath()
    g.arc(i * 48 + 24, 11, 10, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = glazed ? '#8a4a14' : '#2c3036'
    g.beginPath()
    g.arc(i * 48 + 24, 11, 5, 0, Math.PI * 2)
    g.fill()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.repeat.x = columns
  map.anisotropy = 4
  // 雪夜里屋顶不会全黑：雪映着天光和满城的灯
  const material = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: glazed ? 0x6e5140 : 0x6c6674, roughness: 0.75, vertexColors: shaded })
  if (shaded) {
    material.onBeforeCompile = (shader) => {
      // three.js 只把顶点颜色乘到受光的部分，自发光的部分也要一起压暗
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;')
    }
  }
  return material
}
