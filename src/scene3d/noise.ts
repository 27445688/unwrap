import * as THREE from 'three'
import { seeded } from '../scene/util'

// 几种随机的起伏：远山的轮廓、雪地、水面的细浪都用它

const smooth = (t: number) => t * t * (3 - 2 * t)

/** 首尾相接的一圈起伏：一圈分成 cells 格，格点上是随机数，中间平滑过渡。u 从 0 到 1 是一整圈，结果在 0 到 1 之间 */
export function ringNoise(cells: number, rng: () => number): (u: number) => number {
  const values = Float32Array.from({ length: cells }, () => rng())
  return (u) => {
    const x = (((u % 1) + 1) % 1) * cells
    const i = Math.floor(x)
    const a = values[i % cells]
    return a + (values[(i + 1) % cells] - a) * smooth(x - i)
  }
}

/** 平面上的起伏，结果在 0 到 1 之间。每 256 个单位重复一次 */
export function planeNoise(seed: number): (x: number, y: number) => number {
  const rng = seeded(seed)
  const values = Float32Array.from({ length: 65536 }, () => rng())
  const at = (x: number, y: number) => values[((y & 255) << 8) | (x & 255)]
  return (x, y) => {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = smooth(x - x0)
    const fy = smooth(y - y0)
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx
    return top + (bottom - top) * fy
  }
}

/**
 * 水面细浪用的贴图：四边都接得上，红、绿两个通道是两片互不相干的起伏，当作水面往两个方向的倾斜。
 */
export function rippleTexture(size: number): THREE.DataTexture {
  const rng = seeded(71)
  const data = new Uint8Array(size * size * 4)
  for (let channel = 0; channel < 2; channel++) {
    // 几层粗细不同的格点叠起来，格数都能整除，边上才接得住
    const layers = [6, 12, 24].map((cells) => ({ cells, values: Float32Array.from({ length: cells * cells }, () => rng()) }))
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0
        let weight = 0.5
        for (const { cells, values } of layers) {
          const gx = (x / size) * cells
          const gy = (y / size) * cells
          const x0 = Math.floor(gx)
          const y0 = Math.floor(gy)
          const x1 = (x0 + 1) % cells
          const y1 = (y0 + 1) % cells
          const fx = smooth(gx - x0)
          const fy = smooth(gy - y0)
          const top = values[y0 * cells + x0] * (1 - fx) + values[y0 * cells + x1] * fx
          const bottom = values[y1 * cells + x0] * (1 - fx) + values[y1 * cells + x1] * fx
          sum += (top * (1 - fy) + bottom * fy) * weight
          weight *= 0.5
        }
        data[(y * size + x) * 4 + channel] = (sum / 0.875) * 255
      }
    }
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  // 远处一个像素盖住好多道浪，要有缩小的版本，不然会闪
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
