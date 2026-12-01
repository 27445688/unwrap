import type { HolidayId } from './holidays'

/** 点赞、封存时迸出的小火花颜色 */
export const BURST_COLORS: Record<HolidayId, readonly string[]> = {
  christmas: ['#FFFFFF', '#E9C46A', '#EF6272'],
  newyear: ['#FBE9B7', '#8FB0FF', '#FFFFFF'],
  spring: ['#FFD36B', '#FF7A5C', '#FFF0C2'],
}
