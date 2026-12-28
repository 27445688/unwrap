import { useState } from 'react'
import { pad2, splitDuration } from '../lib/format'

/** 一位数字。变化时旧数字向下滑出，新数字从上方落入 */
function Digit({ char }: { char: string }) {
  const [state, setState] = useState<{ current: string; previous: string | null }>({
    current: char,
    previous: null,
  })
  if (state.current !== char) setState({ current: char, previous: state.current })

  return (
    <span className="digit">
      {state.previous !== null && (
        <span key={`out-${state.current}`} className="digit-face is-out text-gold-gradient">
          {state.previous}
        </span>
      )}
      <span
        key={`in-${state.current}`}
        className={`digit-face text-gold-gradient ${state.previous !== null ? 'is-in' : ''}`}
      >
        {state.current}
      </span>
    </span>
  )
}

function Digits({ value }: { value: string }) {
  return (
    <span aria-hidden="true">
      {/* 从个位起编号，位数变化时各位的动画状态不串位 */}
      {[...value].map((char, i) => (
        <Digit key={value.length - i} char={char} />
      ))}
    </span>
  )
}

function Unit({ value, label }: { value: number; label: string }) {
  return (
    <span className="flex flex-col items-center gap-1">
      <Digits value={pad2(value)} />
      <span className="hero-note font-sans text-xs tracking-[0.2em] text-ink-muted" aria-hidden="true">
        {label}
      </span>
    </span>
  )
}

function Colon() {
  return (
    <span className="text-gold-gradient -translate-y-[0.08em] opacity-60" aria-hidden="true">
      :
    </span>
  )
}

export function Countdown({ remainingMs }: { remainingMs: number }) {
  const { days, hours, minutes, seconds } = splitDuration(remainingMs)
  // 最后一天没有“天”可数了，时分秒放大成主角
  const clockSize =
    days > 0 ? 'text-[clamp(26px,min(8.6vw,6.2svh),60px)]' : 'text-[clamp(44px,min(15.5vw,13svh),128px)]'

  return (
    <div
      className="gold-glow flex flex-col items-center font-display"
      role="timer"
      aria-label={`还有 ${days} 天 ${hours} 小时 ${minutes} 分`}
    >
      {days > 0 && (
        <div className="flex items-baseline gap-2 text-[clamp(72px,min(27vw,19svh),196px)] leading-none">
          <Digits value={String(days)} />
          <span className="text-gold-gradient text-[0.2em]" aria-hidden="true">
            天
          </span>
        </div>
      )}
      <div className={`mt-2 flex items-start gap-[0.28em] leading-none ${clockSize}`}>
        <Unit value={hours} label="时" />
        <Colon />
        <Unit value={minutes} label="分" />
        <Colon />
        <Unit value={seconds} label="秒" />
      </div>
    </div>
  )
}
