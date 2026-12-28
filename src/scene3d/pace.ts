// 盯着帧率，画得太慢就一档一档降画质。不依赖浏览器，单独放着好测试

/** 每段看多久（秒）。按时间而不按帧数算：越慢的时候帧越少，等凑够帧数，零点的烟花都放完了 */
const WINDOW = 2.5
/** 一段里至少要有这么多帧才作数 */
const MIN_FRAMES = 8
/** 半数的帧慢过这么多秒，就算画得慢（约合每秒 28 帧）。手机的省电模式把帧率锁在 30，那不算慢 */
const SLOW = 0.036
/** 画质已经最低，半数的帧还慢过这么多秒（每秒不到 18 帧），就是真的带不动 */
const HOPELESS = 0.055

/** 每一档的画质：要不要泛光，分辨率打几折 */
export const QUALITY = [
  { bloom: true, resolution: 1 },
  { bloom: false, resolution: 0.7 },
  { bloom: false, resolution: 0.5 },
] as const

export class Pace {
  /** 现在在第几档，只降不升 */
  level = 0
  private frames: number[] = []
  private elapsed = 0
  /** 连着几段都慢 */
  private strikes = 0

  /**
   * 记一帧用了多少秒。返回 'lower' 是刚降了一档，'give-up' 是带不动了，应该换成平面场景。
   *
   * performing：正在倒数或者放终场。这几十秒错过就没有了，所以看一段就降，平时要连着两段都慢才降；
   * 也不说带不动：放到一半换成平面场景，比慢一点更糟
   */
  frame(seconds: number, performing: boolean): 'lower' | 'give-up' | null {
    this.frames.push(seconds)
    this.elapsed += seconds
    if (this.elapsed < WINDOW || this.frames.length < MIN_FRAMES) return null
    // 看中位数，不看平均：偶尔狠狠卡一下（别的程序抢了一会儿）不能算慢
    const typical = this.frames.sort((a, b) => a - b)[this.frames.length >> 1]
    this.frames = []
    this.elapsed = 0
    if (typical < SLOW) {
      this.strikes = 0
      return null
    }
    if (!performing && ++this.strikes < 2) return null
    this.strikes = 0
    if (this.level < QUALITY.length - 1) {
      this.level++
      return 'lower'
    }
    return typical > HOPELESS && !performing ? 'give-up' : null
  }

  /** 从头看起。换了场景之后调用 */
  reset() {
    this.frames = []
    this.elapsed = 0
    this.strikes = 0
  }
}
