import * as THREE from 'three'
import { seeded } from '../scene/util'

export const TAU = Math.PI * 2

const TONE = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

/** 释放一个场景占用的显存：几何体、材质、贴图 */
export function disposeScene(scene: THREE.Scene) {
  const textures = new Set<THREE.Texture>()
  const collect = (value: unknown) => {
    if (value instanceof THREE.Texture) textures.add(value)
  }
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh
    mesh.geometry?.dispose()
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
    for (const material of materials) {
      Object.values(material).forEach(collect)
      const uniforms = (material as THREE.ShaderMaterial).uniforms
      if (uniforms) Object.values(uniforms).forEach((u) => collect(u.value))
      material.dispose()
    }
  })
  textures.forEach((t) => t.dispose())
}

/** 天穹：一个从天顶到地平线渐变的大球。stops 的位置 0 是天顶，0.5 是地平线，1 是脚下 */
export function gradientDome(stops: [number, string][]): THREE.Mesh {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 512
  const g = canvas.getContext('2d')!
  const gradient = g.createLinearGradient(0, 0, 0, 512)
  for (const [at, color] of stops) gradient.addColorStop(at, color)
  g.fillStyle = gradient
  g.fillRect(0, 0, 4, 512)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(420, 32, 32),
    new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false, depthWrite: false }),
  )
  dome.renderOrder = -10
  return dome
}

/** 星空：只在地平线以上，各自闪烁 */
export function starField(count: number, seed: number, tints: readonly string[]): THREE.Points {
  const rng = seeded(seed)
  const position = new Float32Array(count * 3)
  const color = new Float32Array(count * 3)
  const star = new Float32Array(count * 3)
  const tint = new THREE.Color()
  for (let i = 0; i < count; i++) {
    const azimuth = rng() * TAU
    const elevation = Math.asin(0.03 + rng() * 0.97)
    position[i * 3] = Math.cos(azimuth) * Math.cos(elevation) * 400
    position[i * 3 + 1] = Math.sin(elevation) * 400
    position[i * 3 + 2] = Math.sin(azimuth) * Math.cos(elevation) * 400
    // 大多数星星又小又暗，少数几颗亮
    const magnitude = Math.pow(rng(), 3.2)
    tint.set(tints[Math.floor(rng() * tints.length)]).multiplyScalar(0.35 + magnitude * 1.9)
    color[i * 3] = tint.r
    color[i * 3 + 1] = tint.g
    color[i * 3 + 2] = tint.b
    star[i * 3] = 1.3 + magnitude * 2.6
    star[i * 3 + 1] = rng() * TAU
    star[i * 3 + 2] = 0.5 + rng() * 2.2
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('aColor', new THREE.BufferAttribute(color, 3))
  geometry.setAttribute('aStar', new THREE.BufferAttribute(star, 3))
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
    vertexShader: `
      attribute vec3 aColor;
      attribute vec3 aStar;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      void main() {
        vColor = aColor * (0.6 + 0.4 * sin(uTime * aStar.z + aStar.y));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aStar.x * uPixelRatio;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vColor * (1.0 - smoothstep(0.0, 1.0, d)), 1.0);
        ${TONE}
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = -8
  return points
}

/** 一团加色混合的柔光 */
export function glowSprite(map: THREE.Texture, color: THREE.ColorRepresentation, intensity: number, size: number): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map,
      color: new THREE.Color(color).multiplyScalar(intensity),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  )
  sprite.scale.setScalar(size)
  return sprite
}

export interface GlowSpot {
  p: THREE.Vector3
  color: THREE.ColorRepresentation
  /** 光晕的直径（世界单位） */
  size: number
}

/** 一批固定位置的光点：路灯、檐下的灯笼、楼顶的航标灯。blink 为 1 时各自明灭 */
export function glowPoints(
  spots: GlowSpot[],
  map: THREE.Texture,
  uniforms: { uTime: { value: number }; uScale: { value: number } },
  blink = 0,
): THREE.Points {
  const position = new Float32Array(spots.length * 3)
  const color = new Float32Array(spots.length * 3)
  const extra = new Float32Array(spots.length * 3)
  const tint = new THREE.Color()
  spots.forEach((spot, i) => {
    position.set([spot.p.x, spot.p.y, spot.p.z], i * 3)
    tint.set(spot.color)
    color.set([tint.r, tint.g, tint.b], i * 3)
    extra.set([spot.size, Math.random() * TAU, 0.8 + Math.random() * 1.6], i * 3)
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('aColor', new THREE.BufferAttribute(color, 3))
  geometry.setAttribute('aExtra', new THREE.BufferAttribute(extra, 3))
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uMap: { value: map }, uBlink: { value: blink } },
      vertexShader: `
        attribute vec3 aColor;
        attribute vec3 aExtra;
        uniform float uTime;
        uniform float uScale;
        uniform float uBlink;
        varying vec3 vColor;
        void main() {
          vColor = aColor * (1.0 - uBlink * (0.5 + 0.5 * sin(uTime * aExtra.z + aExtra.y)));
          vec4 mv = viewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aExtra.x * uScale / max(0.1, -mv.z), 2.0, 96.0);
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
  return points
}

/** 飘雪：位置全在显卡里算，围着镜头循环，不占 CPU */
export class SnowField {
  readonly points: THREE.Points
  private uniforms: {
    uTime: { value: number }
    uBox: { value: THREE.Vector3 }
    uCenter: { value: THREE.Vector3 }
    uDrift: { value: THREE.Vector3 }
    uScale: { value: number }
  }

  constructor(count: number, box: THREE.Vector3, map: THREE.Texture) {
    const seed = new Float32Array(count * 3)
    const size = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      seed[i * 3] = Math.random()
      seed[i * 3 + 1] = Math.random()
      seed[i * 3 + 2] = Math.random()
      size[i] = 0.035 + Math.pow(Math.random(), 3) * 0.07
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(seed, 3))
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    this.uniforms = {
      uTime: { value: 0 },
      uBox: { value: box },
      uCenter: { value: new THREE.Vector3() },
      uDrift: { value: new THREE.Vector3() },
      uScale: { value: 1 },
    }
    const material = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uMap: { value: map } },
      vertexShader: `
        attribute float aSize;
        uniform float uTime;
        uniform vec3 uBox;
        uniform vec3 uCenter;
        uniform vec3 uDrift;
        uniform float uScale;
        varying float vAlpha;
        void main() {
          vec3 seed = position;
          vec3 p = seed * uBox;
          float k = 0.5 + seed.y;
          p.y -= uDrift.y * (0.6 + seed.x * 0.8);
          p.x += uDrift.x * k + sin(uTime * (0.5 + seed.z) + seed.x * 40.0) * 0.3;
          p.z += uDrift.z * k + cos(uTime * (0.4 + seed.y) + seed.z * 40.0) * 0.3;
          p = uCenter + mod(p - uCenter + 0.5 * uBox, uBox) - 0.5 * uBox;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float size = aSize * uScale / max(0.1, -mv.z);
          // 贴着镜头的雪花会糊成一大片，淡掉；太远的小于一个像素，也淡掉
          vAlpha = smoothstep(0.4, 2.5, -mv.z) * min(1.0, size / 1.6) * 0.9;
          gl_PointSize = min(size, 48.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(vec3(0.9, 0.95, 1.0), texture2D(uMap, gl_PointCoord).a * vAlpha);
          ${TONE}
        }
      `,
      transparent: true,
      depthWrite: false,
    })
    this.points = new THREE.Points(geometry, material)
    this.points.frustumCulled = false
    this.points.renderOrder = 5
  }

  update(dt: number, t: number, windX: number, windZ: number, fall: number, center: THREE.Vector3, scale: number) {
    const u = this.uniforms
    u.uTime.value = t
    u.uDrift.value.x += windX * dt
    u.uDrift.value.z += windZ * dt
    u.uDrift.value.y += fall * dt
    u.uCenter.value.copy(center)
    u.uScale.value = scale
  }
}

/** 一小池由 CPU 推进的粒子：抖落的雪、迸出的火花 */
export class Sparks {
  readonly points: THREE.Points
  private capacity: number
  private count = 0
  private position: Float32Array
  private color: Float32Array
  private size: Float32Array
  private velocity: Float32Array
  /** 每个粒子：已存活时间、寿命、重力、阻力 */
  private state: Float32Array
  private alpha: Float32Array
  private scale = { value: 1 }

  constructor(capacity: number, map: THREE.Texture, additive: boolean) {
    this.capacity = capacity
    this.position = new Float32Array(capacity * 3)
    this.color = new Float32Array(capacity * 4)
    this.size = new Float32Array(capacity)
    this.velocity = new Float32Array(capacity * 3)
    this.state = new Float32Array(capacity * 4)
    this.alpha = new Float32Array(capacity)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3))
    geometry.setAttribute('aColor', new THREE.BufferAttribute(this.color, 4))
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1))
    geometry.setDrawRange(0, 0)
    const material = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: map }, uScale: this.scale },
      vertexShader: `
        attribute vec4 aColor;
        attribute float aSize;
        uniform float uScale;
        varying vec4 vColor;
        void main() {
          vColor = aColor;
          vec4 mv = viewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min(aSize * uScale / max(0.1, -mv.z), 96.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec4 vColor;
        void main() {
          gl_FragColor = vec4(vColor.rgb, texture2D(uMap, gl_PointCoord).a * vColor.a);
          ${TONE}
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    })
    this.points = new THREE.Points(geometry, material)
    this.points.frustumCulled = false
    this.points.renderOrder = 6
  }

  emit(
    p: THREE.Vector3,
    vx: number,
    vy: number,
    vz: number,
    color: THREE.Color,
    alpha: number,
    size: number,
    ttl: number,
    gravity: number,
    drag: number,
  ) {
    if (this.count >= this.capacity) return
    const i = this.count++
    this.position.set([p.x, p.y, p.z], i * 3)
    this.velocity.set([vx, vy, vz], i * 3)
    this.color.set([color.r, color.g, color.b, alpha], i * 4)
    this.state.set([0, ttl, gravity, drag], i * 4)
    this.alpha[i] = alpha
    this.size[i] = size
  }

  update(dt: number, scale: number) {
    this.scale.value = scale
    if (!this.count) return
    const { position, velocity, state, color, size, alpha } = this
    for (let i = this.count - 1; i >= 0; i--) {
      state[i * 4] += dt
      if (state[i * 4] >= state[i * 4 + 1]) {
        // 把最后一个粒子挪到这个空位上
        const last = --this.count
        if (i !== last) {
          position.copyWithin(i * 3, last * 3, last * 3 + 3)
          velocity.copyWithin(i * 3, last * 3, last * 3 + 3)
          state.copyWithin(i * 4, last * 4, last * 4 + 4)
          color.copyWithin(i * 4, last * 4, last * 4 + 4)
          size[i] = size[last]
          alpha[i] = alpha[last]
        }
        continue
      }
      const drag = Math.exp(-state[i * 4 + 3] * dt)
      velocity[i * 3] *= drag
      velocity[i * 3 + 1] = velocity[i * 3 + 1] * drag - state[i * 4 + 2] * dt
      velocity[i * 3 + 2] *= drag
      position[i * 3] += velocity[i * 3] * dt
      position[i * 3 + 1] += velocity[i * 3 + 1] * dt
      position[i * 3 + 2] += velocity[i * 3 + 2] * dt
      const life = state[i * 4] / state[i * 4 + 1]
      color[i * 4 + 3] = alpha[i] * (life < 0.6 ? 1 : (1 - life) / 0.4)
    }
    const geometry = this.points.geometry
    geometry.attributes.position.needsUpdate = true
    geometry.attributes.aColor.needsUpdate = true
    geometry.attributes.aSize.needsUpdate = true
    geometry.setDrawRange(0, this.count)
  }
}

export { TONE }
