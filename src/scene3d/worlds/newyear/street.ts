import * as THREE from 'three'
import { TAU, TONE, glowPoints, polar } from '../../common'
import { litTree } from '../../props'
import { AIR, QUAY } from './facade'
import { RIVER, SHORE, WHEEL_AT, apart } from './layout'
import type { Shared } from './shared'

// 湖岸：石砌的驳岸、沿湖的步道和马路、路灯、缠着灯串的行道树、来来往往的车

const LAMPS = 190
/** 从河口的一边绕到另一边，岸有多长（弧度），从哪里开始 */
const FROM = RIVER.at + RIVER.half
const ARC = TAU - RIVER.half * 2

/** 地面：路灯在步道上投下一圈一圈的暖光，马路两边堆着扫开的雪 */
function groundMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vWorld;
      ${AIR}
      void main() {
        float inland = length(vWorld.xz) - ${SHORE.toFixed(1)};
        float along = abs(fract(atan(vWorld.x, vWorld.z) / 6.2831853 * ${LAMPS.toFixed(1)} + 0.5) - 0.5) * ${((TAU * SHORE) / LAMPS).toFixed(3)};
        float dist = distance(cameraPosition, vWorld);
        float px = fwidth(inland) + 0.0001;
        // 步道、马路，再往里是楼前的空地
        float road = smoothstep(3.6 - px, 3.6 + px, inland) * (1.0 - smoothstep(11.6 - px, 11.6 + px, inland));
        vec3 base = mix(vec3(0.16, 0.15, 0.16), vec3(0.055, 0.058, 0.07), road);
        // 路边的积雪
        vec2 off = vec2(inland - 3.7, inland - 11.7);
        float bank = exp(-off.x * off.x * 5.0) + exp(-off.y * off.y * 3.0);
        base = mix(base, vec3(0.42, 0.45, 0.56), min(bank, 1.0) * 0.8);
        float pool = exp(-(along * along * 0.32 + (inland - 1.2) * (inland - 1.2) * 0.2));
        vec3 col = base * vec3(0.09, 0.1, 0.17) + base * vec3(1.0, 0.62, 0.3) * (pool * 2.4 + 0.28);
        // 楼与楼之间透出来的街光
        col += base * vec3(1.0, 0.5, 0.2) * 0.25 * smoothstep(10.0, 30.0, inland);
        gl_FragColor = vec4(throughAir(col, dist, 0.0), 1.0);
        ${TONE}
      }
    `,
  })
}

export function buildStreet({ low, rng, dot, steady, twinkle, uniforms }: Shared) {
  const group = new THREE.Group()
  const stone = new THREE.MeshStandardMaterial({ color: 0x2a2d3a, roughness: 0.9, side: THREE.DoubleSide })

  // ---------- 岸：河口那一段是断开的 ----------
  const land = new THREE.Mesh(new THREE.RingGeometry(SHORE, 430, 144, 1, FROM - Math.PI / 2, ARC).rotateX(-Math.PI / 2), groundMaterial())
  land.position.y = QUAY
  const quay = new THREE.Mesh(new THREE.CylinderGeometry(SHORE, SHORE, QUAY + 1, 144, 1, true, FROM, ARC), stone)
  quay.position.y = (QUAY - 1) / 2
  // 驳岸顶上一道灯带，映在水里是一条连着的光
  const strip = new THREE.Mesh(
    new THREE.CylinderGeometry(SHORE - 0.06, SHORE - 0.06, 0.26, 144, 1, true, FROM, ARC),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.92, 0.42), side: THREE.BackSide }),
  )
  strip.position.y = QUAY - 0.32
  group.add(land, quay, strip)
  for (const side of [-1, 1]) {
    const angle = RIVER.at + side * RIVER.half
    const bank = new THREE.Mesh(new THREE.PlaneGeometry(430 - SHORE, QUAY + 1), stone)
    bank.position.copy(polar(angle, (430 + SHORE) / 2, (QUAY - 1) / 2))
    bank.rotation.y = angle - Math.PI / 2
    group.add(bank)
    // 沿河的路灯
    for (let r = SHORE + 6; r < 400; r += 9) steady.push({ p: polar(angle + (side * 1.5) / r, r, QUAY + 3), color: 0xffc27a, size: 2 })
  }

  // ---------- 沿湖的路灯 ----------
  for (let k = 0; k < LAMPS; k++) {
    const angle = (k / LAMPS) * TAU
    if (apart(angle, RIVER.at) > RIVER.half + 0.01) steady.push({ p: polar(angle, SHORE + 1.2, QUAY + 3.4), color: 0xffc27a, size: 1.9 })
  }

  // ---------- 行道树：冬天光秃秃的枝条上缠满了灯串 ----------
  // 先长出三棵样子不同的，再转个角度、缩放一下种下去
  const samples = Array.from({ length: 3 }, () => litTree(rng, 1.5, low ? 0.7 : 0.42))
  const twigs: THREE.Vector3[] = []
  const trees = low ? 40 : 96
  for (let k = 0; k < trees; k++) {
    const angle = ((k + rng() * 0.6) / trees) * TAU
    if (apart(angle, RIVER.at) < RIVER.half + 0.03 || apart(angle, WHEEL_AT) < 0.075) continue
    const sample = samples[k % samples.length]
    const place = new THREE.Matrix4().compose(
      polar(angle, SHORE + 3, QUAY),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * TAU),
      new THREE.Vector3(1, 1, 1).multiplyScalar(0.9 + rng() * 0.4),
    )
    const color = k % 5 === 0 ? 0xbcd8ff : 0xffcf8a
    for (const p of sample.twigs) twigs.push(p.clone().applyMatrix4(place))
    for (const p of sample.lights) twinkle.push({ p: p.clone().applyMatrix4(place), color, size: 0.62 })
  }
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(twigs), new THREE.LineBasicMaterial({ color: 0x4a3420 })))

  // ---------- 马路上的车：逆着镜头看过去，一边是白色的前灯，一边是红色的尾灯 ----------
  const cars = Array.from({ length: low ? 44 : 110 }, (_, i) => ({ at: rng() * ARC, speed: 9 + rng() * 7, lane: i % 2 ? 1 : -1 }))
  const traffic = glowPoints(
    cars.map((car) => ({ p: new THREE.Vector3(), color: car.lane > 0 ? 0xfff2dc : 0xff3020, size: 1.5 })),
    dot,
    uniforms,
  )
  group.add(traffic)
  const place = traffic.geometry.attributes.position
  return {
    group,
    update(dt: number) {
      cars.forEach((car, i) => {
        const r = SHORE + (car.lane > 0 ? 5.6 : 9.4)
        // 开到河口就从另一头再开进来
        car.at = (car.at + ((car.speed * car.lane) / r) * dt + ARC) % ARC
        const a = FROM + car.at
        place.setXYZ(i, Math.sin(a) * r, QUAY + 0.8, Math.cos(a) * r)
      })
      place.needsUpdate = true
    },
  }
}
