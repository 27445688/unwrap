import * as THREE from 'three'
import { seeded } from '../scene/util'
import { TAU, TONE } from './common'
import { ringNoise } from './noise'

/** 远山的一层：绕着场景立起来的一圈 */
export interface RangeLayer {
  radius: number
  /** 山脚和最高的山头各有多高 */
  foot: number
  peak: number
  /** 山脊的颜色，和山脚下雾气的颜色 */
  ridge: THREE.ColorRepresentation
  mist: THREE.ColorRepresentation
}

/**
 * 环绕四周的远山，像水墨画那样一层叠着一层：山脊最浓，往下渐渐化进雾里。
 * 轮廓是真的几何体，不是贴图，放得多大都不会糊，也不会显出一格一格的台阶。
 */
export function inkRange(layers: RangeLayer[], seed: number, low: boolean): THREE.Mesh {
  const rng = seeded(seed)
  const columns = low ? 420 : 900
  const position: number[] = []
  const slope: number[] = []
  const ridge: number[] = []
  const mist: number[] = []
  const index: number[] = []
  const dark = new THREE.Color()
  const pale = new THREE.Color()
  layers.forEach((layer) => {
    dark.set(layer.ridge)
    pale.set(layer.mist)
    // 大的起伏决定哪里有山，小的起伏是山头和岩石；把谷底对折上来，山头才是尖的
    const broad = ringNoise(7, rng)
    const middle = ringNoise(19, rng)
    const peaks = ringNoise(43, rng)
    const crags = ringNoise(97, rng)
    const rough = ringNoise(241, rng)
    const base = position.length / 3
    for (let i = 0; i <= columns; i++) {
      const u = i / columns
      const sharp = 1 - Math.abs(peaks(u) * 2 - 1)
      const bulk = 0.25 + 0.75 * broad(u)
      const h = Math.min(1, bulk * (0.42 + 0.34 * middle(u) + 0.24 * sharp) + 0.06 * crags(u) + 0.03 * rough(u))
      const top = layer.foot + (layer.peak - layer.foot) * h
      const x = Math.sin(u * TAU) * layer.radius
      const z = Math.cos(u * TAU) * layer.radius
      position.push(x, layer.foot, z, x, top, z)
      // 沿着山走了多远、离山脊多深（上沿是 0）
      slope.push(u * layer.radius * TAU, top - layer.foot, u * layer.radius * TAU, 0)
      for (let row = 0; row < 2; row++) {
        ridge.push(dark.r, dark.g, dark.b)
        mist.push(pale.r, pale.g, pale.b)
      }
      if (i < columns) {
        const v = base + i * 2
        index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3)
      }
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('aSlope', new THREE.Float32BufferAttribute(slope, 2))
  geometry.setAttribute('aRidge', new THREE.Float32BufferAttribute(ridge, 3))
  geometry.setAttribute('aMist', new THREE.Float32BufferAttribute(mist, 3))
  geometry.setIndex(index)
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      vertexShader: `
        attribute vec2 aSlope;
        attribute vec3 aRidge;
        attribute vec3 aMist;
        varying vec2 vSlope;
        varying vec3 vRidge;
        varying vec3 vMist;
        void main() {
          vSlope = aSlope;
          vRidge = aRidge;
          vMist = aMist;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vSlope;
        varying vec3 vRidge;
        varying vec3 vMist;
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
        void main() {
          // 山石的皴：顺着山势斜斜往下的深浅，越往下越淡
          float streak = grain(vec2(vSlope.x * 0.09 + vSlope.y * 0.16, vSlope.y * 0.07 - vSlope.x * 0.02)) * 0.6 + grain(vec2(vSlope.x * 0.26 - vSlope.y * 0.21, vSlope.y * 0.16 + vSlope.x * 0.03)) * 0.4;
          float sink = 1.0 - exp(-vSlope.y * 0.055);
          vec3 rock = vRidge * mix(0.7 + 0.6 * streak, 1.0, sink);
          // 山脊迎着天光，有一道浅浅的亮边：落了雪
          rock += vRidge * 0.9 * exp(-vSlope.y * 0.45) * (0.4 + streak);
          vec3 col = mix(rock, vMist, sink * sink);
          gl_FragColor = vec4(col, 1.0);
          ${TONE}
        }
      `,
      side: THREE.DoubleSide,
    }),
  )
  mesh.frustumCulled = false
  // 画在天穹之后、别的东西之前
  mesh.renderOrder = -9
  return mesh
}
