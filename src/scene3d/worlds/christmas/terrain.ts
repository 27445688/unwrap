import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { seeded } from '../../../scene/util'
import { TAU, TONE } from '../../common'
import { planeNoise, rippleTexture } from '../../noise'
import { PINE_KINDS, bootTexture } from '../../textures'
import type { Lighting } from './tree'
import { VILLAGE } from './village'

// 雪原：平地、树林、远处的雪山，和雪地上的脚印

const smooth = THREE.MathUtils.smoothstep

/** 地形：中间一片平地，四周微微起伏，远处缓缓抬高，把地平线藏到林子和山后面 */
export function hill(x: number, z: number): number {
  const r = Math.hypot(x, z)
  const waves =
    0.5 * Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09 - 0.4) +
    0.22 * Math.sin(x * 0.27 + z * 0.21) +
    0.1 * Math.sin(x * 0.6 - z * 0.45)
  const far = Math.max(0, r - 30)
  return waves * smooth(r, 5, 16) + (far * far * 0.0012) / (1 + (far / 70) ** 2)
}

/** 一圈圈往外铺的地面网格：里面密、外面疏。rings 是每一圈的半径，height 给出每一点的高度 */
function discGeometry(rings: number[], columns: number, height: (x: number, z: number) => number): THREE.BufferGeometry {
  const position: number[] = []
  const index: number[] = []
  for (const r of rings) {
    for (let k = 0; k < columns; k++) {
      const a = (k / columns) * TAU
      const x = Math.sin(a) * r
      const z = Math.cos(a) * r
      position.push(x, height(x, z), z)
    }
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < columns; k++) {
      // 首尾两列共用顶点，接缝处的明暗才连得上
      const [a, b] = [i * columns + k, i * columns + ((k + 1) % columns)]
      const [c, d] = [a + columns, b + columns]
      index.push(a, c, b, b, c, d)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** 雪地。风吹出来的细浪用凹凸贴图，被树上的灯一照就看得见 */
export function snowGround(): THREE.Mesh {
  const rings = Array.from({ length: 72 }, (_, i) => 0.02 + 168 * Math.pow(i / 71, 1.9))
  const geometry = discGeometry(rings, 144, hill)
  const { position } = geometry.attributes
  const uv = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i++) uv.set([position.getX(i) / 13, position.getZ(i) / 13], i * 2)
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: 0xdde8f4, roughness: 0.9, envMapIntensity: 0.3, bumpMap: rippleTexture(256), bumpScale: 2.6 }),
  )
}

/**
 * 环绕四周的雪山：真的起伏的山体，陡的地方露出岩石，山谷里沉着雾。月光从一侧照过来，明暗跟着山势走
 */
export function snowRange(lighting: Lighting, low: boolean): THREE.Mesh {
  const noise = planeNoise(83)
  /** 尖削的山脊：把起伏对折，折痕就是山脊；高的地方细节多，山谷平缓 */
  const ridged = (x: number, z: number) => {
    let sum = 0
    let size = 0.5
    let scale = 1 / 74
    let carry = 1
    for (let octave = 0; octave < 5; octave++) {
      const n = 1 - Math.abs(noise(x * scale + octave * 17, z * scale - octave * 31) * 2 - 1)
      sum += n * n * size * carry
      carry = Math.min(1, n * 1.6)
      size *= 0.5
      scale *= 2.03
    }
    return sum
  }
  const height = (x: number, z: number) => {
    const r = Math.hypot(x, z)
    // 从雪原的边上慢慢抬起来，到半径两百多的地方最高
    const rise = smooth(r, 128, 236)
    // 最里面一圈埋在雪原下面，不会露出断口
    return -5 + 23 * smooth(r, 118, 200) + 74 * rise * ridged(x, z) * (0.62 + 0.38 * noise(x / 150 + 9, z / 150 + 4))
  }
  const rows = low ? 18 : 30
  const rings = Array.from({ length: rows }, (_, i) => 122 + 178 * (i / (rows - 1)))
  const geometry = discGeometry(rings, low ? 380 : 760, height)
  return new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { uMoonDir: lighting.uMoonDir, uMoonColor: lighting.uMoonColor, uSkyColor: lighting.uSkyColor, uFogColor: lighting.uFogColor },
      vertexShader: `
        varying vec3 vWorld;
        varying vec3 vNormal;
        void main() {
          vWorld = position;
          vNormal = normal;
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uMoonDir;
        uniform vec3 uMoonColor;
        uniform vec3 uSkyColor;
        uniform vec3 uFogColor;
        varying vec3 vWorld;
        varying vec3 vNormal;
        float hash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }
        float grain(vec2 p) {
          vec2 i = floor(p);
          vec2 f = p - i;
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        /** 山石的起伏。顺着山势拉长，像一道道冲沟 */
        float crag(vec2 p, float y) {
          // 每一层都转个角度，不然格点会显出来，像蜥蜴皮
          vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * p;
          vec2 r = mat2(0.28, 0.96, -0.96, 0.28) * p;
          return grain(p * 0.13 + y * 0.03) * 0.55 + grain(q * 0.37 - y * 0.12) * 0.3${low ? '' : ' + grain(r * 0.93 + y * 0.24) * 0.15'};
        }
        void main() {
          // 网格的格子有好几米宽，更细的棱角用起伏的坡度补到法线上
          float rough = crag(vWorld.xz, vWorld.y);
          vec2 tilt = vec2(crag(vWorld.xz + vec2(0.9, 0.0), vWorld.y), crag(vWorld.xz + vec2(0.0, 0.9), vWorld.y)) - rough;
          vec3 n = normalize(normalize(vNormal) - vec3(tilt.x, 0.0, tilt.y) * 1.35);
          // 陡的地方挂不住雪，露出岩石
          float rock = smoothstep(0.27, 0.5, 1.0 - n.y + (rough - 0.5) * 0.42);
          vec3 albedo = mix(vec3(0.76, 0.85, 1.0), vec3(0.1, 0.12, 0.17), rock * 0.88);
          float moon = max(dot(n, uMoonDir), 0.0);
          vec3 col = albedo * (uSkyColor * (0.45 + 0.5 * n.y) + uMoonColor * moon * 0.88);
          // 山脚沉在夜雾里，山头从雾里露出来
          float mist = 0.2 + 0.77 * exp(-max(vWorld.y - 11.0, 0.0) * 0.046);
          col = mix(col, uFogColor, mist);
          gl_FragColor = vec4(col, 1.0);
          ${TONE}
        }
      `,
    }),
  )
}

/** 远处的树林：每棵是一张始终转向镜头的贴图，从四种样子里挑一种，有的左右翻过来 */
export function forest(map: THREE.Texture, lighting: Lighting, count: number): THREE.Mesh {
  const rng = seeded(31)
  const tree = new Float32Array(count * 4)
  const look = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const a = rng() * TAU
    let r = 24 + Math.pow(rng(), 1.7) * 82
    let x = Math.cos(a) * r
    let z = Math.sin(a) * r
    // 村子那一片不长树：落在空地里的挪到空地后面去
    let off = (Math.atan2(x, z) - VILLAGE.at) % TAU
    if (off > Math.PI) off -= TAU
    else if (off < -Math.PI) off += TAU
    if (Math.abs(off) < VILLAGE.half && r < VILLAGE.far) {
      const out = (VILLAGE.far + 1 + rng() * 22) / r
      r *= out
      x *= out
      z *= out
    }
    tree.set([x, hill(x, z) - 0.25, z, 3.4 + rng() * 4.4 + r * 0.02], i * 4)
    look.set([rng(), Math.floor(rng() * PINE_KINDS), rng() < 0.5 ? -1 : 1], i * 3)
  }
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2))
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  geometry.setAttribute('aTree', new THREE.InstancedBufferAttribute(tree, 4))
  geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 3))
  geometry.instanceCount = count
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...lighting, uMap: { value: map } },
      vertexShader: `
        attribute vec4 aTree;
        attribute vec3 aLook;
        uniform vec3 uMoonDir;
        varying vec2 vUv;
        varying float vShade;
        varying float vDist;
        void main() {
          vUv = vec2(((uv.x - 0.5) * aLook.z + 0.5 + aLook.y) / ${PINE_KINDS.toFixed(1)}, uv.y);
          vec3 toCamera = cameraPosition - aTree.xyz;
          vec3 right = normalize(vec3(toCamera.z, 0.0, -toCamera.x));
          vec3 world = aTree.xyz + right * (uv.x - 0.5) * aTree.w * 0.52 + vec3(0.0, uv.y * aTree.w, 0.0);
          // 朝着月光的一侧亮，背光的一侧暗；树梢亮，树脚暗。一张平的画才有体积
          float side = dot(right, normalize(vec3(uMoonDir.x, 0.0, uMoonDir.z))) * (uv.x - 0.5) * 2.0;
          vShade = mix(0.72, 1.2, aLook.x) * (0.86 + 0.42 * side) * mix(0.62, 1.12, uv.y);
          vec4 mv = viewMatrix * vec4(world, 1.0);
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uMoonColor;
        uniform vec3 uSkyColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec2 vUv;
        varying float vShade;
        varying float vDist;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          if (tex.a < 0.42) discard;
          vec3 col = tex.rgb * (uSkyColor * 1.25 + uMoonColor * 0.56) * vShade;
          col = mix(col, uFogColor, 1.0 - exp(-uFogDensity * uFogDensity * vDist * vDist));
          gl_FragColor = vec4(col, 1.0);
          ${TONE}
        }
      `,
      side: THREE.DoubleSide,
    }),
  )
  mesh.frustumCulled = false
  return mesh
}

/** 雪地上的闪光：每粒雪晶朝向不同，镜头一动，亮起来的就换一批 */
export function snowGlints(count: number, lighting: Lighting, pixelRatio: { value: number }): THREE.Points {
  const rng = seeded(52)
  const position = new Float32Array(count * 3)
  const seed = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const a = rng() * TAU
    const r = 1.5 + Math.sqrt(rng()) * 15
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    position.set([x, hill(x, z) + 0.03, z], i * 3)
    seed[i] = rng()
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { uTime: lighting.uTime, uPixelRatio: pixelRatio },
      vertexShader: `
        attribute float aSeed;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vGlint;
        void main() {
          vec3 view = normalize(cameraPosition - position);
          vec3 facet = vec3(sin(aSeed * 91.7), 0.3, cos(aSeed * 47.3));
          vGlint = pow(max(sin(dot(view, facet) * 60.0 + aSeed * 30.0 + uTime * 0.5), 0.0), 26.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
          gl_PointSize = (1.2 + 2.4 * vGlint) * uPixelRatio;
        }
      `,
      fragmentShader: `
        varying float vGlint;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vec3(0.8, 0.9, 1.0) * vGlint * 1.5 * (1.0 - smoothstep(0.0, 1.0, d)), 1.0);
          ${TONE}
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  points.frustumCulled = false
  return points
}

/**
 * 雪地上的脚印：从小屋门口走到邮筒，绕过雪人来到树下，还有从篝火、从北极点路标那边走过来的。
 * 旁边一串小小的，是兔子蹦过去的
 */
export function footprints(): THREE.Mesh {
  const routes: [x: number, z: number][][] = [
    [[-10.4, -9.4], [-8.9, -5.2], [-7.4, -1.2], [-6.4, 1.3], [-5.7, 3], [-4.6, 4.5], [-2.4, 5], [0.2, 4.6], [2.2, 4.3]],
    [[-10.2, 11.2], [-8.6, 8.2], [-7.2, 5.4], [-6.2, 3.6]],
    [[15.2, 1.6], [11.4, 2.8], [7.8, 3.1], [5, 2.6], [3.9, 2.4]],
  ]
  const parts: THREE.BufferGeometry[] = []
  const rng = seeded(47)
  const stamp = (x: number, z: number, heading: number, w: number, h: number) =>
    parts.push(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2).rotateY(heading).translate(x, hill(x, z) + 0.012, z))
  for (const route of routes) {
    const path = new THREE.CatmullRomCurve3(route.map(([x, z]) => new THREE.Vector3(x, 0, z)))
    const steps = Math.round(path.getLength() / 0.42)
    for (let i = 0; i <= steps; i++) {
      const u = i / steps
      const p = path.getPointAt(u)
      const ahead = path.getTangentAt(u)
      const foot = i % 2 ? 0.13 : -0.13
      // 贴图上脚尖朝上，平放以后朝着 -z
      const heading = Math.atan2(-ahead.x, -ahead.z) + (rng() - 0.5) * 0.16 + (i % 2 ? -0.1 : 0.1)
      stamp(p.x - ahead.z * foot + (rng() - 0.5) * 0.05, p.z + ahead.x * foot + (rng() - 0.5) * 0.05, heading, 0.17, 0.34)
    }
  }
  const hops = new THREE.CatmullRomCurve3([[9.6, 9.4], [7.2, 7.2], [5.6, 7], [3.6, 8], [1, 7.2], [-1.6, 8.2]].map(([x, z]) => new THREE.Vector3(x, 0, z)))
  for (let i = 0; i <= 26; i++) {
    const p = hops.getPointAt(i / 26)
    const ahead = hops.getTangentAt(i / 26)
    const heading = Math.atan2(-ahead.x, -ahead.z)
    // 两只前脚一前一后，两只后脚并排
    for (const [along, out, w, h] of [[0.12, 0.05, 0.06, 0.12], [0.14, -0.05, 0.06, 0.12], [-0.06, 0.02, 0.05, 0.07], [-0.15, -0.01, 0.05, 0.07]]) {
      stamp(p.x + ahead.x * along - ahead.z * out, p.z + ahead.z * along + ahead.x * out, heading, w, h)
    }
  }
  const mesh = new THREE.Mesh(
    mergeGeometries(parts),
    new THREE.MeshBasicMaterial({ map: bootTexture(), color: 0x1c2a44, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  )
  mesh.renderOrder = 1
  return mesh
}
