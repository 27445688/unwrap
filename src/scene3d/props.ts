import * as THREE from 'three'

// 几个场景共用的小物件

/** 一群远远看去的人：身子和脑袋各是一批实例，衣服深浅不一 */
export function makeCrowd(people: { at: THREE.Vector3; tall: number }[], rng: () => number): THREE.Group {
  const group = new THREE.Group()
  const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.27, 0.95, 2, 6).translate(0, 0.745, 0), new THREE.MeshLambertMaterial(), people.length)
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6).translate(0, 1.66, 0), new THREE.MeshLambertMaterial(), people.length)
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const size = new THREE.Vector3()
  const tint = new THREE.Color()
  people.forEach(({ at, tall }, i) => {
    matrix.compose(at, turn, size.setScalar(tall))
    bodies.setMatrixAt(i, matrix)
    heads.setMatrixAt(i, matrix)
    bodies.setColorAt(i, tint.setHSL(rng(), 0.15 + rng() * 0.4, 0.08 + rng() * 0.16))
    heads.setColorAt(i, tint.setHSL(0.06 + rng() * 0.04, 0.3, 0.2 + rng() * 0.2))
  })
  bodies.frustumCulled = heads.frustumCulled = false
  group.add(bodies, heads)
  return group
}
