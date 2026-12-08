// 首屏上的手势交给当前场景：点一下、横向拖动、松手。2D 和 3D 场景都实现这个接口。

export interface SceneInput {
  tap(x: number, y: number): void
  /** 横向拖动了 dx 像素 */
  drag(dx: number): void
  release(): void
  /** 零点到了（或者访客想再看一遍）：放一遍终场 */
  celebrate(): void
}

let active: SceneInput | null = null
/** 场景还没准备好的时候有人要放终场：先记着，场景一就位就放 */
let owed = false

export function setActiveScene(scene: SceneInput) {
  active = scene
  if (owed) {
    owed = false
    scene.celebrate()
  }
}

export function releaseActiveScene(scene: SceneInput) {
  if (active === scene) active = null
}

export const sceneInput: SceneInput = {
  tap: (x, y) => active?.tap(x, y),
  drag: (dx) => active?.drag(dx),
  release: () => active?.release(),
  celebrate: () => {
    if (active) active.celebrate()
    else owed = true
  },
}
