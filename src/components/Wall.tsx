import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { PenLine } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PAGE_SIZE, listMessages } from '../data/api'
import type { Message, WallSort } from '../data/types'
import { useSeason } from '../lib/clock'
import { messageOf } from '../lib/errors'
import { datedName, openedUntil, type Holiday, type HolidayId } from '../lib/holidays'
import { prefersReducedMotion } from '../lib/motion'
import { toast } from '../lib/toast'
import { MessageCard } from './MessageCard'
import { Segmented } from './ui/Segmented'

const TABS = [
  { value: 'new', label: '最新' },
  { value: 'top', label: '榜单' },
] as const

export function Wall({
  holiday,
  viewer,
  rev,
  freshId,
  canPost,
  onCompose,
  moderationRev,
  onModerated,
  onSelect,
}: {
  holiday: Holiday
  /** 当前登录的账号名。换了人要重新拉一遍：每条留言“我赞没赞过”因人而异 */
  viewer: string
  /** 每发一条新留言加一，触发重新拉取 */
  rev: number
  freshId: string | null
  canPost: boolean
  onCompose: () => void
  moderationRev: number
  onModerated: () => void
  onSelect: (id: HolidayId) => void
}) {
  const season = useSeason()
  const [tab, setTab] = useState<WallSort>('new')
  const [seenRev, setSeenRev] = useState(rev)
  // 刚发了新留言：切回“最新”，新留言才看得到
  if (seenRev !== rev) {
    setSeenRev(rev)
    setTab('new')
  }

  const key = `${holiday.id}:${tab}`
  // more：后面是否可能还有更早的留言
  const [loaded, setLoaded] = useState<{ key: string; items: Message[]; more: boolean } | null>(null)
  useEffect(() => {
    let alive = true
    listMessages(holiday.id, tab)
      .then((items) => {
        if (alive) setLoaded({ key, items, more: tab === 'new' && items.filter((m) => !m.pinned).length === PAGE_SIZE })
      })
      .catch((error: unknown) => toast(messageOf(error)))
    return () => {
      alive = false
    }
  }, [holiday.id, tab, rev, key, viewer, moderationRev])

  async function loadMore() {
    if (!loaded) return
    try {
      const older = await listMessages(holiday.id, 'new', loaded.items[loaded.items.length - 1].id)
      setLoaded((current) =>
        current?.key === loaded.key
          ? { ...current, items: [...current.items, ...older], more: older.length === PAGE_SIZE }
          : current,
      )
    } catch (error) {
      toast(messageOf(error))
    }
  }

  // 换节日或换排序时，卡片依次浮现
  const list = useRef<HTMLDivElement>(null)
  useGSAP(
    () => {
      if (!loaded?.items.length || prefersReducedMotion()) return
      gsap.from('.msg-card', {
        opacity: 0,
        y: 16,
        duration: 0.45,
        ease: 'power2.out',
        stagger: 0.035,
        clearProps: 'opacity,transform',
      })
    },
    { scope: list, dependencies: [loaded?.key] },
  )

  const items = loaded?.items ?? []
  // 同一个节日、别的年份的墙：从今年的翻回往年，或者从往年的回来
  const otherYears = openedUntil(season).filter((h) => h.theme === holiday.theme && h.id !== holiday.id)
  return (
    <section id="wall" className="mx-auto max-w-6xl scroll-mt-4 px-4 pt-16 pb-12 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl sm:text-4xl">{datedName(holiday, season, 'short')}留言墙</h2>
          <p className="mt-1 text-sm text-ink-muted">贴在墙上的话所有人都能看到，喜欢就点个赞</p>
        </div>
        <div className="flex items-center gap-2">
          <Segmented label="排序方式" value={tab} options={TABS} onChange={setTab} />
          {canPost && (
            <button type="button" className="btn-ghost" onClick={onCompose}>
              <PenLine size={16} aria-hidden="true" />
              我也写一句
            </button>
          )}
        </div>
      </div>

      <div ref={list} className="mt-6 grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((message, i) => (
          <MessageCard
            key={message.id}
            message={message}
            rank={tab === 'top' ? i + 1 : undefined}
            fresh={message.id === freshId}
            onModerated={onModerated}
          />
        ))}
      </div>
      {loaded && items.length === 0 && (
        <p className="card mt-6 p-8 text-center text-ink-muted">这面墙还空着，写下第一句吧。</p>
      )}
      {loaded?.more && (
        <p className="mt-6 text-center">
          <button type="button" className="btn-ghost" onClick={() => void loadMore()}>
            再看更早的
          </button>
        </p>
      )}
      {otherYears.length > 0 && (
        <p className="mt-6 flex flex-wrap justify-center gap-2">
          {otherYears.map((h) => (
            <button
              key={h.id}
              type="button"
              className="btn-ghost"
              onClick={() => {
                onSelect(h.id)
                document.getElementById('wall')?.scrollIntoView({ behavior: 'smooth' })
              }}
            >
              看 {h.year} 年的{h.short}留言墙
            </button>
          ))}
        </p>
      )}
    </section>
  )
}
