import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Throttle, distanceMix } from '../src/lib/soundmix.ts'

test('近处的声音不衰减，远处的按距离变小、晚一点才听到', () => {
  assert.deepEqual(distanceMix(30, 60), { gain: 1, delay: 30 / 343 })
  assert.equal(distanceMix(120, 60).gain, 0.5)
  assert.equal(distanceMix(240, 60).gain, 0.25)
  // 两百多米外的烟花：晚大半秒
  assert.ok(Math.abs(distanceMix(240, 60).delay - 0.7) < 0.01)
  // 再远也最多晚 1.2 秒
  assert.equal(distanceMix(5000, 60).delay, 1.2)
  assert.equal(distanceMix(0, 60).gain, 1)
})

test('限流：同一种声音隔得太近的不响，同时响的有上限，互不相干的声音各算各的', () => {
  const throttle = new Throttle(0.05, 2)
  assert.equal(throttle.take('boom', 1), true)
  assert.equal(throttle.take('boom', 1.02), false)
  assert.equal(throttle.take('bell', 1.02), true)
  assert.equal(throttle.take('boom', 1.1), true)
  // 已经有两个在响了
  assert.equal(throttle.take('boom', 1.2), false)
  throttle.done('boom')
  assert.equal(throttle.take('boom', 1.3), true)
})
