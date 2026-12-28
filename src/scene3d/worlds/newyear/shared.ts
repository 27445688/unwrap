import type * as THREE from 'three'
import type { GlowSpot } from '../../common'

/** 建这座城的各个部分都要用的东西 */
export interface Shared {
  low: boolean
  /** 灯牌、大屏幕上写的年份 */
  year: string
  rng: () => number
  dot: THREE.Texture
  /** 常亮的灯、各自明灭的灯、楼顶的红色航标灯：往里放，最后由场景一起画 */
  steady: GlowSpot[]
  twinkle: GlowSpot[]
  beacons: GlowSpot[]
  uniforms: { uTime: { value: number }; uScale: { value: number } }
}
