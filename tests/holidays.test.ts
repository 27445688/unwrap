import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HOLIDAYS, SEASONS, currentHoliday, datedName, holidayOf, openedUntil, phaseOf, seasonAt, seasonOf } from '../src/lib/holidays.ts'

const at = (iso: string) => Date.parse(iso)

test('节日从北京时间零点开始', () => {
  assert.equal(holidayOf('christmas').startMs, at('2026-12-25T00:00:00+08:00'))
  assert.equal(holidayOf('newyear').startMs, at('2027-01-01T00:00:00+08:00'))
  assert.equal(holidayOf('spring').startMs, at('2027-02-06T00:00:00+08:00'))
  // 春节照香港天文台的公历农历对照表
  assert.equal(holidayOf('spring-2028').startMs, at('2028-01-26T00:00:00+08:00'))
})

test('每一季都是接连的圣诞、元旦、春节，编号不重复', () => {
  for (const [i, season] of SEASONS.entries()) {
    assert.deepEqual(season.map((h) => h.theme), ['christmas', 'newyear', 'spring'])
    const [christmas, newyear, spring] = season
    assert.deepEqual([newyear.year, spring.year], [christmas.year + 1, christmas.year + 1])
    assert.deepEqual([christmas.dayLabel, newyear.dayLabel], ['12/25', '1/1'])
    // 第一季沿用数据库里已有的编号，之后的都带年份
    assert.deepEqual(season.map((h) => h.id), season.map((h) => (i ? `${h.theme}-${h.year}` : h.theme)))
  }
  assert.equal(new Set(HOLIDAYS.map((h) => h.id)).size, HOLIDAYS.length)
})

test('一季的春节过完，下一季自动接上；往年的还翻得到', () => {
  const [first, second] = SEASONS
  assert.equal(seasonAt(at('2026-12-01T10:00:00+08:00')), first)
  assert.equal(seasonAt(at('2027-02-06T23:59:59+08:00')), first)
  assert.equal(seasonAt(at('2027-02-07T00:00:00+08:00')), second)
  assert.equal(seasonAt(at('2099-01-01T00:00:00+08:00')), SEASONS[SEASONS.length - 1])
  assert.equal(seasonOf(holidayOf('newyear-2028')), second)
  assert.deepEqual(openedUntil(first), first, '还没开放的不露面')
  assert.deepEqual(openedUntil(second), [...first, ...second])
  // 不在当前这一季的，名字前面带上年份
  assert.equal(datedName(first[0], first), '圣诞节')
  assert.equal(datedName(first[0], second), '2026 圣诞节')
  assert.equal(datedName(second[0], second, 'short'), '圣诞')
})

test('零点整进入当天，次日零点整结束', () => {
  const christmas = holidayOf('christmas')
  assert.equal(phaseOf(christmas, at('2026-12-24T23:59:59+08:00')), 'upcoming')
  assert.equal(phaseOf(christmas, at('2026-12-25T00:00:00+08:00')), 'today')
  assert.equal(phaseOf(christmas, at('2026-12-25T23:59:59+08:00')), 'today')
  assert.equal(phaseOf(christmas, at('2026-12-26T00:00:00+08:00')), 'past')
})

test('与访客所在时区无关', () => {
  // 纽约 12 月 24 日中午，北京已经是 25 日凌晨 1 点
  assert.equal(phaseOf(holidayOf('christmas'), at('2026-12-24T12:00:00-05:00')), 'today')
})

test('默认显示最近一个还没过完的节日', () => {
  assert.equal(currentHoliday(at('2026-12-01T10:00:00+08:00')).id, 'christmas')
  assert.equal(currentHoliday(at('2026-12-25T12:00:00+08:00')).id, 'christmas')
  assert.equal(currentHoliday(at('2026-12-26T00:00:00+08:00')).id, 'newyear')
  assert.equal(currentHoliday(at('2027-01-02T00:00:00+08:00')).id, 'spring')
  assert.equal(currentHoliday(at('2027-02-06T23:59:59+08:00')).id, 'spring')
  assert.equal(currentHoliday(at('2027-02-07T00:00:00+08:00')).id, 'christmas-2027')
  assert.equal(currentHoliday(at('2099-01-01T00:00:00+08:00')), HOLIDAYS[HOLIDAYS.length - 1], '都过完了就停在最后一个')
})

test('节日按时间先后排列，互不重叠', () => {
  for (let i = 1; i < HOLIDAYS.length; i++) {
    assert.ok(HOLIDAYS[i].startMs >= HOLIDAYS[i - 1].endMs)
  }
})
