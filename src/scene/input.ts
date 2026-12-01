// 首屏上的手势交给当前场景：点一下、横向拖动、松手。2D 和 3D 场景都实现这个接口。

export interface SceneInput {
  tap(x: number, y: number): void
  /** 横向拖动了 dx 像素 */
  drag(dx: number): void
  release(): void
}

let active: SceneInput | null = null

export function setActiveScene(scene: SceneInput) {
  active = scene
}

export function releaseActiveScene(scene: SceneInput) {
  if (active === scene) active = null
}

export const sceneInput: SceneInput = {
  tap: (x, y) => active?.tap(x, y),
  drag: (dx) => active?.drag(dx),
  release: () => active?.release(),
}
