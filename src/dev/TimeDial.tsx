import { useEffect, useState } from 'react'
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

/** 一个候选音效：output/sounds/cut.py 剪出来的，清单在 candidates/manifest.json（都只在本地，不进仓库） */
interface Candidate {
  slot: string
  label: string
  file: string
  ship: string | null
  author: string
  seconds: number
}

/** 试听：每种声音的候选挨个点着听。“在用”的是已经接进场景的那个，想换就告诉开发者换哪个 */
function Audition() {
  const [list, setList] = useState<Candidate[] | null>(null)
  useEffect(() => {
    fetch('/output/sounds/candidates/manifest.json')
      .then((response) => response.json())
      .then(setList)
      .catch(() => setList([]))
  }, [])
  if (!list) return null
  if (!list.length) return <p className="text-ink-faint">没有找到候选音效（output/sounds/candidates/）</p>
  const slots = [...new Set(list.map((item) => item.slot))]
  return (
    <div className="max-h-[50vh] overflow-y-auto pr-1">
      {slots.map((slot) => (
        <div key={slot} className="mt-2">
          <p className="text-ink-muted">{slot}</p>
          {list
            .filter((item) => item.slot === slot)
            .map((item) => (
              <button
                key={item.file}
                type="button"
                className="btn-ghost mt-1 min-h-8! w-full justify-between! px-3!"
                onClick={() => void new Audio(`/output/sounds/candidates/${item.file}`).play()}
              >
                <span>
                  ▶ {item.label}
                  <span className="text-ink-faint">（{item.seconds} 秒）</span>
                </span>
                {item.ship && <span className="text-gold">在用</span>}
              </button>
            ))}
        </div>
      ))}
    </div>
  )
}

const beijing = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function TimeDial() {
  // 打开面板的那一刻服务器是几点；没打开时是 null
  const [openedAt, setOpenedAt] = useState<number | null>(null)
  const [audition, setAudition] = useState(false)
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
        <div className="card absolute bottom-9 left-0 flex w-72 flex-col gap-1.5 p-3">
          <p className="text-ink-faint">服务器现在是 {beijing.format(openedAt)}（北京时间）</p>
          {HOLIDAYS.map((holiday) => (
            <button key={holiday.id} type="button" className="btn-ghost min-h-9! justify-start!" onClick={() => void jump(holiday.startMs - LEAD_SECONDS * 1000)}>
              {holiday.year} {holiday.short}零点前 {LEAD_SECONDS} 秒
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
          <button type="button" className="btn-ghost min-h-9! justify-start!" onClick={() => setAudition(!audition)}>
            试听音效
          </button>
          {audition && <Audition />}
        </div>
      )}
    </div>
  )
}
