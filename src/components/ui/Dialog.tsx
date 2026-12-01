import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// 可能同时开着两层弹层（写留言时弹出登录框）：键盘只归最上面那层管
const open: symbol[] = []

const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

/** 手机上是底部弹层，宽屏上是居中的对话框。挂载即打开 */
export function Dialog({
  onClose,
  labelledBy,
  children,
}: {
  onClose: () => void
  labelledBy: string
  children: ReactNode
}) {
  const panel = useRef<HTMLDivElement>(null)
  const close = useEffectEvent(onClose)

  useEffect(() => {
    const el = panel.current!
    const opener = document.activeElement as HTMLElement | null
    const self = Symbol()
    open.push(self)
    document.documentElement.style.overflow = 'hidden'
    ;(el.querySelector<HTMLElement>('[data-autofocus]') ?? el).focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (open[open.length - 1] !== self) return
      if (e.key === 'Escape') {
        close()
        return
      }
      if (e.key !== 'Tab') return
      // 焦点只在弹层内循环
      const items = el.querySelectorAll<HTMLElement>(FOCUSABLE)
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      open.splice(open.indexOf(self), 1)
      if (!open.length) document.documentElement.style.overflow = ''
      opener?.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div className="dialog-root">
      <div className="dialog-scrim" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className="dialog-panel"
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}
