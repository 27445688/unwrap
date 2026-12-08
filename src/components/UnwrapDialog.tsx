import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { openCapsule } from '../data/api'
import type { Capsule } from '../data/types'
import { now } from '../lib/clock'
import { messageOf } from '../lib/errors'
import { beijingDate } from '../lib/format'
import { holidayOf, type HolidayId } from '../lib/holidays'
import { prefersReducedMotion } from '../lib/motion'
import { playSound } from '../lib/sound'
import { BURST_COLORS } from '../lib/theme'
import { toast } from '../lib/toast'
import { daysAgo, daysSince } from '../lib/zero'
import { fxBurst } from '../scene/fx'
import { CapsuleArt } from './CapsuleArt'
import { Dialog } from './ui/Dialog'

/** 每种胶囊怎么拆：按钮上的字，和拆的时候屏幕下方的一句话 */
const HOW: Record<HolidayId, { action: string; doing: string }> = {
  christmas: { action: '拉开丝带', doing: '丝带松开了…' },
  newyear: { action: '揭开火漆', doing: '火漆裂开了…' },
  spring: { action: '拆开红包', doing: '红包打开了…' },
}

const part = (name: string) => `[data-part="${name}"]`

/**
 * 拆封：先是一个封着的胶囊，点一下，丝带松开（或火漆裂开、红包翻开），纸条升起来，展开成一封信。
 * 内容在弹层打开时就去取，所以点下去的时候信已经在手里了。
 */
export function UnwrapDialog({
  capsule,
  me,
  onOpened,
  onClose,
}: {
  capsule: Capsule
  me: string
  /** 信取到了、动画也放完了 */
  onOpened: (text: string) => void
  onClose: () => void
}) {
  const titleId = useId()
  const holiday = holidayOf(capsule.holiday)
  const how = HOW[capsule.holiday]
  const [text, setText] = useState<string | null>(null)
  const [stage, setStage] = useState<'sealed' | 'opening' | 'letter'>('sealed')
  const art = useRef<HTMLDivElement>(null)
  const whose = capsule.from !== me ? `${capsule.from} 送你的` : capsule.to !== me ? `你送给 ${capsule.to} 的` : '写给自己的'

  // 弹层一打开就去取信
  const close = useEffectEvent(onClose)
  useEffect(() => {
    let alive = true
    openCapsule(capsule.id)
      .then((body) => alive && setText(body))
      .catch((error: unknown) => {
        toast(messageOf(error))
        if (alive) close()
      })
    return () => {
      alive = false
    }
  }, [capsule.id])

  // 封着的时候，胶囊轻轻浮着，等人来拆
  useGSAP(
    () => {
      if (stage !== 'sealed' || prefersReducedMotion()) return
      gsap.to(art.current, { y: -8, rotation: 1.5, duration: 1.6, ease: 'sine.inOut', yoyo: true, repeat: -1 })
    },
    { scope: art, dependencies: [stage] },
  )

  // 拆封动画
  useGSAP(
    () => {
      if (stage !== 'opening') return
      playSound('paper')
      if (prefersReducedMotion()) {
        setStage('letter')
        return
      }
      const box = art.current!.getBoundingClientRect()
      const burst = (count: number, power: number) => fxBurst(box.left + box.width / 2, box.top + box.height * 0.42, BURST_COLORS[capsule.holiday], count, power)
      const timeline = gsap.timeline({ onComplete: () => setStage('letter') })
      timeline.to(art.current, { y: 0, rotation: 0, scale: 1.06, duration: 0.25, ease: 'power2.out' })
      if (capsule.holiday === 'christmas') {
        timeline
          // 蝴蝶结抖两下，松开，飘走
          .to(part('seal'), { rotation: 14, transformOrigin: '50% 80%', duration: 0.09, yoyo: true, repeat: 3, ease: 'sine.inOut' })
          .to(part('seal'), { y: -46, scaleX: 1.5, scaleY: 0.4, opacity: 0, transformOrigin: '50% 50%', duration: 0.4, ease: 'power2.in' })
          // 盒盖弹起来，翻到一边掉下去；光从盒子里透出来
          .to(part('lid'), { x: 34, y: -70, rotation: 28, transformOrigin: '50% 50%', duration: 0.42, ease: 'back.out(2.2)' }, '-=0.1')
          .add(() => burst(22, 1.1), '<')
          .fromTo(part('rays'), { opacity: 0, scale: 0.3, rotation: -20 }, { opacity: 1, scale: 1, rotation: 0, duration: 0.6, ease: 'power2.out' }, '<')
          .to(part('lid'), { x: 110, y: 130, rotation: 96, opacity: 0, duration: 0.55, ease: 'power2.in' }, '-=0.2')
      } else {
        // 火漆（或红包上的“福”）先转一圈，再裂开掉下去
        if (capsule.holiday === 'spring') {
          timeline.to(part('seal'), { scaleX: -1, transformOrigin: '50% 50%', duration: 0.16, yoyo: true, repeat: 3, ease: 'sine.inOut' })
        } else {
          timeline.to(part('seal'), { scale: 1.25, transformOrigin: '50% 50%', duration: 0.16, yoyo: true, repeat: 1, ease: 'power2.out' })
        }
        timeline
          .to(part('seal'), { y: 96, rotation: 70, scale: 0.7, opacity: 0, transformOrigin: '50% 50%', duration: 0.45, ease: 'power2.in' })
          .add(() => burst(18, 1), '<')
          // 封口从正面翻起来，翻到背面朝上
          .to(part('lid'), { scaleY: 0, transformOrigin: '50% 0%', duration: 0.2, ease: 'power1.in' }, '-=0.2')
          .set(part('lid-back'), { opacity: 1 })
          .fromTo(part('lid-back'), { scaleY: 0, transformOrigin: '50% 0%' }, { scaleY: -1, duration: 0.3, ease: 'back.out(2)' })
          .fromTo(part('rays'), { opacity: 0, scale: 0.3, rotation: -20 }, { opacity: 1, scale: 1, rotation: 0, duration: 0.6, ease: 'power2.out' }, '<')
      }
      timeline
        // 纸条从里面升起来，越升越大，整个胶囊退到后面去
        .to(part('note'), { y: capsule.holiday === 'spring' ? -104 : -96, duration: 0.6, ease: 'power2.out' }, '-=0.35')
        .add(() => burst(26, 1.3), '-=0.15')
        .to(part('rays'), { rotation: 40, duration: 0.9, ease: 'none' }, '<')
        .to(art.current, { scale: 1.5, opacity: 0, duration: 0.45, ease: 'power2.in' }, '-=0.55')
    },
    { scope: art, dependencies: [stage] },
  )

  // 信展开的那一刻：告诉外面这个胶囊拆过了
  const done = useRef<HTMLButtonElement>(null)
  const opened = useEffectEvent(onOpened)
  useEffect(() => {
    if (stage !== 'letter' || text === null) return
    opened(text)
    playSound('chime', { volume: 0.8 })
    done.current?.focus({ preventScroll: true })
  }, [stage, text])

  if (stage === 'letter' && text !== null) {
    const mine = capsule.from === me
    return (
      <Dialog onClose={onClose} labelledBy={titleId}>
        <article className="letter">
          <header className="letter-head">
            <span>
              写于 {daysAgo(capsule.createdAt, now())} · {beijingDate(capsule.createdAt)}
            </span>
            <span>{holiday.name}开封</span>
          </header>
          {/* 称呼：给自己的写“这天的我”，好友之间写收信人的名字。信里自己已经以对方的名字开头的，就不再重复 */}
          <h2 id={titleId} className={capsule.to !== capsule.from && text.trimStart().startsWith(capsule.to) ? 'sr-only' : 'letter-to'}>
            {capsule.to === capsule.from ? `${holiday.name}这天的我` : capsule.to}：
          </h2>
          <p className="letter-body">{text}</p>
          <footer className="letter-foot">—— {capsule.to === capsule.from ? `${beijingDate(capsule.createdAt)}的我` : mine ? `${capsule.from}（我）` : capsule.from}</footer>
        </article>
        <div className="mt-5 flex justify-center">
          <button ref={done} type="button" className="btn-primary" onClick={onClose}>
            收好了
          </button>
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog onClose={onClose} labelledBy={titleId}>
      <div className="flex flex-col items-center py-2 text-center">
        {/* 拆的时候纸条和光会升到标题的位置上来，标题先让开 */}
        <div className={`transition-opacity duration-300 ${stage === 'sealed' ? '' : 'opacity-0'}`}>
          <p className="text-sm text-gold">{holiday.name}到了</p>
          <h2 id={titleId} className="mt-1 text-xl font-medium">
            {whose}
            {holiday.capsule}
          </h2>
        </div>
        <button
          type="button"
          data-autofocus=""
          className="unwrap-art mt-2 rounded-3xl"
          disabled={stage !== 'sealed'}
          onClick={() => setStage('opening')}
          aria-label={`${how.action}，拆开这个${holiday.capsule}`}
        >
          <div ref={art} className="size-60 sm:size-64">
            <CapsuleArt holiday={capsule.holiday} className="size-full" />
          </div>
        </button>
        <p className="min-h-6 text-sm text-ink-muted" role="status">
          {stage === 'sealed'
            ? `封于 ${beijingDate(capsule.createdAt)}，等了 ${daysSince(capsule.createdAt, now())} 天`
            : stage === 'opening'
              ? how.doing
              : '正在取信…'}
        </p>
        <button type="button" className="btn-primary mt-4" disabled={stage !== 'sealed'} onClick={() => setStage('opening')}>
          {how.action}
        </button>
      </div>
    </Dialog>
  )
}
