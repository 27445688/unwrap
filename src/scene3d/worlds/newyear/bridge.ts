import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { glowPoints, glowSprite, graded, polar, tinted } from '../../common'
import { RIVER } from './layout'
import type { Shared } from './shared'

/** 河口的悬索桥：两座桥塔，主缆上一串灯，桥面上车来车往 */
export function buildBridge({ dot, steady, beacons, uniforms }: Shared) {
  const group = new THREE.Group()
  const R = 206
  group.position.copy(polar(RIVER.at, R * Math.cos(RIVER.half)))
  group.rotation.y = RIVER.at
  group.updateMatrix()
  const DECK = 10
  const TOWER = 46
  const SPAN = 25
  const END = 50
  // 主缆在 x 处有多高：两塔之间是一条垂下来的抛物线，塔外是拉到桥头的直线
  const cable = (x: number) =>
    Math.abs(x) <= SPAN ? DECK + 4 + (TOWER - DECK - 4) * (x / SPAN) ** 2 : THREE.MathUtils.mapLinear(Math.abs(x), SPAN, END, TOWER, DECK + 0.6)

  // 桥塔被塔脚的射灯从桥面往上打亮，桥面下沿有一道灯带
  const lit: [number, number, number] = [0.46, 0.29, 0.17]
  const dim: [number, number, number] = [0.07, 0.065, 0.12]
  const parts: THREE.BufferGeometry[] = [graded(new THREE.BoxGeometry(END * 2 + 6, 0.9, 5.6).translate(0, DECK, 0), [0.07, 0.07, 0.11], [0.12, 0.11, 0.14], DECK - 0.5, DECK + 0.5)]
  for (const x of [-SPAN, SPAN]) {
    for (const z of [-3.2, 3.2]) {
      parts.push(graded(new THREE.BoxGeometry(1.4, TOWER - DECK + 1, 1.4, 1, 8, 1).translate(x, (TOWER + DECK + 1) / 2, z), lit, dim, DECK, TOWER))
      parts.push(graded(new THREE.BoxGeometry(1.9, DECK + 2, 1.9).translate(x, DECK / 2 - 1, z), [0.05, 0.05, 0.09], [0.1, 0.09, 0.12], 0, DECK))
    }
    for (const y of [DECK + 5, 30, TOWER - 1]) parts.push(graded(new THREE.BoxGeometry(1.1, 1.5, 7.6).translate(x, y, 0), lit, dim, DECK, TOWER))
    beacons.push({ p: new THREE.Vector3(x, TOWER + 1.6, 0).applyMatrix4(group.matrix), color: 0xff3a3a, size: 3 })
    const wash = glowSprite(dot, 0xffc27a, 0.22, 26)
    wash.position.set(x, DECK + 12, 0)
    group.add(wash)
  }
  for (const z of [-2.9, 2.9]) parts.push(tinted(new THREE.BoxGeometry(END * 2 + 6, 0.3, 0.2).translate(0, DECK - 0.55, z), new THREE.Color(0.3, 0.6, 1.4)))
  group.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true })))

  const lines: THREE.Vector3[] = []
  for (const z of [-3.2, 3.2]) {
    for (let x = -END; x < END; x += 1.25) {
      lines.push(new THREE.Vector3(x, cable(x), z), new THREE.Vector3(x + 1.25, cable(x + 1.25), z))
      if (Math.round(x / 1.25) % 2 === 0) {
        lines.push(new THREE.Vector3(x, cable(x), z), new THREE.Vector3(x, DECK + 0.4, z))
        steady.push({ p: new THREE.Vector3(x, cable(x), z).applyMatrix4(group.matrix), color: 0xfff1d8, size: 1.7 })
      }
      if (Math.round(x / 1.25) % 4 === 0) steady.push({ p: new THREE.Vector3(x, DECK + 2.4, z * 0.9).applyMatrix4(group.matrix), color: 0xffc27a, size: 2.1 })
    }
  }
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: 0x6a7392 })))

  // 桥上的车：朝这边开的亮着白色的前灯，往那边去的是红色的尾灯
  const cars = Array.from({ length: 22 }, (_, i) => ({ x: (i / 22) * END * 2 - END, speed: 7 + ((i * 7) % 5), lane: i % 2 ? 1 : -1 }))
  const traffic = glowPoints(
    cars.map((car) => ({ p: new THREE.Vector3(), color: car.lane > 0 ? 0xfff6e6 : 0xff3626, size: 1.6 })),
    dot,
    uniforms,
  )
  group.add(traffic)
  const at = traffic.geometry.attributes.position
  return {
    group,
    /** 桥面的两端：零点时火瀑布从这条线上淌下来 */
    span: [new THREE.Vector3(-END, DECK - 0.6, 0).applyMatrix4(group.matrix), new THREE.Vector3(END, DECK - 0.6, 0).applyMatrix4(group.matrix)] as const,
    update(dt: number) {
      cars.forEach((car, i) => {
        car.x += car.speed * car.lane * dt
        if (Math.abs(car.x) > END) car.x = -END * car.lane
        at.setXYZ(i, car.x, DECK + 1, car.lane * 1.4)
      })
      at.needsUpdate = true
    },
  }
}
