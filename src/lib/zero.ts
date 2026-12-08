// 测试直接用 Node 运行这个文件，所以这里的相对路径要带扩展名
import type { Holiday } from './holidays.ts'

// 零点那一刻的节奏：最后十秒全屏倒数，零点整开始放终场

/** 零点前最后多少秒开始全屏倒数 */
export const COUNTDOWN_SECONDS = 10
/** 零点的大标题在屏幕上停留多久（毫秒）。这段时间里首屏原有的文字先让开 */
export const TITLE_MS = 7_000
/** 终场一共多长（毫秒） */
export const FINALE_MS = 50_000

/** 全屏倒数此刻该显示几：最后十秒里依次是 10 到 1，其余时间是 null */
export function countdownDigit(holiday: Holiday, nowMs: number): number | null {
  const left = holiday.startMs - nowMs
  return left > 0 && left <= COUNTDOWN_SECONDS * 1000 ? Math.ceil(left / 1000) : null
}

/** 这个节日的胶囊里，到了时间、还没拆过的有几个 */
export function openableCount(
  capsules: readonly { id: string; holiday: string; unlockAt: number }[],
  holidayId: string,
  nowMs: number,
  opened: ReadonlySet<string>,
): number {
  return capsules.filter((capsule) => capsule.holiday === holidayId && nowMs >= capsule.unlockAt && !opened.has(capsule.id)).length
}

/** 从 ts 到现在过了几天。按北京时间的日历日算，而不是按满 24 小时算：前一天深夜到今天凌晨是 1 天 */
export function daysSince(ts: number, nowMs: number): number {
  const day = (ms: number) => Math.floor((ms + 8 * 3_600_000) / 86_400_000)
  return Math.max(0, day(nowMs) - day(ts))
}

/** 一个胶囊是多久以前写的，用在拆开的信上：今天、昨天、N 天前 */
export function daysAgo(ts: number, nowMs: number): string {
  const days = daysSince(ts, nowMs)
  return days === 0 ? '今天' : days === 1 ? '昨天' : `${days} 天前`
}
