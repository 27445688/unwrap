import * as THREE from 'three'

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

/** 翘角的屋顶：剖面绕一圈。sides 为 4 是四坡顶，8 是八角的塔檐。有一个面正对 +z */
export function roofGeometry(sides: number): THREE.BufferGeometry {
  const geometry = new THREE.LatheGeometry(
    ROOF_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)),
    sides,
  )
  geometry.rotateY(Math.PI / sides)
  return geometry
}

/** 民居和殿堂的屋顶：两面坡，中间一条正脊，檐口上翘。沿 x 方向长 1，进深和高度都是 1，用时再缩放 */
export function gableGeometry(): THREE.BufferGeometry {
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
