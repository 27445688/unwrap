import { Eye, EyeOff, X } from 'lucide-react'
import { useId, useState } from 'react'
import { login, register, resetPassword } from '../data/api'
import { messageOf } from '../lib/errors'
import { drawKeyCard } from '../lib/keycard'
import { finishLogin, setUser } from '../lib/session'
import { Dialog } from './ui/Dialog'
import { Segmented } from './ui/Segmented'

type Mode = 'login' | 'register' | 'reset'

const TABS = [
  { value: 'login', label: '登录' },
  { value: 'register', label: '注册' },
] as const

const SUBMIT: Record<Mode, string> = { login: '登录', register: '注册', reset: '重设密码并登录' }

export function AuthDialog() {
  const id = useId()
  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // 注册成功后展示的钥匙卡。恢复码只有这一次机会看到
  const [card, setCard] = useState<{ code: string; image: string } | null>(null)

  function close() {
    if (card && !window.confirm('钥匙卡只显示这一次。确定已经保存好了吗？')) return
    finishLogin()
  }

  async function submit() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (mode === 'register') {
        const result = await register(name, password)
        setUser(result.user)
        await document.fonts.ready
        setCard({ code: result.recoveryCode, image: drawKeyCard(result.user.name, result.recoveryCode) })
      } else {
        setUser(mode === 'login' ? await login(name, password) : await resetPassword(name, code, password))
        finishLogin()
      }
    } catch (failure) {
      setError(messageOf(failure))
    } finally {
      setBusy(false)
    }
  }

  if (card) {
    return (
      <Dialog onClose={close} labelledBy={`${id}title`}>
        <h2 id={`${id}title`} className="font-display text-gold-gradient text-2xl">
          注册好了，请保存钥匙卡
        </h2>
        <p className="mt-2 text-sm text-ink-muted">
          这是找回账号的唯一凭证，只显示这一次。手机上长按图片存进相册；不要发给别人。
        </p>
        <img src={card.image} alt={`钥匙卡，恢复码 ${card.code}`} className="mt-4 w-full rounded-2xl border border-line" />
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <a href={card.image} download="unwrap-钥匙卡.png" className="btn-ghost">
            下载图片
          </a>
          <button type="button" data-autofocus className="btn-primary min-h-11! px-5!" onClick={() => finishLogin()}>
            我保存好了
          </button>
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog onClose={close} labelledBy={`${id}title`}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="flex items-center gap-3">
          <h2 id={`${id}title`} className="font-display flex-1 text-2xl">
            {mode === 'reset' ? '重设密码' : '登录后继续'}
          </h2>
          <button type="button" className="btn-ghost w-11 shrink-0 px-0!" onClick={close} aria-label="关闭">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {mode !== 'reset' && (
          <Segmented
            label="登录还是注册"
            value={mode}
            options={TABS}
            onChange={(next) => {
              setMode(next)
              setError('')
            }}
            className="mt-5"
          />
        )}
        {mode === 'register' && (
          <p className="mt-3 text-sm text-ink-muted">
            不用手机号，也不用邮箱。注册后会给你一张钥匙卡，忘记密码时只能凭它找回，请一定保存好。
          </p>
        )}
        {mode === 'reset' && <p className="mt-3 text-sm text-ink-muted">填上账号名和钥匙卡上的恢复码，就可以设一个新密码。</p>}

        <label htmlFor={`${id}name`} className="mt-5 block text-sm text-ink-muted">
          账号名
        </label>
        <input
          id={`${id}name`}
          data-autofocus
          className="field mt-2 h-12 px-3.5"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={40}
          required
        />
        {mode === 'register' && <p className="mt-1.5 text-xs text-ink-faint">最多 20 个字，中文、英文、符号都可以。别人会看到这个名字。</p>}

        {mode === 'reset' && (
          <>
            <label htmlFor={`${id}code`} className="mt-4 block text-sm text-ink-muted">
              恢复码
            </label>
            <input
              id={`${id}code`}
              className="field mt-2 h-12 px-3.5 uppercase"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              required
            />
          </>
        )}

        <label htmlFor={`${id}password`} className="mt-4 block text-sm text-ink-muted">
          {mode === 'reset' ? '新密码' : '密码'}
        </label>
        <div className="relative mt-2">
          <input
            id={`${id}password`}
            className="field h-12 pr-12 pl-3.5"
            type={visible ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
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
        {mode !== 'login' && <p className="mt-1.5 text-xs text-ink-faint">至少 6 位。可以点右边的眼睛核对一遍，免得打错。</p>}

        <p role="alert" className="mt-3 min-h-5 text-sm text-tint">
          {error}
        </p>
        <button type="submit" className="btn-primary mt-1 w-full" disabled={busy}>
          {busy ? '请稍候…' : SUBMIT[mode]}
        </button>
        <p className="mt-3 text-center text-sm">
          <button
            type="button"
            className="min-h-11 px-3 text-ink-muted underline-offset-4 hover:underline"
            onClick={() => {
              setMode(mode === 'reset' ? 'login' : 'reset')
              setError('')
            }}
          >
            {mode === 'reset' ? '返回登录' : '忘记密码？用钥匙卡找回'}
          </button>
        </p>
      </form>
    </Dialog>
  )
}
