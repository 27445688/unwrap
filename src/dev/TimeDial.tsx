import { useState } from 'react'
import { now } from '../lib/clock'
import { HOLIDAYS } from '../lib/holidays'

// 只在开发模式下出现的小面板：把服务器的“现在”拨到某个节日的零点前，看零点和拆封的效果。
// 生产构建里没有它，服务器上也没有它用的那个接口（见 server/index.ts 的 setNow）。

/** 拨到零点前多少秒：留出重新加载页面和场景的时间 */
const LEAD_SECONDS = 22

async function jump(target: number | null) {
  await fetch('/api/dev/clock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ now: target }) })
  // 让零点的庆祝可以再放一遍
  for (const key of Object.keys(localStorage)) if (key.startsWith('unwrap:celebrated:')) localStorage.removeItem(key)
  window.location.assign(window.location.pathname)
}

const beijing = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function TimeDial() {
  // 打开面板的那一刻服务器是几点；没打开时是 null
  const [openedAt, setOpenedAt] = useState<number | null>(null)
  return (
    <div className="fixed bottom-3 left-3 z-[80] text-xs">
      <button
        type="button"
        className="rounded-full border border-line bg-panel px-3 py-1.5 text-ink-muted"
        onClick={() => setOpenedAt(openedAt === null ? now() : null)}
      >
        开发：拨时间
      </button>
      {openedAt !== null && (
        <div className="card absolute bottom-9 left-0 flex w-56 flex-col gap-1.5 p-3">
          <p className="text-ink-faint">服务器现在是 {beijing.format(openedAt)}（北京时间）</p>
          {HOLIDAYS.map((holiday) => (
            <button key={holiday.id} type="button" className="btn-ghost min-h-9! justify-start!" onClick={() => void jump(holiday.startMs - LEAD_SECONDS * 1000)}>
              {holiday.short}零点前 {LEAD_SECONDS} 秒
            </button>
          ))}
          <button type="button" className="btn-ghost min-h-9! justify-start!" onClick={() => void jump(null)}>
            回到真实时间
          </button>
          <button
            type="button"
            className="btn-ghost min-h-9! justify-start!"
            onClick={() => {
              localStorage.removeItem('unwrap:opened')
              window.location.reload()
            }}
          >
            忘掉拆过的胶囊
          </button>
        </div>
      )}
    </div>
  )
}
