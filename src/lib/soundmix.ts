// 混音里不依赖浏览器的那部分计算，单独放着好测试

/** 声速（米每秒）。场景里的一个单位大约当一米用 */
const SPEED_OF_SOUND = 343

/**
 * 一个声音从 distance 远的地方传来：该有多响、晚多久才听到。
 * reference 以内不衰减，再远就按距离反比变小；远处的烟花先见光、后听响，最多晚 1.2 秒
 */
export function distanceMix(distance: number, reference: number): { gain: number; delay: number } {
  return {
    gain: Math.min(1, reference / Math.max(distance, 1e-6)),
    delay: Math.min(1.2, Math.max(0, distance) / SPEED_OF_SOUND),
  }
}

/** 限流：同一种声音两次之间至少隔 gap 秒，同时在响的不超过 voices 个。压轴几十发烟花齐放时不至于糊成一片 */
export class Throttle {
  private last = new Map<string, number>()
  private active = new Map<string, number>()
  private gap: number
  private voices: number

  constructor(gap: number, voices: number) {
    this.gap = gap
    this.voices = voices
  }

  /** 现在（now 秒）能不能再响一个 name。能的话就记上一个 */
  take(name: string, now: number): boolean {
    if (now - (this.last.get(name) ?? -Infinity) < this.gap) return false
    if ((this.active.get(name) ?? 0) >= this.voices) return false
    this.last.set(name, now)
    this.active.set(name, (this.active.get(name) ?? 0) + 1)
    return true
  }

  /** 一个 name 响完了 */
  done(name: string) {
    this.active.set(name, Math.max(0, (this.active.get(name) ?? 0) - 1))
  }
}
