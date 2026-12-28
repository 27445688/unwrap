import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, polar, type Sparks } from '../../common'
import { makeCrowd, type Person } from '../../props'
import { pavingTexture } from '../../textures'
import { GROUND, ISLAND } from './layout'
import { LANTERN, type Shared } from './shared'

/** 舞龙绕塔跑的那一圈，人群要让开 */
const TRACK: [inner: number, outer: number] = [15.9, 19.4]
/** 一挂鞭炮有多少对、多长 */
const PAIRS = 34
const STRING = 5.4

/**
 * 塔脚下的岛：铺着石板的地面、一圈挂灯笼的柱子、从塔檐拉下来的灯笼串、
 * 开着花的梅树、看舞龙的人群，和两挂可以点的鞭炮。
 */
export function buildIsland({ low, rng, dot, steady, twinkle, lanterns, uniforms }: Shared, eaveTips: THREE.Vector3[]) {
  const group = new THREE.Group()
  const Y = GROUND
  const stone = new THREE.MeshStandardMaterial({ color: 0x3e3632, roughness: 0.9 })
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a1a12, roughness: 0.8 })
  const matrix = new THREE.Matrix4()
  const up = new THREE.Vector3(0, 1, 0)

  const body = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND, ISLAND + 1.2, Y + 3, 64, 1, true), stone)
  body.position.y = (Y - 3) / 2
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(ISLAND, 64).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: pavingTexture(['#4a403a', '#574b43'], '#8a705a'), roughness: 0.8 }),
  )
  top.position.y = Y
  const curb = new THREE.Mesh(new THREE.TorusGeometry(ISLAND - 0.3, 0.3, 6, 72).rotateX(Math.PI / 2), stone)
  curb.position.y = Y + 0.2
  group.add(body, top, curb)

  // ---------- 岛边一圈灯笼柱 ----------
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.13, 3.6, 6), wood, 16)
  // 灯笼照在石板地上的一圈圈暖光，正中一大片是塔上的灯照下来的
  const pools: THREE.BufferGeometry[] = [new THREE.PlaneGeometry(58, 58).rotateX(-Math.PI / 2).translate(0, Y + 0.04, 0)]
  for (let k = 0; k < 16; k++) {
    const p = polar(((k + 0.5) / 16) * TAU, ISLAND - 1.2, Y)
    posts.setMatrixAt(k, matrix.makeTranslation(p.x, Y + 1.8, p.z))
    lanterns.push({ p: p.clone().setY(Y + 3.7), color: LANTERN, size: 2.1 })
    pools.push(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(p.x, Y + 0.05, p.z))
  }
  const light = new THREE.Mesh(
    mergeGeometries(pools),
    new THREE.MeshBasicMaterial({ map: dot, color: new THREE.Color(0.42, 0.13, 0.055), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
  )
  light.renderOrder = 1
  group.add(posts, light)

  // ---------- 从塔檐拉到岛边的灯笼串 ----------
  const masts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.14, 5.6, 6), wood, eaveTips.length)
  eaveTips.forEach((tip, k) => {
    const angle = Math.atan2(tip.x, tip.z)
    const end = polar(angle, ISLAND - 2.6, Y + 5.6)
    masts.setMatrixAt(k, matrix.makeTranslation(end.x, Y + 2.8, end.z))
    for (let i = 1; i < 10; i++) {
      const u = i / 10
      const p = tip.clone().lerp(end, u)
      p.y -= Math.sin(u * Math.PI) * 1.5 + 0.5
      lanterns.push({ p, color: LANTERN, size: 1.25 })
    }
  })
  group.add(masts)

  // ---------- 梅树：枝头开着花，挂着小红灯笼 ----------
  const twigs: THREE.Vector3[] = []
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, length: number, depth: number) => {
    const to = from.clone().addScaledVector(dir, length)
    twigs.push(from, to)
    if (depth < 2) {
      for (let s = 0.25; s < length; s += 0.3) {
        const at = from.clone().addScaledVector(dir, s).add(new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(0.5))
        steady.push({ p: at, color: rng() < 0.75 ? 0xff5a7a : 0xffd0d8, size: 0.42 })
      }
      if (depth === 0 && rng() < 0.3) lanterns.push({ p: to.clone().setY(to.y - 0.3), color: LANTERN, size: 0.8 })
    }
    if (depth === 0) return
    for (let k = 0; k < 3; k++) {
      // 梅枝横着长，曲里拐弯
      const next = dir.clone().add(new THREE.Vector3(rng() - 0.5, rng() * 0.5 - 0.15, rng() - 0.5).multiplyScalar(1.9)).normalize()
      grow(to, next, length * 0.72, depth - 1)
    }
  }
  const trees = low ? 4 : 8
  for (let k = 0; k < trees; k++) grow(polar(((k + 0.5) / trees) * TAU + 0.2, ISLAND - 3.6, Y), up, 1.8, 3)
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(twigs), new THREE.LineBasicMaterial({ color: 0x4a2a20 })))

  // ---------- 看舞龙的人群：让开龙跑的那一圈 ----------
  const people: Person[] = []
  while (people.length < (low ? 70 : 170)) {
    const r = Math.sqrt(THREE.MathUtils.lerp(14.2 ** 2, (ISLAND - 1.6) ** 2, rng()))
    if (r > TRACK[0] && r < TRACK[1]) continue
    const at = polar(rng() * TAU, r, Y)
    const tall = 0.88 + rng() * 0.22
    if (people.length % 6 === 0) twinkle.push({ p: at.clone().setY(Y + 1.95 * tall), color: 0xffe9c8, size: 0.5 })
    // 都朝着舞龙的那一圈看
    people.push({ at, tall, facing: Math.atan2(at.x, at.z) + (r > TRACK[0] ? Math.PI : 0) + (rng() - 0.5) * 1.4 })
  }
  const crowd = makeCrowd(people, rng, uniforms.uTime, new THREE.Color(1.5, 0.62, 0.3))
  group.add(crowd.group)

  // ---------- 两挂鞭炮：挂在杆子上，点一下就炸 ----------
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.12, 7.6, 6), wood, 2)
  const crackers = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.42, 6),
    new THREE.MeshStandardMaterial({ color: 0xd42414, roughness: 0.6, emissive: 0xa01a0a }),
    PAIRS * 4,
  )
  const hits: THREE.Mesh[] = []
  const strings = [0.44, -0.44].map((angle, n) => {
    const foot = polar(angle, 21.4, Y)
    poles.setMatrixAt(n, matrix.makeTranslation(foot.x, Y + 3.8, foot.z))
    const topAt = foot.clone().setY(Y + 7.4)
    const hit = new THREE.Mesh(new THREE.BoxGeometry(1.8, STRING + 1, 1.8), new THREE.MeshBasicMaterial())
    hit.position.copy(topAt).setY(topAt.y - STRING / 2)
    hit.visible = false
    hits.push(hit)
    group.add(hit)
    steady.push({ p: topAt.clone().setY(topAt.y + 0.3), color: 0xffc27a, size: 1.2 })
    return { top: topAt, burnt: -1, rest: 0 }
  })
  group.add(poles, crackers)
  const tilt = [new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.9)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.9))]
  const size = new THREE.Vector3()
  const at = new THREE.Vector3()
  /** 摆好一挂鞭炮：从下往上数，前 burnt 对已经炸掉了 */
  const lay = (n: number) => {
    const { top: hook, burnt } = strings[n]
    for (let i = 0; i < PAIRS; i++) {
      const y = hook.y - STRING + (i / PAIRS) * STRING
      for (let side = 0; side < 2; side++) {
        at.set(hook.x + (side ? 0.16 : -0.16), y, hook.z)
        crackers.setMatrixAt((n * PAIRS + i) * 2 + side, matrix.compose(at, tilt[side], size.setScalar(i < burnt ? 0 : 1)))
      }
    }
    crackers.instanceMatrix.needsUpdate = true
  }
  lay(0)
  lay(1)

  const white = new THREE.Color(2.4, 2.2, 1.8)
  const fire = new THREE.Color(2.2, 1.2, 0.4)
  return {
    group,
    /** 人群有多起劲（0 到 1）：零点一到举手欢呼 */
    cheer: crowd.cheer,
    crackers: {
      hits,
      /** 点着第 n 挂。正在炸或者刚炸完的点不着 */
      light(n: number): boolean {
        const string = strings[n]
        if (string.burnt >= 0 || string.rest > 0) return false
        string.burnt = 0
        return true
      },
      update(dt: number, sparks: Sparks) {
        strings.forEach((string, n) => {
          if (string.rest > 0) {
            // 炸完过一阵，重新挂上一挂
            string.rest -= dt
            if (string.rest <= 0) lay(n)
            return
          }
          if (string.burnt < 0) return
          const before = Math.floor(string.burnt)
          string.burnt += dt * 15
          for (let i = before; i < Math.min(PAIRS, Math.floor(string.burnt)); i++) {
            at.set(string.top.x, string.top.y - STRING + (i / PAIRS) * STRING, string.top.z)
            sparks.emit(at, 0, 0, 0, white, 1, 3.2, 0.07, 0, 0)
            for (let k = 0; k < 7; k++) {
              const a = Math.random() * TAU
              const v = 3 + Math.random() * 7
              sparks.emit(at, Math.cos(a) * v, (Math.random() - 0.3) * 8, Math.sin(a) * v, k % 3 ? fire : white, 1, 0.16 + Math.random() * 0.12, 0.25 + Math.random() * 0.4, 9, 2)
            }
          }
          lay(n)
          if (string.burnt >= PAIRS) {
            string.burnt = -1
            string.rest = 9
            // 留着炸完的样子：lay 是按 burnt 摆的，这里先全部收起来
            for (let i = n * PAIRS * 2; i < (n + 1) * PAIRS * 2; i++) crackers.setMatrixAt(i, matrix.makeScale(0, 0, 0))
            crackers.instanceMatrix.needsUpdate = true
          }
        })
      },
    },
  }
}
