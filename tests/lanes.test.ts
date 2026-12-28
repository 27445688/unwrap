import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BARGE_R, FIRST_PIER, LANES, PIER, SHORE, archHeight } from '../src/scene3d/worlds/newyear/layout.ts'

// 船有多大（boats.ts 里一条原大的游船），桥墩和驳船占多宽。改了那边的模型，这里也要跟着改
/** 船身半宽，连同挂在舷边的碰垫 */
const BEAM = 2.84
/** 离船身中线多远的地方有多高：桅杆、雨棚的边、栏杆 */
const TALL: [side: number, height: number][] = [[0, 7.4], [2.1, 6.12], [2.32, 4.85]]
/** 桥墩的墩台沿着桥有多宽（一半） */
const FOOTING = 1.57
/** 驳船停得有点斜，最宽处离它的中线多远 */
const BARGE = 3.4 * Math.cos(0.22) + 6.8 * Math.sin(0.22)
/** 船跟着水浪上下浮动的幅度 */
const BOB = 0.07

test('游船从步行桥的桥洞里过去，不碰桥墩、桥面，也不碰驳船', () => {
  for (const [r, scale] of LANES) {
    for (let pier = FIRST_PIER; pier < SHORE; pier += PIER) {
      assert.ok(Math.abs(r - pier) > FOOTING + BEAM * scale, `航道 ${r} 上的船会撞上 ${pier} 处的桥墩`)
    }
    for (const [side, height] of TALL) {
      for (const at of [r - side * scale, r + side * scale]) {
        assert.ok(archHeight(at) > height * scale + BOB, `航道 ${r} 上的船会顶到桥面：桥洞高 ${archHeight(at).toFixed(2)}，船高 ${(height * scale).toFixed(2)}`)
      }
    }
    assert.ok(Math.abs(r - BARGE_R) > BARGE + BEAM * scale, `航道 ${r} 上的船会撞上驳船`)
  }
})

test('航道和航道隔得开，船和船快慢不同也不会蹭到', () => {
  const sorted = [...LANES].sort((a, b) => a[0] - b[0])
  for (let i = 1; i < sorted.length; i++) {
    const [[near, small], [far, large]] = [sorted[i - 1], sorted[i]]
    assert.ok(far - near > BEAM * (small + large), `航道 ${near} 和 ${far} 靠得太近`)
  }
})
