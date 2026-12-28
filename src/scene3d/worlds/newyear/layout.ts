// 元旦场景的总体布局。湖心是原点，角度 0 在镜头起始的一侧（+z），往 +x 方向转。
// 镜头起始时隔着钟楼看到的正对岸是 FAR；角度比它大的在画面左边，小的在右边。

/** 镜头绕钟楼一圈的半径；岸在这个圈的外面 */
export const ORBIT = 130
/** 湖岸的半径 */
export const SHORE = 165
/** 湖心岛的半径和地面高度 */
export const ISLAND = 26
export const GROUND = 1.4

export const FAR = Math.PI
/** 一条河从湖里流出去，城市在这里断开，河上有一座悬索桥 */
export const RIVER = { at: FAR + 0.56, half: 0.19 }
export const WHEEL_AT = FAR + 0.9
/** 从岛上通到岸边的两座步行桥 */
export const BRIDGES = [FAR + 0.84, FAR - 1]
/** 写着年份的灯牌立在岛上的四个方向 */
export const SIGNS = [0, Math.PI / 2, Math.PI, Math.PI * 1.5]

/** 步行桥的桥面在离湖心 r 处有多高：中间拱起来，游船从下面过 */
export function deckHeight(r: number): number {
  return 2.6 + 5.4 * Math.sin((Math.PI * (r - ISLAND)) / (SHORE - ISLAND))
}

/** 步行桥的桥墩隔多远一座，第一座在岛边上 */
export const PIER = 14
export const FIRST_PIER = ISLAND - 1

/** 步行桥的桥洞在离湖心 r 处有多高：一孔一孔的拱，两头落在桥墩上 */
export function archHeight(r: number): number {
  const s = ((r - FIRST_PIER) % PIER) / PIER
  const top = deckHeight(r)
  return top - 0.75 - Math.min(2.6, top * 0.42) * (2 * s - 1) ** 2
}

/** 放烟花的驳船停在离湖心多远的地方 */
export const BARGE_R = 92

/**
 * 游船的航道：离湖心多远、船有多大（1 是二十来长）。步行桥每隔 14 一座桥墩，桥洞的正中在 60、74、102、116 这些地方；
 * 船要从桥洞里过去，桅杆不能碰到桥面，也不能和停在 92 的驳船、旁边航道上的船蹭着。前三条是大船。
 * 会不会撞上由 tests/lanes.test.ts 来算
 */
export const LANES: [r: number, scale: number][] = [
  [102, 0.9],
  [60, 0.72],
  [116, 0.82],
  [74, 0.5],
  [130, 0.5],
  [144, 0.5],
  [70.5, 0.5],
  [126.5, 0.5],
  [56.4, 0.5],
  [77.5, 0.5],
  [133.5, 0.5],
  [140.5, 0.5],
]

/** 两个角度相差多少（0 到 π） */
export function apart(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2)
  return d > Math.PI ? Math.PI * 2 - d : d
}
