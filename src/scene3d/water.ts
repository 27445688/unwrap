import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { TONE } from './common'

/** 一片映得出倒影的水面：倒影被细浪拉成一道道晃动的光 */
export function makeWater(
  width: number,
  depth: number,
  tint: THREE.ColorRepresentation,
  time: { value: number },
  low: boolean,
): THREE.Mesh {
  const water = new Reflector(new THREE.PlaneGeometry(width, depth), {
    textureWidth: low ? 384 : 768,
    textureHeight: low ? 384 : 768,
    clipBias: 0.02,
    multisample: 0,
    color: tint,
    shader: {
      name: 'WaterShader',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: time },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = textureMatrix * vec4(position, 1.0);
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 color;
        uniform sampler2D tDiffuse;
        uniform float uTime;
        varying vec4 vUv;
        varying vec3 vWorld;
        void main() {
          vec2 p = vWorld.xz;
          float w1 = sin(p.y * 1.7 + uTime * 1.1 + sin(p.x * 0.35) * 2.0);
          float w2 = sin(p.y * 4.3 - uTime * 1.7 + p.x * 0.8);
          float w3 = sin(p.y * 9.1 + uTime * 2.6 + p.x * 2.1);
          vec3 toCamera = cameraPosition - vWorld;
          float dist = length(toCamera);
          // 近处的浪大，远处的浪小
          vec2 ripple = vec2(w1 * 0.5 + w2 * 0.3 + w3 * 0.2, w1 * 0.3 + w2 * 0.45 + w3 * 0.25) / (dist * 0.12 + 1.0);
          vec4 uv = vUv;
          uv.xy += ripple * vec2(0.016, 0.07) * uv.w;
          vec3 reflection = texture2DProj(tDiffuse, uv).rgb;
          // 越贴着水面看，倒影越清楚
          float grazing = 1.0 - clamp(toCamera.y / dist, 0.0, 1.0);
          vec3 col = color + reflection * (0.12 + 0.5 * grazing * grazing);
          gl_FragColor = vec4(col, 1.0);
          ${TONE}
        }
      `,
    },
  })
  water.rotation.x = -Math.PI / 2
  return water
}
