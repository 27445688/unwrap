import { Ellipsis } from 'lucide-react'
import type { ReactNode } from 'react'
import { useMenu } from '../../lib/menu'

export interface MenuAction {
  label: string
  icon: ReactNode
  danger?: boolean
  onSelect: () => void
}

export function ActionMenu({ label, actions, className = '' }: { label: string; actions: MenuAction[]; className?: string }) {
  const { open, setOpen, root, trigger, onBlur } = useMenu()

  return (
    <div ref={root} className={`relative ${className}`} onBlur={onBlur}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen(!open)}
        className="inline-grid size-11 place-items-center rounded-full text-ink-faint transition-colors hover:bg-raised hover:text-ink"
      >
        <Ellipsis size={16} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 bottom-full z-10 mb-1 w-max min-w-28 rounded-2xl border border-line bg-panel p-1.5 text-ink shadow-lg">
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-sm hover:bg-raised ${action.danger ? 'text-tint' : ''}`}
              onClick={() => {
                setOpen(false)
                action.onSelect()
              }}
            >
              {action.icon}
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
