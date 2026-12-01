import { Send } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import type { Comment } from '../data/types'
import { now } from '../lib/clock'
import { messageOf } from '../lib/errors'
import { requireLogin } from '../lib/session'
import { toast } from '../lib/toast'
import { timeAgo } from '../lib/format'

function hueOf(name: string) {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)!) % 360
  return hash
}

export function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full font-semibold ${small ? 'size-7 text-xs' : 'size-9 text-sm'}`}
      style={{ background: `hsl(${hueOf(name)} 42% 30%)` }}
    >
      {[...name][0]}
    </span>
  )
}

/** 一串评论加一个输入框。留言墙的卡片和拆开后的胶囊共用 */
export function CommentThread({
  load,
  add,
  onAdded,
}: {
  load: () => Promise<Comment[]>
  add: (text: string) => Promise<Comment>
  onAdded?: () => void
}) {
  const [comments, setComments] = useState<Comment[] | null>(null)
  const [draft, setDraft] = useState('')
  const nowMs = now()

  // 展开时拉一次
  const fetchAll = useEffectEvent(load)
  useEffect(() => {
    let alive = true
    fetchAll()
      .then((list) => {
        if (alive) setComments(list)
      })
      .catch((error: unknown) => toast(messageOf(error)))
    return () => {
      alive = false
    }
  }, [])

  async function submit() {
    const text = draft.trim()
    if (!text || !(await requireLogin())) return
    try {
      const created = await add(text)
      setDraft('')
      setComments((list) => [...(list ?? []), created])
      onAdded?.()
    } catch (error) {
      toast(messageOf(error))
    }
  }

  return (
    <div className="mt-2 border-t border-line pt-3">
      {comments === null ? (
        <p className="text-sm text-ink-faint">加载中…</p>
      ) : comments.length === 0 ? (
        <p className="text-sm text-ink-faint">还没有评论，说点什么吧</p>
      ) : (
        <ul className="space-y-3">
          {comments.map((c) => (
            <li key={c.id} className="flex gap-2.5">
              <Avatar name={c.author} small />
              <div className="min-w-0">
                <p className="text-xs text-ink-faint">
                  {c.author} · {timeAgo(c.createdAt, nowMs)}
                </p>
                <p className="text-sm break-words whitespace-pre-wrap">{c.text}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <input
          className="field h-11 min-w-0 flex-1 px-3.5"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="写评论"
          aria-label="写评论"
        />
        <button type="submit" className="btn-ghost w-11 shrink-0 px-0!" aria-label="发送评论" disabled={!draft.trim()}>
          <Send size={16} aria-hidden="true" />
        </button>
      </form>
    </div>
  )
}
