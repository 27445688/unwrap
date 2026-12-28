import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { glowPoints, glowSprite, graded, polar, shaded, tinted } from '../../common'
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

  // 桥塔被塔脚的射灯从桥面往上打亮，桥面下沿有一道灯带。光从湖面偏左照过来
  const light = new THREE.Vector3(0.62, 0.3, -0.72)
  const lit: [number, number, number] = [0.86, 0.47, 0.22]
  const dim: [number, number, number] = [0.13, 0.1, 0.17]
  const steel = new THREE.Color(0.13, 0.13, 0.2)
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, rows = 1) => new THREE.BoxGeometry(w, h, d, 1, rows, 1).translate(x, y, z)
  const parts: THREE.BufferGeometry[] = [
    shaded(graded(box(END * 2 + 6, 0.8, 5.6, 0, DECK, 0), [0.1, 0.1, 0.16], [0.17, 0.15, 0.19], DECK - 0.5, DECK + 0.5), light),
    // 桥面两边的护栏
    ...[-2.75, 2.75].map((z) => tinted(box(END * 2 + 6, 0.12, 0.12, 0, DECK + 1, z), steel)),
    // 桥面底下是桁架：这是下弦，中间的斜杆在后面用线画
    ...[-2.6, 2.6].map((z) => shaded(tinted(box(END * 2 + 6, 0.34, 0.34, 0, DECK - 2.6, z), steel), light)),
  ]
  // 塔身一截比一截窄，每收一次，台阶上就有一圈往上打的灯
  const STAGES: [y0: number, y1: number, w: number][] = [
    [DECK, 21, 2.9],
    [21, 31, 2.4],
    [31, 39.5, 1.95],
    [39.5, TOWER, 1.55],
  ]
  for (const x of [-SPAN, SPAN]) {
    for (const z of [-3.2, 3.2]) {
      for (const [y0, y1, w] of STAGES) {
        const h = y1 - y0
        const paint = (geometry: THREE.BufferGeometry, k = 1) =>
          shaded(graded(geometry, [lit[0] * k, lit[1] * k, lit[2] * k], [dim[0] * k, dim[1] * k, dim[2] * k], y0, y0 + 11), light, 0.25)
        parts.push(paint(box(w, h, w * 0.72, x, y0 + h / 2, z, 6)))
        // 正面三道凸起的竖棱，和每一截顶上的压顶
        for (const u of [-0.36, 0, 0.36]) parts.push(paint(box(w * 0.13, h - 0.7, w * 0.72 + 0.34, x + u * w, y0 + h / 2 - 0.2, z, 6), 1.35))
        parts.push(shaded(tinted(box(w + 0.45, 0.5, w * 0.72 + 0.45, x, y1 - 0.2, z), new THREE.Color(0.4, 0.27, 0.19)), light))
        parts.push(tinted(box(w + 0.36, 0.16, w * 0.72 + 0.36, x, y0 + 0.5, z), new THREE.Color(1.15, 0.72, 0.36)))
      }
      // 水里的桥墩：下面一圈防撞的墩台
      parts.push(shaded(graded(box(3.6, DECK + 2, 3.4, x, DECK / 2 - 1.4, z), [0.03, 0.035, 0.065], [0.16, 0.13, 0.15], 0, DECK), light))
      parts.push(shaded(tinted(box(5, 1.6, 4.8, x, 0.5, z), new THREE.Color(0.1, 0.09, 0.12)), light))
      parts.push(tinted(box(5.3, 0.14, 5.1, x, 1.1, z), new THREE.Color(0.75, 0.42, 0.18)))
      // 塔顶托着主缆的鞍座
      parts.push(shaded(tinted(box(2.5, 0.8, 1.7, x, TOWER + 0.4, z), new THREE.Color(0.42, 0.3, 0.22)), light))
      steady.push({ p: new THREE.Vector3(x, TOWER + 1.2, z).applyMatrix4(group.matrix), color: 0xffe2b0, size: 1.8 })
    }
    // 两条塔柱之间的横梁，和桥面以上的一道叉形斜撑
    for (const y of [DECK + 6.5, 21, 31, 39.5, TOWER - 0.8]) parts.push(shaded(graded(box(1.2, 1.3, 5.2, x, y, 0), lit, dim, DECK, TOWER), light))
    beacons.push({ p: new THREE.Vector3(x, TOWER + 2.4, 0).applyMatrix4(group.matrix), color: 0xff3a3a, size: 3 })
    const wash = glowSprite(dot, 0xffc27a, 0.2, 26)
    wash.position.set(x, DECK + 12, 0)
    group.add(wash)
  }
  for (const z of [-2.9, 2.9]) parts.push(tinted(box(END * 2 + 6, 0.3, 0.2, 0, DECK - 0.55, z), new THREE.Color(0.3, 0.6, 1.4)))
  group.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true })))

  // 桁架里的竖杆和斜杆
  const truss: THREE.Vector3[] = []
  for (const z of [-2.6, 2.6]) {
    for (let x = -END - 2.5; x < END + 2; x += 2.5) {
      const flip = Math.round((x + END + 2.5) / 2.5) % 2
      truss.push(new THREE.Vector3(x, DECK - 0.4, z), new THREE.Vector3(x, DECK - 2.6, z))
      truss.push(new THREE.Vector3(x, flip ? DECK - 0.4 : DECK - 2.6, z), new THREE.Vector3(x + 2.5, flip ? DECK - 2.6 : DECK - 0.4, z))
      truss.push(new THREE.Vector3(x, DECK + 0.4, z * 1.06), new THREE.Vector3(x, DECK + 1, z * 1.06))
    }
  }
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(truss), new THREE.LineBasicMaterial({ color: 0x545c80 })))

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
