import { useSyncExternalStore } from 'react'
import { fetchSession, register, renewRecoveryCode } from '../data/api'
import type { SessionUser } from '../data/types'

// 登录状态。放在组件之外，任何地方都能问一句“现在登录了吗”

/** 刚生成、用户还没说存好了的钥匙卡。恢复码只有这一次机会看到 */
export interface NewKeyCard {
  name: string
  code: string
  /** 注册时给的第一张，还是后来重新生成的 */
  first: boolean
}

interface State {
  user: SessionUser | null
  /** 是否正开着登录框 */
  asking: boolean
  /** 不归登录框管：注册的请求发出去以后，哪怕登录框已经被关掉，结果回来照样要把钥匙卡亮出来 */
  keyCard: NewKeyCard | null
}

let state: State = { user: null, asking: false, keyCard: null }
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

/** 答复等着登录的人：登录成了接着做，没登录就算了 */
function settle() {
  const ok = state.user !== null
  waiting.forEach((resolve) => resolve(ok))
  waiting = []
}

/** 登录框关闭时调用 */
export function finishLogin() {
  update({ asking: false })
  settle()
}

/**
 * 注册。成了以后登录框换成钥匙卡，用户说存好了，等着登录的事才往下走。
 * signal 中断时，请求还没发出去就不注册了；已经发出去的收不回来，照常走完
 */
export async function signUp(name: string, password: string, signal: AbortSignal) {
  const { user, recoveryCode } = await register(name, password, signal)
  // 钥匙卡是画出来的，要用到标题的字体
  await document.fonts.ready
  update({ user, asking: false, keyCard: { name: user.name, code: recoveryCode, first: true } })
}

/** 换一张新的钥匙卡，旧的随即作废 */
export async function renewKeyCard(name: string, password: string) {
  const code = await renewRecoveryCode(password)
  await document.fonts.ready
  update({ keyCard: { name, code, first: false } })
}

/** 钥匙卡存好了 */
export function dismissKeyCard() {
  update({ keyCard: null })
  settle()
}
