import { useEffect, useState, useSyncExternalStore } from 'react'
import { seasonAt, type Holiday } from './holidays'

// 访客设备上的钟不可信，倒计时和开封时间一律以服务器的时间为准
let offsetMs = 0

// 开发时在地址后面加 ?now=2026-12-24T23:59:45%2B08:00，页面上的时间就从那一刻开始走，每次刷新重来，
// 用来看零点前后的效果。只影响页面显示：胶囊到没到时间仍然由服务器说了算
const pinned = import.meta.env.DEV
  ? Date.parse((new URLSearchParams(window.location.search).get('now') ?? '').replace(' ', '+'))
  : NaN
if (!Number.isNaN(pinned)) offsetMs = pinned - Date.now()

// 和服务器对过表了没有。对表之前用的是访客设备上的钟，可能差着好几个小时：
// 零点的庆祝每个节日只自动放一次，不能凭一个不准的钟就放掉
let settled = !Number.isNaN(pinned)
const settledListeners = new Set<() => void>()

/** 对表失败（比如断网）时调用：就按本机的钟来 */
export function settleClock() {
  if (settled) return
  settled = true
  settledListeners.forEach((listener) => listener())
}

/** 用服务器返回的时间校正本机的钟。sentAt 是发出请求时的本机时间，用来扣掉一半的网络往返 */
export function syncClock(serverNow: number, sentAt: number) {
  if (Number.isNaN(pinned)) offsetMs = serverNow - (sentAt + Date.now()) / 2
  settleClock()
}

export const clockSettled = () => settled

/** 和服务器对过表了没有 */
export function useClockSettled(): boolean {
  return useSyncExternalStore((listener) => {
    settledListeners.add(listener)
    return () => settledListeners.delete(listener)
  }, clockSettled)
}

export const now = () => Date.now() + offsetMs

/** 现在是哪一季。和服务器对完表、或者开着页面过了春节，会变 */
export function useSeason(): readonly Holiday[] {
  return useSyncExternalStore(
    (listener) => {
      settledListeners.add(listener)
      const timer = window.setInterval(listener, 60_000)
      return () => {
        settledListeners.delete(listener)
        window.clearInterval(timer)
      }
    },
    () => seasonAt(now()),
  )
}

/** 每到整秒更新一次的当前时间 */
export function useNow(): number {
  const [value, setValue] = useState(now)
  useEffect(() => {
    let timer = 0
    const tick = () => {
      setValue(now())
      timer = window.setTimeout(tick, 1000 - (now() % 1000) + 4)
    }
    timer = window.setTimeout(tick, 1000 - (now() % 1000) + 4)
    return () => window.clearTimeout(timer)
  }, [])
  return value
}
