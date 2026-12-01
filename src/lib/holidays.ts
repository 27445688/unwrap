export type HolidayId = 'christmas' | 'newyear' | 'spring'
export type HolidayPhase = 'upcoming' | 'today' | 'past'

export interface Holiday {
  id: HolidayId
  name: string
  short: string
  greeting: string
  /** 这个节日的胶囊长什么样 */
  capsule: string
  dateLabel: string
  /** 短日期，如 12/25 */
  dayLabel: string
  /** 北京时间当天 00:00 */
  startMs: number
  /** 北京时间次日 00:00 */
  endMs: number
}

const DAY_MS = 86_400_000
const BEIJING_OFFSET_MS = 8 * 3_600_000

// 节日一律按北京时间零点计算，与访客所在时区无关
function define(
  id: HolidayId,
  name: string,
  short: string,
  greeting: string,
  capsule: string,
  year: number,
  month: number,
  day: number,
): Holiday {
  const startMs = Date.UTC(year, month - 1, day) - BEIJING_OFFSET_MS
  return {
    id,
    name,
    short,
    greeting,
    capsule,
    dateLabel: `${year} 年 ${month} 月 ${day} 日`,
    dayLabel: `${month}/${day}`,
    startMs,
    endMs: startMs + DAY_MS,
  }
}

export const HOLIDAYS: readonly Holiday[] = [
  define('christmas', '圣诞节', '圣诞', '圣诞快乐', '礼物盒', 2026, 12, 25),
  define('newyear', '元旦', '元旦', '新年快乐', '信封', 2027, 1, 1),
  define('spring', '春节', '春节', '春节快乐', '红包', 2027, 2, 6),
]

export function holidayOf(id: HolidayId): Holiday {
  return HOLIDAYS.find((h) => h.id === id)!
}

export function phaseOf(holiday: Holiday, nowMs: number): HolidayPhase {
  if (nowMs < holiday.startMs) return 'upcoming'
  return nowMs < holiday.endMs ? 'today' : 'past'
}

/** 最近一个还没过完的节日；都过完了就停在最后一个 */
export function currentHoliday(nowMs: number): Holiday {
  return HOLIDAYS.find((h) => nowMs < h.endMs) ?? HOLIDAYS[HOLIDAYS.length - 1]
}
