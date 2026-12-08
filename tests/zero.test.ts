import assert from 'node:assert/strict'
import { test } from 'node:test'
import { holidayOf } from '../src/lib/holidays.ts'
import { countdownDigit, daysAgo, daysSince, openableCount } from '../src/lib/zero.ts'

const at = (iso: string) => Date.parse(iso)

test('全屏倒数只出现在零点前的最后十秒', () => {
  const christmas = holidayOf('christmas')
  assert.equal(countdownDigit(christmas, at('2026-12-24T23:59:49.900+08:00')), null)
  assert.equal(countdownDigit(christmas, at('2026-12-24T23:59:50.000+08:00')), 10)
  assert.equal(countdownDigit(christmas, at('2026-12-24T23:59:50.001+08:00')), 10)
  assert.equal(countdownDigit(christmas, at('2026-12-24T23:59:51.000+08:00')), 9)
  assert.equal(countdownDigit(christmas, at('2026-12-24T23:59:59.000+08:00')), 1)
  assert.equal(countdownDigit(christmas, at('2026-12-24T23:59:59.999+08:00')), 1)
})

test('零点整和之后不再倒数', () => {
  const newyear = holidayOf('newyear')
  assert.equal(countdownDigit(newyear, at('2027-01-01T00:00:00+08:00')), null)
  assert.equal(countdownDigit(newyear, at('2027-01-01T08:00:00+08:00')), null)
  assert.equal(countdownDigit(newyear, at('2026-12-25T00:00:00+08:00')), null)
})

test('信上的“几天前”按北京时间的日历日算', () => {
  const opened = at('2026-12-25T00:00:05+08:00')
  assert.equal(daysAgo(at('2026-12-25T00:00:01+08:00'), opened), '今天')
  // 前一天深夜写的，过了零点就是“昨天”，哪怕只隔了几分钟
  assert.equal(daysAgo(at('2026-12-24T23:58:00+08:00'), opened), '昨天')
  assert.equal(daysAgo(at('2026-12-08T14:00:00+08:00'), opened), '17 天前')
  assert.equal(daysSince(at('2026-12-08T14:00:00+08:00'), opened), 17)
  assert.equal(daysSince(at('2026-12-24T23:58:00+08:00'), opened), 1)
})

test('可以拆的胶囊：到了时间、属于这个节日、还没拆过', () => {
  const christmas = holidayOf('christmas').startMs
  const capsules = [
    { id: 'a', holiday: 'christmas', unlockAt: christmas },
    { id: 'b', holiday: 'christmas', unlockAt: christmas },
    { id: 'c', holiday: 'newyear', unlockAt: holidayOf('newyear').startMs },
  ]
  assert.equal(openableCount(capsules, 'christmas', christmas - 1, new Set()), 0)
  assert.equal(openableCount(capsules, 'christmas', christmas, new Set()), 2)
  assert.equal(openableCount(capsules, 'christmas', christmas, new Set(['a'])), 1)
  assert.equal(openableCount(capsules, 'newyear', christmas, new Set()), 0)
})
