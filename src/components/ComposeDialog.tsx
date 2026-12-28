import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { Gift, Globe, Lock, Send, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { ApiError, createMessage, sealCapsule } from '../data/api'
import type { Capsule, Message } from '../data/types'
import { now } from '../lib/clock'
import { messageOf } from '../lib/errors'
import { phaseOf, seasonAt, type Holiday, type HolidayId } from '../lib/holidays'
import { prefersReducedMotion } from '../lib/motion'
import { requireLogin } from '../lib/session'
import { BURST_COLORS } from '../lib/theme'
import { toast } from '../lib/toast'
import { fxBurst } from '../scene/fx'
import { CapsuleArt } from './CapsuleArt'
import { Dialog } from './ui/Dialog'
import { Segmented } from './ui/Segmented'

/** private：封给自己；friend：封给一位好友；public：贴到留言墙 */
export type ComposeMode = 'private' | 'friend' | 'public'

const MODES = [
  {
    value: 'private',
    label: (
      <>
        <Lock size={15} aria-hidden="true" />
        给自己
      </>
    ),
  },
  {
    value: 'friend',
    label: (
      <>
        <Gift size={15} aria-hidden="true" />
        给好友
      </>
    ),
  },
  {
    value: 'public',
    label: (
      <>
        <Globe size={15} aria-hidden="true" />
        公开
      </>
    ),
  },
] as const

const HELP: Record<ComposeMode, string> = {
  private: '只有你能看到。到所选节日的零点才能拆开，这期间你自己也看不到。',
  friend: '封好后会出现在好友的胶囊里，但到所选节日的零点才能拆开。拆开后你们俩都能看到，也都能在下面评论。',
  public: '所有人马上就能看到，可以点赞和评论。',
}

const part = (name: string) => `[data-part="${name}"]`

export function ComposeDialog({
  initialMode,
  initialHoliday,
  draft,
  onDraft,
  onPosted,
  onSealed,
  onClose,
}: {
  initialMode: ComposeMode
  initialHoliday: HolidayId
  /** 草稿存在外层：中途关掉弹层再打开，写了一半的话还在 */
  draft: string
  onDraft: (text: string) => void
  onPosted: (message: Message) => void
  onSealed: (capsule: Capsule) => void
  onClose: () => void
}) {
  const titleId = useId()
  const nowMs = now()
  const [mode, setMode] = useState(initialMode)
  const [picked, setPicked] = useState(initialHoliday)
  const [stage, setStage] = useState<'edit' | 'sealing' | 'sealed'>('edit')
  const [busy, setBusy] = useState(false)
  const [friend, setFriend] = useState('')
  const [friendError, setFriendError] = useState('')
  const friendInput = useRef<HTMLInputElement>(null)
  const sealing = mode !== 'public'

  // 只能写给当前这一季的节日。胶囊只能封到还没到的；公开留言在节日当天也能贴
  const season = seasonAt(nowMs)
  const allowed = (h: Holiday) => {
    const phase = phaseOf(h, nowMs)
    return sealing ? phase === 'upcoming' : phase !== 'past'
  }
  const holiday = season.find((h) => h.id === picked && allowed(h)) ?? season.find(allowed)
  const text = draft.trim()
  const to = friend.trim()
  const canSubmit = !!holiday && text.length > 0 && (mode !== 'friend' || to.length > 0) && !busy

  async function submit() {
    // 先写后登录：写完点提交时才要求登录，写好的内容不会丢
    if (!holiday || !canSubmit || !(await requireLogin())) return
    setBusy(true)
    try {
      if (mode === 'public') {
        onPosted(await createMessage(holiday.id, text))
      } else {
        onSealed(await sealCapsule(holiday.id, text, mode === 'friend' ? to : undefined))
        setStage('sealing')
      }
    } catch (error) {
      setBusy(false)
      if (mode === 'friend' && error instanceof ApiError && (error.status === 404 || error.status === 403)) {
        // 好友的账号名不存在，或者对方不接收：提示在输入框下面
        setFriendError(error.message)
        friendInput.current?.focus()
      } else {
        toast(messageOf(error))
      }
    }
  }

  // 封存动画：纸条落进胶囊，合上，封口
  const art = useRef<HTMLDivElement>(null)
  useGSAP(
    () => {
      if (stage !== 'sealing' || !holiday) return
      if (prefersReducedMotion()) {
        setStage('sealed')
        return
      }
      const timeline = gsap.timeline({ onComplete: () => setStage('sealed') })
      timeline.from(part('note'), { y: -118, duration: 0.6, ease: 'power2.in' }, 0.15)
      if (holiday.theme === 'christmas') {
        timeline.from(part('lid'), {
          x: 46,
          y: -46,
          rotation: 22,
          transformOrigin: '50% 50%',
          duration: 0.5,
          ease: 'bounce.out',
        })
      } else {
        // 封口先在背面朝上翻开，合上时翻到正面
        timeline
          .fromTo(
            part('lid-back'),
            { opacity: 1, scaleY: -1, transformOrigin: '50% 0%' },
            { scaleY: 0, duration: 0.18, ease: 'power1.in' },
          )
          .set(part('lid-back'), { opacity: 0 })
          .from(part('lid'), { scaleY: 0, transformOrigin: '50% 0%', duration: 0.3, ease: 'back.out(2)' })
      }
      timeline
        .from(part('seal'), { scale: 0, transformOrigin: '50% 50%', duration: 0.45, ease: 'back.out(2.6)' })
        .add(() => {
          const box = art.current!.getBoundingClientRect()
          fxBurst(box.left + box.width / 2, box.top + box.height / 2, BURST_COLORS[holiday.theme], 28, 1.25)
        }, '-=0.25')
        .to(art.current, { scale: 1.07, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.out' }, '<')
    },
    { scope: art, dependencies: [stage] },
  )

  const doneButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (stage === 'sealed') doneButton.current?.focus()
  }, [stage])

  if (stage !== 'edit' && holiday) {
    return (
      <Dialog onClose={onClose} labelledBy={titleId}>
        <div className="flex flex-col items-center py-2 text-center" role="status">
          <div ref={art} className="size-52">
            <CapsuleArt theme={holiday.theme} className="size-full" />
          </div>
          <h2 id={titleId} className="font-display text-gold-gradient text-3xl">
            {stage === 'sealing' ? '封存中…' : '封好了'}
          </h2>
          {/* 封存过程中先占好位置，封好后淡入，弹层高度不跳动 */}
          <div
            className={`flex flex-col items-center transition-opacity duration-300 ${stage === 'sealed' ? '' : 'invisible opacity-0'}`}
          >
            <p className="mt-3 max-w-sm text-sm text-ink-muted">
              {mode === 'friend'
                ? `这个${holiday.capsule}已经送到 ${to} 的胶囊里，${holiday.dateLabel} 零点（北京时间）自动解锁。到那时你们俩都能拆开，也都能在下面评论。`
                : `这个${holiday.capsule}会在 ${holiday.dateLabel} 零点（北京时间）自动解锁。在那之前，连你自己也看不到里面写了什么。`}
            </p>
            <button ref={doneButton} type="button" className="btn-primary mt-6" onClick={onClose}>
              好的，过节见
            </button>
          </div>
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog onClose={onClose} labelledBy={titleId}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        {/* 提交按钮放在顶部：手机键盘弹起时也不会被挡住 */}
        <div className="flex items-center gap-3">
          <button type="button" className="btn-ghost w-11 shrink-0 px-0!" onClick={onClose} aria-label="关闭">
            <X size={18} aria-hidden="true" />
          </button>
          <h2 id={titleId} className="font-display flex-1 text-2xl">
            写一句
          </h2>
          <button type="submit" className="btn-primary min-h-11! px-5!" disabled={!canSubmit}>
            {sealing ? (
              <>
                <Lock size={16} aria-hidden="true" />
                封起来
              </>
            ) : (
              <>
                <Send size={16} aria-hidden="true" />
                贴到墙上
              </>
            )}
          </button>
        </div>

        <Segmented label="留言方式" value={mode} options={MODES} onChange={setMode} className="mt-5" />
        <p className="mt-2 text-sm text-ink-muted">{HELP[mode]}</p>

        {mode === 'friend' && (
          <div className="mt-5">
            <label htmlFor={`${titleId}friend`} className="text-sm text-ink-muted">
              好友的账号名
            </label>
            <input
              ref={friendInput}
              id={`${titleId}friend`}
              className={`field mt-2 h-12 px-3.5 ${friendError ? 'border-tint!' : ''}`}
              value={friend}
              onChange={(e) => {
                setFriend(e.target.value)
                setFriendError('')
              }}
              placeholder="对方注册时用的名字"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={friendError ? true : undefined}
              aria-describedby={`${titleId}friendhelp`}
            />
            <p
              id={`${titleId}friendhelp`}
              role={friendError ? 'alert' : undefined}
              className={`mt-1.5 text-xs ${friendError ? 'text-tint' : 'text-ink-faint'}`}
            >
              {friendError || '要和对方的账号名完全一致。对方得先注册，才收得到。'}
            </p>
          </div>
        )}

        <p className="mt-5 text-sm text-ink-muted">{sealing ? '哪天拆开' : '贴到哪面墙'}</p>
        {holiday ? (
          <Segmented
            label={sealing ? '哪天拆开' : '贴到哪面墙'}
            value={holiday.id}
            options={season.map((h) => ({
              value: h.id,
              disabled: !allowed(h),
              label: (
                <>
                  <span className="font-medium">{h.short}</span>
                  <span className="text-xs text-ink-faint tabular-nums max-[349px]:hidden">{h.dayLabel}</span>
                </>
              ),
            }))}
            onChange={setPicked}
            className="mt-2"
          />
        ) : (
          <p className="mt-2 text-sm text-tint">
            {sealing && season.some((h) => phaseOf(h, nowMs) === 'today')
              ? '后面没有可以封存的节日了。可以改成“公开”，贴到今天的留言墙上。'
              : '三个节日都已经过去了，暂时不能再写。'}
          </p>
        )}

        <textarea
          data-autofocus={window.matchMedia('(pointer: fine)').matches ? '' : undefined}
          className="field mt-5 block h-40 resize-none p-3.5 leading-relaxed sm:h-48"
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          placeholder={
            mode === 'private'
              ? `写给${holiday?.name ?? '节日'}那天的自己…`
              : mode === 'friend'
                ? `写给${holiday?.name ?? '节日'}那天的 ta…`
                : '写下你想说的话…'
          }
          aria-label="留言内容"
        />
        <p className="mt-2 text-right text-xs text-ink-faint tabular-nums">{draft.length} 字</p>
      </form>
    </Dialog>
  )
}
