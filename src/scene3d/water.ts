import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { TONE } from './common'
import { rippleTexture } from './noise'

/**
 * 一片映得出倒影的水面。夜里的湖水不是镜子：细浪让倒影晃动，也把每盏灯的倒影沿着视线的方向拉成长长的一条。
 */
export function makeWater(
  width: number,
  depth: number,
  tint: THREE.ColorRepresentation,
  time: { value: number },
  low: boolean,
): THREE.Mesh {
  const size = low ? 384 : 768
  const water = new Reflector(new THREE.PlaneGeometry(width, depth), {
    textureWidth: size,
    textureHeight: size,
    clipBias: 0.02,
    multisample: 0,
    color: tint,
    shader: {
      name: 'WaterShader',
      // 构造时会整个复制一份：time 要在材质建好之后再接回去，才跟着场景走
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: { value: 0 }, uRipple: { value: null } },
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
        #define TAPS ${low ? 3 : 5}
        uniform vec3 color;
        uniform sampler2D tDiffuse;
        uniform sampler2D uRipple;
        uniform float uTime;
        varying vec4 vUv;
        varying vec3 vWorld;
        void main() {
          vec2 p = vWorld.xz;
          // 几层粗细不同的浪，各往各的方向漂
          vec2 swell = texture2D(uRipple, p * 0.006 + vec2(0.004, 0.007) * uTime).rg - 0.5;
          vec2 chop = texture2D(uRipple, p * 0.021 + vec2(-0.011, 0.008) * uTime).gr - 0.5;
          vec2 fine = ${low ? 'chop.yx' : 'texture2D(uRipple, p * 0.067 + vec2(0.013, -0.017) * uTime).rg - 0.5'};
          vec2 tilt = swell * 0.8 + chop * 0.9 + fine * 0.5;

          vec3 toCamera = cameraPosition - vWorld;
          float dist = length(toCamera);
          // 近处的浪看着大，远处的看着小
          float near = 1.0 / (dist * 0.028 + 1.0);
          vec2 uv = vUv.xy / vUv.w + tilt * vec2(0.035, 0.09) * near;
          // 倒影上下拉长：沿竖直方向取几处平均。取的是缩小过的、已经糊开的倒影，几份叠在一起才看不出重影
          float reach = 0.012 + 0.05 * near;
          float blur = 0.7 + 2.3 * near;
          vec3 reflection = vec3(0.0);
          float weights = 0.0;
          for (int i = 0; i < TAPS; i++) {
            float k = (float(i) + 0.5) / float(TAPS) * 2.0 - 1.0;
            float w = 1.0 - k * k * 0.8;
            reflection += texture2D(tDiffuse, uv + vec2(tilt.x * 0.012 * k, k * reach), blur).rgb * w;
            weights += w;
          }
          reflection /= weights;

          // 越贴着水面看，倒影越清楚
          float grazing = 1.0 - clamp(toCamera.y / dist, 0.0, 1.0);
          // 浪尖迎着光的一面亮一点，背光的一面暗一点，水面才有起伏
          float relief = 1.0 + (chop.y + fine.y) * 1.1 * near * 2.0;
          vec3 col = color + reflection * (0.1 + 0.56 * grazing * grazing * grazing) * clamp(relief, 0.4, 1.7);
          gl_FragColor = vec4(col, 1.0);
          ${TONE}
        }
      `,
    },
  })
  const mirror = water.getRenderTarget().texture
  mirror.generateMipmaps = true
  mirror.minFilter = THREE.LinearMipmapLinearFilter
  const uniforms = (water.material as THREE.ShaderMaterial).uniforms
  uniforms.uTime = time
  uniforms.uRipple.value = rippleTexture(low ? 128 : 256)
  // 画倒影等于把整个场景再画一遍。水面一直在晃，倒影隔一帧更新一次，看不出来，省下一半。
  // 跳过的那一帧，贴图和它对应的坐标换算都还是上一帧的，两边对得上，倒影不会错位
  const reflect = water.onBeforeRender
  let odd = false
  water.onBeforeRender = (...args) => {
    odd = !odd
    if (odd) reflect.apply(water, args)
  }
  water.rotation.x = -Math.PI / 2
  return water
}
