import { EyeOff, Flag, Heart, MessageCircle, Pin } from 'lucide-react'
import { useRef, useState } from 'react'
import { addComment, hideMessage, listComments, pinMessage, reportMessage, toggleLike } from '../data/api'
import type { Message } from '../data/types'
import { now } from '../lib/clock'
import { messageOf } from '../lib/errors'
import { timeAgo } from '../lib/format'
import { requireLogin, useSession } from '../lib/session'
import { BURST_COLORS } from '../lib/theme'
import { toast } from '../lib/toast'
import { fxBurst } from '../scene/fx'
import { Avatar, CommentThread } from './CommentThread'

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
  if (source !== message) {
    setSource(message)
    setGone(false)
    if (!touched) setLike({ liked: message.liked, likes: message.likes })
  }
  const [bumps, setBumps] = useState(0)
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [commentCount, setCommentCount] = useState(message.comments)
  // 字数不设上限，长留言在墙上先折起来
  const long = message.text.length > 220 || message.text.split('\n').length > 8
  const likeButton = useRef<HTMLButtonElement>(null)
  const nowMs = now()
  const podium = rank !== undefined && rank <= 3

  async function onLike() {
    if (!(await requireLogin())) return
    // 先在界面上变过来，再等服务器的结果；失败就改回去
    const before = like
    const liked = !like.liked
    setTouched(true)
    setLike({ liked, likes: like.likes + (liked ? 1 : -1) })
    setBumps((n) => n + 1)
    if (liked) {
      const box = likeButton.current!.getBoundingClientRect()
      fxBurst(box.left + 21, box.top + box.height / 2, BURST_COLORS[message.holiday], 14, 0.8)
    }
    try {
      setLike(await toggleLike(message.id))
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
      await hideMessage(message.id)
      setGone(true)
      toast('已隐藏，可以在下面的管理里恢复')
      onModerated()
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
          <p className="text-xs text-ink-faint">{timeAgo(message.createdAt, nowMs)}</p>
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

      <p
        className={`mt-3 text-base leading-relaxed break-words whitespace-pre-wrap ${long && !expanded ? 'line-clamp-8' : ''}`}
      >
        {message.text}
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
        <button
          type="button"
          aria-label="举报"
          title="举报"
          onClick={() => void onReport()}
          className="-mr-3 inline-grid size-11 place-items-center rounded-full text-ink-faint transition-colors hover:bg-raised hover:text-ink"
        >
          <Flag size={15} aria-hidden="true" />
        </button>
      </footer>

      {open && (
        <CommentThread
          load={() => listComments(message.id)}
          add={(text) => addComment(message.id, text)}
          onAdded={() => setCommentCount((n) => n + 1)}
        />
      )}
    </article>
  )
}
