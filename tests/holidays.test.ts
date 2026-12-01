import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HOLIDAYS, currentHoliday, holidayOf, phaseOf } from '../src/lib/holidays.ts'

const at = (iso: string) => Date.parse(iso)

test('节日从北京时间零点开始', () => {
  assert.equal(holidayOf('christmas').startMs, at('2026-12-25T00:00:00+08:00'))
  assert.equal(holidayOf('newyear').startMs, at('2027-01-01T00:00:00+08:00'))
  assert.equal(holidayOf('spring').startMs, at('2027-02-06T00:00:00+08:00'))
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
  assert.equal(currentHoliday(at('2027-03-01T00:00:00+08:00')).id, 'spring')
})

test('节日按时间先后排列，互不重叠', () => {
  for (let i = 1; i < HOLIDAYS.length; i++) {
    assert.ok(HOLIDAYS[i].startMs >= HOLIDAYS[i - 1].endMs)
  }
})
