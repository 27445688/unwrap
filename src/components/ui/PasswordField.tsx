import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'

/** 密码输入框，点右边的眼睛切换明文 */
export function PasswordField({
  id,
  value,
  onChange,
  autoComplete,
  autoFocus = false,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
  /** 弹层打开时光标先落在这里 */
  autoFocus?: boolean
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative mt-2">
      <input
        id={id}
        data-autofocus={autoFocus ? '' : undefined}
        className="field h-12 pr-12 pl-3.5"
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        minLength={6}
        required
      />
      <button
        type="button"
        className="absolute inset-y-0 right-0 grid w-12 place-items-center text-ink-muted"
        onClick={() => setVisible(!visible)}
        aria-label={visible ? '隐藏密码' : '显示密码'}
        aria-pressed={visible}
      >
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  )
}
