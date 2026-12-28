import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TAU, UNREFLECTED, tinted } from './common'

// 几个场景共用的小物件

/**
 * 一棵光秃秃的、缠满灯串的树：树根在原点。返回每根枝条的两端（两个一组），和灯的位置。
 * length 是树干多高，step 是灯和灯隔多远
 */
export function litTree(rng: () => number, length: number, step: number): { twigs: THREE.Vector3[]; lights: THREE.Vector3[] } {
  const twigs: THREE.Vector3[] = []
  const lights: THREE.Vector3[] = []
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, reach: number, depth: number) => {
    const to = from.clone().addScaledVector(dir, reach)
    twigs.push(from, to)
    for (let s = step * 0.5; s < reach; s += step) lights.push(from.clone().addScaledVector(dir, s))
    if (depth === 0) return
    for (let k = 0; k < 3; k++) {
      const next = dir
        .clone()
        .add(new THREE.Vector3(rng() - 0.5, rng() * 0.3, rng() - 0.5).multiplyScalar(1.5))
        .normalize()
      grow(to, next, reach * 0.74, depth - 1)
    }
  }
  grow(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), length, 2)
  return { twigs, lights }
}

export interface Person {
  at: THREE.Vector3
  tall: number
  /** 面朝哪边（绕竖轴的角度，0 是 +z）。不给就随便朝哪边 */
  facing?: number
}

/** 人的一部分：limb 是 0 的跟着身子走，-1 和 1 是左右胳膊，绕着肩膀转 */
function part(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, limb = 0): THREE.BufferGeometry {
  const done = tinted(geometry, color)
  done.setAttribute('aLimb', new THREE.BufferAttribute(new Float32Array(done.attributes.position.count).fill(limb), 1))
  done.deleteAttribute('uv')
  return done
}

/** 肩膀离身子中线多远、离地多高 */
const SHOULDER = [0.185, 1.36]

/**
 * 一群远远看去的人：大衣、帽子、围巾，有人举着胳膊。衣服和其余部分各是一批实例。
 * lamp 是场景正中（原点上方）那片灯光的颜色，朝着它的一面被照亮。
 * 返回的 cheer 是起劲的程度（0 到 1）：越大，举手的人越多，还会跟着跳起来
 */
export function makeCrowd(people: Person[], rng: () => number, time: { value: number }, lamp: THREE.Color): { group: THREE.Group; cheer: { value: number } } {
  const cheer = { value: 0 }
  const group = new THREE.Group()
  const arm = (side: number, hand: boolean) =>
    hand
      ? new THREE.OctahedronGeometry(0.07).translate(side * SHOULDER[0], SHOULDER[1] - 0.62, 0.02)
      : new THREE.CylinderGeometry(0.075, 0.062, 0.58, 5, 1, true).translate(side * SHOULDER[0], SHOULDER[1] - 0.29, 0.01)
  const clothes = mergeGeometries([
    // 大衣：上窄下宽
    part(new THREE.CylinderGeometry(0.17, 0.27, 0.98, 7, 1, true).translate(0, 0.95, 0), 0xffffff),
    part(new THREE.SphereGeometry(0.19, 7, 2, 0, TAU, 0, Math.PI / 2).scale(1, 0.55, 0.9).translate(0, 1.43, 0), 0xffffff),
    part(arm(-1, false), 0xd8d8d8, -1),
    part(arm(1, false), 0xd8d8d8, 1),
    // 毛线帽
    part(new THREE.SphereGeometry(0.17, 7, 2, 0, TAU, 0, Math.PI * 0.52).translate(0, 1.7, -0.01), 0xb0b0b0),
  ])
  const rest = mergeGeometries([
    part(new THREE.SphereGeometry(0.145, 6, 4).translate(0, 1.66, 0), 0x8a6448),
    // 围巾
    part(new THREE.CylinderGeometry(0.13, 0.16, 0.12, 7, 1, true).translate(0, 1.5, 0), 0x9a2a20),
    part(new THREE.BoxGeometry(0.12, 0.5, 0.14).translate(-0.08, 0.25, 0), 0x15161c),
    part(new THREE.BoxGeometry(0.12, 0.5, 0.14).translate(0.08, 0.25, 0), 0x15161c),
    part(arm(-1, true), 0x8a6448, -1),
    part(arm(1, true), 0x8a6448, 1),
  ])
  /** 每个人的脾气：平时胳膊抬多高、有多爱起哄 */
  const mood = new Float32Array(people.length * 2)
  people.forEach((_, i) => mood.set([rng() < 0.24 ? 0.55 + rng() * 0.45 : rng() * 0.12, rng()], i * 2))
  const moods = new THREE.InstancedBufferAttribute(mood, 2)

  const lively = () => {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time
      shader.uniforms.uCheer = cheer
      shader.uniforms.uLamp = { value: lamp }
      shader.fragmentShader = `varying float vLit;\nuniform vec3 uLamp;\n${shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uLamp * vLit;',
      )}`
      shader.vertexShader =
        `attribute float aLimb;
        attribute vec2 aMood;
        uniform float uTime;
        uniform float uCheer;
        varying float vLit;
        ` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          // 起劲的时候，爱起哄的人先举手，越起劲举手的越多
          float raised = max(aMood.x, uCheer * smoothstep(0.15, 0.45, uCheer * 1.4 - aMood.y));
          if (abs(aLimb) > 0.5) {
            float swing = aLimb * (raised * 2.7 + 0.12 + raised * 0.3 * sin(uTime * (4.0 + aMood.y * 3.0) + aMood.y * 40.0 + aLimb));
            vec2 pivot = vec2(aLimb * ${SHOULDER[0].toFixed(2)}, ${SHOULDER[1].toFixed(2)});
            vec2 q = transformed.xy - pivot;
            transformed.xy = pivot + vec2(q.x * cos(swing) - q.y * sin(swing), q.x * sin(swing) + q.y * cos(swing));
          }
          transformed.y += uCheer * raised * 0.16 * abs(sin(uTime * 5.0 + aMood.y * 30.0));
          vec3 place = instanceMatrix[3].xyz;
          vLit = max(0.0, dot(normalize(mat3(instanceMatrix) * normal), normalize(vec3(-place.x, 6.0, -place.z))));`,
        )
    }
    return material
  }
  const coats = new THREE.InstancedMesh(clothes, lively(), people.length)
  const others = new THREE.InstancedMesh(rest, lively(), people.length)
  clothes.setAttribute('aMood', moods)
  rest.setAttribute('aMood', moods)

  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const size = new THREE.Vector3()
  const tint = new THREE.Color()
  people.forEach(({ at, tall, facing }, i) => {
    matrix.compose(at, turn.setFromAxisAngle(up, facing ?? rng() * TAU), size.set(tall * 1.08, tall, tall * 1.08))
    coats.setMatrixAt(i, matrix)
    others.setMatrixAt(i, matrix)
    // 冬天的衣服：多数是深色，也有几件鲜亮的羽绒服
    const bright = rng() < 0.3
    coats.setColorAt(i, tint.setHSL(rng(), bright ? 0.55 : 0.15 + rng() * 0.2, bright ? 0.3 + rng() * 0.12 : 0.1 + rng() * 0.14))
    others.setColorAt(i, tint.setScalar(0.75 + rng() * 0.4))
  })
  coats.frustumCulled = others.frustumCulled = false
  // 水里的倒影看不清人，不用再画一遍
  coats.layers.set(UNREFLECTED)
  others.layers.set(UNREFLECTED)
  group.add(coats, others)
  return { group, cheer }
}
