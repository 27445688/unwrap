import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { glowSprite, polar, tinted } from '../../common'
import { GROUND } from './layout'

// 舞龙：一条龙灯追着龙珠，绕着塔跑。龙身是一串发光的球，每隔几节有一个举着杆子的人

const SEGMENTS = 46
const SPACING = 0.62
/** 绕塔跑的圈有多大 */
const TRACK = 17.6
const HOLDERS = 10

// 颜色不能太亮：过亮的红经过色调映射会褪成粉色
const RED = new THREE.Color(0.8, 0.07, 0.03)
const GOLD = new THREE.Color(0.9, 0.42, 0.04)

/** 龙头：朝 +z。脸是 red 那个颜色，角、须和下巴是 gold 那个颜色，白眼睛 */
function dragonHead(red: THREE.Color, gold: THREE.Color): THREE.Mesh {
  const white = new THREE.Color(1, 1, 0.9)
  const black = new THREE.Color(0.02, 0.02, 0.02)
  const parts: THREE.BufferGeometry[] = [
    tinted(new THREE.BoxGeometry(1.5, 1.25, 1.7).translate(0, 0.1, 0), red),
    tinted(new THREE.BoxGeometry(1.15, 0.7, 1.3).translate(0, -0.05, 1.3), red),
    tinted(new THREE.BoxGeometry(1, 0.22, 1.4).rotateX(0.28).translate(0, -0.62, 1.1), gold),
    tinted(new THREE.ConeGeometry(0.3, 0.9, 6).rotateX(Math.PI).translate(0, -1.1, 0.7), white),
  ]
  for (const side of [-1, 1]) {
    parts.push(
      tinted(new THREE.SphereGeometry(0.2, 8, 6).translate(side * 0.3, 0.32, 1.85), gold),
      tinted(new THREE.SphereGeometry(0.27, 10, 8).translate(side * 0.6, 0.58, 0.6), white),
      tinted(new THREE.SphereGeometry(0.13, 8, 6).translate(side * 0.66, 0.6, 0.82), black),
      tinted(new THREE.ConeGeometry(0.17, 1.6, 6).rotateX(-0.75).translate(side * 0.45, 1.15, -0.75), gold),
      tinted(
        new THREE.TubeGeometry(
          new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(side * 0.5, -0.1, 1.8),
            new THREE.Vector3(side * 1.5, 0.4, 2.5),
            new THREE.Vector3(side * 1.7, 1.4, 1.7),
          ),
          8,
          0.055,
          5,
        ),
        gold,
      ),
    )
  }
  // 脑后的一圈鬃毛
  for (let k = 0; k < 7; k++) {
    const a = (k / 6 - 0.5) * 2.6
    parts.push(tinted(new THREE.ConeGeometry(0.26, 1.3, 5).rotateX(-1.25).rotateZ(a).translate(Math.sin(a) * 0.7, Math.cos(a) * 0.6, -1.15), k % 2 ? gold : red))
  }
  return new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true }))
}

/**
 * 一条龙灯。golden：金龙（平时是红龙）；lead：出场时在跑道上领先多少，两条龙错开半圈才不会叠在一起
 */
export function buildDragon(dot: THREE.Texture, golden = false, lead = 0) {
  const group = new THREE.Group()
  const red = golden ? GOLD : RED
  const gold = golden ? new THREE.Color(1, 0.72, 0.2) : GOLD
  const body = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial(), SEGMENTS)
  const fins = new THREE.InstancedMesh(new THREE.ConeGeometry(0.2, 0.75, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.5, 0.06) }), SEGMENTS)
  for (let j = 0; j < SEGMENTS; j++) body.setColorAt(j, j % 3 === 2 ? gold : red)
  const head = dragonHead(red, gold)
  const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2, 1.2) }))
  const halo = glowSprite(dot, 0xffd27a, 0.7, 4)
  pearl.add(halo)

  // 举杆子的人，和他们手里的杆子（最后一个举的是龙珠）
  const dark = new THREE.MeshLambertMaterial({ color: 0x1a1210 })
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 5), dark, HOLDERS + 1)
  const holders = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.27, 0.95, 2, 6).translate(0, 0.745, 0), new THREE.MeshLambertMaterial({ color: golden ? 0x7a5a14 : 0x6a1410 }), HOLDERS + 1)
  const faces = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6).translate(0, 1.66, 0), new THREE.MeshLambertMaterial({ color: 0x6a4a36 }), HOLDERS + 1)
  body.frustumCulled = fins.frustumCulled = poles.frustumCulled = holders.frustumCulled = faces.frustumCulled = false

  // 点得到的范围：罩住龙头的一个看不见的球
  const hit = new THREE.Mesh(new THREE.SphereGeometry(2.6, 8, 6), new THREE.MeshBasicMaterial())
  hit.visible = false
  group.add(body, fins, head, pearl, poles, holders, faces, hit)

  const matrix = new THREE.Matrix4()
  const still = new THREE.Quaternion()
  const size = new THREE.Vector3()
  const p = new THREE.Vector3()
  const q = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  /** 龙身上离龙头 d 远的一点在哪里：一边绕圈，一边上下左右地游 */
  const along = (d: number, out: THREE.Vector3) => out.copy(polar(d / TRACK, TRACK + 1.2 * Math.sin(d * 0.28), GROUND + 3.3 + 0.9 * Math.sin(d * 0.45)))
  const carry = (index: number, at: THREE.Vector3) => {
    poles.setMatrixAt(index, matrix.compose(q.set(at.x, (at.y + GROUND + 1.2) / 2, at.z), still, size.set(1, at.y - GROUND - 1.2, 1)))
    matrix.compose(q.set(at.x, GROUND, at.z), still, size.setScalar(1))
    holders.setMatrixAt(index, matrix)
    faces.setMatrixAt(index, matrix)
  }
  let travelled = lead
  let rush = 0

  return {
    group,
    hit,
    /** 龙头此刻在哪里 */
    mouth: head.position,
    /** 喝一声彩：龙跑得快一阵。power 越大跑得越久 */
    cheer(power = 1) {
      rush = Math.max(rush, power)
    },
    update(dt: number, t: number) {
      rush *= Math.exp(-dt * 0.6)
      travelled += dt * (5 + rush * 9)
      for (let j = 0; j < SEGMENTS; j++) {
        const at = along(travelled - j * SPACING, p)
        // 从脖子到尾巴越来越细
        const girth = 0.74 * (1 - 0.62 * (j / SEGMENTS) ** 2)
        body.setMatrixAt(j, matrix.compose(at, still, size.setScalar(girth)))
        fins.setMatrixAt(j, matrix.compose(at.setY(at.y + girth * 1.1), still, size.setScalar(girth / 0.74)))
        if (j % 5 === 2 && (j - 2) / 5 < HOLDERS) carry((j - 2) / 5, at.setY(at.y - girth * 1.9))
      }
      along(travelled + 1.1, head.position)
      head.lookAt(along(travelled + 2.4, ahead))
      hit.position.copy(head.position)
      along(travelled + 4.6, pearl.position)
      pearl.position.y += 0.9 + 0.5 * Math.sin(t * 3)
      carry(HOLDERS, pearl.position)
      halo.material.opacity = 0.8 + 0.2 * Math.sin(t * 5)
      for (const mesh of [body, fins, poles, holders, faces]) mesh.instanceMatrix.needsUpdate = true
    },
  }
}
