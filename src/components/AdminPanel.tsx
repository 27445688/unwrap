import { useEffect, useState } from 'react'
import { banUser, deleteMessage, dismissReports, hideMessage, listHidden, listReports } from '../data/api'
import type { ModerationItem } from '../data/types'
import { messageOf } from '../lib/errors'
import { HOLIDAYS, type Holiday, type HolidayId } from '../lib/holidays'
import { toast } from '../lib/toast'
import { Segmented } from './ui/Segmented'

interface Loaded {
  holiday: HolidayId
  hidden: ModerationItem[]
  reports: { holiday: Holiday; items: ModerationItem[] }[]
}

/** 只有管理员看得到：当前节日那面墙上被举报的、已经隐藏的留言，和处理它们的几个按钮 */
export function AdminPanel({
  holiday,
  rev,
  onChanged,
  onSelect,
}: {
  holiday: Holiday
  rev: number
  onChanged: () => void
  onSelect: (id: HolidayId) => void
}) {
  const [tab, setTab] = useState<'reports' | 'hidden'>('reports')
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    let alive = true
    Promise.all([listHidden(holiday.id), ...HOLIDAYS.map((h) => listReports(h.id))])
      .then(([hidden, ...lists]) => {
        if (alive) setLoaded({ holiday: holiday.id, hidden, reports: HOLIDAYS.map((h, i) => ({ holiday: h, items: lists[i] })) })
      })
      .catch((error: unknown) => toast(messageOf(error)))
    return () => {
      alive = false
    }
  }, [holiday.id, rev])

  const act = (action: Promise<unknown>, done: string) => {
    action
      .then(() => {
        toast(done)
        onChanged()
      })
      .catch((error: unknown) => toast(messageOf(error)))
  }

  const current = loaded?.holiday === holiday.id ? loaded : null
  const reports = current?.reports.find((r) => r.holiday.id === holiday.id)?.items
  const elsewhere = current?.reports.filter((r) => r.holiday.id !== holiday.id && r.items.length > 0) ?? []
  const items = tab === 'reports' ? reports : current?.hidden
  const count = (n: number | undefined) => n !== undefined && <span className="text-xs tabular-nums text-ink-faint">{n}</span>

  return (
    <section className="mx-auto max-w-6xl px-4 pt-8 pb-12 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-xl">
          <h2 className="font-display text-3xl">管理</h2>
          <p className="mt-1 text-sm text-ink-muted">
            {tab === 'reports'
              ? `${holiday.short}留言墙上被举报、还没处理的留言。隐藏后别人就看不到了，以后还能恢复；删除不能恢复。停用账号后，这个人发过的留言和评论都不再显示，也不能再登录。`
              : `${holiday.short}留言墙上已经隐藏的留言。隐藏错了、账号停用错了，都可以在这里恢复；确定不要的可以删除，删除不能恢复。`}
          </p>
        </div>
        <Segmented
          label="管理列表"
          value={tab}
          options={[
            { value: 'reports', label: <>被举报{count(reports?.length)}</> },
            { value: 'hidden', label: <>已隐藏{count(current?.hidden.length)}</> },
          ]}
          onChange={setTab}
        />
      </div>
      {elsewhere.map(({ holiday: other, items: pending }) => (
        <div key={other.id} className="card mt-4 flex flex-wrap items-center justify-between gap-2 py-2 pr-2 pl-4 text-sm">
          <p>
            {other.short}留言墙还有 {pending.length} 条举报没处理
          </p>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              setTab('reports')
              onSelect(other.id)
            }}
          >
            切到{other.short}
          </button>
        </div>
      ))}
      {items?.length === 0 && (
        <p className="card mt-6 p-6 text-ink-muted">{tab === 'reports' ? '没有待处理的举报。' : '没有隐藏的留言。'}</p>
      )}
      <ul className="mt-6 space-y-3">
        {items?.map((item) => (
          <li key={item.id} className="card p-4">
            <p className="text-sm text-ink-muted">
              {item.author}
              {item.authorBanned && ' · 账号已停用'}
              {tab === 'reports' && ` · 被举报 ${item.reports} 次`}
            </p>
            <p className="mt-2 line-clamp-6 break-words whitespace-pre-wrap">{item.text}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {tab === 'reports' ? (
                <>
                  <button type="button" className="btn-ghost" onClick={() => act(hideMessage(item.id), '已隐藏')}>
                    隐藏留言
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => act(dismissReports(item.id), '已忽略')}>
                    没问题，忽略
                  </button>
                </>
              ) : item.authorBanned ? (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    if (!window.confirm(`恢复账号“${item.author}”？这个人发过的留言和评论会重新显示，也能再登录。`)) return
                    act(banUser(item.author, false), '账号已恢复')
                  }}
                >
                  恢复账号
                </button>
              ) : (
                <button type="button" className="btn-ghost" onClick={() => act(hideMessage(item.id, false), '已恢复显示')}>
                  恢复显示
                </button>
              )}
              <button
                type="button"
                className="btn-ghost text-tint"
                onClick={() => {
                  if (!window.confirm(`删除“${item.author}”的这条留言？删掉以后不能恢复，下面的评论和点赞也一起删掉。`)) return
                  act(deleteMessage(item.id), '已删除')
                }}
              >
                删除留言
              </button>
              {tab === 'reports' && !item.authorBanned && (
                <button
                  type="button"
                  className="btn-ghost text-tint"
                  onClick={() => {
                    if (!window.confirm(`停用账号“${item.author}”？`)) return
                    act(
                      banUser(item.author).then(() => hideMessage(item.id)),
                      '账号已停用',
                    )
                  }}
                >
                  停用这个账号
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
