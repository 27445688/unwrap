import type * as THREE from 'three'
import type { GlowSpot } from '../../common'

/** 建这片水乡的各个部分都要用的东西 */
export interface Shared {
  low: boolean
  rng: () => number
  dot: THREE.Texture
  /** 红灯笼的小画 */
  lanternMap: THREE.Texture
  /** 常亮的灯、各自明灭的灯、挂着的红灯笼：往里放，最后由场景一起画 */
  steady: GlowSpot[]
  twinkle: GlowSpot[]
  lanterns: GlowSpot[]
  uniforms: { uTime: { value: number }; uScale: { value: number } }
}

/** 灯笼的光晕是什么颜色 */
export const LANTERN = 0xff2410
