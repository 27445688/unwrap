import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { emitSceneEvent } from '../../../scene/events'
import { seeded } from '../../../scene/util'
import { Cues, SnowField, Sparks, TAU, TONE, disposeScene, glowPoints, glowSprite, gradientDome, polar, shapeDots, starField, type GlowSpot } from '../../common'
import { playSound } from '../../../lib/sound'
import { Fireworks3D } from '../../fireworks'
import { burstSound, soundAt } from '../../sfx'
import { frameHero, type FrameContext, type Framing, type ViewInfo, type World, type WorldEnv } from '../../stage'
import {
  clumpTexture,
  flareTexture,
  frondTexture,
  moonTexture,
  mountainTexture,
  pineTexture,
  softDot,
  streakTexture,
} from '../../textures'
import { makeCampfire, makeDeer, makeGazebo, makeMailbox, makeNorthPole, makeTrain } from './extras'
import { giftWraps, makeCabin, makeGift, makeLamp, makeSnowman } from './props'
import { makeSantaTeam } from './santa'
import { Baubles, LIGHT_MODES, LightString, SnowClumps, Sprigs, beadGarland, growFir, treeStar, type Lighting } from './tree'
import { VILLAGE, makeVillage } from './village'

const TREE_HEIGHT = 4.4
/** 玩具火车的轨道离树多远：在礼物外面、雪人里面 */
const TRACK = 3.55
/** 镜头绕树一圈的半径。会挡住视线的东西（小屋、别的树、树林）都摆在这个圈的外面 */
const ORBIT = 12.5
const TREE_RADIUS = 1.55
const TREE_Y = 0.05
const FOG_COLOR = 0x0a1826
const FOG_DENSITY = 0.015

const lerp = THREE.MathUtils.lerp
const smooth = THREE.MathUtils.smoothstep

/** 地形：中间一片平地，四周微微起伏，远处缓缓抬高，把地平线藏到林子和山后面 */
function hill(x: number, z: number): number {
  const r = Math.hypot(x, z)
  const waves =
    0.5 * Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09 - 0.4) +
    0.22 * Math.sin(x * 0.27 + z * 0.21) +
    0.1 * Math.sin(x * 0.6 - z * 0.45)
  return waves * smooth(r, 5, 16) + Math.max(0, r - 30) ** 2 * 0.0012
}

/** 挂饰反射的环境：深蓝的夜，四周散着暖色的灯，一侧有冷色的月光 */
function buildEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const env = new THREE.Scene()
  env.background = new THREE.Color(0x0b1828)
  const ball = new THREE.SphereGeometry(1, 12, 8)
  const rng = seeded(77)
  const warm = [0xffb45a, 0xffd9a0, 0xff6a4a, 0xffc27a]
  const add = (color: THREE.Color, x: number, y: number, z: number, sx: number, sy = sx) => {
    const mesh = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color }))
    mesh.position.set(x, y, z)
    mesh.scale.set(sx, sy, sx)
    env.add(mesh)
  }
  for (let i = 0; i < 26; i++) {
    const a = rng() * TAU
    const e = (rng() - 0.35) * 1.2
    const color = new THREE.Color(warm[i % 4]).multiplyScalar(3 + rng() * 4)
    add(color, Math.cos(a) * Math.cos(e) * 9, Math.sin(e) * 9, Math.sin(a) * Math.cos(e) * 9, 0.25 + rng() * 0.5)
  }
  add(new THREE.Color(0.55, 0.7, 1).multiplyScalar(7), 5, 7, 4, 2)
  add(new THREE.Color(0.22, 0.28, 0.38), 0, -14, 0, 30, 6)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const target = pmrem.fromScene(env, 0.03)
  pmrem.dispose()
  disposeScene(env)
  return target
}

/** 一幅极光：沿一段圆弧立起来的光幕，会缓缓飘动 */
function auroraCurtain(
  streaks: THREE.Texture,
  time: { value: number },
  radius: number,
  base: number,
  height: number,
  from: number,
  to: number,
  seed: number,
  intensity: number,
): THREE.Mesh {
  const columns = 120
  const position = new Float32Array((columns + 1) * 2 * 3)
  const uv = new Float32Array((columns + 1) * 2 * 2)
  const angle = new Float32Array((columns + 1) * 2)
  const index: number[] = []
  for (let i = 0; i <= columns; i++) {
    const a = lerp(from, to, i / columns)
    // 底边高低起伏，不是一条水平线
    const lift = Math.sin(a * 3 + seed) * height * 0.2 + Math.sin(a * 7.3 + seed * 2) * height * 0.08
    for (let row = 0; row < 2; row++) {
      const v = i * 2 + row
      position.set([Math.cos(a) * radius, base + lift + row * height, Math.sin(a) * radius], v * 3)
      uv.set([i / columns, row], v * 2)
      angle[v] = a
    }
    if (i < columns) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geometry.setAttribute('aAngle', new THREE.BufferAttribute(angle, 1))
  geometry.setIndex(index)
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: time,
        uStreaks: { value: streaks },
        uSeed: { value: seed },
        uIntensity: { value: intensity },
        uRadius: { value: radius },
      },
      vertexShader: `
        attribute float aAngle;
        uniform float uTime;
        uniform float uSeed;
        uniform float uRadius;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          // 光幕前后折叠着飘，上沿摆得更开
          float fold = sin(aAngle * 9.0 + uTime * 0.11 + uSeed) * 14.0 + sin(aAngle * 23.0 - uTime * 0.17 + uSeed) * 5.0;
          fold += uv.y * 10.0 * sin(aAngle * 5.0 + uTime * 0.2);
          vec3 p = position;
          p.xz *= 1.0 + fold / uRadius;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uSeed;
        uniform float uIntensity;
        uniform sampler2D uStreaks;
        varying vec2 vUv;
        void main() {
          float a = texture2D(uStreaks, vec2(vUv.x * 2.0 + uTime * 0.004 + uSeed, 0.5)).r;
          float b = texture2D(uStreaks, vec2(vUv.x * 5.3 - uTime * 0.007, 0.5)).r;
          float rays = 0.3 + 0.7 * pow(max(a * 0.62 + b * 0.38, 0.0), 1.4);
          // 沿着光幕有的段亮、有的段几乎看不见
          float patches = smoothstep(0.3, 0.72, texture2D(uStreaks, vec2(vUv.x * 0.31 + uSeed * 0.37 + uTime * 0.0015, 0.5)).r);
          rays *= 0.15 + 0.85 * patches;
          // 底边最亮，向上渐渐消散；颜色由绿到青再到紫
          // 边缘像素的 vUv 可能被抗锯齿外推到 0..1 之外：负数开方是 NaN，
          // 而一个 NaN 像素经过泛光的模糊会把整幅画面抹黑，所以先夹住
          float profile = smoothstep(0.0, 0.14, vUv.y) * pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.9);
          vec3 col = mix(vec3(0.12, 1.0, 0.5), vec3(0.15, 0.6, 1.0), smoothstep(0.1, 0.65, vUv.y));
          col = mix(col, vec3(0.6, 0.3, 1.0), smoothstep(0.55, 1.0, vUv.y));
          float ends = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
          float breathe = 0.75 + 0.25 * sin(uTime * 0.3 + vUv.x * 9.0 + uSeed);
          gl_FragColor = vec4(col * rays * profile * ends * breathe * uIntensity, 1.0);
          ${TONE}
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = -6
  return mesh
}

/** 远处的树林：每棵是一张始终转向镜头的贴图 */
function forest(map: THREE.Texture, lighting: Lighting, count: number): THREE.Mesh {
  const rng = seeded(31)
  const tree = new Float32Array(count * 4)
  const tint = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const a = rng() * TAU
    let r = 24 + rng() * rng() * 58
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
    tree.set([x, hill(x, z) - 0.2, z, 3.5 + rng() * 3.5 + r * 0.02], i * 4)
    tint[i] = rng()
  }
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2))
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  geometry.setAttribute('aTree', new THREE.InstancedBufferAttribute(tree, 4))
  geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 1))
  geometry.instanceCount = count
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...lighting, uMap: { value: map } },
      vertexShader: `
        attribute vec4 aTree;
        attribute float aTint;
        varying vec2 vUv;
        varying float vTint;
        varying float vDist;
        void main() {
          vUv = uv;
          vTint = aTint;
          vec3 toCamera = cameraPosition - aTree.xyz;
          vec3 right = normalize(vec3(toCamera.z, 0.0, -toCamera.x));
          vec3 world = aTree.xyz + right * (uv.x - 0.5) * aTree.w * 0.5 + vec3(0.0, uv.y * aTree.w, 0.0);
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
        varying float vTint;
        varying float vDist;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          if (tex.a < 0.4) discard;
          vec3 col = tex.rgb * (uSkyColor * 1.2 + uMoonColor * 0.45) * mix(0.7, 1.2, vTint);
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
function snowGlints(count: number, lighting: Lighting, pixelRatio: { value: number }): THREE.Points {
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

interface Gift {
  group: THREE.Group
  home: number
  velocity: number
  /** 是用户的胶囊，不是摆设 */
  capsule: boolean
  tag: THREE.Sprite | null
}

export default function createChristmas(env: WorldEnv): World {
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY)
  const environment = buildEnvironment(env.renderer)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.4

  const lighting: Lighting = {
    uTime: { value: 0 },
    uMoonDir: { value: new THREE.Vector3(6, 9, 5).normalize() },
    uMoonColor: { value: new THREE.Color(0.22, 0.29, 0.42) },
    uSkyColor: { value: new THREE.Color(0.05, 0.075, 0.12) },
    uGroundColor: { value: new THREE.Color(0.035, 0.045, 0.065) },
    uWarm: { value: new THREE.Color() },
    uFogColor: { value: new THREE.Color(FOG_COLOR) },
    uFogDensity: { value: FOG_DENSITY },
  }
  const pixelRatio = { value: 1 }
  const dot = softDot()

  // ---------- 光 ----------
  const skyLight = new THREE.HemisphereLight(0x35507a, 0x1a2330, 0.32)
  scene.add(skyLight)
  const moonLight = new THREE.DirectionalLight(0x9db8e8, 0.5)
  moonLight.position.copy(lighting.uMoonDir.value).multiplyScalar(40)
  scene.add(moonLight)
  // 树上的灯照亮树下的礼物和雪地
  const treeLight = new THREE.PointLight(0xffb45a, 5, 8, 2)
  treeLight.position.set(0.5, 1.1, 1.3)
  scene.add(treeLight)
  // 树的半腰再补一盏，照亮挂饰
  const fillLight = new THREE.PointLight(0xffc98a, 9, 9, 2)
  fillLight.position.set(1.2, 2.8, 3.2)
  scene.add(fillLight)

  // ---------- 天 ----------
  scene.add(
    gradientDome([
      [0, '#01030a'],
      [0.28, '#040b18'],
      [0.42, '#081a2a'],
      [0.5, '#0f2e38'],
      [0.51, '#0a1826'],
      [1, '#0a1826'],
    ]),
  )
  const stars = starField(env.low ? 1400 : 2600, 7, ['#ffffff', '#cfe0ff', '#fff0d0'])
  scene.add(stars)

  const moonAt = new THREE.Vector3(0.133, 0.292, -0.947).normalize().multiplyScalar(390)
  const moon = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: moonTexture(), color: new THREE.Color(0.95, 0.93, 0.86), fog: false, depthWrite: false }),
  )
  moon.position.copy(moonAt)
  moon.scale.setScalar(22)
  moon.renderOrder = -7
  const halo = glowSprite(dot, 0x9db8e8, 0.1, 120)
  halo.position.copy(moonAt)
  halo.renderOrder = -7
  scene.add(moon, halo)

  const streaks = streakTexture()
  const north = -Math.PI / 2
  const auroras = [
    auroraCurtain(streaks, lighting.uTime, 260, 62, 70, north - 1.25, north + 1, 0.3, 0.3),
    auroraCurtain(streaks, lighting.uTime, 310, 100, 90, north - 0.6, north + 1.7, 2.1, 0.2),
    auroraCurtain(streaks, lighting.uTime, 230, 48, 56, north - 2.3, north - 0.25, 4.4, 0.26),
    // 南边的天上也有一幅，转到哪边都不空
    auroraCurtain(streaks, lighting.uTime, 280, 74, 76, -north - 1, -north + 0.9, 6.2, 0.22),
  ].map((mesh) => {
    const intensity = (mesh.material as THREE.ShaderMaterial).uniforms.uIntensity
    return { mesh, intensity, base: intensity.value as number }
  })
  scene.add(...auroras.map((aurora) => aurora.mesh))

  const mountainMap = mountainTexture()
  mountainMap.repeat.x = 2
  const mountains = new THREE.Mesh(
    new THREE.CylinderGeometry(300, 300, 70, 96, 1, true),
    new THREE.MeshBasicMaterial({
      map: mountainMap,
      color: new THREE.Color(0.42, 0.48, 0.58),
      transparent: true,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    }),
  )
  mountains.position.y = 29
  mountains.renderOrder = -2
  scene.add(mountains)

  // ---------- 地 ----------
  const groundGeometry = new THREE.PlaneGeometry(280, 280, 140, 140)
  groundGeometry.rotateX(-Math.PI / 2)
  const vertices = groundGeometry.attributes.position
  for (let i = 0; i < vertices.count; i++) vertices.setY(i, hill(vertices.getX(i), vertices.getZ(i)))
  groundGeometry.computeVertexNormals()
  const ground = new THREE.Mesh(
    groundGeometry,
    new THREE.MeshStandardMaterial({ color: 0xdde8f4, roughness: 0.9, envMapIntensity: 0.3 }),
  )
  scene.add(ground)
  scene.add(snowGlints(env.low ? 800 : 1600, lighting, pixelRatio))

  const shadowMaterial = new THREE.MeshBasicMaterial({ map: dot, color: 0x040a14, transparent: true, depthWrite: false })
  const shadow = (x: number, z: number, sx: number, sz: number, opacity: number) => {
    const material = shadowMaterial.clone()
    material.opacity = opacity
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x, hill(x, z) + 0.02, z)
    mesh.scale.set(sx, sz, 1)
    mesh.renderOrder = 1
    scene.add(mesh)
  }

  scene.add(forest(pineTexture(), lighting, env.low ? 240 : 420))

  // ---------- 树 ----------
  const sprigs = new Sprigs()
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.95 })
  const trunk = (x: number, y: number, z: number, height: number) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(height * 0.006, height * 0.026, height, 8), trunkMaterial)
    mesh.position.set(x, y + height / 2, z)
    scene.add(mesh)
  }

  const clumpAt: THREE.Vector3[] = []
  const clumpSize: number[] = []
  const rng = seeded(90)

  // 四周几棵没装饰的、落满雪的树。都种在镜头绕行的圈子外面，免得转过去时挡住镜头
  const others: [number, number, number][] = [
    [6, -17, 5.4],
    [15.5, -8.5, 5],
    [-20, -15, 6.5],
    [1, -19, 5.8],
    [20.5, -6, 5.6],
    [-17.5, 7.5, 5.2],
    [18, 7, 5],
    [13.5, 11, 5.2],
    [-12.5, 17.5, 5.5],
    [-2, -22, 6.2],
    [-22, -3, 6],
    [-6.5, 17, 5.4],
  ]
  others.forEach(([x, z, height], i) => {
    const y = hill(x, z) - 0.1
    const tips = growFir(sprigs, { x, y, z, height, radius: height * 0.36, seed: 200 + i, density: env.low ? 0.4 : 0.55, snow: 0.9, lit: false })
    trunk(x, y, z, height)
    shadow(x, z, height * 0.9, height * 0.9, 0.4)
    for (const tip of tips) {
      if (rng() > 0.3) continue
      clumpAt.push(tip.p.clone().addScaledVector(tip.out, -0.15).setY(tip.p.y + 0.08))
      clumpSize.push((0.34 + rng() * 0.3) * (1 - tip.t * 0.5))
    }
  })

  const tips = growFir(sprigs, {
    x: 0,
    y: TREE_Y,
    z: 0,
    height: TREE_HEIGHT,
    radius: TREE_RADIUS,
    seed: 4,
    density: env.low ? 0.8 : 1,
    snow: 0.5,
    lit: true,
  })
  trunk(0, TREE_Y, 0, TREE_HEIGHT)
  shadow(0, 0, 4.6, 4.6, 0.55)
  for (const tip of tips) {
    if (rng() > 0.55 || tip.t > 0.95) continue
    clumpAt.push(tip.p.clone().addScaledVector(tip.out, -0.1).setY(tip.p.y + 0.05))
    clumpSize.push((0.17 + rng() * 0.14) * (1 - tip.t * 0.5))
  }
  scene.add(sprigs.build(frondTexture(), lighting))
  const clumps = new SnowClumps(clumpAt, clumpSize, clumpTexture(), lighting)
  scene.add(clumps.mesh)

  const baubles = new Baubles(tips, env.low ? 46 : 68, 12)
  scene.add(baubles.balls, baubles.caps)
  const lights = new LightString(TREE_HEIGHT, TREE_RADIUS, TREE_Y, dot, 23)
  scene.add(lights.group)
  scene.add(beadGarland(TREE_HEIGHT, TREE_RADIUS, TREE_Y, env.low ? 0.09 : 0.05))

  const starY = TREE_Y + TREE_HEIGHT + 0.14
  const star = treeStar(0.2)
  star.position.y = starY
  const starGlow = glowSprite(dot, 0xffc65a, 0.5, 1.3)
  starGlow.position.y = starY
  const starFlare = glowSprite(flareTexture(), 0xffe3a0, 0.55, 1.9)
  starFlare.position.y = starY
  scene.add(star, starGlow, starFlare)

  // 点树身时用的看不见的锥体，比树瘦一圈，这样挂饰总是先被点到
  const hull = new THREE.Mesh(new THREE.ConeGeometry(TREE_RADIUS * 0.85, TREE_HEIGHT, 14), new THREE.MeshBasicMaterial())
  hull.position.y = TREE_Y + TREE_HEIGHT / 2
  hull.visible = false
  scene.add(hull)

  // ---------- 礼物 ----------
  const wraps = giftWraps()
  const gifts: Gift[] = []
  const placeGift = (x: number, z: number, w: number, h: number, d: number, turn: number, lift: number, capsule: boolean) => {
    const wrap = wraps(gifts.length)
    const group = makeGift(w, h, d, wrap.paper, wrap.ribbon)
    const home = hill(x, z) + lift
    group.position.set(x, home, z)
    group.rotation.y = turn
    let tag: THREE.Sprite | null = null
    if (capsule) {
      // 属于用户的礼物头上有一点柔光，提示可以点
      tag = glowSprite(dot, 0xffd98a, 0.9, 0.55)
      tag.position.y = h + 0.3
      group.add(tag)
    }
    if (!lift) shadow(x, z, Math.max(w, d) * 2.2, Math.max(w, d) * 2.2, 0.4)
    scene.add(group)
    const gift = { group, home, velocity: 0, capsule, tag }
    gifts.push(gift)
    return gift
  }
  const decor: [number, number, number, number, number, number, number][] = [
    [0.95, 1.15, 0.5, 0.42, 0.5, 0.3, 0],
    [-0.35, 1.55, 0.62, 0.34, 0.46, -0.4, 0],
    [-1.25, 0.9, 0.42, 0.52, 0.42, 0.7, 0],
    [1.7, 0.35, 0.36, 0.3, 0.36, 1.1, 0],
    [0.4, 1.95, 0.34, 0.24, 0.3, 0.2, 0],
    [-1.75, -0.2, 0.5, 0.36, 0.4, -0.9, 0],
    [-0.38, 1.56, 0.3, 0.22, 0.26, 0.5, 0.345],
    // 转到树的背面也有
    [0.7, -1.5, 0.46, 0.36, 0.42, 2.6, 0],
    [-0.9, -1.3, 0.38, 0.5, 0.38, -2.2, 0],
    [1.7, -0.6, 0.34, 0.26, 0.34, 1.9, 0],
    [-1.75, -1, 0.44, 0.3, 0.36, 0.4, 0],
    // 北极点路标脚下堆着的几个
    [15.8, 1.7, 0.56, 0.44, 0.5, 0.6, 0],
    [17.3, 1.9, 0.42, 0.52, 0.42, -0.4, 0],
    [16.1, -0.4, 0.38, 0.3, 0.38, 1.2, 0],
  ]
  for (const [x, z, w, h, d, turn, lift] of decor) placeGift(x, z, w, h, d, turn, lift, false)
  const capsuleSpots: [number, number, number][] = [
    [1.5, 1.8, 0.42],
    [-1.1, 2.1, 0.38],
    [2.2, 1.05, 0.34],
    [0.25, 2.6, 0.4],
    [-1.95, 1.35, 0.36],
    [1.05, 2.55, 0.32],
    [-0.6, 2.8, 0.36],
    [2.55, 0.15, 0.4],
  ]
  let capsuleCount = 0

  // ---------- 小屋、雪人、路灯 ----------
  const cabin = makeCabin(dot)
  cabin.group.position.set(-12.6, hill(-12.6, -13) - 0.05, -13)
  cabin.group.rotation.y = 0.5
  scene.add(cabin.group)
  shadow(-12.6, -13, 9, 7, 0.5)

  const snowman = makeSnowman()
  snowman.group.position.set(-3.4, hill(-3.4, 3.2), 3.2)
  snowman.group.rotation.y = 0.4
  scene.add(snowman.group)
  shadow(-3.4, 3.2, 1.9, 1.9, 0.45)

  // 路灯都立在镜头绕行的圈外：圈里的高东西会在某个角度正好挡在镜头和树之间
  const lampSpots: [x: number, z: number, light: boolean][] = [
    [-13, -8.3, true],
    [15.3, 3.4, false],
    [-2.2, 15.6, false],
    [9.5, 12.5, false],
  ]
  for (const [x, z, light] of lampSpots) {
    const lamp = makeLamp(dot, light)
    lamp.position.set(x, hill(x, z), z)
    scene.add(lamp)
    shadow(x, z, 0.9, 0.9, 0.4)
  }

  // ---------- 树四周的小东西 ----------
  const steady: GlowSpot[] = []
  const twinkle: GlowSpot[] = []
  const glowUniforms = { uTime: lighting.uTime, uScale: { value: 1 } }
  /** 把一样东西摆到雪地上，朝向 turn */
  const settle = (object: THREE.Object3D, x: number, z: number, turn: number, sink = 0.04) => {
    object.position.set(x, hill(x, z) - sink, z)
    object.rotation.y = turn
    scene.add(object)
  }

  const train = makeTrain(TRACK, dot)
  scene.add(train.group)

  // 邮筒和雪人这样的高个子离树近一些：离镜头绕行的圈太近的话，镜头经过时会挡掉半个画面
  const mailbox = makeMailbox(dot)
  settle(mailbox, -5.6, 2, 0.5, 0)
  shadow(-5.6, 2, 1.2, 1.2, 0.4)
  const mailboxHint = mailbox.getObjectByName('hint') as THREE.Sprite

  // 雪地里的一圈纸灯笼
  const bagCount = 14
  const bags = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.2, 0.14), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.36, 0.08) }), bagCount)
  const pools: THREE.BufferGeometry[] = []
  for (let k = 0; k < bagCount; k++) {
    const p = polar(((k + 0.5) / bagCount) * TAU, 5.9)
    p.y = hill(p.x, p.z)
    bags.setMatrixAt(k, new THREE.Matrix4().makeRotationY(k * 1.7).setPosition(p.x, p.y + 0.1, p.z))
    pools.push(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2).translate(p.x, p.y + 0.03, p.z))
    steady.push({ p: p.clone().setY(p.y + 0.12), color: 0xc8701e, size: 0.5 })
  }
  const bagLight = new THREE.Mesh(
    mergeGeometries(pools),
    new THREE.MeshBasicMaterial({ map: dot, color: new THREE.Color(0.2, 0.09, 0.03), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
  )
  bagLight.renderOrder = 1
  scene.add(bags, bagLight)

  const gazebo = makeGazebo(dot, !env.low)
  settle(gazebo.group, 11.6, -13.8, Math.atan2(-11.6, 13.8), 0.06)
  gazebo.group.updateMatrixWorld()
  for (const bulb of gazebo.bulbs) twinkle.push({ ...bulb, p: gazebo.group.localToWorld(bulb.p.clone()) })
  shadow(11.6, -13.8, 7, 7, 0.4)

  const pole = makeNorthPole(dot)
  settle(pole, 16.6, 0.8, Math.atan2(-16.6, -0.8), 0.02)
  shadow(16.6, 0.8, 1.6, 1.6, 0.4)

  const campfire = makeCampfire(dot, !env.low)
  settle(campfire.group, -10.6, 12.6, 0.7)

  // 雪人一家：两个小的，站在远一点的地方
  const snowmen = [snowman]
  const family: [x: number, z: number, size: number][] = [
    [-15.9, 1.4, 0.72],
    [-15, 2.5, 0.5],
  ]
  for (const [x, z, size] of family) {
    const small = makeSnowman()
    small.group.scale.setScalar(size)
    settle(small.group, x, z, Math.atan2(-x, -z) + 0.3, 0)
    shadow(x, z, 1.9 * size, 1.9 * size, 0.4)
    snowmen.push(small)
  }

  settle(makeDeer(), -5.3, -19.8, 0.9, 0.05)
  scene.add(makeVillage(hill, seeded(61), steady, twinkle))
  scene.add(glowPoints(steady, dot, glowUniforms), glowPoints(twinkle, dot, glowUniforms, 0.6))

  // 圣诞老人驾着九头驯鹿拉的雪橇绕着林子飞
  const santa = makeSantaTeam(dot, env.low, { angle: Math.atan2(moonAt.x, moonAt.z), elevation: Math.asin(moonAt.y / moonAt.length()) })
  scene.add(santa.group, ...santa.drops)

  // ---------- 雪和火花 ----------
  const snow = new SnowField(env.low ? 2200 : 4200, new THREE.Vector3(28, 16, 28), dot)
  const flurry = new Sparks(500, dot, false)
  const sparkle = new Sparks(1400, dot, true)
  scene.add(snow.points, flurry.points, sparkle.points)

  // 流星：一道拉长的光，偶尔划过，点一下夜空也会来一颗。零点时是一场流星雨
  const meteors = Array.from({ length: env.low ? 4 : 7 }, () => {
    const sprite = glowSprite(dot, 0xdfe8ff, 2.2, 1)
    sprite.scale.set(34, 1.3, 1)
    sprite.visible = false
    sprite.renderOrder = -5
    scene.add(sprite)
    return { sprite, velocity: new THREE.Vector3(), life: 0 }
  })
  let meteorIn = 6
  const fireMeteor = (camera: THREE.PerspectiveCamera, from: THREE.Vector3) => {
    const meteor = meteors.find((each) => !each.sprite.visible)
    if (!meteor) return
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
    meteor.sprite.position.copy(from)
    meteor.velocity.copy(right).multiplyScalar(150).addScaledVector(up, -62)
    meteor.sprite.material.rotation = -Math.atan2(62, 150)
    meteor.sprite.visible = true
    meteor.life = 0.9
  }
  /** 在镜头前方偏上的天空里随便起一颗流星 */
  const randomMeteor = (camera: THREE.PerspectiveCamera) => {
    const forward = camera.getWorldDirection(new THREE.Vector3())
    fireMeteor(camera, forward.multiplyScalar(300).add(new THREE.Vector3((Math.random() - 0.5) * 220, 60 + Math.random() * 90, (Math.random() - 0.5) * 220)))
  }

  // 烟花：只在零点和节日当天放，从林子后面升起来
  const fireworks = new Fireworks3D(dot, [0xffc857, 0xfff1d0, 0xff4a3a, 0x58d68a, 0xffc857], env.low)
  scene.add(fireworks.sparks.points)
  /** 烟花炸开的一瞬间把雪地照亮多少，很快暗回去 */
  let flash = 0
  fireworks.onBurst = (x, y, z, _color, scale) => {
    flash = Math.min(1, flash + 0.55)
    burstSound(x, y, z, scale, camera, 70)
  }
  const skyColor = lighting.uSkyColor.value.clone()

  const white = new THREE.Color(0.92, 0.96, 1)
  const gold = [new THREE.Color(2.4, 1.9, 0.9), new THREE.Color(2.2, 2.2, 2.2), new THREE.Color(2.4, 1.4, 0.6)]
  const burst = (at: THREE.Vector3, count: number, speed: number) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU
      const e = Math.acos(Math.random() * 2 - 1)
      const v = speed * (0.4 + Math.random() * 0.6)
      sparkle.emit(at, Math.sin(e) * Math.cos(a) * v, Math.cos(e) * v + 0.6, Math.sin(e) * Math.sin(a) * v, gold[i % 3], 1, 0.09 + Math.random() * 0.09, 0.5 + Math.random() * 0.7, 2.2, 2.4)
    }
  }
  const puff = (at: THREE.Vector3, count: number, spread: number) => {
    for (let i = 0; i < count; i++) {
      flurry.emit(at, (Math.random() - 0.5) * spread, Math.random() * 0.5, (Math.random() - 0.5) * spread, white, 0.9, 0.06 + Math.random() * 0.08, 1.2 + Math.random() * 1.1, 2.6, 1.4)
    }
  }

  let camera: THREE.PerspectiveCamera | null = null
  let party = false
  const scratch = new THREE.Vector3()

  // ---------- 零点 ----------
  /** 最后十秒的“屏住呼吸”有多深、终场的余兴还剩多少（都是 0 到 1） */
  let hush = 0
  let glory = 0
  let starFlash = 0
  let fireworkIn = 3
  let bellsIn = 0
  let cues: Cues | null = null
  const launchFrom = new THREE.Vector3()
  const launchTo = new THREE.Vector3()
  /** 画面上的一点（-1 到 1）对应的方向上、林子后面的天空里，放一朵烟花。pattern 给了就拼成那个图案 */
  const launchFirework = (view: THREE.PerspectiveCamera, x: number, y: number, scale: number, pattern?: { dots: [number, number][]; size: number; color: number }) => {
    launchTo.set(x, y, 0.5).unproject(view).sub(view.position).normalize().multiplyScalar(74 + Math.random() * 22).add(view.position)
    launchTo.y = THREE.MathUtils.clamp(launchTo.y, 20, 44)
    launchFrom.set(launchTo.x + (Math.random() - 0.5) * 6, 4, launchTo.z + (Math.random() - 0.5) * 6)
    if (pattern) fireworks.launchPattern(launchFrom, launchTo, pattern.dots, view, pattern.size, new THREE.Color(pattern.color).multiplyScalar(1.35))
    else fireworks.launch(launchFrom, launchTo, scale)
  }
  const patterns = {
    star: { dots: shapeDots('star'), size: 9, color: 0xffc857 },
    tree: { dots: shapeDots('tree'), size: 10, color: 0x58d68a },
    heart: { dots: shapeDots('heart'), size: 9, color: 0xff4a3a },
  }

  // 礼物落地：溅起一点雪和金粉
  santa.onLand = (at) => {
    puff(at, 16, 1.4)
    burst(scratch.copy(at).setY(at.y + 0.3), 14, 1.6)
  }
  /** 空投的礼物落在哪里：树周围、镜头看得见的那半边，不压着邮筒、雪人和先落下的礼物 */
  const landingSpot = () => {
    const facing = camera ? Math.atan2(camera.position.x, camera.position.z) : 0
    const taken = [mailbox.position, snowman.group.position, ...santa.drops.map((drop) => drop.position)]
    for (let tries = 0; ; tries++) {
      // 落在小火车的轨道外面、那圈纸灯笼里面
      const p = polar(facing + (Math.random() - 0.5) * 2.8, 4.3 + Math.random() * 1.1)
      p.y = hill(p.x, p.z)
      if (tries > 12 || taken.every((other) => Math.hypot(other.x - p.x, other.z - p.z) > 0.95)) return p
    }
  }

  const kindOf = (object: THREE.Object3D | null): { kind: string; root: THREE.Object3D } | null => {
    for (let o = object; o; o = o.parent) if (o.userData.kind) return { kind: o.userData.kind, root: o }
    return null
  }
  star.userData.kind = 'star'
  hull.userData.kind = 'tree'
  cabin.group.userData.kind = 'cabin'
  ground.userData.kind = 'ground'
  baubles.balls.userData.kind = 'bauble'
  train.group.userData.kind = 'train'
  mailbox.userData.kind = 'mailbox'
  pole.userData.kind = 'pole'
  campfire.group.userData.kind = 'fire'
  const pickable: THREE.Object3D[] = [baubles.balls, star, hull, cabin.group, ground, train.group, mailbox, pole, campfire.group]
  for (const each of snowmen) {
    each.group.userData.kind = 'snowman'
    pickable.push(each.group)
  }
  const markGift = (gift: Gift) => {
    gift.group.userData.kind = 'gift'
    pickable.push(gift.group)
  }
  gifts.forEach(markGift)

  return {
    scene,
    exposure: 1,
    bloom: { strength: 0.42, radius: 0.6, threshold: 1 },

    frame(view: ViewInfo): Framing {
      // 树连同星尖和树下的礼物：宽 3.9，注视点在半腰，往上 2.6、往下 2.85。
      // 竖屏时镜头先绕到右前方，小屋才落在树的左后方、进得了画面
      return frameHero(view, { width: 3.9, up: 2.6, down: 2.85, lookY: 2.4, eyeY: 1.7, orbit: ORBIT, tallAzimuth: 0.55 })
    },

    update(dt: number, t: number, ctx: FrameContext) {
      camera = ctx.camera
      party = ctx.party
      lighting.uTime.value = t
      pixelRatio.value = ctx.pixelRatio
      const starUniforms = (stars.material as THREE.ShaderMaterial).uniforms
      starUniforms.uTime.value = t
      starUniforms.uPixelRatio.value = ctx.pixelRatio

      // ---- 零点前后的气氛 ----
      // 最后十秒屏住呼吸：灯暗下去，雪慢下来，只有树顶的星随着读秒一下一下地亮
      hush += ((ctx.countdown !== null ? 1 : 0) - hush) * Math.min(1, dt * 2.5)
      cues?.update(dt)
      // 终场放完以后，余兴慢慢散去
      glory = cues?.running ? 1 : Math.max(0, glory - dt / 10)
      const lively = Math.max(glory, ctx.party ? 0.45 : 0)
      lights.dim = 1 - 0.96 * hush
      lights.festive = glory > 0 || ctx.party
      if (lights.reveal < 1) lights.reveal = Math.min(1, lights.reveal + dt / 1.7)
      for (const aurora of auroras) aurora.intensity.value = aurora.base * (1 - 0.6 * hush) * (1 + 1.9 * lively + 0.5 * lively * Math.sin(t * 1.7 + aurora.base * 40))
      flash *= Math.exp(-dt * 3.2)
      skyLight.intensity = 0.32 * (1 + flash * 2.6)
      lighting.uSkyColor.value.copy(skyColor).multiplyScalar(1 + flash * 2.4)
      fireworks.update(dt, ctx.pointScale)
      if (dt > 0 && !ctx.quiet && !cues?.running && ctx.party) {
        // 节日当天：林子后面隔一阵升起一两朵烟花
        fireworkIn -= dt
        if (fireworkIn <= 0) {
          fireworkIn = 4 + Math.random() * 6
          launchFirework(ctx.camera, Math.random() * 1.6 - 0.8, 0.25 + Math.random() * 0.6, 1.1 + Math.random() * 0.5)
        }
      }

      snow.update(dt, t, 0.5 + ctx.wind * 0.02, 0.2, 1 - 0.75 * hush, ctx.camera.position, ctx.pointScale)
      flurry.update(dt, ctx.pointScale)
      sparkle.update(dt, ctx.pointScale)

      lights.update(dt, t, ctx.pointScale, lighting.uWarm.value)
      treeLight.intensity = 5 * (0.45 + lighting.uWarm.value.r)
      // 照亮挂饰和礼物的两盏灯跟着镜头转，转到树的哪一面都是亮的
      const facing = Math.atan2(ctx.camera.position.x, ctx.camera.position.z) + 0.36
      treeLight.position.set(Math.sin(facing) * 1.4, 1.1, Math.cos(facing) * 1.4)
      fillLight.position.set(Math.sin(facing) * 3.4, 2.8, Math.cos(facing) * 3.4)
      baubles.update(dt, t, ctx.wind)
      clumps.update(dt)
      cabin.update(dt, t, ctx.wind)
      for (const each of snowmen) each.update(dt, t)
      glowUniforms.uScale.value = ctx.pointScale
      // 读秒的时候小火车也慢慢停下来
      train.update(dt * (1 - 0.92 * hush), flurry)
      campfire.update(dt, t, sparkle)
      santa.update(dt, t, ctx.camera, sparkle, ctx.party)
      // 雪橇压低了掠过的时候，一路都是铃铛声
      bellsIn -= dt
      if (santa.low && bellsIn <= 0) {
        bellsIn = 2.6
        soundAt('sleigh', santa.group.position, ctx.camera, 14)
      }
      mailboxHint.material.opacity = 0.55 + 0.45 * Math.sin(t * 2.6)

      // 读秒时树顶的星每一秒亮一下，像心跳；零点那一刻猛地一亮
      const beat = ctx.countdown === null ? 0 : Math.exp(-(Math.ceil(ctx.countdown) - ctx.countdown) * 5)
      starFlash *= Math.exp(-dt * 1.3)
      const pulse = (0.8 + 0.2 * Math.sin(t * 2.2)) * (1 - 0.5 * hush) + hush * beat * 1.1 + starFlash * 2.4 + lively * 0.25
      starGlow.scale.setScalar(1.3 * pulse)
      starFlare.scale.setScalar(1.9 * pulse)
      starFlare.material.rotation = t * (0.05 + lively * 0.25)

      for (const gift of gifts) {
        if (gift.tag) gift.tag.material.opacity = 0.55 + 0.45 * Math.sin(t * 2.6 + gift.home * 9)
        if (gift.group.position.y <= gift.home && gift.velocity === 0) continue
        gift.velocity -= 9.8 * dt
        gift.group.position.y += gift.velocity * dt
        gift.group.rotation.z = Math.sin(t * 14) * 0.05 * Math.min(1, Math.abs(gift.velocity))
        if (gift.group.position.y <= gift.home) {
          gift.group.position.y = gift.home
          // 落地弹两下就停
          gift.velocity = gift.velocity < -1.2 ? -gift.velocity * 0.35 : 0
          if (gift.velocity === 0) gift.group.rotation.z = 0
        }
      }

      meteorIn -= dt
      if (meteorIn <= 0 && hush < 0.5) {
        // 平时十来秒一颗；终场是一场流星雨；节日当天也比平时多
        meteorIn = glory > 0.3 ? 0.25 + Math.random() * 0.5 : ctx.party ? 3 + Math.random() * 4 : 9 + Math.random() * 12
        randomMeteor(ctx.camera)
      }
      for (const meteor of meteors) {
        if (!meteor.sprite.visible) continue
        meteor.life -= dt
        meteor.sprite.position.addScaledVector(meteor.velocity, dt)
        meteor.sprite.material.opacity = Math.sin(Math.max(0, meteor.life / 0.9) * Math.PI)
        if (meteor.life <= 0) meteor.sprite.visible = false
      }
    },

    tap(ray: THREE.Raycaster) {
      const hit = ray.intersectObjects(pickable, true)[0]
      const found = hit ? kindOf(hit.object) : null
      // 点到天上的圣诞老人：他挥挥手，丢下一份礼物
      if ((!found || found.kind === 'ground') && ray.intersectObject(santa.hit, false).length) {
        santa.wave()
        santa.drop(landingSpot())
        soundAt('sleigh', santa.group.position, camera, 14)
        emitSceneEvent({ type: 'notice', text: party ? 'Ho ho ho——圣诞快乐！' : 'Ho ho ho——圣诞老人给你丢下一份礼物' })
        return
      }
      if (!hit || !found || found.kind === 'ground') {
        // 点在夜空或空地上：撒一把雪，天上划过一颗流星
        const at = ray.ray.at(hit ? Math.min(hit.distance, 9) : 9, scratch)
        puff(at, 26, 2.4)
        burst(at, 8, 1.6)
        if (camera && ray.ray.direction.y > 0.05) fireMeteor(camera, ray.ray.at(300, new THREE.Vector3()))
        return
      }
      if (found.kind === 'bauble' && hit.instanceId !== undefined) {
        baubles.nudge(hit.instanceId)
        burst(baubles.position(hit.instanceId), 10, 1.2)
      } else if (found.kind === 'star') {
        lights.mode = (lights.mode + 1) % LIGHT_MODES.length
        playSound('chime', { volume: 0.7, rate: 1.25 })
        lights.boost = 1
        burst(star.position, 40, 3.2)
        emitSceneEvent({ type: 'notice', text: `灯串：${LIGHT_MODES[lights.mode]}` })
      } else if (found.kind === 'tree') {
        // 抖落这一片枝头的雪，挂饰跟着晃，灯一起亮一下
        for (const p of clumps.shake(hit.point, 1)) puff(p, 6, 0.5)
        baubles.shake(hit.point, 1.1)
        lights.boost = 0.7
      } else if (found.kind === 'gift') {
        const gift = gifts.find((g) => g.group === found.root)
        if (gift && gift.velocity === 0) {
          gift.velocity = 2.8
          burst(scratch.copy(gift.group.position).setY(gift.home + 0.5), 12, 1.5)
          if (gift.capsule) emitSceneEvent({ type: 'capsule' })
        }
      } else if (found.kind === 'snowman') {
        const poked = snowmen.find((each) => each.group === found.root)
        if (poked) {
          poked.poke()
          puff(scratch.copy(poked.group.position).setY(poked.group.position.y + 1.8 * poked.group.scale.y), 14, 1.2)
        }
      } else if (found.kind === 'cabin') {
        cabin.toggle()
      } else if (found.kind === 'train') {
        train.whistle()
        playSound('whistle')
        emitSceneEvent({ type: 'notice', text: '呜——小火车加速了' })
      } else if (found.kind === 'mailbox') {
        burst(scratch.copy(mailbox.position).setY(mailbox.position.y + 1.3), 16, 1.6)
        emitSceneEvent({ type: 'compose' })
      } else if (found.kind === 'pole') {
        burst(scratch.copy(pole.position).setY(pole.position.y + 2.8), 14, 1.6)
        emitSceneEvent({ type: 'notice', text: '北极点：圣诞老人的家，一直往北' })
      } else if (found.kind === 'fire') {
        campfire.stoke()
      }
    },

    setGifts(count: number) {
      // 每个属于用户的圣诞胶囊，在树下多一个礼物，从上面掉下来
      while (capsuleCount < Math.min(count, capsuleSpots.length)) {
        const [x, z, size] = capsuleSpots[capsuleCount++]
        const gift = placeGift(x, z, size, size * 0.85, size, x * 1.7, 0, true)
        gift.group.position.y = gift.home + 3
        gift.velocity = -0.01
        markGift(gift)
      }
    },

    finale() {
      const view = camera
      if (!view) return
      const few = env.low ? 0.55 : 1
      const list: [number, () => void][] = [
        // 零点整：树顶的星猛地一亮，灯从树脚盘旋着亮到树顶，满树的挂饰和积雪都被震得一抖
        [
          0,
          () => {
            glory = 1
            starFlash = 1
            // 树亮起来的那一声
            playSound('chime', { volume: 1.2 })
            lights.reveal = 0
            // 圣诞老人从左侧进场，压低了从树顶掠过，一路往下丢礼物
            santa.flyby(Math.atan2(view.position.x, view.position.z))
            burst(star.position, 90, 5)
            // 一圈金粉贴着雪地从树脚荡开
            for (let i = 0; i < 140; i++) {
              const a = (i / 140) * TAU
              sparkle.emit(polar(a, 1.6, 0.25), Math.sin(a) * 5.5, 0.6 + Math.random(), Math.cos(a) * 5.5, gold[i % 3], 1, 0.12 + Math.random() * 0.1, 1 + Math.random() * 0.8, 1.2, 1.6)
            }
            campfire.stoke()
          },
        ],
        [
          0.35,
          () => {
            const middle = scratch.set(0, TREE_Y + TREE_HEIGHT * 0.5, 0)
            baubles.shake(middle, 10)
            for (const p of clumps.shake(middle, 10)) if (Math.random() < 0.5) puff(p, 4, 0.5)
          },
        ],
        [
          1,
          () => {
            train.whistle()
            playSound('whistle', { volume: 0.7 })
          },
        ],
        [1.7, () => burst(star.position, 60, 4)],
        [2.2, () => snowmen.forEach((each) => each.poke())],
        [
          6.4,
          () => {
            santa.wave()
            emitSceneEvent({ type: 'notice', text: 'Ho ho ho——圣诞快乐！' })
          },
        ],
        // 拼图案的烟花：一颗星、一棵树、一颗心
        [5, () => launchFirework(view, 0, 0.62, 1, patterns.star)],
        [15, () => launchFirework(view, -0.35, 0.6, 1, patterns.tree)],
        [24, () => launchFirework(view, 0.3, 0.62, 1, patterns.heart)],
        [33, () => launchFirework(view, -0.1, 0.66, 1, patterns.star)],
        [38, () => (fireworkIn = 5)],
      ]
      // 树下的礼物挨个蹦起来
      gifts.forEach((gift, i) => {
        list.push([1.1 + i * 0.07, () => {
          if (gift.velocity === 0) gift.velocity = 2 + Math.random() * 1.2
        }])
      })
      // 礼物从天上一份份飘下来
      for (let i = 0; i < Math.round(8 * few); i++) list.push([6.8 + i * 0.75, () => santa.drop(landingSpot())])
      // 林子后面的烟花：先疏后密，最后一阵最热闹
      for (let at = 3; at < 36; at += at < 26 ? 1.5 / few : 0.6 / few) {
        list.push([at + Math.random() * 0.5, () => launchFirework(view, Math.random() * 1.8 - 0.9, 0.2 + Math.random() * 0.7, 1.1 + Math.random() * 0.7)])
      }
      cues = new Cues(list)
      cues.start()
    },

    dispose() {
      disposeScene(scene)
      environment.dispose()
    },
  }
}

