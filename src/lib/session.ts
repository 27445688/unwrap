import { useSyncExternalStore } from 'react'
import { fetchSession } from '../data/api'
import type { SessionUser } from '../data/types'

// 登录状态。放在组件之外，任何地方都能问一句“现在登录了吗”

interface State {
  user: SessionUser | null
  /** 是否正开着登录框 */
  asking: boolean
}

let state: State = { user: null, asking: false }
let waiting: ((ok: boolean) => void)[] = []
const listeners = new Set<() => void>()

function update(next: Partial<State>) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

export function useSession(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}

/** 打开页面时问一次服务器：之前登录过吗 */
export async function loadSession() {
  update({ user: await fetchSession() })
}

export function setUser(user: SessionUser | null) {
  update({ user })
}

/**
 * 做需要登录的事之前调用。已登录直接返回 true；
 * 否则弹出登录框，登录成功后返回 true，用户关掉登录框返回 false。
 */
export function requireLogin(): Promise<boolean> {
  if (state.user) return Promise.resolve(true)
  update({ asking: true })
  return new Promise((resolve) => waiting.push(resolve))
}

/** 登录框关闭时调用 */
export function finishLogin() {
  const ok = state.user !== null
  update({ asking: false })
  waiting.forEach((resolve) => resolve(ok))
  waiting = []
}
