import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, TONE, glowPoints, graded, polar, tinted, type GlowSpot } from '../../common'
import { BRIDGES, ISLAND, SHORE, SIGNS, apart, deckHeight } from './layout'
import type { Shared } from './shared'

// 湖面上的东西：两座步行桥、游船、放烟花的驳船，和环着钟楼的一圈灯光喷泉

/** 放烟花的驳船离湖心多远 */
const BARGE_R = 92
export const BARGES = Array.from({ length: 6 }, (_, k) => polar(((k + 0.5) / 6) * TAU, BARGE_R, 1.2))

/** 游船舱室的一排舷窗 */
function portholes(rng: () => number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 32
  const g = canvas.getContext('2d')!
  g.fillStyle = '#0b1020'
  g.fillRect(0, 0, 256, 32)
  for (let x = 6; x < 250; x += 21) {
    g.fillStyle = rng() < 0.85 ? '#ffd08a' : '#3a3020'
    g.beginPath()
    g.roundRect(x, 8, 15, 14, 3)
    g.fill()
  }
  g.fillStyle = '#ffe2b0'
  g.fillRect(0, 29, 256, 2)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function buildFountains(low: boolean, dot: THREE.Texture, uniforms: Shared['uniforms'], steady: GlowSpot[]) {
  const position: number[] = []
  const jet: number[] = []
  const seed: number[] = []
  const drops = low ? 44 : 130
  const step = low ? 0.21 : 0.105
  let n = 0
  for (let angle = 0; angle < TAU - 0.01; angle += step, n++) {
    // 灯牌正前方和桥底下不喷
    if (SIGNS.some((sign) => apart(angle, sign) < 0.3) || BRIDGES.some((bridge) => apart(angle, bridge) < 0.12)) continue
    const base = polar(angle, 42, 0.2)
    const height = n % 3 === 0 ? 15 : 9
    steady.push({ p: base, color: 0x9fd0ff, size: 2.2 })
    for (let i = 0; i < drops; i++) {
      position.push(base.x, base.y, base.z)
      jet.push(angle, height, 0, n % 3 === 0 ? 0 : 0.5)
      seed.push((i + Math.random()) / drops, (Math.random() - 0.5) * 0.3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('aJet', new THREE.Float32BufferAttribute(jet, 4))
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 2))
  const surge = { value: 0 }
  const lift = { value: 0 }
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uMap: { value: dot }, uSurge: surge, uLift: lift },
      vertexShader: `
        attribute vec4 aJet;
        attribute vec2 aSeed;
        uniform float uTime;
        uniform float uScale;
        uniform float uSurge;
        uniform float uLift;
        varying vec3 vColor;
        const float G = 22.0;
        void main() {
          // 喷到最高时，一滴水从出来到落回水面要多久
          float period = 2.0 * sqrt(2.0 * aJet.y * 1.9 / G);
          float age = fract(uTime / period + aSeed.x) * period;
          float born = uTime - age;
          // 水柱一波一波地起伏，波绕着圈走
          float wave = 0.45 + 0.55 * (0.5 + 0.5 * sin(born * 0.9 + aJet.x * 3.0));
          float tall = aJet.y * clamp(wave + uSurge + uLift, 0.1, 1.9);
          float y = sqrt(2.0 * G * tall) * age - 0.5 * G * age * age;
          vec2 inward = -normalize(position.xz);
          vec2 drift = (inward * aJet.w + vec2(-inward.y, inward.x) * aSeed.y) * age * 2.2;
          vec3 p = vec3(position.x + drift.x, position.y + max(y, 0.0), position.z + drift.y);
          vec3 tint = 0.5 + 0.5 * cos(6.2832 * (uTime * 0.03 + aJet.x * 0.159 + vec3(0.0, 0.33, 0.67)));
          vColor = mix(vec3(1.0), tint, 0.65) * (0.62 - 0.42 * age / period) * step(0.0, y);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          // 水柱里的水滴细，喷到顶散开的水花大一些、淡一些
          float loose = age / period;
          gl_PointSize = clamp((${low ? '0.62' : '0.42'} + 0.5 * loose * loose) * uScale / max(0.1, -mv.z), 1.5, 40.0);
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
  points.frustumCulled = false
  points.renderOrder = 3
  return { points, surge, lift }
}

export function buildLake({ low, rng, dot, steady, beacons, uniforms }: Shared) {
  const group = new THREE.Group()
  const hullPaint = new THREE.MeshStandardMaterial({ color: 0x10131c, roughness: 0.7 })

  // ---------- 步行桥：从岛上到岸边，中间拱起来 ----------
  // 灯光是画在颜色里的：栏杆上的灯照亮桥面，桥身两侧各有一道灯带，桥墩越往下越暗
  const spans: THREE.BufferGeometry[] = []
  const deck = new THREE.Color(0.05, 0.038, 0.032)
  const strip = new THREE.Color(0.95, 0.58, 0.26)
  for (const angle of BRIDGES) {
    const right = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle))
    for (let r = ISLAND - 1, i = 0; r < SHORE; r += 7, i++) {
      const y0 = deckHeight(r)
      const y1 = deckHeight(r + 7)
      const at = polar(angle, r + 3.5, (y0 + y1) / 2)
      const length = Math.hypot(7, y1 - y0) + 0.1
      const lay = (geometry: THREE.BufferGeometry) => geometry.rotateX(-Math.atan2(y1 - y0, 7)).rotateY(angle).translate(at.x, at.y, at.z)
      spans.push(tinted(lay(new THREE.BoxGeometry(3.6, 0.5, length)), deck))
      for (const side of [-1.83, 1.83]) spans.push(tinted(lay(new THREE.BoxGeometry(0.06, 0.12, length).translate(side, -0.14, 0)), strip))
      if (i % 2 === 0) {
        const foot = polar(angle, r)
        spans.push(graded(new THREE.BoxGeometry(1.3, y0 + 3, 1.3, 1, 4, 1).translate(foot.x, (y0 - 3) / 2, foot.z), [0.008, 0.009, 0.018], [0.075, 0.046, 0.028], 0, y0))
      }
      for (const rr of [r, r + 3.5]) {
        for (const side of [-1.75, 1.75]) steady.push({ p: polar(angle, rr, deckHeight(rr) + 1.3).addScaledVector(right, side), color: 0xffe2b0, size: 1.3 })
      }
    }
  }
  // 驳船：甲板上一排排的发射筒，船尾一间小舱，四周一道红色的灯带
  for (const barge of BARGES) {
    const put = (geometry: THREE.BufferGeometry, color: THREE.Color) => spans.push(tinted(geometry.translate(barge.x, 0, barge.z), color))
    put(new THREE.BoxGeometry(12, 1.6, 7).translate(0, 0.3, 0), new THREE.Color(0.018, 0.018, 0.028))
    for (const z of [-3.52, 3.52]) put(new THREE.BoxGeometry(12, 0.14, 0.05).translate(0, 0.86, z), new THREE.Color(0.8, 0.16, 0.08))
    for (const x of [-6.02, 6.02]) put(new THREE.BoxGeometry(0.05, 0.14, 7).translate(x, 0.86, 0), new THREE.Color(0.8, 0.16, 0.08))
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 6; col++) put(new THREE.CylinderGeometry(0.34, 0.34, 1.3, 7).translate(-4.6 + col * 1.15, 1.75, -2 + row * 2), new THREE.Color(0.075, 0.05, 0.04))
    }
    put(new THREE.BoxGeometry(2.2, 2, 3).translate(4.2, 2.1, 0), new THREE.Color(0.045, 0.04, 0.045))
    put(new THREE.BoxGeometry(0.05, 0.7, 2).translate(3.08, 2.4, 0), new THREE.Color(1, 0.66, 0.32))
    for (const [x, z] of [
      [-5.6, -3.2],
      [5.6, -3.2],
      [-5.6, 3.2],
      [5.6, 3.2],
    ]) {
      beacons.push({ p: new THREE.Vector3(barge.x + x, 1.6, barge.z + z), color: 0xff4a3a, size: 1.5 })
    }
  }
  group.add(new THREE.Mesh(mergeGeometries(spans), new THREE.MeshBasicMaterial({ vertexColors: true })))

  // ---------- 游船：两层舱室亮着灯，船头到船尾拉着一串彩灯 ----------
  const outline = new THREE.Shape()
  outline.moveTo(-9, -2.5)
  outline.lineTo(6, -2.5)
  outline.lineTo(9.8, 0)
  outline.lineTo(6, 2.5)
  outline.lineTo(-9, 2.5)
  outline.closePath()
  const hull = new THREE.ExtrudeGeometry(outline, { depth: 1.8, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.4, 0)
  const cabinGlass = new THREE.MeshBasicMaterial({ map: portholes(rng) })
  const cabins = mergeGeometries([
    new THREE.BoxGeometry(13, 1.7, 4).translate(-1.5, 2.25, 0),
    new THREE.BoxGeometry(8, 1.5, 3.2).translate(-2.5, 3.85, 0),
  ])
  const bunting: GlowSpot[] = []
  for (let i = 0; i <= 18; i++) {
    const u = i / 18
    const x = THREE.MathUtils.lerp(9.4, -9, u)
    bunting.push({ p: new THREE.Vector3(x, 9 - Math.abs(u - 0.47) * 13 + (u < 0.47 ? 0 : 0.4), 0), color: [0xffe2b0, 0xff6a5a, 0xffc860, 0x6fd0ff][i % 4], size: 1 })
  }
  const cruisers = [60, 84, 106].slice(0, low ? 2 : 3).map((r, i) => {
    const boat = new THREE.Group()
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.6, 6), hullPaint)
    mast.position.set(0.4, 6.7, 0)
    boat.add(new THREE.Mesh(hull, hullPaint), new THREE.Mesh(cabins, cabinGlass), mast, glowPoints(bunting, dot, uniforms))
    group.add(boat)
    return { boat, r, angle: rng() * TAU, speed: (i % 2 ? -1 : 1) * (2.2 + rng() * 1.4) }
  })

  // 小一号的游船
  const count = low ? 5 : 9
  const hulls = new THREE.InstancedMesh(hull, hullPaint, count)
  const lit = new THREE.InstancedMesh(cabins, cabinGlass, count)
  hulls.frustumCulled = lit.frustumCulled = false
  const boats = Array.from({ length: count }, () => ({ r: 34 + rng() * 118, angle: rng() * TAU, speed: (rng() < 0.5 ? -1 : 1) * (1.6 + rng() * 2) }))
  group.add(hulls, lit)

  const fountains = buildFountains(low, dot, uniforms, steady)
  group.add(fountains.points)

  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const half = new THREE.Vector3(0.5, 0.5, 0.5)
  return {
    group,
    /** 喷泉猛地蹿高一阵 */
    surge() {
      fountains.surge.value = 1
    },
    /** 喷泉整体的高低：负数压低（读秒时），正数抬高（节日当天） */
    set lift(value: number) {
      fountains.lift.value = value
    },
    update(dt: number) {
      fountains.surge.value *= Math.exp(-dt * 0.8)
      for (const cruiser of cruisers) {
        cruiser.angle += (cruiser.speed / cruiser.r) * dt
        cruiser.boat.position.copy(polar(cruiser.angle, cruiser.r))
        cruiser.boat.rotation.y = cruiser.angle + (cruiser.speed > 0 ? 0 : Math.PI)
      }
      boats.forEach((boat, i) => {
        boat.angle += (boat.speed / boat.r) * dt
        matrix.compose(polar(boat.angle, boat.r), turn.setFromAxisAngle(up, boat.angle + (boat.speed > 0 ? 0 : Math.PI)), half)
        hulls.setMatrixAt(i, matrix)
        lit.setMatrixAt(i, matrix)
      })
      hulls.instanceMatrix.needsUpdate = true
      lit.instanceMatrix.needsUpdate = true
    },
  }
}
