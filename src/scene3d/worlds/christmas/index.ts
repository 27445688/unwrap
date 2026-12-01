import * as THREE from 'three'
import { emitSceneEvent } from '../../../scene/events'
import { seeded } from '../../../scene/util'
import { SnowField, Sparks, TAU, TONE, disposeScene, glowSprite, gradientDome, starField } from '../../common'
import type { FrameContext, Framing, ViewInfo, World, WorldEnv } from '../../stage'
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
import { giftWraps, makeCabin, makeGift, makeLamp, makeSnowman } from './props'
import { Baubles, LIGHT_MODES, LightString, SnowClumps, Sprigs, beadGarland, growFir, treeStar, type Lighting } from './tree'

const TREE_HEIGHT = 4.4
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
    const r = 24 + rng() * rng() * 58
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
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
  scene.add(new THREE.HemisphereLight(0x35507a, 0x1a2330, 0.32))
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
  scene.add(
    auroraCurtain(streaks, lighting.uTime, 260, 62, 70, north - 1.25, north + 1, 0.3, 0.3),
    auroraCurtain(streaks, lighting.uTime, 310, 100, 90, north - 0.6, north + 1.7, 2.1, 0.2),
    auroraCurtain(streaks, lighting.uTime, 230, 48, 56, north - 2.3, north - 0.25, 4.4, 0.26),
  )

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
    [13, -12, 5],
    [-19, -9, 6.5],
    [1, -19, 5.8],
    [17, -5, 5.6],
    [-17, 7, 5.2],
    [18, 7, 5],
    [8, 16, 5.2],
    [-9, 16, 5.5],
    [-2, -22, 6.2],
    [-22, -2, 6],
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
  cabin.group.position.set(-10.3, hill(-10.3, -7) - 0.05, -7)
  cabin.group.rotation.y = 0.5
  scene.add(cabin.group)
  shadow(-10.3, -7, 9, 7, 0.5)

  const snowman = makeSnowman()
  snowman.group.position.set(-4.3, hill(-4.3, 2), 2)
  snowman.group.rotation.y = 0.4
  scene.add(snowman.group)
  shadow(-4.3, 2, 1.9, 1.9, 0.45)

  const lamp = makeLamp(dot)
  lamp.position.set(-7.6, hill(-7.6, 0.4), 0.4)
  scene.add(lamp)
  shadow(-7.6, 0.4, 0.9, 0.9, 0.4)

  // ---------- 雪和火花 ----------
  const snow = new SnowField(env.low ? 2200 : 4200, new THREE.Vector3(28, 16, 28), dot)
  const flurry = new Sparks(500, dot, false)
  const sparkle = new Sparks(400, dot, true)
  scene.add(snow.points, flurry.points, sparkle.points)

  // 流星：一道拉长的光，偶尔划过，点一下夜空也会来一颗
  const meteor = glowSprite(dot, 0xdfe8ff, 2.2, 1)
  meteor.scale.set(34, 1.3, 1)
  meteor.visible = false
  meteor.renderOrder = -5
  scene.add(meteor)
  const meteorVelocity = new THREE.Vector3()
  let meteorLife = 0
  let meteorIn = 6
  const fireMeteor = (camera: THREE.PerspectiveCamera, from: THREE.Vector3) => {
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
    meteor.position.copy(from)
    meteorVelocity.copy(right).multiplyScalar(150).addScaledVector(up, -62)
    meteor.material.rotation = -Math.atan2(62, 150)
    meteor.visible = true
    meteorLife = 0.9
  }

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
  const scratch = new THREE.Vector3()

  const kindOf = (object: THREE.Object3D | null): { kind: string; root: THREE.Object3D } | null => {
    for (let o = object; o; o = o.parent) if (o.userData.kind) return { kind: o.userData.kind, root: o }
    return null
  }
  star.userData.kind = 'star'
  hull.userData.kind = 'tree'
  cabin.group.userData.kind = 'cabin'
  snowman.group.userData.kind = 'snowman'
  ground.userData.kind = 'ground'
  baubles.balls.userData.kind = 'bauble'
  const pickable: THREE.Object3D[] = [baubles.balls, star, hull, cabin.group, snowman.group, ground]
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
      const { width: w, height: h, floor } = view
      // 树连同树顶的星和树下的礼物，大致占这么宽、这么高（从最前面的礼物到星尖）
      const boxW = 3.9
      const boxH = 5.25
      // 两种摆法：放在文字右边，或放在文字下面。哪种能让树更大就用哪种
      const beside = Math.min(((w - view.contentRight) * 0.96) / boxW, (floor - h * 0.08) / boxH)
      const below = Math.min((w * 0.9) / boxW, (floor - view.contentBottom - 6) / boxH)
      const side = beside >= below
      const fov = side ? 36 : 50
      const spread = 2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)
      const distance = THREE.MathUtils.clamp(h / (spread * Math.max(beside, below, 1)), 9.5, 40)
      const pxPerUnit = h / (spread * distance)
      const lookY = 2.4
      const centerX = side ? (view.contentRight + w * 0.985) / 2 : w * 0.56
      // 注视点在树的半腰；它下面是 2.4 个单位的树，再加上摆在树前、看起来更低的礼物
      const centerY = floor - 2.85 * pxPerUnit
      return {
        fov,
        pivot: new THREE.Vector3(0, 0, 0),
        eye: new THREE.Vector3(0, 1.7, distance),
        look: new THREE.Vector3(0, lookY, 0),
        shiftX: (centerX - w / 2) / w,
        shiftY: (centerY - h / 2) / h,
        // 竖屏时镜头绕到右前方，小屋才落在树的左后方、进得了画面
        azimuth: side ? 0 : 0.75,
        // 只让转到两侧，转不到小屋背后
        range: 1.1,
      }
    },

    update(dt: number, t: number, ctx: FrameContext) {
      camera = ctx.camera
      lighting.uTime.value = t
      pixelRatio.value = ctx.pixelRatio
      const starUniforms = (stars.material as THREE.ShaderMaterial).uniforms
      starUniforms.uTime.value = t
      starUniforms.uPixelRatio.value = ctx.pixelRatio

      snow.update(dt, t, 0.5 + ctx.wind * 0.02, 0.2, 1, ctx.camera.position, ctx.pointScale)
      flurry.update(dt, ctx.pointScale)
      sparkle.update(dt, ctx.pointScale)

      lights.update(dt, t, ctx.pointScale, lighting.uWarm.value)
      treeLight.intensity = 5 * (0.45 + lighting.uWarm.value.r)
      baubles.update(dt, t, ctx.wind)
      clumps.update(dt)
      cabin.update(dt, t, ctx.wind)
      snowman.update(dt, t)

      const pulse = 0.8 + 0.2 * Math.sin(t * 2.2)
      starGlow.scale.setScalar(1.3 * pulse)
      starFlare.scale.setScalar(1.9 * pulse)
      starFlare.material.rotation = t * 0.05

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
      if (meteorIn <= 0 && !meteor.visible) {
        meteorIn = 9 + Math.random() * 12
        // 在镜头前方偏上的天空里起一颗
        const forward = ctx.camera.getWorldDirection(scratch)
        fireMeteor(ctx.camera, forward.multiplyScalar(300).add(new THREE.Vector3((Math.random() - 0.5) * 160, 70 + Math.random() * 70, 0)))
      }
      if (meteor.visible) {
        meteorLife -= dt
        meteor.position.addScaledVector(meteorVelocity, dt)
        meteor.material.opacity = Math.sin(Math.max(0, meteorLife / 0.9) * Math.PI)
        if (meteorLife <= 0) meteor.visible = false
      }
    },

    tap(ray: THREE.Raycaster) {
      const hit = ray.intersectObjects(pickable, true)[0]
      const found = hit ? kindOf(hit.object) : null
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
        snowman.poke()
        puff(scratch.copy(snowman.group.position).setY(1.8), 14, 1.2)
      } else if (found.kind === 'cabin') {
        cabin.toggle()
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

    dispose() {
      disposeScene(scene)
      environment.dispose()
    },
  }
}

