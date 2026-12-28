export function splitDuration(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  return {
    days: Math.floor(total / 86_400),
    hours: Math.floor(total / 3600) % 24,
    minutes: Math.floor(total / 60) % 60,
    seconds: total % 60,
  }
}

export const pad2 = (n: number) => String(n).padStart(2, '0')

export function remainingText(ms: number): string {
  const { days, hours, minutes } = splitDuration(ms)
  if (days > 0) return `${days} 天 ${hours} 小时`
  if (hours > 0) return `${hours} 小时 ${minutes} 分`
  return `${Math.max(1, minutes)} 分钟`
}

export function timeAgo(ts: number, nowMs: number): string {
  const minutes = Math.floor((nowMs - ts) / 60_000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  return `${Math.floor(hours / 24)} 天前`
}

const beijing = { timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric' } as const
const beijingDay = new Intl.DateTimeFormat('zh-CN', beijing)
const beijingDayWithYear = new Intl.DateTimeFormat('zh-CN', { ...beijing, year: 'numeric' })

/** 北京时间的几月几日。快一年以前的带上年份，不然看不出是哪一年的 */
export const beijingDate = (ts: number, nowMs: number) => (nowMs - ts > 330 * 86_400_000 ? beijingDayWithYear : beijingDay).format(ts)
