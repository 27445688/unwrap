import assert from 'node:assert/strict'
import { test } from 'node:test'
import { beijingDate, remainingText, splitDuration, timeAgo } from '../src/lib/format.ts'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

test('splitDuration 拆成天时分秒，不足一秒的部分舍去', () => {
  assert.deepEqual(splitDuration(23 * DAY + 12 * HOUR + 34 * MINUTE + 56 * SECOND + 999), {
    days: 23,
    hours: 12,
    minutes: 34,
    seconds: 56,
  })
})

test('splitDuration 过了零点不出现负数', () => {
  assert.deepEqual(splitDuration(-5 * SECOND), { days: 0, hours: 0, minutes: 0, seconds: 0 })
})

test('remainingText 只留最大的两级单位', () => {
  assert.equal(remainingText(23 * DAY + 12 * HOUR + 5 * MINUTE), '23 天 12 小时')
  assert.equal(remainingText(3 * HOUR + 7 * MINUTE), '3 小时 7 分')
  assert.equal(remainingText(7 * MINUTE + 30 * SECOND), '7 分钟')
  assert.equal(remainingText(20 * SECOND), '1 分钟')
})

test('timeAgo', () => {
  const now = Date.parse('2026-12-01T12:00:00+08:00')
  assert.equal(timeAgo(now - 20 * SECOND, now), '刚刚')
  assert.equal(timeAgo(now - 14 * MINUTE, now), '14 分钟前')
  assert.equal(timeAgo(now - 5 * HOUR, now), '5 小时前')
  assert.equal(timeAgo(now - 3 * DAY, now), '3 天前')
  // 本机时钟比服务器慢时，刚发的内容不该显示成负数
  assert.equal(timeAgo(now + 2 * SECOND, now), '刚刚')
})

test('beijingDate 按北京时间算日期', () => {
  // UTC 12 月 1 日 20:00 = 北京 12 月 2 日 04:00
  const written = Date.parse('2026-12-01T20:00:00Z')
  assert.equal(beijingDate(written, Date.parse('2026-12-25T00:00:00+08:00')), '12月2日')
  assert.equal(beijingDate(written, Date.parse('2027-12-25T00:00:00+08:00')), '2026年12月2日', '去年的要带上年份')
})
