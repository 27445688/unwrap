import { Flag, Pencil, Send, Trash } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import { deleteComment, editComment, reportComment } from '../data/api'
import type { Comment } from '../data/types'
import { now } from '../lib/clock'
import { messageOf } from '../lib/errors'
import { requireLogin, useSession } from '../lib/session'
import { toast } from '../lib/toast'
import { timeAgo } from '../lib/format'
import { ActionMenu } from './ui/Menu'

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
  onRemoved,
  moderator = false,
  reportable = false,
  rev,
}: {
  load: () => Promise<Comment[]>
  add: (text: string) => Promise<Comment>
  onAdded?: () => void
  onRemoved?: () => void
  moderator?: boolean
  /** 能不能举报别人的评论。留言墙上能；胶囊是两个人之间的事，不归管理员管 */
  reportable?: boolean
  /** 变了就重新拉一遍：管理员在别处隐藏、恢复了这里的评论 */
  rev?: unknown
}) {
  const { user } = useSession()
  const [comments, setComments] = useState<Comment[] | null>(null)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const nowMs = now()

  // 展开时拉一次，之后 rev 变了再拉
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
  }, [rev])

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

  async function save() {
    const text = editing?.text.trim()
    if (!editing || !text) return
    try {
      const saved = await editComment(editing.id, text)
      setComments((list) => (list ?? []).map((c) => (c.id === saved.id ? saved : c)))
      setEditing(null)
    } catch (error) {
      toast(messageOf(error))
    }
  }

  async function remove(comment: Comment) {
    if (!window.confirm('删除这条评论？删掉以后不能恢复。')) return
    try {
      await deleteComment(comment.id)
      setComments((list) => (list ?? []).filter((c) => c.id !== comment.id))
      onRemoved?.()
    } catch (error) {
      toast(messageOf(error))
    }
  }

  async function report(comment: Comment) {
    if (!(await requireLogin()) || !window.confirm('举报这条评论？管理员会来查看。')) return
    try {
      await reportComment(comment.id)
      toast('已举报，谢谢')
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
              <div className="min-w-0 flex-1">
                <p className="text-xs text-ink-faint">
                  {c.author} · {timeAgo(c.createdAt, nowMs)}
                  {c.edited && ' · 已编辑'}
                </p>
                {editing?.id === c.id ? (
                  <form
                    className="mt-1 flex flex-wrap justify-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      void save()
                    }}
                  >
                    <input
                      autoFocus
                      className="field h-11 px-3.5"
                      value={editing.text}
                      onChange={(e) => setEditing({ id: c.id, text: e.target.value })}
                      aria-label="编辑评论"
                    />
                    <button type="button" className="btn-ghost" onClick={() => setEditing(null)}>
                      取消
                    </button>
                    <button type="submit" className="btn-ghost text-gold" disabled={!editing.text.trim() || editing.text.trim() === c.text}>
                      保存
                    </button>
                  </form>
                ) : (
                  <p className="text-sm break-words whitespace-pre-wrap">{c.text}</p>
                )}
              </div>
              {user && (c.author === user.name || moderator) ? (
                editing?.id !== c.id && (
                  <ActionMenu
                    className="-my-2 -mr-2 shrink-0 self-start"
                    label="评论的更多操作"
                    actions={[
                      { label: '编辑', icon: <Pencil size={15} aria-hidden="true" />, onSelect: () => setEditing({ id: c.id, text: c.text }) },
                      { label: '删除', icon: <Trash size={15} aria-hidden="true" />, danger: true, onSelect: () => void remove(c) },
                    ]}
                  />
                )
              ) : (
                reportable && (
                  <button
                    type="button"
                    aria-label="举报这条评论"
                    title="举报这条评论"
                    onClick={() => void report(c)}
                    className="-my-2 -mr-2 inline-grid size-11 shrink-0 place-items-center self-start rounded-full text-ink-faint transition-colors hover:bg-raised hover:text-ink"
                  >
                    <Flag size={13} aria-hidden="true" />
                  </button>
                )
              )}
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
