import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, TONE, UNREFLECTED, glowSprite, polar, stick } from '../../common'
import { PALETTES, buildHead, buildPearl, buildTail, dragonSkin, type Palette, type Tint } from './dragonhead'
import { GROUND } from './layout'

// 舞龙：一条龙灯追着龙珠，绕着塔跑。龙身是一整条里面点着灯的绸布，画着鳞；每隔几节有一个举着杆子的人。
// 龙头、龙尾、龙珠怎么塑在 dragonhead.ts

/** 龙身多长、多粗，和绕塔跑的圈有多大 */
const LENGTH = 31
const GIRTH = 0.98
const TRACK = 17.6
/** 龙平时在离地多高的地方游，上下起伏多少 */
const FLIGHT = GROUND + 4
const DIP = 0.95
const HOLDERS = 11
/** 龙头比塑的时候放大多少：头比身子大一圈才威风，也才看得清 */
const HEAD_SCALE = 1.34

/** 龙身从头到尾 u 处有多粗：脖子略细，往后鼓起来，再一路收到尾巴尖。龙身的着色器里有一份一样的算式 */
const girth = (u: number) => GIRTH * Math.min(1, 0.86 + u * 2) * (1 - 0.84 * Math.pow(u, 2.6))

/** 龙身上离起点 d 远的一点在哪里：一边绕圈，一边上下左右地游。龙身的着色器里有一份一样的算式 */
const along = (d: number, out: THREE.Vector3) => out.copy(polar(d / TRACK, TRACK + 1.1 * Math.sin(d * 0.28), FLIGHT + DIP * Math.sin(d * 0.43)))
const ALONG = `
  vec3 along(float d) {
    float a = d / ${TRACK.toFixed(2)};
    float r = ${TRACK.toFixed(2)} + 1.1 * sin(d * 0.28);
    return vec3(sin(a) * r, ${FLIGHT.toFixed(2)} + ${DIP.toFixed(2)} * sin(d * 0.43), cos(a) * r);
  }
`

/** 顶点属于龙身的哪一部分 */
const PART = { skin: 0, crest: 1, fringe: 2 } as const

/**
 * 龙身：一根管子，从龙头后面一直到尾巴尖。每一节在哪里由显卡按 along 算，每帧只要告诉它跑到哪了。
 * 背上竖着一排火焰似的脊鳍，肚子两边垂着流苏
 */
function dragonBody({ skin, deep, gold, jade, fur, flame }: Palette, time: { value: number }, travelled: { value: number }, low: boolean): THREE.Mesh {
  const rings = low ? 150 : 260
  const sides = low ? 14 : 20
  // 每个顶点：从头到尾走了几成、绕身子的角度（背上是 0）、离身子多远（0 到 1）、哪一部分
  const position: number[] = []
  const part: number[] = []
  const index: number[] = []
  const put = (u: number, around: number, out: number, kind: number) => {
    position.push(u, around, out)
    part.push(kind)
  }
  for (let i = 0; i <= rings; i++) {
    for (let k = 0; k <= sides; k++) put(i / rings, (k / sides) * TAU, 0, PART.skin)
    if (i === rings) break
    for (let k = 0; k < sides; k++) {
      const v = i * (sides + 1) + k
      index.push(v, v + 1, v + sides + 1, v + sides + 1, v + 1, v + sides + 2)
    }
  }
  /** 沿着身子的一条带子：around 处贴着身子，外沿的高低按 edge 里的花样重复 */
  const ribbon = (around: number, count: number, edge: readonly number[], kind: number) => {
    const base = part.length
    const steps = count * edge.length
    for (let i = 0; i <= steps; i++) {
      put(i / steps, around, 0, kind)
      put(i / steps, around, edge[i % edge.length], kind)
      if (i < steps) {
        const v = base + i * 2
        index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3)
      }
    }
  }
  // 脊鳍：一片片往后倒的火焰，慢慢抬起来，到尖上陡然落下
  ribbon(0, low ? 40 : 52, [0.2, 0.46, 0.8, 1, 0.42], PART.crest)
  // 流苏：剪成一缕一缕的
  for (const side of [-1, 1]) ribbon(Math.PI + side * 1.16, low ? 90 : 190, [0.35, 1], PART.fringe)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('aKind', new THREE.Float32BufferAttribute(part, 1))
  geometry.setIndex(index)
  const tone = (tint: Tint) => ({ value: new THREE.Vector3(...tint) })
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { uTime: time, uTravelled: travelled, uSkin: tone(skin), uDeep: tone(deep), uGold: tone(gold), uJade: tone(jade), uFur: tone(fur), uFlame: tone(flame) },
      vertexShader: `
        attribute float aKind;
        uniform float uTime;
        uniform float uTravelled;
        varying vec3 vAt;
        varying float vKind;
        varying vec3 vNormal;
        varying vec3 vView;
        varying vec3 vBack;
        ${ALONG}
        void main() {
          float u = position.x;
          float s = u * ${LENGTH.toFixed(2)};
          float d = uTravelled - 0.3 - s;
          vec3 middle = along(d);
          vec3 ahead = normalize(along(d + 0.1) - along(d - 0.1));
          vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), ahead));
          vec3 top = cross(ahead, side);
          float thick = ${GIRTH.toFixed(2)} * min(1.0, 0.86 + u * 2.0) * (1.0 - 0.84 * pow(u, 2.6));
          // 一节一节的竹圈把绸布撑起来，圈和圈之间微微凹进去
          thick *= 0.955 + 0.045 * abs(sin(s * 2.2));
          vec3 out_ = side * sin(position.y) + top * cos(position.y);
          vec3 p = middle + out_ * thick * (cos(position.y) < 0.0 ? 0.88 : 1.0);
          vec3 n = out_;
          if (aKind > 1.5) {
            // 流苏：从腰上垂下来，一跑就往后荡
            float hang = position.z * (0.14 + 0.3 * thick);
            p += vec3(0.0, -hang, 0.0) + side * sin(position.y) * hang * 0.35 - ahead * hang * (0.45 + 0.25 * sin(uTime * 5.0 + s * 2.0));
          } else if (aKind > 0.5) {
            // 脊鳍往后倒，左右轻轻地摆
            float tall = position.z * (0.26 + thick * 0.72);
            p += top * tall - ahead * tall * 0.75 + side * sin(uTime * 6.0 + s * 1.6) * 0.09 * position.z;
            n = side;
          }
          vAt = position;
          vKind = aKind;
          vNormal = mat3(viewMatrix) * n;
          // 往尾巴去的方向：鳞片的边沿就朝着这边翘
          vBack = mat3(viewMatrix) * -ahead;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vView = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uSkin;
        uniform vec3 uDeep;
        uniform vec3 uGold;
        uniform vec3 uJade;
        uniform vec3 uFur;
        uniform vec3 uFlame;
        varying vec3 vAt;
        varying float vKind;
        varying vec3 vNormal;
        varying vec3 vView;
        varying vec3 vBack;
        void main() {
          vec3 n = normalize(vNormal + vec3(0.00001));
          vec3 v = normalize(vView);
          if (dot(n, v) < 0.0) n = -n;
          float s = vAt.x * ${LENGTH.toFixed(2)};
          float gloss = 0.25;
          vec3 col;
          if (vKind > 1.5) {
            col = mix(uGold * 0.7, uFur, vAt.z);
          } else if (vKind > 0.5) {
            // 脊鳍：石绿的根，火红的身，描金的尖
            col = mix(uJade, uFlame, smoothstep(0.08, 0.34, vAt.z));
            col = mix(col, uGold * 1.1, smoothstep(0.5, 0.86, vAt.z));
          } else {
            float around = vAt.y / 6.2831853;
            float belly = abs(around - 0.5);
            // 鳞：一行压着一行，每片的圆头朝着尾巴，盖住后面一行的根
            vec2 cell = vec2(around * 13.0, s * 1.9);
            float row = floor(cell.y);
            float d = 9.0;
            vec2 f = vec2(0.0);
            for (int k = 1; k >= 0; k--) {
              float r = row - float(k);
              vec2 g = vec2(fract(cell.x + mod(r, 2.0) * 0.5) - 0.5, (cell.y - r) / 1.42);
              float e = length(vec2(g.x * 1.9, g.y));
              if (e < 1.0) { d = e; f = g; break; }
            }
            float px = fwidth(cell.y);
            // 远了一片鳞没几个像素，细节收起来只留平均的颜色，不然会闪
            float fine = 1.0 - smoothstep(0.28, 0.85, px);
            bool under = d > 1.0;
            float rim = under ? 0.0 : smoothstep(0.83 - px, 0.9, d);
            // 背上深，两侧亮
            vec3 silk = mix(uSkin, uSkin * 0.5 + uDeep * 0.5, smoothstep(0.2, 0.02, abs(around - 0.0)) + smoothstep(0.8, 0.98, around));
            vec3 plate = under ? uDeep : silk * (0.5 + 0.95 * d);
            // 每片鳞正中一道细细的金线
            plate = mix(plate, uGold, (1.0 - smoothstep(0.02, 0.05, abs(f.x))) * (1.0 - smoothstep(0.45, 0.6, f.y)) * (under ? 0.0 : 0.5));
            plate = mix(plate, uGold, rim * 0.92);
            col = mix(silk * 0.96 + uGold * 0.06, plate, fine);
            // 鳞片朝尾巴的一头翘起来：法线跟着歪一点，每片都有自己的高光
            n = normalize(n + normalize(vBack) * (under ? -0.3 : 0.42 * (d - 0.45)) * fine);
            gloss = 0.6;
            // 肚皮：一节节的横甲，两边各一道金边
            float seam = abs(fract(s * 1.3) - 0.5) * 2.0;
            vec3 armour = mix(uGold * 0.78 + uFur * 0.2, uFlame * 0.55, smoothstep(0.7, 0.95, seam));
            col = mix(armour, col, smoothstep(0.165, 0.175, belly));
            col = mix(col, uGold, (1.0 - smoothstep(0.014, 0.024, abs(belly - 0.18))));
          }
          // 和龙头一样的打光：里面透出来的一半，外面照上去的一半
          vec3 l = vec3(-0.41, 0.74, 0.53);
          float key = max(dot(n, l), 0.0);
          float edge = 1.0 - max(dot(n, v), 0.0);
          col *= (0.36 + 0.7 * key + 0.12 * n.y) * (1.0 - 0.25 * edge);
          col += vec3(1.0, 0.36, 0.1) * edge * edge * edge * 0.16;
          float shine = max(dot(reflect(-l, n), v), 0.0);
          shine *= shine;
          shine *= shine;
          shine *= shine;
          shine *= shine;
          col += vec3(1.0, 0.82, 0.55) * shine * gloss * 0.4;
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

/** 举龙的人用的颜色：朝上的面亮，朝下的面暗 */
function painted(geometry: THREE.BufferGeometry, tint: Tint): THREE.BufferGeometry {
  const { normal } = geometry.attributes
  const color = new Float32Array(normal.count * 3)
  for (let i = 0; i < normal.count; i++) {
    const light = 0.72 + 0.28 * normal.getY(i)
    color.set([tint[0] * light, tint[1] * light, tint[2] * light], i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
  return geometry
}

/**
 * 一条龙灯。golden：金龙（平时是红龙）；lead：出场时在跑道上领先多少，两条龙错开半圈才不会叠在一起
 */
export function buildDragon(dot: THREE.Texture, time: { value: number }, low: boolean, golden = false, lead = 0) {
  const group = new THREE.Group()
  const palette = golden ? PALETTES.gold : PALETTES.red
  const travelled = { value: lead }
  /** 嘴张开多大（弧度） */
  const jaw = { value: 0.3 }
  const skin = dragonSkin(time, jaw)
  const body = dragonBody(palette, time, travelled, low)
  const head = new THREE.Mesh(buildHead(palette, low), skin)
  head.scale.setScalar(HEAD_SCALE)
  const tail = new THREE.Mesh(buildTail(palette), skin)
  const pearl = new THREE.Mesh(buildPearl(palette), skin)
  const halo = glowSprite(dot, 0xff9a3a, 0.36, 5)
  const orb = new THREE.Group()
  orb.add(pearl, halo)

  // 举杆子的人，和他们手里的杆子（最后一个举的是龙珠）。上衣和裤脚都是一身喜庆的颜色
  const dark = new THREE.MeshLambertMaterial({ color: 0x4a2a18, emissive: 0x140a05 })
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 5), dark, HOLDERS + 1)
  const suit: Tint = golden ? [0.5, 0.3, 0.05] : [0.5, 0.045, 0.03]
  const { gold } = palette
  const figure = mergeGeometries([
    painted(new THREE.CylinderGeometry(0.19, 0.27, 0.66, 7).translate(0, 1.12, 0), suit),
    painted(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 7).translate(0, 0.84, 0), gold),
    painted(new THREE.SphereGeometry(0.16, 8, 6).translate(0, 1.64, 0), [0.32, 0.2, 0.13]),
    painted(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 8).translate(0, 1.72, 0), gold),
    // 两只手举着杆子
    painted(stick(new THREE.Vector3(-0.2, 1.36, 0), new THREE.Vector3(-0.04, 1.72, 0.3), 0.07, 0.05, 5), suit),
    painted(stick(new THREE.Vector3(0.2, 1.36, 0), new THREE.Vector3(0.04, 1.52, 0.32), 0.07, 0.05, 5), suit),
    // 迈开的两条腿
    painted(stick(new THREE.Vector3(-0.1, 0.84, 0), new THREE.Vector3(-0.12, 0.04, 0.3), 0.1, 0.07, 5), [0.4, 0.28, 0.12]),
    painted(stick(new THREE.Vector3(0.1, 0.84, 0), new THREE.Vector3(0.12, 0.04, -0.3), 0.1, 0.07, 5), [0.4, 0.28, 0.12]),
  ])
  const holders = new THREE.InstancedMesh(figure, new THREE.MeshBasicMaterial({ vertexColors: true }), HOLDERS + 1)
  poles.frustumCulled = holders.frustumCulled = false

  // 点得到的范围：罩住龙头的一个看不见的球
  const hit = new THREE.Mesh(new THREE.SphereGeometry(3.6, 8, 6), new THREE.MeshBasicMaterial())
  hit.visible = false
  group.add(body, head, tail, orb, poles, holders, hit)
  // 岛挡着，水里照不见
  for (const mesh of [body, head, tail, pearl, halo, poles, holders]) mesh.layers.set(UNREFLECTED)

  const matrix = new THREE.Matrix4()
  const upright = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const size = new THREE.Vector3()
  const p = new THREE.Vector3()
  const q = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  const toEye = new THREE.Vector3()
  /** 嘴里：喷火星的地方 */
  const mouth = new THREE.Vector3()
  /** 第 index 个人举着 at 处的那一节，跟着往前跑，脚下一颠一颠的 */
  const carry = (index: number, at: THREE.Vector3, d: number, t: number) => {
    const hop = 0.13 * Math.abs(Math.sin(t * 6.2 + index * 1.7))
    poles.setMatrixAt(index, matrix.compose(q.set(at.x, (at.y + GROUND + 1.3) / 2, at.z), upright.identity(), size.set(1, at.y - GROUND - 1.3, 1)))
    // 人在杆子后面一步，脸朝着跑的方向
    along(d + 0.6, ahead)
    upright.setFromAxisAngle(up, Math.atan2(ahead.x - at.x, ahead.z - at.z))
    q.set(at.x, 0, at.z).addScaledVector(ahead.sub(at).setY(0).normalize(), -0.3).setY(GROUND + hop)
    holders.setMatrixAt(index, matrix.compose(q, upright, size.setScalar(1)))
  }
  let rush = 0
  let roar = 0

  return {
    group,
    hit,
    /** 龙嘴此刻在哪里 */
    mouth,
    /** 喝一声彩：龙跑得快一阵，张大了嘴吼一声。power 越大跑得越久 */
    cheer(power = 1) {
      rush = Math.max(rush, power)
      roar = 1
    },
    /** eye 是镜头的位置：龙头跑到看得见的一侧时，会把脸往观众这边偏 */
    update(dt: number, t: number, eye: THREE.Vector3) {
      rush *= Math.exp(-dt * 0.6)
      roar *= Math.exp(-dt * 0.9)
      travelled.value += dt * (5 + rush * 9)
      const front = travelled.value
      for (let k = 0; k < HOLDERS; k++) {
        const u = (k + 0.4) / HOLDERS
        const d = front - 0.3 - u * LENGTH
        const at = along(d, p)
        carry(k, at.setY(at.y - girth(u) * 0.84), d, t)
      }

      // 脖子接在身子前头一点，脸朝着跑的方向；在塔前面的时候往观众这边偏过来，不然一直只看得见侧脸
      along(front + 1.3, head.position)
      along(front + 2.6, ahead).sub(head.position).normalize()
      toEye.copy(eye).sub(head.position).normalize()
      const outward = (head.position.x * toEye.x + head.position.z * toEye.z) / Math.hypot(head.position.x, head.position.z)
      const look = 0.46 * THREE.MathUtils.smoothstep(outward, -0.35, 0.45)
      ahead.multiplyScalar(1 - look).addScaledVector(toEye, look)
      head.lookAt(ahead.add(head.position))
      // 一边跑一边摇头晃脑
      head.rotateY(0.13 * Math.sin(t * 2.1 + lead))
      head.rotateX(0.09 * Math.sin(t * 2.7 + lead))
      head.rotateZ(0.13 * Math.sin(t * 1.6 + lead))
      jaw.value = 0.24 + 0.09 * Math.sin(t * 2.3 + lead) + 0.28 * roar
      hit.position.copy(head.position)
      mouth.set(0, -0.2, 2.2 * HEAD_SCALE).applyQuaternion(head.quaternion).add(head.position)

      // 尾巴接在身子末端，朝着身子的方向
      along(front - 0.3 - LENGTH, tail.position)
      tail.lookAt(along(front - LENGTH + 0.6, ahead))

      const pearlAt = front + 8.4
      along(pearlAt, orb.position)
      orb.position.y += 0.7 + 0.5 * Math.sin(t * 3)
      // 火焰朝着镜头转
      orb.lookAt(eye)
      pearl.rotation.z = t * 1.4
      carry(HOLDERS, p.copy(orb.position), pearlAt, t)
      halo.material.opacity = 0.8 + 0.2 * Math.sin(t * 5)
      poles.instanceMatrix.needsUpdate = true
      holders.instanceMatrix.needsUpdate = true
    },
  }
}
