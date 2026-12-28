import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, glowSprite, graded, polar, snowTopped, tinted, type GlowSpot } from '../../common'
import { stoneTexture } from '../../textures'
import { lanternPoints, lotusTexture } from './lanterns'
import { BRIDGES, ISLAND, PAVILION, SHORE } from './layout'
import { bayMaterial, railMaterial } from './pagoda'
import { RIDGES, gableGeometry, roofGeometry, tileMaterial } from './roofs'
import { LANTERN, type Shared } from './shared'

// 湖面上的东西：两座多孔石桥、湖心亭和曲桥、画舫、乌篷船、石灯和满湖的河灯

/** 石拱桥的桥面在离湖心 r 处有多高：中间微微拱起 */
const deckHeight = (r: number) => 2.7 + 2.5 * Math.sin((Math.PI * (r - ISLAND)) / (SHORE - ISLAND))

export function buildLake({ low, rng, dot, lanternMap, steady, lanterns, uniforms }: Shared) {
  const group = new THREE.Group()
  const stone = new THREE.MeshStandardMaterial({ color: 0x5a524a, roughness: 0.9, emissive: 0x1a100c })
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a1e14, roughness: 0.8, emissive: 0x160806 })
  const tiles = tileMaterial(false, 64 / RIDGES)
  // 石头的东西攒成一个网格。灯光画在顶点颜色里：栏杆上的灯笼把桥的上半截映红，越往水面越暗
  const masonry: THREE.BufferGeometry[] = []
  const WARM: [number, number, number] = [2.5, 1.08, 0.72]
  const DIM: [number, number, number] = [0.36, 0.17, 0.17]
  const SNOW = new THREE.Color(3, 2.55, 2.8)
  const stoneLit = (geometry: THREE.BufferGeometry, top: number) => masonry.push(graded(geometry, DIM, WARM, 0, top))

  // ---------- 石拱桥：一孔接一孔，栏杆上一路挂着灯笼 ----------
  const rails: THREE.BufferGeometry[] = []
  for (const angle of BRIDGES) {
    const right = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle))
    const span = (SHORE - ISLAND + 2) / 9
    for (let i = 0; i < 9; i++) {
      const r0 = ISLAND - 1 + i * span
      const y0 = deckHeight(r0)
      const y1 = deckHeight(r0 + span)
      const mid = polar(angle, r0 + span / 2, (y0 + y1) / 2)
      const length = Math.hypot(span, y1 - y0) + 0.1
      const lay = (geometry: THREE.BufferGeometry) => geometry.rotateX(-Math.atan2(y1 - y0, span)).rotateY(angle).translate(mid.x, mid.y, mid.z)
      // 桥身：一整块石墙，中间掏出半圆的桥孔。x 是沿着桥往外走
      const reach = span / 2 - 1
      const crown = mid.y - 0.75
      const side = new THREE.Shape()
      side.moveTo(-span / 2, -1)
      side.lineTo(-span / 2, y0)
      side.lineTo(span / 2, y1)
      side.lineTo(span / 2, -1)
      side.lineTo(reach, -1)
      side.lineTo(reach, 0)
      side.absellipse(0, 0, reach, crown, 0, Math.PI, false, 0)
      side.lineTo(-reach, -1)
      side.closePath()
      stoneLit(new THREE.ExtrudeGeometry(side, { depth: 3.4, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -1.7).rotateY(angle - Math.PI / 2).translate(mid.x, 0, mid.z), mid.y)
      // 拱圈：桥孔边上一圈凸出来的石头
      stoneLit(
        new THREE.TorusGeometry(reach + 0.2, 0.22, 4, 14, Math.PI)
          .scale(1, (crown + 0.2) / (reach + 0.2), 8.8)
          .rotateY(angle + Math.PI / 2)
          .translate(mid.x, 0, mid.z),
        mid.y * 1.2,
      )
      masonry.push(snowTopped(lay(new THREE.BoxGeometry(3.9, 0.4, length)), new THREE.Color(1.7, 0.72, 0.46), new THREE.Color(1.5, 1.05, 1.1)))
      for (const offset of [-1.8, 1.8]) {
        rails.push(lay(new THREE.PlaneGeometry(length, 0.9).rotateY(Math.PI / 2).translate(offset, 0.62, 0)))
        // 扶手上积着雪
        masonry.push(tinted(lay(new THREE.BoxGeometry(0.26, 0.12, length).translate(offset, 1.1, 0)), SNOW))
      }
      for (let k = 0; k < 4; k++) {
        const rr = r0 + (k / 4) * span
        for (const offset of [-1.8, 1.8]) lanterns.push({ p: polar(angle, rr, deckHeight(rr) + 1.75).addScaledVector(right, offset), color: LANTERN, size: 1.25 })
      }
    }
  }
  const balustrade = railMaterial(0xd8d2c4, 4)
  balustrade.emissive.setRGB(0.34, 0.13, 0.09)
  group.add(new THREE.Mesh(mergeGeometries(rails), balustrade))

  // ---------- 湖心亭：石台上八根红柱，重檐，檐角挂着灯笼 ----------
  const pavilion = new THREE.Group()
  pavilion.position.copy(polar(PAVILION.at, PAVILION.r))
  pavilion.rotation.y = PAVILION.at
  const columns: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(2.3, 2.3, 1.6, 8).rotateY(Math.PI / 8).translate(0, 7.3, 0)]
  for (let k = 0; k < 8; k++) {
    const p = polar(Math.PI / 8 + (k / 8) * TAU, 3.9)
    columns.push(new THREE.CylinderGeometry(0.24, 0.24, 4.2, 8).translate(p.x, 3.7, p.z))
    lanterns.push({ p: pavilion.position.clone().add(polar(PAVILION.at + Math.PI / 8 + (k / 8) * TAU, 7.3, 5.3)), color: LANTERN, size: 1.7 })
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
    masonry.push(snowTopped(new THREE.BoxGeometry(2.3, 0.4, from.distanceTo(to) + 2).rotateY(Math.atan2(to.x - from.x, to.z - from.z)).translate(mid.x, mid.y, mid.z), new THREE.Color(1.5, 0.72, 0.42), new THREE.Color(1.9, 1.3, 1.2)))
    stoneLit(new THREE.BoxGeometry(0.5, 2.6, 0.5).translate(from.x, 0, from.z), 2)
    steady.push({ p: from.clone().setY(2.3), color: 0xffc27a, size: 1.5 }, { p: mid.clone().setY(2.3), color: 0xffc27a, size: 1.1 })
  }

  // 三座石灯，立在亭子附近的水里
  for (const [da, dr] of [
    [-0.2, -8],
    [0.02, -17],
    [0.24, -7],
  ]) {
    const at = polar(PAVILION.at + da, PAVILION.r + dr)
    stoneLit(new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6).translate(at.x, 0.8, at.z), 2)
    masonry.push(
      tinted(new THREE.SphereGeometry(0.75, 10, 8).translate(at.x, 2.5, at.z), new THREE.Color(7, 3.6, 1.4)),
      tinted(new THREE.ConeGeometry(1.05, 0.9, 6).translate(at.x, 3.5, at.z), new THREE.Color(2.2, 1.9, 2.1)),
    )
    steady.push({ p: at.clone().setY(2.5), color: 0xffc27a, size: 2.6 })
  }
  const blocks = stoneTexture()
  blocks.repeat.set(0.42, 0.42)
  group.add(new THREE.Mesh(mergeGeometries(masonry), new THREE.MeshBasicMaterial({ map: blocks, vertexColors: true })))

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
  const canopy = gableGeometry(4).scale(10.4, 1.7, 5).translate(-0.8, 3.65, 0)
  const bays = bayMaterial(1)
  const canopyTiles = tileMaterial(true, 1, true)
  const awning = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.9, emissive: 0x1a100c, side: THREE.DoubleSide })
  const eaveLights: GlowSpot[] = []
  for (let i = 0; i < 7; i++) {
    for (const z of [-2.5, 2.5]) eaveLights.push({ p: new THREE.Vector3(-5.6 + i * 1.6, 3.2, z), color: LANTERN, size: 1.15 })
  }
  eaveLights.push({ p: new THREE.Vector3(8, 2.6, 0), color: LANTERN, size: 1.8 })
  const barges = [48, 82].slice(0, low ? 1 : 2).map((r, i) => {
    const boat = new THREE.Group()
    boat.add(new THREE.Mesh(hull, wood), new THREE.Mesh(cabin, bays), new THREE.Mesh(canopy, canopyTiles), lanternPoints(eaveLights, lanternMap, uniforms).points)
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
    awning,
    count,
  )
  skiffs.frustumCulled = awnings.frustumCulled = false
  const boats = Array.from({ length: count }, () => ({ r: 30 + rng() * 92, angle: rng() * TAU, speed: (rng() < 0.5 ? -1 : 1) * (1 + rng() * 1.4) }))
  const bowLamps = lanternPoints(
    boats.map(() => ({ p: new THREE.Vector3(), color: LANTERN, size: 1.7 })),
    lanternMap,
    uniforms,
  ).points
  group.add(skiffs, awnings, bowLamps)

  // ---------- 满湖的河灯，慢慢地漂 ----------
  const tints = [0xff8a4a, 0xffb060, 0xff6a8a, 0xffd27a]
  const floating: GlowSpot[] = []
  for (let k = 0; k < (low ? 120 : 300); k++) {
    floating.push({ p: polar(rng() * TAU, ISLAND + 4 + Math.sqrt(rng()) * (SHORE - ISLAND - 8), 0.55), color: tints[k % 4], size: 1.1 })
  }
  const drift = lanternPoints(floating, lotusTexture(), uniforms).points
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
