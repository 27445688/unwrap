import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, dotMatrix, polar, type GlowSpot } from '../../common'
import { makeCrowd, type Person } from '../../props'
import { pavingTexture } from '../../textures'
import { GROUND, ISLAND, SIGNS, apart } from './layout'
import type { Shared } from './shared'
import { EAVE_Y } from './tower'

/**
 * 钟楼脚下的广场：石砌的圆岛、栏杆、路灯、缠着灯串的树、四面写着年份的灯牌、
 * 从钟楼拉下来的彩灯、看烟花的人群，和四盏把钟楼照亮的射灯。
 * steady 里的灯常亮，twinkle 里的灯各自明灭，signs 是灯牌上拼出年份的灯泡（零点前暗着，零点一到亮起来）。
 */
export function buildPlaza({ low, year, rng, dot, steady, twinkle, uniforms }: Shared, signs: GlowSpot[]) {
  const group = new THREE.Group()
  const Y = GROUND
  const stone = new THREE.MeshStandardMaterial({ color: 0x4a4852, roughness: 0.9 })
  const iron = new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: 0.6, metalness: 0.5 })
  const matrix = new THREE.Matrix4()
  const up = new THREE.Vector3(0, 1, 0)
  const nearSign = (angle: number, within: number) => SIGNS.some((sign) => apart(angle, sign) < within)

  // ---------- 岛 ----------
  const body = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND, ISLAND + 1.2, Y + 3, 72, 1, true), stone)
  body.position.y = (Y - 3) / 2
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(ISLAND, 72).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: pavingTexture(['#3a3940', '#45444c'], '#8d8472'), roughness: 0.75 }),
  )
  top.position.y = Y
  group.add(body, top)

  // 栏杆
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 1.1, 0.3), stone, 72)
  for (let k = 0; k < 72; k++) posts.setMatrixAt(k, matrix.makeTranslation(...polar((k / 72) * TAU, ISLAND - 0.4, Y + 0.55).toArray()))
  const rail = new THREE.Mesh(new THREE.TorusGeometry(ISLAND - 0.4, 0.11, 6, 96).rotateX(Math.PI / 2), stone)
  rail.position.y = Y + 1.1
  group.add(posts, rail)

  // ---------- 路灯，和灯下的一圈光 ----------
  const lampAngles: number[] = []
  for (let k = 0; k < 20; k++) if (!nearSign((k / 20) * TAU, 0.16)) lampAngles.push((k / 20) * TAU)
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.13, 4.4, 8), iron, lampAngles.length)
  const globes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.6, 0.9) }), lampAngles.length)
  const pools: THREE.BufferGeometry[] = [new THREE.PlaneGeometry(50, 50).rotateX(-Math.PI / 2).translate(0, Y + 0.04, 0)]
  lampAngles.forEach((angle, k) => {
    const p = polar(angle, ISLAND - 2.2, Y)
    poles.setMatrixAt(k, matrix.makeTranslation(p.x, Y + 2.2, p.z))
    globes.setMatrixAt(k, matrix.makeTranslation(p.x, Y + 4.7, p.z))
    steady.push({ p: p.clone().setY(Y + 4.7), color: 0xffd9a0, size: 2.6 })
    pools.push(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(p.x, Y + 0.05, p.z))
  })
  const light = new THREE.Mesh(
    mergeGeometries(pools),
    new THREE.MeshBasicMaterial({ map: dot, color: new THREE.Color(0.5, 0.36, 0.2), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
  )
  light.renderOrder = 1
  group.add(poles, globes, light)

  // ---------- 缠着灯串的树 ----------
  const twigs: THREE.Vector3[] = []
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, length: number, depth: number, color: number) => {
    const to = from.clone().addScaledVector(dir, length)
    twigs.push(from, to)
    if (depth < 3) for (let s = 0.2; s < length; s += 0.42) twinkle.push({ p: from.clone().addScaledVector(dir, s), color, size: 0.5 })
    if (depth === 0) return
    for (let k = 0; k < 3; k++) {
      const next = dir.clone().add(new THREE.Vector3(rng() - 0.5, rng() * 0.3, rng() - 0.5).multiplyScalar(1.5)).normalize()
      grow(to, next, length * 0.7, depth - 1, color)
    }
  }
  // 灯牌正前方不种树，免得挡住
  const treeAngles = SIGNS.flatMap((sign) => (low ? [0.785] : [0.5, 0.785, 1.07]).map((offset) => sign + offset))
  treeAngles.forEach((angle, k) => grow(polar(angle, ISLAND - 5.4, Y), up, 2.4, 3, k % 3 === 1 ? 0xcfe4ff : 0xffd9a0))
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(twigs), new THREE.LineBasicMaterial({ color: 0x2a2018 })))

  // ---------- 年份灯牌：一颗颗灯泡排成的字，背后一块深色的板 ----------
  const { dots, cols } = dotMatrix(year, 900, "'Arial Black', 'Helvetica Neue', Arial, sans-serif", 11)
  const pitch = 0.5
  const wide = cols * pitch + 1.4
  const boards: THREE.BufferGeometry[] = []
  for (const angle of SIGNS) {
    const center = polar(angle, 16.5, Y + 4.4)
    const right = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle))
    const out = polar(angle, 1)
    const at = (x: number, y: number, lift: number) => center.clone().addScaledVector(right, x).addScaledVector(out, lift).setY(center.y + y)
    for (const [col, row] of dots) {
      signs.push({ p: at((col - (cols - 1) / 2) * pitch, (5 - row) * pitch, 0.2), color: 0xffc860, size: 0.85 })
    }
    // 板子四周一圈闪烁的小灯
    for (let x = -wide / 2; x <= wide / 2 + 0.01; x += wide / 26) {
      for (const y of [-3.35, 3.35]) twinkle.push({ p: at(x, y, 0.2), color: 0xfff1d0, size: 0.5 })
    }
    for (let y = -2.7; y <= 2.71; y += 0.675) {
      for (const x of [-wide / 2, wide / 2]) twinkle.push({ p: at(x, y, 0.2), color: 0xfff1d0, size: 0.5 })
    }
    boards.push(new THREE.BoxGeometry(wide + 0.5, 7.2, 0.3).rotateY(angle).translate(center.x, center.y, center.z))
    for (const x of [-wide / 2 + 1, wide / 2 - 1]) {
      const foot = at(x, 0, 0)
      boards.push(new THREE.BoxGeometry(0.35, 1.4, 0.35).translate(foot.x, Y + 0.7, foot.z))
    }
  }
  group.add(new THREE.Mesh(mergeGeometries(boards), new THREE.MeshStandardMaterial({ color: 0x0e1016, roughness: 0.8 })))

  // ---------- 从钟楼拉到广场边的彩灯 ----------
  // 灯泡排得密，远看才是一条线而不是散落的点
  const masts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.14, 5.8, 8), iron, 8)
  for (let k = 0; k < 8; k++) {
    const angle = ((k + 0.5) / 8) * TAU
    const high = polar(angle, 6.9, EAVE_Y)
    const lowEnd = polar(angle, 22.2, Y + 5.8)
    masts.setMatrixAt(k, matrix.makeTranslation(lowEnd.x, Y + 2.9, lowEnd.z))
    const bulbs = low ? 30 : 48
    for (let i = 1; i < bulbs; i++) {
      const u = i / bulbs
      const p = high.clone().lerp(lowEnd, u)
      p.y -= Math.sin(u * Math.PI) * 3
      steady.push({ p, color: i % 8 === 0 ? 0xffb040 : 0xffe9c8, size: 0.7 })
    }
  }
  group.add(masts)

  // ---------- 人群 ----------
  const people: Person[] = []
  while (people.length < (low ? 150 : 380)) {
    const angle = rng() * TAU
    const r = Math.sqrt(THREE.MathUtils.lerp(10.8 ** 2, 23 ** 2, rng()))
    // 不站在灯牌里
    if (Math.abs(r - 16.5) < 0.9 && nearSign(angle, 0.52)) continue
    const at = polar(angle, r, Y)
    const tall = 0.88 + rng() * 0.22
    // 有人举着手机，有人挥着荧光棒
    if (people.length % 5 === 0) twinkle.push({ p: at.clone().setY(Y + 1.95 * tall), color: 0xdcebff, size: 0.5 })
    else if (people.length % 9 === 0) twinkle.push({ p: at.clone().setY(Y + 2.1 * tall), color: [0xff5ab0, 0x5affc0, 0xffd24a][people.length % 3], size: 0.55 })
    people.push({ at, tall })
  }
  const crowd = makeCrowd(people, rng, uniforms.uTime, new THREE.Color(0.75, 0.55, 0.32))
  group.add(crowd.group)

  // ---------- 把钟楼照亮的射灯 ----------
  for (let k = 0; k < 4; k++) {
    const angle = Math.PI / 4 + (k / 4) * TAU
    const spot = new THREE.SpotLight(0xffdcae, 320, 0, 0.5, 0.8, 1.25)
    spot.position.copy(polar(angle, 19.5, Y + 0.6))
    spot.target.position.set(0, Y + 27, 0)
    group.add(spot, spot.target)
    steady.push({ p: spot.position.clone(), color: 0xfff1d8, size: 2 })
  }
  return {
    group,
    /** 人群有多起劲（0 到 1）：零点一到举手欢呼 */
    cheer: crowd.cheer,
  }
}
