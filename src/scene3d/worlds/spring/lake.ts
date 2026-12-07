import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, glowPoints, glowSprite, polar, type GlowSpot } from '../../common'
import { BRIDGES, ISLAND, PAVILION, SHORE } from './layout'
import { bayMaterial, railMaterial, tileMaterial } from './pagoda'
import { gableGeometry, roofGeometry } from './roofs'

// 湖面上的东西：两座多孔石桥、湖心亭和曲桥、画舫、乌篷船、石灯和满湖的河灯

interface Shared {
  low: boolean
  rng: () => number
  dot: THREE.Texture
  steady: GlowSpot[]
  uniforms: { uTime: { value: number }; uScale: { value: number } }
}

/** 石拱桥的桥面在离湖心 r 处有多高：中间微微拱起 */
const deckHeight = (r: number) => 2.7 + 2.5 * Math.sin((Math.PI * (r - ISLAND)) / (SHORE - ISLAND))

export function buildLake({ low, rng, dot, steady, uniforms }: Shared) {
  const group = new THREE.Group()
  const stone = new THREE.MeshStandardMaterial({ color: 0x5a524a, roughness: 0.9, emissive: 0x0c0806 })
  const wood = new THREE.MeshStandardMaterial({ color: 0x2a1610, roughness: 0.8 })
  const tiles = tileMaterial(64)
  const masonry: THREE.BufferGeometry[] = []

  // ---------- 石拱桥：一孔接一孔，栏杆上一路挂着灯笼 ----------
  for (const angle of BRIDGES) {
    const right = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle))
    const span = (SHORE - ISLAND + 2) / 9
    for (let i = 0; i < 9; i++) {
      const r0 = ISLAND - 1 + i * span
      const y0 = deckHeight(r0)
      const y1 = deckHeight(r0 + span)
      const mid = polar(angle, r0 + span / 2, (y0 + y1) / 2)
      masonry.push(new THREE.BoxGeometry(3.8, 0.8, Math.hypot(span, y1 - y0) + 0.1).rotateX(-Math.atan2(y1 - y0, span)).rotateY(angle).translate(mid.x, mid.y, mid.z))
      // 桥孔：半个石圈，立在水里
      const reach = span / 2 - 0.9
      masonry.push(
        new THREE.TorusGeometry(reach, 0.7, 5, 14, Math.PI)
          .scale(1, (mid.y - 0.5) / reach, 2.6)
          .rotateY(angle + Math.PI / 2)
          .translate(mid.x, 0, mid.z),
      )
      const pier = polar(angle, r0)
      masonry.push(new THREE.BoxGeometry(1.6, y0 + 3, 1.6).translate(pier.x, (y0 - 3) / 2, pier.z))
      for (let k = 0; k < 4; k++) {
        const rr = r0 + (k / 4) * span
        for (const side of [-1.8, 1.8]) steady.push({ p: polar(angle, rr, deckHeight(rr) + 1.4).addScaledVector(right, side), color: 0xff3a22, size: 1.3 })
      }
    }
  }

  // ---------- 湖心亭：石台上八根红柱，重檐，檐角挂着灯笼 ----------
  const pavilion = new THREE.Group()
  pavilion.position.copy(polar(PAVILION.at, PAVILION.r))
  pavilion.rotation.y = PAVILION.at
  const columns: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(2.3, 2.3, 1.6, 8).rotateY(Math.PI / 8).translate(0, 7.3, 0)]
  for (let k = 0; k < 8; k++) {
    const p = polar(Math.PI / 8 + (k / 8) * TAU, 3.9)
    columns.push(new THREE.CylinderGeometry(0.24, 0.24, 4.2, 8).translate(p.x, 3.7, p.z))
    steady.push({ p: pavilion.position.clone().add(polar(PAVILION.at + Math.PI / 8 + (k / 8) * TAU, 7.3, 5.7)), color: 0xff3a22, size: 1.7 })
  }
  const lacquer = new THREE.MeshStandardMaterial({ color: 0x9a2416, roughness: 0.6, emissive: 0x4a0e06 })
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(5.3, 5.8, 2.2, 8).rotateY(Math.PI / 8), stone)
  plinth.position.y = 0.5
  const lowerEave = new THREE.Mesh(mergeGeometries([roofGeometry(8).scale(6.4, 1.8, 6.4).translate(0, 5.7, 0), roofGeometry(8).scale(4.3, 3, 4.3).translate(0, 8, 0)]), tiles)
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 4.9, 0.9, 8, 1, true).rotateY(Math.PI / 8), railMaterial(0xd8d2c4, 16))
  rail.position.y = 2.05
  // 亭子里点着灯
  const inner = glowSprite(dot, 0xffb45a, 0.55, 10)
  inner.position.y = 4
  pavilion.add(plinth, new THREE.Mesh(mergeGeometries(columns), lacquer), lowerEave, rail, inner)
  steady.push({ p: pavilion.position.clone().setY(11.4), color: 0xffd27a, size: 1.8 })
  group.add(pavilion)

  // 九曲桥：从亭子一折一折地通到岸上
  const zig = 6.1
  for (let k = 0, r = PAVILION.r + 5.2; r < SHORE; k++, r += zig) {
    const from = polar(PAVILION.at, r, 1.25).add(new THREE.Vector3(Math.cos(PAVILION.at), 0, -Math.sin(PAVILION.at)).multiplyScalar(k % 2 ? 2.6 : -2.6))
    const to = polar(PAVILION.at, r + zig, 1.25).add(new THREE.Vector3(Math.cos(PAVILION.at), 0, -Math.sin(PAVILION.at)).multiplyScalar(k % 2 ? -2.6 : 2.6))
    const mid = from.clone().lerp(to, 0.5)
    masonry.push(new THREE.BoxGeometry(2.3, 0.4, from.distanceTo(to) + 2).rotateY(Math.atan2(to.x - from.x, to.z - from.z)).translate(mid.x, mid.y, mid.z))
    masonry.push(new THREE.BoxGeometry(0.5, 2.6, 0.5).translate(from.x, 0, from.z))
    steady.push({ p: from.clone().setY(2.3), color: 0xffc27a, size: 1.5 }, { p: mid.clone().setY(2.3), color: 0xffc27a, size: 1.1 })
  }

  // 三座石灯，立在亭子附近的水里
  for (const [da, dr] of [
    [-0.2, -8],
    [0.02, -17],
    [0.24, -7],
  ]) {
    const at = polar(PAVILION.at + da, PAVILION.r + dr)
    masonry.push(
      new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6).translate(at.x, 0.8, at.z),
      new THREE.SphereGeometry(0.75, 10, 8).translate(at.x, 2.5, at.z),
      new THREE.ConeGeometry(1.05, 0.9, 6).translate(at.x, 3.5, at.z),
    )
    steady.push({ p: at.clone().setY(2.5), color: 0xffc27a, size: 2.6 })
  }
  group.add(new THREE.Mesh(mergeGeometries(masonry), stone))

  // ---------- 画舫：船上一座小小的殿，檐下一排灯笼 ----------
  const outline = new THREE.Shape()
  outline.moveTo(-7.5, -2)
  outline.lineTo(5, -2)
  outline.lineTo(8.4, 0)
  outline.lineTo(5, 2)
  outline.lineTo(-7.5, 2)
  outline.closePath()
  const hull = new THREE.ExtrudeGeometry(outline, { depth: 1.5, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.3, 0)
  const cabin = new THREE.BoxGeometry(8.4, 2.5, 3)
  for (let i = 16; i < 24; i++) cabin.attributes.uv.setX(i, cabin.attributes.uv.getX(i) * 3)
  cabin.translate(-0.8, 2.45, 0)
  const canopy = gableGeometry().scale(10.4, 1.5, 5).translate(-0.8, 3.65, 0)
  const bays = bayMaterial(1)
  const darkTile = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.65, side: THREE.DoubleSide })
  const eaveLights: GlowSpot[] = []
  for (let i = 0; i < 7; i++) {
    for (const z of [-2.5, 2.5]) eaveLights.push({ p: new THREE.Vector3(-5.6 + i * 1.6, 3.3, z), color: 0xff3a22, size: 1.3 })
  }
  eaveLights.push({ p: new THREE.Vector3(8, 2.4, 0), color: 0xffc27a, size: 2 })
  const barges = [48, 82].slice(0, low ? 1 : 2).map((r, i) => {
    const boat = new THREE.Group()
    boat.add(new THREE.Mesh(hull, wood), new THREE.Mesh(cabin, bays), new THREE.Mesh(canopy, darkTile), glowPoints(eaveLights, dot, uniforms))
    group.add(boat)
    return { boat, r, angle: rng() * TAU, speed: (i ? -1 : 1) * (1.5 + rng()) }
  })

  // ---------- 乌篷船，船头挂一盏灯 ----------
  const count = low ? 4 : 8
  const shuttle = new THREE.Shape()
  shuttle.moveTo(-3.3, 0)
  shuttle.lineTo(-1.6, -0.9)
  shuttle.lineTo(1.6, -0.9)
  shuttle.lineTo(3.3, 0)
  shuttle.lineTo(1.6, 0.9)
  shuttle.lineTo(-1.6, 0.9)
  shuttle.closePath()
  const skiffs = new THREE.InstancedMesh(new THREE.ExtrudeGeometry(shuttle, { depth: 0.6, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.15, 0), wood, count)
  const awnings = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.85, 0.85, 2.8, 10, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).translate(-0.3, 0.4, 0),
    darkTile,
    count,
  )
  skiffs.frustumCulled = awnings.frustumCulled = false
  const boats = Array.from({ length: count }, () => ({ r: 30 + rng() * 92, angle: rng() * TAU, speed: (rng() < 0.5 ? -1 : 1) * (1 + rng() * 1.4) }))
  const bowLamps = glowPoints(
    boats.map(() => ({ p: new THREE.Vector3(), color: 0xff6a3a, size: 2.4 })),
    dot,
    uniforms,
  )
  group.add(skiffs, awnings, bowLamps)

  // ---------- 满湖的河灯，慢慢地漂 ----------
  const tints = [0xff8a4a, 0xffb060, 0xff6a8a, 0xffd27a]
  const floating: GlowSpot[] = []
  for (let k = 0; k < (low ? 120 : 300); k++) {
    floating.push({ p: polar(rng() * TAU, ISLAND + 4 + Math.sqrt(rng()) * (SHORE - ISLAND - 8), 0.35), color: tints[k % 4], size: 1.15 })
  }
  const drift = glowPoints(floating, dot, uniforms, 0.4)
  group.add(drift)

  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const one = new THREE.Vector3(1, 1, 1)
  const lampAt = bowLamps.geometry.attributes.position
  return {
    group,
    update(dt: number, t: number) {
      drift.rotation.y = t * 0.004
      for (const barge of barges) {
        barge.angle += (barge.speed / barge.r) * dt
        barge.boat.position.copy(polar(barge.angle, barge.r))
        barge.boat.rotation.y = barge.angle + (barge.speed > 0 ? 0 : Math.PI)
      }
      boats.forEach((boat, i) => {
        boat.angle += (boat.speed / boat.r) * dt
        const heading = boat.angle + (boat.speed > 0 ? 0 : Math.PI)
        matrix.compose(polar(boat.angle, boat.r, 0.15), turn.setFromAxisAngle(up, heading), one)
        skiffs.setMatrixAt(i, matrix)
        awnings.setMatrixAt(i, matrix)
        const bow = polar(boat.angle + (Math.sign(boat.speed) * 3) / boat.r, boat.r, 1.5)
        lampAt.setXYZ(i, bow.x, bow.y, bow.z)
      })
      skiffs.instanceMatrix.needsUpdate = true
      awnings.instanceMatrix.needsUpdate = true
      lampAt.needsUpdate = true
    },
  }
}
