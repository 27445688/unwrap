import { X } from 'lucide-react'
import { useId, useState } from 'react'
import { messageOf } from '../lib/errors'
import { drawKeyCard } from '../lib/keycard'
import { dismissKeyCard, renewKeyCard, type NewKeyCard } from '../lib/session'
import { Dialog } from './ui/Dialog'
import { PasswordField } from './ui/PasswordField'

/** 亮出一张新的钥匙卡。恢复码只有这一次机会看到，所以随手点到弹层外面时要问一句 */
export function KeyCardDialog({ card }: { card: NewKeyCard }) {
  const titleId = useId()
  const [image] = useState(() => drawKeyCard(card.name, card.code))

  function close() {
    if (window.confirm('确定已经保存好了吗？这张钥匙卡关掉以后就看不到了，以后只能在账号菜单里重新生成一张。')) dismissKeyCard()
  }

  return (
    <Dialog onClose={close} labelledBy={titleId}>
      <h2 id={titleId} className="font-display text-gold-gradient text-2xl">
        {card.first ? '注册好了，请保存钥匙卡' : '新的钥匙卡，请保存'}
      </h2>
      <p className="mt-2 text-sm text-ink-muted">
        {card.first ? '忘记密码时，只能凭它找回账号。' : '原来那张已经作废，以后凭这一张找回账号。'}
        手机上长按图片存进相册；不要发给别人。
      </p>
      <img src={image} alt={`钥匙卡，恢复码 ${card.code}`} className="mt-4 w-full rounded-2xl border border-line" />
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <a href={image} download="unwrap-钥匙卡.png" className="btn-ghost">
          下载图片
        </a>
        <button type="button" data-autofocus className="btn-primary min-h-11! px-5!" onClick={dismissKeyCard}>
          我保存好了
        </button>
      </div>
    </Dialog>
  )
}

/** 重新生成钥匙卡：注册时没来得及存，或者弄丢了。再输一次密码，确认是本人 */
export function RenewKeyCardDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const id = useId()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await renewKeyCard(name, password)
      onClose()
    } catch (failure) {
      setError(messageOf(failure))
      setBusy(false)
    }
  }

  return (
    <Dialog onClose={onClose} labelledBy={`${id}title`}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="flex items-center gap-3">
          <h2 id={`${id}title`} className="font-display flex-1 text-2xl">
            重新生成钥匙卡
          </h2>
          <button type="button" className="btn-ghost w-11 shrink-0 px-0!" onClick={onClose} aria-label="关闭">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-3 text-sm text-ink-muted">
          注册时没来得及存，或者弄丢了，可以换一张新的。原来那张会马上作废。
        </p>
        <label htmlFor={`${id}password`} className="mt-5 block text-sm text-ink-muted">
          再输一次密码，确认是你本人
        </label>
        <PasswordField id={`${id}password`} value={password} onChange={setPassword} autoComplete="current-password" autoFocus />
        <p role="alert" className="mt-3 min-h-5 text-sm text-tint">
          {error}
        </p>
        <button type="submit" className="btn-primary mt-1 w-full" disabled={busy}>
          {busy ? '请稍候…' : '生成新的钥匙卡'}
        </button>
      </form>
    </Dialog>
  )
}
