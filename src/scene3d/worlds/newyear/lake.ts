import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, TONE, graded, polar, shaded, tinted, type GlowSpot } from '../../common'
import { buildBoats } from './boats'
import { BRIDGES, FIRST_PIER, PIER, SHORE, SIGNS, apart, archHeight, deckHeight } from './layout'
import type { Shared } from './shared'

// 湖面上的东西：两座步行桥、船（见 boats.ts），和环着钟楼的一圈灯光喷泉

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

/**
 * 两座步行桥：从岛上到岸边，中间拱起来，一孔一孔的桥洞。
 * 灯光是画在颜色里的：栏杆上的灯在桥面上照出一片一片的亮，桥洞被水面上的灯从底下打亮
 */
function buildFootbridges(low: boolean, steady: GlowSpot[]): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = []
  const light = new THREE.Vector3(0.3, 0.5, 0.6)
  /** 沿着桥铺的一条面：每一站给出左右（或上下）两个点和颜色 */
  const ribbon = (stations: { a: THREE.Vector3; b: THREE.Vector3; ca: readonly [number, number, number]; cb: readonly [number, number, number] }[], shade = true) => {
    const position: number[] = []
    const color: number[] = []
    const index: number[] = []
    stations.forEach(({ a, b, ca, cb }, i) => {
      position.push(...a.toArray(), ...b.toArray())
      color.push(...ca, ...cb)
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1)
    })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
    geometry.setIndex(index)
    geometry.computeVertexNormals()
    parts.push(shade ? shaded(geometry, light, 0.45) : geometry)
  }
  const add = (geometry: THREE.BufferGeometry, place: THREE.Matrix4, color: readonly [number, number, number], glow = false) => {
    const done = tinted(geometry.applyMatrix4(place), new THREE.Color(...color))
    done.deleteAttribute('uv')
    parts.push(glow ? done : shaded(done, light, 0.35))
  }

  for (const angle of BRIDGES) {
    const right = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle))
    const at = (r: number, side: number, y: number) => polar(angle, r, y).addScaledVector(right, side)
    /** 桥上 r 处的一小块该怎么放：跟着桥面的坡度倾斜 */
    const lay = (r: number, side: number, lift: number) =>
      new THREE.Matrix4()
        .makeRotationY(angle)
        .multiply(new THREE.Matrix4().makeRotationX(-Math.atan2(deckHeight(r + 0.5) - deckHeight(r - 0.5), 1)))
        .setPosition(at(r, side, deckHeight(r) + lift))
    const from = FIRST_PIER

    // 桥面：一条条木板，每盏灯底下亮一片
    const step = low ? 0.875 : 0.4375
    const planks = Math.round((SHORE - from) / step)
    ribbon(
      Array.from({ length: planks + 1 }, (_, i) => {
        const r = from + i * step
        const away = Math.abs(((r - from + 1.75) % 3.5) - 1.75)
        const glow = (0.3 + 1.1 * Math.exp(-away * away * 1.1)) * (i % 2 ? 0.82 : 1)
        const c = [0.26 * glow, 0.165 * glow, 0.09 * glow] as const
        return { a: at(r, 1.8, deckHeight(r) + 0.25), b: at(r, -1.8, deckHeight(r) + 0.25), ca: c, cb: c }
      }),
      false,
    )
    // 桥身：一孔一孔的拱
    const cuts = Math.round((SHORE - from) / (low ? 1.75 : 0.875))
    const rs = Array.from({ length: cuts + 1 }, (_, i) => from + ((SHORE - from) * i) / cuts)
    for (const side of [1.8, -1.8]) {
      ribbon(
        rs.map((r) => {
          const foot = Math.abs((((r - from) % PIER) / PIER) * 2 - 1)
          const up = { p: at(r, side, deckHeight(r) + 0.25), c: [0.1, 0.07, 0.062] as const }
          // 靠近桥墩的地方离水面上的灯近，亮一些
          const down = { p: at(r, side, archHeight(r)), c: [0.13 + 0.25 * foot, 0.08 + 0.145 * foot, 0.05 + 0.065 * foot] as const }
          return side > 0 ? { a: down.p, b: up.p, ca: down.c, cb: up.c } : { a: up.p, b: down.p, ca: up.c, cb: down.c }
        }),
      )
      // 桥洞的边上砌着一圈拱石，一块深一块浅
      if (!low) {
        for (let i = 1; i < rs.length; i++) {
          const c = i % 2 ? ([0.36, 0.235, 0.14] as const) : ([0.26, 0.165, 0.1] as const)
          const rim = [rs[i - 1], rs[i]].map((r) => ({ p: at(r, side * 1.035, archHeight(r) - 0.03), q: at(r, side * 1.035, archHeight(r) + 0.42) }))
          ribbon(rim.map(({ p, q }) => (side > 0 ? { a: p, b: q, ca: c, cb: c } : { a: q, b: p, ca: c, cb: c })), false)
        }
      }
      // 桥面边上一道灯带
      ribbon(
        rs.map((r) => {
          const c = [0.95, 0.58, 0.26] as const
          const [low_, high] = [at(r, side * 1.07, deckHeight(r) - 0.12), at(r, side * 1.07, deckHeight(r) + 0.04)]
          return side > 0 ? { a: low_, b: high, ca: c, cb: c } : { a: high, b: low_, ca: c, cb: c }
        }),
        false,
      )
    }
    ribbon(rs.map((r) => ({ a: at(r, -1.8, archHeight(r)), b: at(r, 1.8, archHeight(r)), ca: [0.24, 0.14, 0.07], cb: [0.24, 0.14, 0.07] })))
    // 桥墩：上窄下宽，脚下一圈墩台
    for (let r = from; r < SHORE; r += PIER) {
      const y = archHeight(r) + 0.4
      const place = new THREE.Matrix4().makeRotationY(angle).setPosition(at(r, 0, 0))
      const body = graded(new THREE.CylinderGeometry(1, 1.25, y + 3, 4, 5).rotateY(Math.PI / 4).scale(1.55, 1, 1.05).translate(0, (y - 3) / 2, 0), [0.27, 0.155, 0.08], [0.15, 0.095, 0.065], 0, y)
      body.deleteAttribute('uv')
      parts.push(shaded(body.applyMatrix4(place), light, 0.35))
      add(new THREE.BoxGeometry(4.2, 1.1, 2.9).translate(0, 0.35, 0), place, [0.17, 0.11, 0.075])
      add(new THREE.BoxGeometry(4.44, 0.1, 3.14).translate(0, 0.78, 0), place, [0.8, 0.46, 0.2], true)
    }
    // 栏杆：立柱、两道横栏；隔一根立柱是一盏灯
    for (let r = from, i = 0; r < SHORE; r += 1.75, i++) {
      for (const side of [-1.72, 1.72]) {
        const lamp = i % 2 === 0
        if (lamp || !low) add(new THREE.BoxGeometry(lamp ? 0.12 : 0.07, lamp ? 1.35 : 0.95, lamp ? 0.12 : 0.07), lay(r, side, lamp ? 0.9 : 0.7), lamp ? [0.3, 0.2, 0.12] : [0.34, 0.24, 0.16])
        if (lamp) {
          steady.push({ p: at(r, side, deckHeight(r) + 1.65), color: 0xffe2b0, size: 1.3 })
          for (const y of low ? [1.1] : [0.68, 1.1]) if (r + 1.75 < SHORE) add(new THREE.BoxGeometry(0.06, 0.06, 3.56), lay(r + 1.75, side, y), [0.4, 0.28, 0.18])
        }
      }
    }
  }
  return new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true }))
}

export function buildLake(shared: Shared) {
  const { low, dot, steady, uniforms } = shared
  const group = new THREE.Group()
  const boats = buildBoats(shared)
  group.add(boats.group)

  group.add(buildFootbridges(low, steady))

  const fountains = buildFountains(low, dot, uniforms, steady)
  group.add(fountains.points)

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
      boats.update(dt)
    },
  }
}
