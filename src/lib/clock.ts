import { useEffect, useState } from 'react'

// 访客设备上的钟不可信，倒计时和开封时间一律以服务器的时间为准
let offsetMs = 0

/** 用服务器返回的时间校正本机的钟。sentAt 是发出请求时的本机时间，用来扣掉一半的网络往返 */
export function syncClock(serverNow: number, sentAt: number) {
  offsetMs = serverNow - (sentAt + Date.now()) / 2
}

export const now = () => Date.now() + offsetMs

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
