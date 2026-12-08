import type { HolidayId } from './holidays'

/** 点赞、封存时迸出的小火花颜色 */
export const BURST_COLORS: Record<HolidayId, readonly string[]> = {
  christmas: ['#FFFFFF', '#E9C46A', '#EF6272'],
  newyear: ['#FBE9B7', '#8FB0FF', '#FFFFFF'],
  spring: ['#FFD36B', '#FF7A5C', '#FFF0C2'],
}

/** 零点时满屏飘落的彩纸 */
export const CONFETTI_COLORS: Record<HolidayId, readonly string[]> = {
  christmas: ['#FFFFFF', '#E9C46A', '#EF6272', '#3DB37A', '#FBE9B7'],
  newyear: ['#FBE9B7', '#8FB0FF', '#FFFFFF', '#E9C46A', '#B28DFF', '#FF8FB8'],
  spring: ['#E5281C', '#FFD36B', '#FF7A5C', '#C2121B', '#FFE9A8'],
}
