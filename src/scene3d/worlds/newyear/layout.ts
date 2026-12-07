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
/** “2027” 灯牌立在岛上的四个方向 */
export const SIGNS = [0, Math.PI / 2, Math.PI, Math.PI * 1.5]

/** 步行桥的桥面在离湖心 r 处有多高：中间拱起来，游船从下面过 */
export function deckHeight(r: number): number {
  return 2.6 + 5.4 * Math.sin((Math.PI * (r - ISLAND)) / (SHORE - ISLAND))
}

/** 两个角度相差多少（0 到 π） */
export function apart(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2)
  return d > Math.PI ? Math.PI * 2 - d : d
}
