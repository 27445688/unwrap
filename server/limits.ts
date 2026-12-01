/** 按键限制频率：某个键在一段时间内最多允许多少次。只存在内存里，重启清零 */
export class RateLimiter {
  private hits = new Map<string, number[]>()

  /** 记一次并返回是否允许；超出限制的那一次不计入 */
  take(key: string, max: number, windowMs: number, now: number): boolean {
    const recent = (this.hits.get(key) ?? []).filter((at) => now - at < windowMs)
    const allowed = recent.length < max
    if (allowed) recent.push(now)
    this.hits.set(key, recent)
    return allowed
  }

  /** 清掉很久没动静的键，免得内存一直涨 */
  sweep(now: number, olderThanMs: number) {
    for (const [key, list] of this.hits) {
      if (!list.length || now - list[list.length - 1] > olderThanMs) this.hits.delete(key)
    }
  }
}
