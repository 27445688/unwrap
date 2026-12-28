import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, TONE, glowSprite, graded, polar, shaded, stick, tinted } from '../../common'
import { QUAY } from './facade'
import { SHORE, WHEEL_AT } from './layout'
import type { Shared } from './shared'

/** 轮圈的半径，和轿厢的个数 */
const R = 24
const CABINS = 18

/** 一只轿厢：圆鼓鼓的，上面一个盖，中间一圈亮着灯的玻璃，下面是壳。挂点在原点 */
function cabinGeometry(): THREE.BufferGeometry {
  const band = (points: [r: number, y: number][], color: THREE.Color) =>
    tinted(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 9), color)
  const parts = [
    band([[1.06, -3.1], [1.16, -2.75], [1.2, -2.35]], new THREE.Color(0.36, 0.36, 0.4)),
    band([[1.2, -2.35], [1.24, -1.8], [1.16, -1.25]], new THREE.Color(1.15, 0.98, 0.72)),
    band([[1.22, -1.25], [0.95, -0.85], [0.4, -0.55], [0.01, -0.5]], new THREE.Color(0.5, 0.5, 0.55)),
    band([[0.01, -3.35], [0.7, -3.28], [1.06, -3.1]], new THREE.Color(0.2, 0.2, 0.24)),
  ]
  // 玻璃之间的立框
  for (let k = 0; k < 6; k++) {
    const p = polar((k / 6) * TAU, 1.24)
    parts.push(tinted(new THREE.BoxGeometry(0.12, 1.15, 0.12).translate(p.x, -1.8, p.z), new THREE.Color(0.2, 0.2, 0.25)))
  }
  parts.push(tinted(stick(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0, 0.1, 0), 0.12), new THREE.Color(0.4, 0.42, 0.5)))
  return mergeGeometries(parts)
}

/** 摩天轮：轮圈和辐条上的灯会变换花样，点一下换一种 */
export function buildWheel({ low, dot, uniforms, steady }: Shared) {
  const group = new THREE.Group()
  group.position.copy(polar(WHEEL_AT, SHORE + 10, QUAY + R + 4))
  group.rotation.y = WHEEL_AT
  group.updateMatrix()

  // 人字形的支架：脚下的射灯把它从下往上打亮
  const foot = -(R + 4)
  const frame: THREE.BufferGeometry[] = [
    graded(new THREE.CylinderGeometry(1.6, 1.6, 5.4, 16).rotateX(Math.PI / 2), [0.2, 0.22, 0.32], [0.2, 0.22, 0.32], 0, 1),
  ]
  const bright: [number, number, number] = [0.3, 0.36, 0.66]
  const dim: [number, number, number] = [0.09, 0.1, 0.2]
  /** 光从湖面偏左照过来 */
  const light = new THREE.Vector3(0.62, 0.3, -0.72)
  const web: THREE.Vector3[] = []
  for (const z of [-2.6, 2.6]) {
    for (const side of [-1, 1]) {
      const leg = new THREE.CylinderGeometry(0.42, 0.66, 1, 10, 10, true)
      const from = new THREE.Vector3(side * (R + 4) * Math.tan(0.3), foot, z * 1.7)
      const to = new THREE.Vector3(0, 0, z)
      leg.scale(1, from.distanceTo(to), 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()))
      leg.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2)
      frame.push(shaded(graded(leg, bright, dim, foot, 0), light, 0.2))
      // 腿脚的墩子，和一节一节的箍
      frame.push(shaded(tinted(new THREE.CylinderGeometry(1.1, 1.5, 1.4, 10).translate(from.x, foot + 0.7, from.z), new THREE.Color(0.26, 0.27, 0.36)), light))
      for (const u of [0.14, 0.32, 0.5, 0.68, 0.86]) {
        const at = from.clone().lerp(to, u)
        frame.push(tinted(new THREE.CylinderGeometry(0.86 - u * 0.24, 0.86 - u * 0.24, 0.34, 10).translate(at.x, at.y, at.z), new THREE.Color(0.42, 0.6, 1.1)))
      }
      steady.push({ p: from.clone().setY(foot + 0.8).applyMatrix4(group.matrix), color: 0x9fb4ff, size: 4 })
    }
    // 两条腿之间的横撑
    for (const y of [-19, -10.5]) {
      const half = -y * Math.tan(0.3)
      frame.push(shaded(graded(stick(new THREE.Vector3(-half, y, z * 1.3), new THREE.Vector3(half, y, z * 1.3), 0.26), bright, dim, foot, 0), light))
    }
    // 横撑之间的斜拉杆
    const span = (y: number) => -y * Math.tan(0.3)
    for (const [low, high] of [[foot + 1, -19], [-19, -10.5], [-10.5, -4]]) {
      for (const side of [-1, 1]) web.push(new THREE.Vector3(side * span(low), low, z * 1.3), new THREE.Vector3(-side * span(high), high, z * 1.2))
    }
  }
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(web), new THREE.LineBasicMaterial({ color: 0x5a6aa8 })))
  // 站台：一座亮着灯的小房子，前面一道雨棚
  frame.push(
    tinted(new THREE.BoxGeometry(17, 0.8, 8).translate(0, foot + 0.4, 0), new THREE.Color(0.1, 0.1, 0.14)),
    tinted(new THREE.BoxGeometry(9, 2.2, 3.4).translate(0, foot + 1.9, 1.8), new THREE.Color(0.9, 0.6, 0.3)),
    tinted(new THREE.BoxGeometry(10.4, 0.3, 6.4).translate(0, foot + 3.2, 0.4), new THREE.Color(0.3, 0.34, 0.5)),
  )
  for (let x = -3; x <= 3; x += 1.5) frame.push(tinted(new THREE.BoxGeometry(0.16, 2.2, 0.1).translate(x, foot + 1.9, 0.05), new THREE.Color(0.12, 0.08, 0.06)))
  group.add(new THREE.Mesh(mergeGeometries(frame), new THREE.MeshBasicMaterial({ vertexColors: true })))
  for (let x = -4.8; x <= 4.81; x += 1.2) steady.push({ p: new THREE.Vector3(x, foot + 3, -2.8).applyMatrix4(group.matrix), color: 0xffd9a0, size: 1 })

  const position: number[] = []
  const polarAt: number[] = []
  const kind: number[] = []
  const size: number[] = []
  const lines: THREE.Vector3[] = []
  for (let k = 0; k < CABINS; k++) {
    const a = (k / CABINS) * TAU
    const rim = new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0)
    lines.push(new THREE.Vector3(0, 0, 1.6), rim.clone().setZ(1.3), new THREE.Vector3(0, 0, -1.6), rim.clone().setZ(-1.3))
    for (let i = 1; i <= (low ? 8 : 16); i++) {
      polarAt.push((i / (low ? 8.5 : 16.5)) * R, a)
      position.push(0, 0, -1.4)
      kind.push(1)
      size.push(low ? 1.1 : 0.95)
    }
  }
  // 轮圈是一圈桁架：内外两层，中间一折一折的斜撑
  const wheel = new THREE.Group()
  const rims: THREE.BufferGeometry[] = []
  for (const z of [-1.3, 1.3]) {
    rims.push(new THREE.TorusGeometry(R, 0.17, 5, 96).translate(0, 0, z), new THREE.TorusGeometry(R - 1.5, 0.11, 4, 96).translate(0, 0, z))
  }
  const braces = 72
  for (let k = 0; k < braces; k++) {
    const a = (k / braces) * TAU
    const b = ((k + 0.5) / braces) * TAU
    const c = ((k + 1) / braces) * TAU
    const at = (angle: number, r: number, z: number) => new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, z)
    for (const z of [-1.3, 1.3]) lines.push(at(a, R, z), at(b, R - 1.5, z), at(b, R - 1.5, z), at(c, R, z))
    lines.push(at(a, R, -1.3), at(a, R, 1.3))
  }
  wheel.add(new THREE.Mesh(mergeGeometries(rims), new THREE.MeshBasicMaterial({ color: 0x39425e })))
  wheel.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: 0x4a557c })))
  const rimLights = low ? 72 : 144
  for (const z of [-1.75, 1.75]) {
    for (let k = 0; k < rimLights; k++) {
      // 灯嵌在轮圈的外侧，不会被轮圈挡掉一半
      polarAt.push(R, (k / rimLights) * TAU)
      position.push(0, 0, z)
      kind.push(0)
      size.push(low ? 1.6 : 1.25)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('aPolar', new THREE.Float32BufferAttribute(polarAt, 2))
  geometry.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1))
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1))
  const mode = { value: 0 }
  const lights = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uMap: { value: dot }, uMode: mode },
      vertexShader: `
        attribute vec2 aPolar;
        attribute float aKind;
        attribute float aSize;
        uniform float uTime;
        uniform float uScale;
        uniform float uMode;
        varying vec3 vColor;
        vec3 hue(float h) {
          return clamp(abs(fract(h + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
        }
        void main() {
          vec3 p = vec3(cos(aPolar.y) * aPolar.x, sin(aPolar.y) * aPolar.x, position.z);
          vec3 col;
          if (uMode < 0.5) {
            // 彩虹沿着轮圈流动，辐条从轴心往外一波波亮起来
            col = hue(aPolar.y / 6.2832 + uTime * 0.04 + aKind * aPolar.x * 0.012);
            col *= mix(1.0, 0.3 + 0.7 * smoothstep(0.2, 0.8, sin(aPolar.x * 0.5 - uTime * 2.4) * 0.5 + 0.5), aKind);
          } else if (uMode < 1.5) {
            // 金色，一段段追着跑
            float chase = smoothstep(0.35, 0.65, sin(aPolar.y * 6.0 - uTime * 2.0 + aKind * aPolar.x * 0.3) * 0.5 + 0.5);
            col = mix(vec3(1.0, 0.72, 0.3), vec3(1.0, 0.95, 0.85), chase) * (0.3 + 0.7 * chase);
          } else {
            // 蓝和粉，从轴心往外一圈圈荡开
            col = mix(vec3(0.25, 0.55, 1.0), vec3(1.0, 0.3, 0.7), sin(aPolar.x * 0.42 - uTime * 2.2) * 0.5 + 0.5);
          }
          vColor = col * 1.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 2.0, 64.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        void main() {
          gl_FragColor = vec4(vColor * texture2D(uMap, gl_PointCoord).a, 1.0);
          ${TONE}
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  lights.frustumCulled = false
  lights.renderOrder = 3
  wheel.add(lights)
  group.add(wheel)

  // 轿厢：挂在轮圈上，始终是正的，一只一个颜色
  const cabins = new THREE.InstancedMesh(cabinGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }), CABINS)
  cabins.frustumCulled = false
  const tint = new THREE.Color()
  const paints = [0xff8a7a, 0xffd27a, 0xffffff, 0x8ad8ff, 0xb8a0ff, 0x9af0c0]
  for (let k = 0; k < CABINS; k++) cabins.setColorAt(k, tint.set(paints[k % paints.length]))
  group.add(cabins)
  const hub = glowSprite(dot, 0xffffff, 0.8, 7)
  hub.position.z = -3
  group.add(hub)

  const hit = new THREE.Mesh(new THREE.CircleGeometry(R + 2, 20), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  hit.visible = false
  group.add(hit)

  const matrix = new THREE.Matrix4()
  let spin = 0
  let boost = 0
  return {
    group,
    hit,
    /** 换一种灯光花样，轮子转快一阵 */
    next(): string {
      mode.value = (mode.value + 1) % 3
      boost = 1
      return ['彩虹', '流金', '蓝粉'][mode.value]
    },
    update(dt: number) {
      boost *= Math.exp(-dt * 0.7)
      spin += dt * (0.05 + boost * 0.5)
      wheel.rotation.z = spin
      for (let k = 0; k < CABINS; k++) {
        const a = (k / CABINS) * TAU + spin
        cabins.setMatrixAt(k, matrix.makeTranslation(Math.cos(a) * R, Math.sin(a) * R, 0))
      }
      cabins.instanceMatrix.needsUpdate = true
    },
  }
}
