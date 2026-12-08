import * as THREE from 'three'
import { seeded } from '../../../scene/util'
import { TAU, TONE } from '../../common'

/** 整个场景共用的光照参数，各个自定义材质引用同一组对象 */
export interface Lighting {
  uTime: { value: number }
  uMoonDir: { value: THREE.Vector3 }
  uMoonColor: { value: THREE.Color }
  uSkyColor: { value: THREE.Color }
  uGroundColor: { value: THREE.Color }
  /** 灯串此刻的平均亮度和颜色，用来把附近的针叶和积雪映暖 */
  uWarm: { value: THREE.Color }
  uFogColor: { value: THREE.Color }
  uFogDensity: { value: number }
}

/** 一根枝条的末梢：挂饰、积雪、灯都往这上面放 */
export interface Tip {
  p: THREE.Vector3
  /** 水平朝外的方向 */
  out: THREE.Vector3
  /** 在树上的相对高度，0 是最底层 */
  t: number
}

const FOG = `col = mix(col, uFogColor, 1.0 - exp(-uFogDensity * uFogDensity * vDist * vDist));`

/**
 * 针叶。每一片是一张沿枝条方向的长条贴图，绕枝条自转到正对镜头，
 * 所以从哪个角度看都是饱满的，而枝条本身的位置是真三维的。
 */
export class Sprigs {
  private base: number[] = []
  private axis: number[] = []
  private params: number[] = []
  private shade: number[] = []
  private variant: number[] = []

  add(
    base: THREE.Vector3,
    axis: THREE.Vector3,
    width: number,
    tint: number,
    snow: number,
    /** 越靠近树干越暗 */
    occlusion: number,
    normal: THREE.Vector3,
    /** 离灯串有多近 */
    lit: number,
    variant: number,
  ) {
    this.base.push(base.x, base.y, base.z)
    this.axis.push(axis.x, axis.y, axis.z)
    this.params.push(width, tint, snow, occlusion)
    this.shade.push(normal.x, normal.y, normal.z, lit)
    this.variant.push(variant)
  }

  build(map: THREE.Texture, lighting: Lighting): THREE.Mesh {
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2))
    geometry.setIndex([0, 1, 2, 2, 1, 3])
    const instanced = (name: string, data: number[], size: number) =>
      geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), size))
    instanced('aBase', this.base, 3)
    instanced('aAxis', this.axis, 3)
    instanced('aParams', this.params, 4)
    instanced('aShade', this.shade, 4)
    instanced('aVariant', this.variant, 1)
    geometry.instanceCount = this.variant.length

    const material = new THREE.ShaderMaterial({
      uniforms: { ...lighting, uMap: { value: map } },
      vertexShader: `
        attribute vec3 aBase;
        attribute vec3 aAxis;
        attribute vec4 aParams;
        attribute vec4 aShade;
        attribute float aVariant;
        uniform float uTime;
        varying vec2 vUv;
        varying float vAcross;
        varying float vSideY;
        varying vec4 vParams;
        varying vec4 vShade;
        varying float vDist;
        void main() {
          vec3 dir = normalize(aAxis);
          vec3 world = aBase + aAxis * uv.y;
          // 枝梢随风轻摆
          float sway = sin(uTime * 1.1 + aBase.x * 1.7 + aBase.y) + sin(uTime * 1.9 + aBase.z * 2.3);
          world.x += sway * 0.006 * (uv.y + 0.5);
          vec3 toCamera = normalize(cameraPosition - world);
          vec3 c = cross(dir, toCamera);
          float facing = length(c);
          vec3 side = facing > 0.001 ? c / facing : vec3(1.0, 0.0, 0.0);
          vAcross = uv.x - 0.5;
          // 正对着镜头伸过来的枝条收窄一些
          world += side * vAcross * aParams.x * mix(0.6, 1.0, facing);
          vSideY = side.y;
          vUv = vec2((uv.x + aVariant) * 0.5, uv.y);
          vParams = aParams;
          vShade = aShade;
          vec4 mv = viewMatrix * vec4(world, 1.0);
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uMoonDir;
        uniform vec3 uMoonColor;
        uniform vec3 uSkyColor;
        uniform vec3 uGroundColor;
        uniform vec3 uWarm;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec2 vUv;
        varying float vAcross;
        varying float vSideY;
        varying vec4 vParams;
        varying vec4 vShade;
        varying float vDist;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          if (tex.a < 0.4) discard;
          vec3 needle = tex.rgb * mix(0.7, 1.35, vParams.y) * mix(0.8, 1.25, vUv.y);
          // 雪积在枝条朝上的一侧；借贴图的明暗打散边缘
          float up = vAcross * 2.0 * vSideY;
          float snow = smoothstep(0.0, 0.5, up + (tex.g - 0.12) * 1.6) * vParams.z;
          vec3 n = normalize(vShade.xyz + vec3(0.0, 0.0001, 0.0));
          vec3 light = mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5) + uMoonColor * (max(dot(n, uMoonDir), 0.0) * 0.75 + 0.25);
          vec3 col = mix(needle, vec3(0.86, 0.92, 1.0), snow) * light * mix(1.0, 0.2, vParams.w);
          col += mix(needle * 5.0, vec3(0.5), snow) * uWarm * vShade.w;
          ${FOG}
          gl_FragColor = vec4(col, 1.0);
          ${TONE}
        }
      `,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.frustumCulled = false
    return mesh
  }
}

const smooth = (a: number, b: number, v: number) => {
  const x = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

/** 树在某个高度上的半径 */
export function firRadius(height: number, radius: number, y: number): number {
  const y0 = height * 0.07
  const t = Math.min(1, Math.max(0, (y - y0) / (height - y0)))
  return radius * Math.pow(1 - t, 0.9) + (0.05 * height) / 4.4
}

/**
 * 长一棵冷杉：从下到上一轮一轮的枝条，下层的略微下垂，梢部上翘，越往上越短越陡。
 * 针叶加进 sprigs，返回所有枝梢。
 */
export function growFir(
  sprigs: Sprigs,
  o: { x: number; y: number; z: number; height: number; radius: number; seed: number; density: number; snow: number; lit: boolean },
): Tip[] {
  const rng = seeded(o.seed)
  const tips: Tip[] = []
  const H = o.height
  const scale = H / 4.4
  const y0 = H * 0.07
  const p = new THREE.Vector3()
  const dir = new THREE.Vector3()
  const axis = new THREE.Vector3()
  const normal = new THREE.Vector3()
  let y = y0
  let spin = rng() * TAU

  while (y < H * 0.95) {
    const t = (y - y0) / (H - y0)
    const reach = firRadius(H, o.radius, y)
    const count = Math.max(3, Math.round((8.5 - 4.5 * t) * o.density))
    for (let k = 0; k < count; k++) {
      const azimuth = spin + (k / count) * TAU + (rng() - 0.5) * 0.5
      const length = reach * (0.8 + rng() * 0.3)
      const pitch0 = -0.14 + Math.pow(t, 1.5) + (rng() - 0.5) * 0.12
      const segments = Math.max(2, Math.round(length / (0.2 * scale)))
      const step = length / segments
      const cosA = Math.cos(azimuth)
      const sinA = Math.sin(azimuth)
      normal.set(cosA, 0.5, sinA).normalize()
      p.set(o.x, o.y + y, o.z)
      for (let i = 0; i < segments; i++) {
        const u = i / segments
        const pitch = pitch0 - 0.34 * Math.sin(u * Math.PI) * (1 - t) + 0.28 * u * u
        dir.set(cosA * Math.cos(pitch), Math.sin(pitch), sinA * Math.cos(pitch))
        const radial = (i + 0.5) / segments
        const occlusion = 1 - Math.min(1, radial * 1.2)
        const width = 0.37 * scale * (1 - 0.3 * u)
        const lit = o.lit ? smooth(0.3, 1, radial) : 0
        axis.copy(dir).multiplyScalar(step * 1.75)
        sprigs.add(p, axis, width, rng(), o.snow, occlusion, normal, lit, i === segments - 1 ? 1 : 0)
        if (i > 0 || segments < 3) {
          for (const side of [-1, 1]) {
            const a2 = azimuth + side * (0.85 + rng() * 0.35)
            const pitch2 = pitch - 0.1 - rng() * 0.15
            const l2 = step * (1.9 - 0.7 * u) * (0.8 + rng() * 0.4)
            axis.set(Math.cos(a2) * Math.cos(pitch2), Math.sin(pitch2), Math.sin(a2) * Math.cos(pitch2)).multiplyScalar(l2)
            sprigs.add(p, axis, width * 0.9, rng(), o.snow, occlusion, normal, lit, 1)
          }
        }
        p.addScaledVector(dir, step)
      }
      tips.push({ p: p.clone(), out: new THREE.Vector3(cosA, 0, sinA), t })
    }
    y += ((0.2 - 0.09 * t) * scale * (0.9 + rng() * 0.2)) / Math.sqrt(o.density)
    spin += 2.4
  }

  // 顶上的主梢
  p.set(o.x, o.y + H * 0.88, o.z)
  axis.set(0, H * 0.14, 0)
  normal.set(0, 1, 0)
  sprigs.add(p, axis, 0.2 * scale, rng(), o.snow, 0, normal, o.lit ? 1 : 0, 1)
  return tips
}

/** 枝头的积雪。点一下树，附近的雪会被抖掉，过一会儿再积回来 */
export class SnowClumps {
  readonly mesh: THREE.Mesh
  private positions: THREE.Vector3[]
  private scale: Float32Array
  private attribute: THREE.InstancedBufferAttribute

  constructor(positions: THREE.Vector3[], sizes: number[], map: THREE.Texture, lighting: Lighting) {
    this.positions = positions
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2))
    geometry.setIndex([0, 1, 2, 2, 1, 3])
    const at = new Float32Array(positions.length * 4)
    positions.forEach((p, i) => at.set([p.x, p.y, p.z, sizes[i]], i * 4))
    geometry.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4))
    this.scale = new Float32Array(positions.length).fill(1)
    this.attribute = new THREE.InstancedBufferAttribute(this.scale, 1)
    geometry.setAttribute('aScale', this.attribute)
    geometry.instanceCount = positions.length

    const material = new THREE.ShaderMaterial({
      uniforms: { ...lighting, uMap: { value: map } },
      vertexShader: `
        attribute vec4 aAt;
        attribute float aScale;
        varying vec2 vUv;
        varying float vDist;
        void main() {
          vUv = uv;
          vec4 mv = viewMatrix * vec4(aAt.xyz, 1.0);
          mv.xy += position.xy * aAt.w * aScale * vec2(1.0, 0.62);
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uMoonColor;
        uniform vec3 uSkyColor;
        uniform vec3 uWarm;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec2 vUv;
        varying float vDist;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          if (tex.a < 0.5) discard;
          vec3 col = tex.rgb * (uSkyColor * 1.4 + uMoonColor * 0.9 + uWarm * 0.45);
          ${FOG}
          gl_FragColor = vec4(col, 1.0);
          ${TONE}
        }
      `,
    })
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.frustumCulled = false
  }

  /** 抖掉 center 附近的雪，返回被抖掉的位置 */
  shake(center: THREE.Vector3, radius: number): THREE.Vector3[] {
    const fallen: THREE.Vector3[] = []
    this.positions.forEach((p, i) => {
      if (this.scale[i] > 0.6 && p.distanceTo(center) < radius) {
        this.scale[i] = 0
        fallen.push(p)
      }
    })
    if (fallen.length) this.attribute.needsUpdate = true
    return fallen
  }

  update(dt: number) {
    let changed = false
    for (let i = 0; i < this.scale.length; i++) {
      if (this.scale[i] < 1) {
        this.scale[i] = Math.min(1, this.scale[i] + dt * 0.09)
        changed = true
      }
    }
    if (changed) this.attribute.needsUpdate = true
  }
}

const BAUBLE_COLORS = [0xd01c2a, 0xd01c2a, 0xe6ad30, 0xe6ad30, 0xe6ad30, 0xe8eef2, 0xe8eef2, 0x18906a, 0x2f6fd6, 0xd01c2a]

/** 挂饰：有反光的玻璃球，挂在枝梢上，会随风微微晃，点一下荡起来 */
export class Baubles {
  readonly balls: THREE.InstancedMesh
  readonly caps: THREE.InstancedMesh
  private items: {
    anchor: THREE.Vector3
    axis: THREE.Vector3
    radius: number
    length: number
    angle: number
    speed: number
    phase: number
  }[] = []
  private matrix = new THREE.Matrix4()
  private rotation = new THREE.Quaternion()
  private offset = new THREE.Vector3()
  private size = new THREE.Vector3()

  constructor(tips: Tip[], count: number, seed: number) {
    const rng = seeded(seed)
    const chosen: Tip[] = []
    const pool = tips.filter((tip) => tip.t > 0.02 && tip.t < 0.9)
    // 随机挑，但彼此不能挨得太近
    for (let tries = 0; tries < 4000 && chosen.length < count; tries++) {
      const tip = pool[Math.floor(rng() * pool.length)]
      if (chosen.every((other) => other.p.distanceTo(tip.p) > 0.34)) chosen.push(tip)
    }
    this.balls = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 24, 16),
      // 不做成纯镜面：留一点漫反射，夜里才不会只映出一片黑
      new THREE.MeshStandardMaterial({ metalness: 0.72, roughness: 0.2, envMapIntensity: 4.2 }),
      chosen.length,
    )
    this.caps = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.3, 0.34, 0.34, 10),
      new THREE.MeshStandardMaterial({ color: 0xd9b45a, metalness: 1, roughness: 0.35 }),
      chosen.length,
    )
    const color = new THREE.Color()
    chosen.forEach((tip, i) => {
      const radius = 0.058 + rng() * 0.034
      this.items.push({
        anchor: tip.p.clone().addScaledVector(tip.out, -0.04),
        axis: tip.out,
        radius,
        length: 0.05 + rng() * 0.05,
        angle: 0,
        speed: 0,
        phase: rng() * TAU,
      })
      this.balls.setColorAt(i, color.setHex(BAUBLE_COLORS[Math.floor(rng() * BAUBLE_COLORS.length)]))
    })
    this.balls.frustumCulled = false
    this.caps.frustumCulled = false
    this.update(0, 0, 0)
  }

  /** 推一下第 index 个挂饰，旁边的也跟着晃 */
  nudge(index: number) {
    const hit = this.items[index]
    for (const item of this.items) {
      const d = item.anchor.distanceTo(hit.anchor)
      if (d < 0.9) item.speed += (item === hit ? 7 : 3.2 * (1 - d / 0.9)) * (Math.random() < 0.5 ? -1 : 1)
    }
  }

  /** 晃动 center 附近的所有挂饰 */
  shake(center: THREE.Vector3, radius: number) {
    for (const item of this.items) {
      const d = item.anchor.distanceTo(center)
      if (d < radius) item.speed += 4.5 * (1 - d / radius) * (Math.random() < 0.5 ? -1 : 1)
    }
  }

  position(index: number): THREE.Vector3 {
    const item = this.items[index]
    return item.anchor.clone().setY(item.anchor.y - item.length - item.radius)
  }

  update(dt: number, t: number, wind: number) {
    this.items.forEach((item, i) => {
      // 阻尼摆
      item.speed += (-item.angle * 42 - item.speed * 1.5) * dt
      item.angle += item.speed * dt
      const angle = item.angle + 0.03 * Math.sin(t * 1.3 + item.phase) + wind * 0.0012
      this.rotation.setFromAxisAngle(item.axis, angle)
      this.offset.set(0, -(item.length + item.radius), 0).applyQuaternion(this.rotation).add(item.anchor)
      this.balls.setMatrixAt(i, this.matrix.compose(this.offset, this.rotation, this.size.setScalar(item.radius)))
      this.offset.set(0, -item.length - item.radius * 0.05, 0).applyQuaternion(this.rotation).add(item.anchor)
      this.caps.setMatrixAt(i, this.matrix.compose(this.offset, this.rotation, this.size.setScalar(item.radius * 0.62)))
    })
    this.balls.instanceMatrix.needsUpdate = true
    this.caps.instanceMatrix.needsUpdate = true
  }
}

const BULB_COLORS = [0xffd9a0, 0xff5a4a, 0xffd9a0, 0x58d68a, 0xffd9a0, 0x5aa0ff, 0xffb23e]
export const LIGHT_MODES = ['闪烁', '流水', '呼吸', '常亮'] as const

/** 一圈圈绕在树上的灯串 */
export class LightString {
  readonly group = new THREE.Group()
  mode = 0
  /** 被点到之后短暂地全部亮起 */
  boost = 0
  /** 整体亮度。零点前的最后几秒，灯暗下去 */
  dim = 1
  /** 从树脚往上亮到哪里了（0 到 1）。零点那一刻，灯盘旋着从树脚一路亮到树顶 */
  reveal = 1
  /** 节日当天：流光溢彩，不理会访客选的模式 */
  festive = false
  private bulbs: THREE.InstancedMesh
  private glow: THREE.Points
  private glowColor: Float32Array
  private base: THREE.Color[] = []
  private phase: number[] = []
  private speed: number[] = []
  private scale = { value: 1 }
  private color = new THREE.Color()

  constructor(height: number, radius: number, baseY: number, map: THREE.Texture, seed: number) {
    const rng = seeded(seed)
    const bottom = height * 0.1
    const top = height * 0.93
    const turns = 8.5
    const wire: THREE.Vector3[] = []
    const spots: THREE.Vector3[] = []
    let travelled = 0
    for (let theta = 0; theta < turns * TAU; theta += 0.02) {
      const y = bottom + ((top - bottom) * theta) / (turns * TAU)
      const r = firRadius(height, radius, y) * 0.93
      const p = new THREE.Vector3(Math.cos(theta) * r, baseY + y - 0.03 * Math.abs(Math.sin(theta * 2.5)), Math.sin(theta) * r)
      wire.push(p)
      travelled += r * 0.02
      if (travelled >= 0.15) {
        travelled -= 0.15
        spots.push(p.clone().setY(p.y - 0.02 + (rng() - 0.5) * 0.04))
      }
    }

    this.group.add(
      new THREE.Line(new THREE.BufferGeometry().setFromPoints(wire), new THREE.LineBasicMaterial({ color: 0x07140d })),
    )
    this.bulbs = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.02, 8, 6),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      spots.length,
    )
    const matrix = new THREE.Matrix4()
    const position = new Float32Array(spots.length * 3)
    spots.forEach((p, i) => {
      this.bulbs.setMatrixAt(i, matrix.makeTranslation(p.x, p.y, p.z))
      position.set([p.x, p.y, p.z], i * 3)
      this.base.push(new THREE.Color(BULB_COLORS[i % BULB_COLORS.length]))
      this.phase.push(rng() * TAU)
      this.speed.push(1.2 + rng() * 2.4)
      this.bulbs.setColorAt(i, this.base[i])
    })
    this.bulbs.frustumCulled = false
    this.group.add(this.bulbs)

    this.glowColor = new Float32Array(spots.length * 3)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('aColor', new THREE.BufferAttribute(this.glowColor, 3))
    this.glow = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: map }, uScale: this.scale },
        vertexShader: `
          attribute vec3 aColor;
          uniform float uScale;
          varying vec3 vColor;
          void main() {
            vColor = aColor;
            vec4 mv = viewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = min(0.34 * uScale / max(0.1, -mv.z), 80.0);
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
    this.glow.frustumCulled = false
    this.glow.renderOrder = 3
    this.group.add(this.glow)
  }

  /** 推进一帧，把此刻的平均光色写进 warm */
  update(dt: number, t: number, pointScale: number, warm: THREE.Color) {
    this.scale.value = pointScale
    this.boost = Math.max(0, this.boost - dt * 1.3)
    const count = this.base.length
    let r = 0
    let g = 0
    let b = 0
    for (let i = 0; i < count; i++) {
      let level: number
      if (this.festive) {
        // 一道道光追着往上跑，中间夹着零星的闪光
        level = 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.sin(i * 0.45 - t * 6.5), 2)
        if (Math.sin(t * this.speed[i] * 3 + this.phase[i]) > 0.93) level += 0.5
      } else if (this.mode === 0) level = 0.1 + 0.9 * Math.pow(0.5 + 0.5 * Math.sin(t * this.speed[i] + this.phase[i]), 2.2)
      else if (this.mode === 1) level = 0.06 + 0.94 * Math.pow(0.5 + 0.5 * Math.sin(i * 0.3 - t * 4.2), 3)
      else if (this.mode === 2) level = 0.12 + 0.88 * (0.5 + 0.5 * Math.sin(t * 1.5 + ((i % BULB_COLORS.length) * TAU) / BULB_COLORS.length))
      else level = 0.85
      level = Math.min(1.25, level + this.boost)
      // 还没亮到的不亮；正在点亮的那一小段格外亮
      if (i > this.reveal * count) level = 0
      else if (this.reveal < 1 && i > (this.reveal - 0.05) * count) level = 1.7
      level *= this.dim
      const base = this.base[i]
      this.bulbs.setColorAt(i, this.color.copy(base).multiplyScalar(0.25 + level * 3.2))
      this.glowColor[i * 3] = base.r * level * 0.4
      this.glowColor[i * 3 + 1] = base.g * level * 0.4
      this.glowColor[i * 3 + 2] = base.b * level * 0.4
      r += base.r * level
      g += base.g * level
      b += base.b * level
    }
    this.bulbs.instanceColor!.needsUpdate = true
    this.glow.geometry.attributes.aColor.needsUpdate = true
    warm.setRGB(r / count, g / count, b / count)
  }
}

/** 斜挂在树上的一串金色珠链 */
export function beadGarland(height: number, radius: number, baseY: number, spacing: number): THREE.InstancedMesh {
  const spots: THREE.Vector3[] = []
  const bottom = height * 0.14
  const top = height * 0.88
  const turns = 5.5
  let travelled = 0
  for (let theta = 0; theta < turns * TAU; theta += 0.01) {
    const y = bottom + ((top - bottom) * theta) / (turns * TAU)
    const r = firRadius(height, radius, y) * 0.99
    travelled += r * 0.01
    if (travelled < spacing) continue
    travelled -= spacing
    // 每隔一段垂下去一点，像真的搭在枝条上
    const sag = 0.09 * Math.pow(Math.abs(Math.sin(theta * 3)), 0.7)
    spots.push(new THREE.Vector3(Math.cos(-theta + 1) * r, baseY + y - sag, Math.sin(-theta + 1) * r))
  }
  const beads = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.02, 1),
    new THREE.MeshStandardMaterial({ color: 0xe2b040, metalness: 1, roughness: 0.3, envMapIntensity: 1.8 }),
    spots.length,
  )
  const matrix = new THREE.Matrix4()
  spots.forEach((p, i) => beads.setMatrixAt(i, matrix.makeTranslation(p.x, p.y, p.z)))
  beads.frustumCulled = false
  return beads
}

/** 树顶的星：两片五角星十字交叉，从哪边看都是星形 */
export function treeStar(size: number): THREE.Group {
  const shape = new THREE.Shape()
  for (let k = 0; k < 10; k++) {
    const angle = Math.PI / 2 + (k * Math.PI) / 5
    const r = k % 2 ? size * 0.42 : size
    if (k === 0) shape.moveTo(Math.cos(angle) * r, Math.sin(angle) * r)
    else shape.lineTo(Math.cos(angle) * r, Math.sin(angle) * r)
  }
  shape.closePath()
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: size * 0.16,
    bevelEnabled: true,
    bevelThickness: size * 0.12,
    bevelSize: size * 0.1,
    bevelSegments: 2,
  })
  geometry.center()
  const material = new THREE.MeshStandardMaterial({
    color: 0xffd36b,
    metalness: 1,
    roughness: 0.28,
    emissive: 0xffb23e,
    emissiveIntensity: 0.8,
  })
  const group = new THREE.Group()
  const front = new THREE.Mesh(geometry, material)
  const cross = new THREE.Mesh(geometry, material)
  cross.rotation.y = Math.PI / 2
  group.add(front, cross)
  return group
}
