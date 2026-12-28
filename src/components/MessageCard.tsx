import { EyeOff, Flag, Heart, MessageCircle, Pencil, Pin, Trash } from 'lucide-react'
import { useRef, useState } from 'react'
import { addComment, deleteMessage, editMessage, likeMessage, listComments, pinMessage, reportMessage, setHidden } from '../data/api'
import type { Message } from '../data/types'
import { now } from '../lib/clock'
import { messageOf } from '../lib/errors'
import { timeAgo } from '../lib/format'
import { holidayOf } from '../lib/holidays'
import { requireLogin, useSession } from '../lib/session'
import { BURST_COLORS } from '../lib/theme'
import { toast } from '../lib/toast'
import { fxBurst } from '../scene/fx'
import { Avatar, CommentThread } from './CommentThread'
import { ActionMenu } from './ui/Menu'

export function MessageCard({
  message,
  rank,
  fresh,
  onModerated,
}: {
  message: Message
  rank?: number
  fresh: boolean
  onModerated: () => void
}) {
  const { user } = useSession()
  const [gone, setGone] = useState(false)
  const [like, setLike] = useState({ liked: message.liked, likes: message.likes })
  // 登录后留言墙会重新拉取，点赞状态跟着新数据走；但自己刚点过的这一条，以点击的结果为准
  const [source, setSource] = useState(message)
  const [touched, setTouched] = useState(false)
  const [body, setBody] = useState({ text: message.text, edited: message.edited })
  const [commentCount, setCommentCount] = useState(message.comments)
  if (source !== message) {
    setSource(message)
    setGone(false)
    setBody({ text: message.text, edited: message.edited })
    setCommentCount(message.comments)
    if (!touched) setLike({ liked: message.liked, likes: message.likes })
  }
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const mine = user?.name === message.author
  const [bumps, setBumps] = useState(0)
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  // 字数不设上限，长留言在墙上先折起来
  const long = body.text.length > 220 || body.text.split('\n').length > 8
  const likeButton = useRef<HTMLButtonElement>(null)
  const nowMs = now()
  const podium = rank !== undefined && rank <= 3

  async function onLike() {
    if (!(await requireLogin())) return
    // 先在界面上变过来，再等服务器的结果；失败就改回去。
    // 要赞还是要取消，按点下去那一刻看到的来：没登录时心都是空的，点了就是要赞，哪怕登录以后才知道以前赞过
    const before = like
    const liked = !like.liked
    setTouched(true)
    setLike({ liked, likes: like.likes + (liked ? 1 : -1) })
    setBumps((n) => n + 1)
    if (liked) {
      const box = likeButton.current!.getBoundingClientRect()
      fxBurst(box.left + 21, box.top + box.height / 2, BURST_COLORS[holidayOf(message.holiday).theme], 14, 0.8)
    }
    try {
      setLike(await likeMessage(message.id, liked))
    } catch (error) {
      setLike(before)
      toast(messageOf(error))
    }
  }

  async function onReport() {
    if (!(await requireLogin()) || !window.confirm('举报这条留言？管理员会来查看。')) return
    try {
      await reportMessage(message.id)
      toast('已举报，谢谢')
    } catch (error) {
      toast(messageOf(error))
    }
  }

  async function onHide() {
    if (!window.confirm(`隐藏 ${message.author} 的这条留言？`)) return
    try {
      await setHidden({ kind: 'message', id: message.id }, true)
      setGone(true)
      toast('已隐藏，可以在下面的管理里恢复')
      onModerated()
    } catch (error) {
      toast(messageOf(error))
    }
  }

  async function onSave() {
    const text = (draft ?? '').trim()
    if (!text) return
    setSaving(true)
    try {
      const saved = await editMessage(message.id, text)
      setBody({ text: saved.text, edited: saved.edited })
      setDraft(null)
      toast('已保存')
      if (user?.admin) onModerated()
    } catch (error) {
      toast(messageOf(error))
    } finally {
      setSaving(false)
    }
  }

  async function onDelete() {
    const whose = mine ? '这条留言' : `${message.author} 的这条留言`
    if (!window.confirm(`删除${whose}？删掉以后不能恢复，下面的评论和点赞也一起删掉。`)) return
    try {
      await deleteMessage(message.id)
      setGone(true)
      toast('已删除')
      if (user?.admin) onModerated()
    } catch (error) {
      toast(messageOf(error))
    }
  }

  async function onPin() {
    try {
      await pinMessage(message.id, !message.pinned)
      toast(message.pinned ? '已取消置顶' : '已置顶')
      onModerated()
    } catch (error) {
      toast(messageOf(error))
    }
  }

  if (gone) return null

  return (
    <article className={`msg-card card p-4 sm:p-5 ${fresh ? 'card-fresh' : ''} ${podium ? 'border-gold/45' : ''}`}>
      <header className="flex items-center gap-3">
        <Avatar name={message.author} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{message.author}</p>
          <p className="text-xs text-ink-faint">
            {timeAgo(message.createdAt, nowMs)}
            {body.edited && ' · 已编辑'}
          </p>
        </div>
        {message.pinned && (
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border border-gold/40 px-2 py-0.5 text-xs text-gold">
            <Pin size={12} aria-hidden="true" />
            置顶
          </span>
        )}
        {rank !== undefined && (
          <span
            className={`font-display text-3xl leading-none ${message.pinned ? '' : 'ml-auto'} ${podium ? 'text-gold-gradient' : 'text-ink-faint'}`}
            aria-label={`第 ${rank} 名`}
          >
            {rank}
          </span>
        )}
      </header>

      {draft !== null ? (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault()
            void onSave()
          }}
        >
          <textarea
            autoFocus
            className="field block resize-y p-3 leading-relaxed"
            rows={Math.min(12, Math.max(3, draft.split('\n').length + 1))}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="编辑留言"
          />
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setDraft(null)}>
              取消
            </button>
            <button type="submit" className="btn-ghost text-gold" disabled={saving || !draft.trim() || draft.trim() === body.text}>
              保存
            </button>
          </div>
        </form>
      ) : (
        <>
          <p
            className={`mt-3 text-base leading-relaxed break-words whitespace-pre-wrap ${long && !expanded ? 'line-clamp-8' : ''}`}
          >
            {body.text}
          </p>
          {long && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
              className="mt-1 -ml-2 inline-flex min-h-11 items-center px-2 text-sm text-gold"
            >
              {expanded ? '收起' : '展开全文'}
            </button>
          )}
        </>
      )}

      <footer className="mt-2 -ml-3 flex items-center">
        <button
          ref={likeButton}
          type="button"
          aria-pressed={like.liked}
          aria-label={like.liked ? '取消点赞' : '点赞'}
          onClick={() => void onLike()}
          className={`inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm transition-colors hover:bg-raised ${like.liked ? 'text-tint' : 'text-ink-muted'}`}
        >
          <Heart size={18} aria-hidden="true" fill={like.liked ? 'currentColor' : 'none'} />
          <span key={bumps} className={`like-count inline-block tabular-nums ${bumps ? 'is-bumped' : ''}`}>
            {like.likes}
          </span>
        </button>
        <button
          type="button"
          aria-expanded={open}
          aria-label="评论"
          onClick={() => setOpen(!open)}
          className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm text-ink-muted transition-colors hover:bg-raised"
        >
          <MessageCircle size={18} aria-hidden="true" />
          <span className="tabular-nums">{commentCount}</span>
        </button>
        <span className="flex-1" />
        {user?.admin && (
          <>
            <button
              type="button"
              aria-pressed={message.pinned}
              aria-label={message.pinned ? '取消置顶' : '置顶这条留言'}
              title={message.pinned ? '取消置顶' : '置顶这条留言'}
              onClick={() => void onPin()}
              className={`inline-grid size-11 place-items-center rounded-full transition-colors hover:bg-raised hover:text-ink ${message.pinned ? 'text-gold' : 'text-ink-faint'}`}
            >
              <Pin size={16} aria-hidden="true" fill={message.pinned ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              aria-label="隐藏这条留言"
              title="隐藏这条留言"
              onClick={() => void onHide()}
              className="inline-grid size-11 place-items-center rounded-full text-ink-faint transition-colors hover:bg-raised hover:text-ink"
            >
              <EyeOff size={16} aria-hidden="true" />
            </button>
          </>
        )}
        {mine || user?.admin ? (
          <ActionMenu
            className="-mr-3"
            label="更多操作"
            actions={[
              { label: '编辑', icon: <Pencil size={15} aria-hidden="true" />, onSelect: () => setDraft(body.text) },
              { label: '删除', icon: <Trash size={15} aria-hidden="true" />, danger: true, onSelect: () => void onDelete() },
            ]}
          />
        ) : (
          <button
            type="button"
            aria-label="举报"
            title="举报"
            onClick={() => void onReport()}
            className="-mr-3 inline-grid size-11 place-items-center rounded-full text-ink-faint transition-colors hover:bg-raised hover:text-ink"
          >
            <Flag size={15} aria-hidden="true" />
          </button>
        )}
      </footer>

      {open && (
        <CommentThread
          load={() => listComments(message.id)}
          add={(text) => addComment(message.id, text)}
          onAdded={() => setCommentCount((n) => n + 1)}
          onRemoved={() => setCommentCount((n) => Math.max(0, n - 1))}
          moderator={user?.admin}
          reportable
          rev={message}
        />
      )}
    </article>
  )
}
