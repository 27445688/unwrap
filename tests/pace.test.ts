import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Pace } from '../src/scene3d/pace.ts'

/** 连着放 seconds 秒，每帧间隔 step 秒，收集这期间的所有判断和它们出现的时刻 */
function play(pace: Pace, seconds: number, step: number | (() => number), performing = false): [verdict: string, at: number][] {
  const verdicts: [string, number][] = []
  for (let at = 0; at < seconds; ) {
    const dt = typeof step === 'number' ? step : step()
    at += dt
    const verdict = pace.frame(dt, performing)
    if (verdict) verdicts.push([verdict, Math.round(at)])
  }
  return verdicts
}

test('画得动就不降画质：60 帧、锁在 30 帧的省电模式、偶尔狠狠卡一下', () => {
  assert.deepEqual(play(new Pace(), 60, 1 / 60), [])
  assert.deepEqual(play(new Pace(), 60, 1 / 30), [])
  let frame = 0
  assert.deepEqual(play(new Pace(), 60, () => (++frame % 40 ? 1 / 60 : 0.6)), [])
})

test('一直画得慢：一档一档降，降到底还带不动才放弃', () => {
  const pace = new Pace()
  assert.deepEqual(play(pace, 16, 0.1), [['lower', 5], ['lower', 10], ['give-up', 15]])
  assert.equal(pace.level, 2)
  // 每秒二十来帧：降到底，但还看得下去，不放弃
  assert.deepEqual(play(new Pace(), 60, 0.045).map(([verdict]) => verdict), ['lower', 'lower'])
})

test('平时好好的，零点的终场才变慢：几秒钟内就降下来，但不会放到一半放弃', () => {
  const pace = new Pace()
  play(pace, 30, 1 / 60)
  assert.deepEqual(play(pace, 46, 0.1, true), [['lower', 3], ['lower', 5]])
  // 终场过后还是带不动，再放弃
  assert.deepEqual(play(pace, 6, 0.1).map(([verdict]) => verdict), ['give-up'])
})

test('慢一阵又好了，不算；换了场景从头看起', () => {
  const pace = new Pace()
  for (let i = 0; i < 5; i++) assert.deepEqual([...play(pace, 2.6, 0.05), ...play(pace, 2.6, 1 / 60)], [])
  play(pace, 2.6, 0.05)
  pace.reset()
  assert.deepEqual(play(pace, 2.6, 0.05), [])
})
