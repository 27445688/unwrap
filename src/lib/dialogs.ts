import { useSyncExternalStore } from 'react'

// 此刻开着哪些弹层。可能同时开着两层（写留言时弹出登录框）：键盘只归最上面那层管

const open: symbol[] = []
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((listener) => listener())

/** 一个弹层打开了。返回的 close 在它关闭时调用 */
export function dialogOpened(): { isTop: () => boolean; close: () => void } {
  const self = Symbol()
  open.push(self)
  changed()
  return {
    isTop: () => open[open.length - 1] === self,
    close: () => {
      open.splice(open.indexOf(self), 1)
      changed()
    },
  }
}

export const anyDialogOpen = () => open.length > 0

/** 此刻有没有弹层开着。零点的全屏倒数不打断正在写东西的人 */
export function useDialogOpen(): boolean {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, anyDialogOpen)
}
