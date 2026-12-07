// 场景里发生的、界面需要知道的事

export type SceneEvent =
  /** 点了树下属于自己的礼物（胶囊） */
  | { type: 'capsule' }
  /** 点了场景里的邮筒：想写一句 */
  | { type: 'compose' }
  /** 场景想告诉用户一句话，比如灯串换了模式 */
  | { type: 'notice'; text: string }

type Listener = (event: SceneEvent) => void

let listener: Listener | null = null

export function onSceneEvent(next: Listener | null) {
  listener = next
}

export function emitSceneEvent(event: SceneEvent) {
  listener?.(event)
}
