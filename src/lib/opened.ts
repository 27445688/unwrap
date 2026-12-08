import { useSyncExternalStore } from 'react'

// 这台设备上拆开过哪些胶囊。拆过的再点就直接看内容，不再放一遍拆封动画。
// 只记在浏览器里：换一台设备会再拆一次，内容不受影响。

const KEY = 'unwrap:opened'
const listeners = new Set<() => void>()

function read(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

let opened = read()

export function markOpened(id: string) {
  if (opened.has(id)) return
  opened = new Set(opened).add(id)
  try {
    localStorage.setItem(KEY, JSON.stringify([...opened]))
  } catch {
    // 隐私模式下存不了：这次会话里仍然记得
  }
  listeners.forEach((listener) => listener())
}

/** 拆开过的胶囊的编号 */
export function useOpened(): ReadonlySet<string> {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => opened,
  )
}

// 零点的庆祝在这台设备上放过没有：每个节日只自动放一次，之后要看得自己点“重放”。
// 按节日的开始时间记，所以明年的同一个节日还会再放
type Dated = { id: string; startMs: number }
const celebratedKey = (holiday: Dated) => `unwrap:celebrated:${holiday.id}:${holiday.startMs}`
const celebratedNow = new Set<string>()

function hasCelebrated(holiday: Dated): boolean {
  const key = celebratedKey(holiday)
  if (celebratedNow.has(key)) return true
  try {
    return localStorage.getItem(key) !== null
  } catch {
    return false
  }
}

export function markCelebrated(holiday: Dated) {
  const key = celebratedKey(holiday)
  celebratedNow.add(key)
  try {
    localStorage.setItem(key, '1')
  } catch {
    // 存不了就只在这次打开页面期间记着：最多是下次打开再放一遍
  }
  listeners.forEach((listener) => listener())
}

/** 这个节日的零点庆祝在这台设备上放过没有 */
export function useCelebrated(holiday: Dated): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => hasCelebrated(holiday),
  )
}
