// 春节场景的总体布局。湖心是原点，角度 0 在镜头起始的一侧（+z），往 +x 方向转。
// 镜头起始时隔着塔看到的正对岸是 FAR；角度比它大的在画面左边，小的在右边。

/** 镜头绕塔一圈的半径；岸在这个圈的外面 */
export const ORBIT = 100
export const SHORE = 132
/** 湖心岛的半径和地面高度 */
export const ISLAND = 25
export const GROUND = 1.3
/** 塔下石台的高度 */
export const TERRACE = 2.2

export const FAR = Math.PI
/** 从岛上通到岸边的两座石拱桥 */
export const BRIDGES = [FAR + 0.72, FAR - 1.05]
/** 湖心亭：一座曲桥把它和岸连起来 */
export const PAVILION = { at: FAR + 0.3, r: 64 }
/** 岸上的城楼、鼓楼和大殿各在哪个方向 */
export const GATE_AT = FAR + 0.9
export const DRUM_AT = FAR + 2.25
export const HALL_AT = FAR - 0.95

/** 两个角度相差多少（0 到 π） */
export function apart(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2)
  return d > Math.PI ? Math.PI * 2 - d : d
}
