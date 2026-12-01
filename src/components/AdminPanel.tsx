import { useEffect, useState } from 'react'
import { banUser, dismissReports, hideMessage, listReports } from '../data/api'
import type { Report } from '../data/types'
import { messageOf } from '../lib/errors'
import { holidayOf } from '../lib/holidays'
import { toast } from '../lib/toast'

/** 只有管理员看得到：被举报的留言，和处理它们的几个按钮 */
export function AdminPanel() {
  const [reports, setReports] = useState<Report[] | null>(null)
  // 每处理完一条加一，触发重新拉取
  const [version, setVersion] = useState(0)

  useEffect(() => {
    listReports()
      .then(setReports)
      .catch((error: unknown) => toast(messageOf(error)))
  }, [version])

  const act = (action: Promise<unknown>, done: string) => {
    action
      .then(() => {
        toast(done)
        setVersion((n) => n + 1)
      })
      .catch((error: unknown) => toast(messageOf(error)))
  }

  return (
    <section className="mx-auto max-w-6xl px-4 pt-8 pb-12 sm:px-6">
      <h2 className="font-display text-3xl">管理</h2>
      <p className="mt-1 text-sm text-ink-muted">
        被举报的留言。隐藏后别人就看不到了；停用账号后，这个人发过的留言和评论都不再显示，也不能再登录。
      </p>
      {reports?.length === 0 && <p className="card mt-6 p-6 text-ink-muted">没有待处理的举报。</p>}
      <ul className="mt-6 space-y-3">
        {reports?.map((report) => (
          <li key={report.id} className="card p-4">
            <p className="text-sm text-ink-muted">
              {report.author} · {holidayOf(report.holiday).short}留言墙 · 被举报 {report.reports} 次
            </p>
            <p className="mt-2 line-clamp-6 break-words whitespace-pre-wrap">{report.text}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn-ghost" onClick={() => act(hideMessage(report.id), '已隐藏')}>
                隐藏留言
              </button>
              <button type="button" className="btn-ghost" onClick={() => act(dismissReports(report.id), '已忽略')}>
                没问题，忽略
              </button>
              <button
                type="button"
                className="btn-ghost text-tint"
                onClick={() => {
                  if (!window.confirm(`停用账号“${report.author}”？`)) return
                  act(
                    banUser(report.author).then(() => hideMessage(report.id)),
                    '账号已停用',
                  )
                }}
              >
                停用这个账号
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
