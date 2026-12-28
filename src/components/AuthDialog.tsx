import { X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { login, resetPassword } from '../data/api'
import { messageOf } from '../lib/errors'
import { finishLogin, setUser, signUp } from '../lib/session'
import { Dialog } from './ui/Dialog'
import { PasswordField } from './ui/PasswordField'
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
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // 注册之前浏览器要先算一会儿题。这时关掉弹层就是不注册了；
  // 等请求发了出去，账号可能已经建好，关掉弹层也照样会亮出钥匙卡（见 session.ts 的 signUp）
  const signingUp = useRef<AbortController | null>(null)

  function close() {
    signingUp.current?.abort()
    finishLogin()
  }

  async function submit() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (mode === 'register') {
        signingUp.current = new AbortController()
        await signUp(name, password, signingUp.current.signal)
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
        <PasswordField id={`${id}password`} value={password} onChange={setPassword} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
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
