/** 三种节日，各有一套场景、配色和胶囊的样子 */
export type Theme = 'christmas' | 'newyear' | 'spring'
/**
 * 某一年的某个节日，存在数据库里。第一季（2026–2027）用的是不带年份的编号，线上的数据就是这么存的，不能改；
 * 从第二季起都带上年份，如 christmas-2027
 */
export type HolidayId = string
export type HolidayPhase = 'upcoming' | 'today' | 'past'

export interface Holiday {
  id: HolidayId
  theme: Theme
  year: number
  name: string
  short: string
  greeting: string
  /** 这个节日的胶囊长什么样 */
  capsule: string
  /** 零点标题下面的一行小字 */
  motto: string
  dateLabel: string
  /** 短日期，如 12/25 */
  dayLabel: string
  /** 北京时间当天 00:00 */
  startMs: number
  /** 北京时间次日 00:00 */
  endMs: number
}

const THEMES: Record<Theme, Pick<Holiday, 'name' | 'short' | 'greeting' | 'capsule'>> = {
  christmas: { name: '圣诞节', short: '圣诞', greeting: '圣诞快乐', capsule: '礼物盒' },
  newyear: { name: '元旦', short: '元旦', greeting: '新年快乐', capsule: '信封' },
  spring: { name: '春节', short: '春节', greeting: '春节快乐', capsule: '红包' },
}

const DAY_MS = 86_400_000
const BEIJING_OFFSET_MS = 8 * 3_600_000

// 节日一律按北京时间零点计算，与访客所在时区无关
function define(id: HolidayId, theme: Theme, year: number, month: number, day: number, motto: string): Holiday {
  const startMs = Date.UTC(year, month - 1, day) - BEIJING_OFFSET_MS
  return {
    id,
    theme,
    year,
    ...THEMES[theme],
    motto,
    dateLabel: `${year} 年 ${month} 月 ${day} 日`,
    dayLabel: `${month}/${day}`,
    startMs,
    endMs: startMs + DAY_MS,
  }
}

/**
 * 一季是接连的三个节日：圣诞、元旦、春节。页面上一次只出现一季，这一季的春节过完，下一季自动接上。
 *
 * 要加下一年，照样子在最后加一季：编号带年份；春节的日期和生肖查香港天文台的公历农历对照表。
 * 不要用 JavaScript 自带的农历换算，它把 2027 年的春节算晚了一天（那次的新月离零点只差四分钟）
 */
export const SEASONS: readonly (readonly Holiday[])[] = [
  [
    define('christmas', 'christmas', 2026, 12, 25, 'MERRY CHRISTMAS'),
    define('newyear', 'newyear', 2027, 1, 1, 'HAPPY NEW YEAR'),
    define('spring', 'spring', 2027, 2, 6, '丁未羊年 · 新春大吉'),
  ],
  [
    define('christmas-2027', 'christmas', 2027, 12, 25, 'MERRY CHRISTMAS'),
    define('newyear-2028', 'newyear', 2028, 1, 1, 'HAPPY NEW YEAR'),
    define('spring-2028', 'spring', 2028, 1, 26, '戊申猴年 · 新春大吉'),
  ],
]

export const HOLIDAYS: readonly Holiday[] = SEASONS.flat()

export function holidayOf(id: HolidayId): Holiday {
  return HOLIDAYS.find((h) => h.id === id)!
}

/** 某个节日所在的那一季 */
export function seasonOf(holiday: Holiday): readonly Holiday[] {
  return SEASONS.find((season) => season.includes(holiday))!
}

/** 现在是哪一季：第一个还没过完的；都过完了就停在最后一季 */
export function seasonAt(nowMs: number): readonly Holiday[] {
  return SEASONS.find((season) => nowMs < season[season.length - 1].endMs) ?? SEASONS[SEASONS.length - 1]
}

/** 到 season 这一季为止开放过的所有节日。往年的留言墙还能翻回去看 */
export function openedUntil(season: readonly Holiday[]): readonly Holiday[] {
  return SEASONS.slice(0, SEASONS.indexOf(season) + 1).flat()
}

/** 不在当前这一季（season）的节日，名字前面带上年份，免得和今年的分不清 */
export function datedName(holiday: Holiday, season: readonly Holiday[], part: 'name' | 'short' = 'name'): string {
  return season.includes(holiday) ? holiday[part] : `${holiday.year} ${holiday[part]}`
}

export function phaseOf(holiday: Holiday, nowMs: number): HolidayPhase {
  if (nowMs < holiday.startMs) return 'upcoming'
  return nowMs < holiday.endMs ? 'today' : 'past'
}

/** 最近一个还没过完的节日；都过完了就停在最后一个 */
export function currentHoliday(nowMs: number): Holiday {
  return HOLIDAYS.find((h) => nowMs < h.endMs) ?? HOLIDAYS[HOLIDAYS.length - 1]
}
