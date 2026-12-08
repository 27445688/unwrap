import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { Capsule } from '../data/types'
import { clockSettled, useClockSettled, useNow } from '../lib/clock'
import { anyDialogOpen, useDialogOpen } from '../lib/dialogs'
import { HOLIDAYS, holidayOf, phaseOf, type HolidayId } from '../lib/holidays'
import { prefersReducedMotion } from '../lib/motion'
import { markCelebrated, useCelebrated, useOpened } from '../lib/opened'
import { playTick } from '../lib/sound'
import { CONFETTI_COLORS } from '../lib/theme'
import { TITLE_MS, countdownDigit, openableCount } from '../lib/zero'
import { fxConfetti } from '../scene/fx'
import { sceneInput } from '../scene/input'

/** 零点标题下面的两行小字 */
const LINES: Record<HolidayId, [sub: string, date: string]> = {
  christmas: ['MERRY CHRISTMAS', '2026 · 12 · 25'],
  newyear: ['HAPPY NEW YEAR', '2027 · 1 · 1'],
  spring: ['丁未羊年 · 新春大吉', '2027 · 2 · 6'],
}

/** 零点那一刻铺满屏幕的祝福语：一个字一个字落下来，停几秒，再淡出去让位给首屏 */
function ZeroTitle({ id, openable }: { id: HolidayId; openable: number }) {
  const holiday = holidayOf(id)
  const [sub, date] = LINES[id]
  const root = useRef<HTMLDivElement>(null)
  useGSAP(
    () => {
      if (prefersReducedMotion()) return
      gsap
        .timeline()
        .from('.zero-char', { scale: 2.6, opacity: 0, y: 46, filter: 'blur(16px)', duration: 0.9, ease: 'back.out(1.5)', stagger: 0.13 })
        .from('.zero-line', { opacity: 0, y: 18, duration: 0.7, ease: 'power2.out', stagger: 0.16 }, '-=0.45')
        // 字轻轻地呼吸着，直到淡出
        .to('.zero-char', { scale: 1.035, duration: 1.4, ease: 'sine.inOut', yoyo: true, repeat: 1, stagger: 0.08 }, '-=0.2')
        .to(root.current, { opacity: 0, scale: 1.07, duration: 0.9, ease: 'power2.in' }, TITLE_MS / 1000 - 0.95)
    },
    { scope: root },
  )
  return (
    <div ref={root} className="zero-title">
      <p className="zero-line zero-date">{date}</p>
      <p className="zero-words font-display gold-glow">
        {[...holiday.greeting].map((char, i) => (
          <span key={i} className="zero-char text-gold-gradient">
            {char}
          </span>
        ))}
      </p>
      <p className="zero-line zero-sub">{sub}</p>
      {openable > 0 && <p className="zero-line zero-note">你有 {openable} 个胶囊可以拆了</p>}
    </div>
  )
}

/**
 * 零点那一刻的全套仪式：最后十秒全屏倒数，零点整放出祝福语、彩纸，并让场景放终场。
 * 节日当天第一次打开页面（或者第一次切到这个节日）也放一遍；之后要看得点首屏上的“重放”。
 */
export function ZeroMoment({
  holidayId,
  capsules,
  replay,
  onSwitch,
}: {
  holidayId: HolidayId
  capsules: Capsule[]
  /** 每加一次，就重放一遍 */
  replay: number
  onSwitch: (id: HolidayId) => void
}) {
  const nowMs = useNow()
  const opened = useOpened()
  const holiday = holidayOf(holidayId)
  const [title, setTitle] = useState<HolidayId | null>(null)
  // 有弹层开着（正在写留言、登录、看信），或者还没和服务器对过表，就先不动。
  // 这几样都要用 hook 读：直接调函数的话，React Compiler 会把第一次读到的值缓存住
  const dialogOpen = useDialogOpen()
  const settled = useClockSettled()
  const celebrated = useCelebrated(holiday)
  const busy = dialogOpen || !settled

  // 快到零点了：切到这个节日，把人带回首屏。正在打字的人不打扰
  const soon = HOLIDAYS.find((h) => countdownDigit(h, nowMs) !== null)?.id
  const switchTo = useEffectEvent(onSwitch)
  useEffect(() => {
    if (!soon || anyDialogOpen() || !clockSettled() || document.activeElement?.matches('input, textarea')) return
    switchTo(soon)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [soon])
  const digit = !busy && soon === holidayId ? countdownDigit(holiday, nowMs) : null

  // 读秒：每一秒滴答一声，最后一秒音高一些（没开声音时什么也不做）
  useEffect(() => {
    if (digit !== null) playTick(digit === 1)
  }, [digit])

  const lastBegin = useRef(-Infinity)
  const begin = useEffectEvent(() => {
    // 开发模式下 React 会把同一个 effect 连跑两遍，只认第一遍
    if (performance.now() - lastBegin.current < 400) return
    lastBegin.current = performance.now()
    markCelebrated(holiday)
    setTitle(holidayId)
    sceneInput.celebrate()
    fxConfetti(CONFETTI_COLORS[holidayId], holidayId === 'newyear')
  })
  // 零点到了，或者节日当天第一次看到这个节日
  const due = phaseOf(holiday, nowMs) === 'today' && !busy && !celebrated
  useEffect(() => {
    if (due) begin()
  }, [due, holidayId])
  // 点了首屏上的“重放”
  useEffect(() => {
    if (replay > 0) begin()
  }, [replay])

  useEffect(() => {
    if (!title) return
    const timer = window.setTimeout(() => setTitle(null), TITLE_MS)
    return () => window.clearTimeout(timer)
  }, [title])

  // 倒数和祝福语占着屏幕的时候，首屏原有的文字先让开（见 index.css 里的 data-zero）
  const showing = digit !== null || title !== null
  useEffect(() => {
    document.documentElement.toggleAttribute('data-zero', showing)
    return () => document.documentElement.removeAttribute('data-zero')
  }, [showing])

  if (!showing) return null
  return (
    <div className="zero-layer">
      {digit !== null && (
        <div className="zero-count" aria-hidden="true">
          <p className="zero-count-label">距离{holiday.name}</p>
          <div className="zero-dial">
            <svg viewBox="0 0 100 100" className="zero-ring">
              <circle cx="50" cy="50" r="46" className="zero-ring-track" />
              {/* 每一秒重新走一圈 */}
              <circle key={digit} cx="50" cy="50" r="46" className="zero-ring-sweep" />
            </svg>
            <span key={digit} className="zero-digit font-display text-gold-gradient">
              {digit}
            </span>
          </div>
        </div>
      )}
      {title && (
        <>
          <ZeroTitle key={`${title}-${replay}`} id={title} openable={openableCount(capsules, title, nowMs, opened)} />
          <p className="sr-only" role="status">
            {holidayOf(title).greeting}
          </p>
        </>
      )}
    </div>
  )
}
