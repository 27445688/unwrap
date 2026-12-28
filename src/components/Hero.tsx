import { ChevronDown, Gift, PenLine, RotateCcw, Sparkles, Volume2 } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState, type Ref } from 'react'
import type { Capsule } from '../data/types'
import { useNow } from '../lib/clock'
import { currentHoliday, phaseOf, seasonAt, type Holiday, type HolidayId, type Theme } from '../lib/holidays'
import { useOpened } from '../lib/opened'
import { setSoundOn, useSoundOn } from '../lib/sound'
import { openableCount } from '../lib/zero'
import { sceneInput } from '../scene/input'
import { Countdown } from './Countdown'
import { HolidaySwitcher } from './HolidaySwitcher'

const HINTS: Record<Theme, string> = {
  christmas: '拖动绕树一圈，点点圣诞老人、小火车、邮筒和礼物',
  newyear: '拖动绕钟楼一圈，点点夜空、钟楼、摩天轮和电视塔',
  spring: '拖动绕塔一圈，点夜空、水面、鞭炮和龙灯试试',
}

export function Hero({
  ref,
  holiday,
  capsules,
  onSelect,
  onCompose,
  onReplay,
  onLayout,
}: {
  ref: Ref<HTMLElement>
  holiday: Holiday
  /** 当前账号的胶囊：节日当天要告诉他有几个可以拆了 */
  capsules: Capsule[]
  onSelect: (id: HolidayId) => void
  /** 写一句：封起来（private），或者贴到墙上（public） */
  onCompose: (mode: 'private' | 'public') => void
  /** 再放一遍零点的庆祝 */
  onReplay: () => void
  /** 文字占到哪里了、场景主体的脚最低能落到哪里：场景要把树摆在文字挡不住的地方 */
  onLayout: (right: number, bottom: number, floor: number) => void
}) {
  const nowMs = useNow()
  const phase = phaseOf(holiday, nowMs)
  const openable = openableCount(capsules, holiday.id, nowMs, useOpened())
  // 胶囊只能封到还没到的节日。最后一个节日也到了以后，就只能往墙上贴了
  const season = seasonAt(nowMs)
  const canSeal = season.some((h) => phaseOf(h, nowMs) === 'upcoming')
  const [tapped, setTapped] = useState(false)
  const soundOn = useSoundOn()
  // 声音是关着的：快到零点和节日当天，提醒一句可以打开
  const invite = !soundOn && (
    <button type="button" className="btn-ghost" onClick={() => setSoundOn(true)}>
      <Volume2 size={16} aria-hidden="true" />
      打开声音
    </button>
  )
  // 一次按下：原地松手算点击，横向拖动算转场景。
  // 竖向滑动时浏览器会接管成滚动并发来 pointercancel，两样都不算
  const press = useRef<{ x: number; y: number; lastX: number; dragging: boolean } | null>(null)

  const content = useRef<HTMLDivElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  const report = useEffectEvent(onLayout)
  useEffect(() => {
    const el = content.current!
    const buttons = actions.current!
    const measure = () => {
      // 各行宽窄不一，取最宽的那一行；位置都按页面滚在顶部时算
      let right = 0
      for (const child of el.children) right = Math.max(right, child.getBoundingClientRect().right)
      const scroll = window.scrollY
      const box = buttons.getBoundingClientRect()
      // 手机上主按钮浮在屏幕底部，树夹在文字和按钮之间；宽屏上按钮跟在文字后面
      const floating = getComputedStyle(buttons).position === 'absolute'
      const bottom = (floating ? el.getBoundingClientRect().bottom : box.bottom) + scroll
      const floor = floating ? box.top + scroll - 10 : window.innerHeight * 0.93
      report(Math.round(right), Math.round(bottom), Math.round(floor))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    observer.observe(buttons)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  return (
    <section
      ref={ref}
      id="top"
      className="hero relative flex min-h-svh flex-col items-center px-5 pb-[30svh] pt-[clamp(72px,11svh,140px)] text-center select-none"
      onPointerDown={(e) => {
        // 按在按钮和链接上的不算
        if ((e.target as Element).closest('button, a')) return
        press.current = { x: e.clientX, y: e.clientY, lastX: e.clientX, dragging: false }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const p = press.current
        if (!p) return
        if (!p.dragging && Math.abs(e.clientX - p.x) > 8) {
          p.dragging = true
          setTapped(true)
        }
        if (p.dragging) sceneInput.drag(e.clientX - p.lastX)
        p.lastX = e.clientX
      }}
      onPointerCancel={() => {
        if (press.current?.dragging) sceneInput.release()
        press.current = null
      }}
      onPointerUp={(e) => {
        const p = press.current
        press.current = null
        if (!p) return
        if (p.dragging) {
          sceneInput.release()
        } else if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= 10) {
          sceneInput.tap(e.clientX, e.clientY)
          setTapped(true)
        }
      }}
    >
      <div ref={content} className="hero-content relative flex w-full max-w-2xl flex-col items-center">
        <HolidaySwitcher value={holiday} nowMs={nowMs} onChange={onSelect} />

        {phase === 'upcoming' && (
          <>
            <h1 className="mt-[clamp(16px,3.6svh,40px)] flex items-baseline gap-3 text-base text-ink-muted sm:text-lg">
              距离
              <span className="font-display text-gold-gradient text-4xl sm:text-5xl">{holiday.name}</span>
              还有
            </h1>
            <div className="mt-[clamp(4px,1.4svh,16px)]">
              <Countdown remainingMs={holiday.startMs - nowMs} />
            </div>
            <p className="hero-note mt-[clamp(10px,2.2svh,20px)] text-sm tracking-wide text-ink-muted">
              {holiday.dateLabel} 零点 · 北京时间
            </p>
            {holiday.startMs - nowMs < 90_000 && invite && <div className="mt-3">{invite}</div>}
          </>
        )}
        {phase === 'today' && (
          <>
            <h1 className="font-display text-gold-gradient gold-glow mt-[clamp(28px,6svh,48px)] text-[clamp(56px,16vw,128px)] leading-tight">
              {holiday.greeting}
            </h1>
            <p className="hero-note mt-3 text-ink-muted">
              {openable > 0 ? `今天是${holiday.name}，你有 ${openable} 个胶囊可以拆了` : `今天是${holiday.name}，封存到今天的胶囊可以拆了`}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button type="button" className="btn-ghost" onClick={onReplay}>
                <Sparkles size={16} aria-hidden="true" />
                重放零点的庆祝
              </button>
              {invite}
            </div>
          </>
        )}
        {phase === 'past' && (
          <>
            <h1 className="font-display mt-[clamp(28px,6svh,48px)] text-4xl text-ink sm:text-5xl">{holiday.name}已经过去</h1>
            {season.includes(holiday) ? (
              <p className="mt-4 text-ink-muted">这面墙留作纪念，大家写下的话都还在</p>
            ) : (
              // 翻回了往年的节日：上面三个都是往年的，要给一条回来的路
              <>
                <p className="mt-4 text-ink-muted">{holiday.dateLabel} · 这面墙留作纪念</p>
                <button type="button" className="btn-ghost mt-4" onClick={() => onSelect(currentHoliday(nowMs).id)}>
                  <RotateCcw size={16} aria-hidden="true" />
                  回到现在
                </button>
              </>
            )}
          </>
        )}

      </div>

      {/* 手机上主按钮浮在屏幕底部，拇指够得着，中间整块留给场景 */}
      <div
        ref={actions}
        className="hero-actions relative flex flex-col items-center max-sm:absolute max-sm:inset-x-0 max-sm:top-[calc(100svh-108px)]"
      >
        {phase === 'today' && openable > 0 ? (
          // 节日当天有胶囊可拆：主按钮带他去拆
          <a href="#capsules" className="btn-primary mt-[clamp(16px,3.6svh,32px)] max-sm:mt-0">
            <Gift size={18} aria-hidden="true" />
            拆开我的胶囊
          </a>
        ) : (
          <button
            type="button"
            className="btn-primary mt-[clamp(16px,3.6svh,32px)] max-sm:mt-0"
            onClick={() => onCompose(canSeal ? 'private' : 'public')}
          >
            <PenLine size={18} aria-hidden="true" />
            {canSeal ? '写一句，封起来' : '写一句，贴到墙上'}
          </button>
        )}
        <a
          href="#wall"
          className="hero-note mt-1 inline-flex min-h-11 items-center gap-1 px-3 text-sm text-ink-muted transition-colors hover:text-ink max-sm:hidden"
        >
          看看大家写了什么
          <ChevronDown size={16} aria-hidden="true" />
        </a>
      </div>
      {/* 提示贴在首屏底部，不占文字块的高度 */}
      <p
        className={`hero-note pointer-events-none absolute inset-x-0 top-[calc(100svh-40px)] text-xs text-ink-muted transition-opacity duration-500 ${tapped ? 'opacity-0' : ''}`}
        aria-hidden="true"
      >
        {HINTS[holiday.theme]}
      </p>
    </section>
  )
}
