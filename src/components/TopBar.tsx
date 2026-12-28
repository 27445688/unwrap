import { Ban, Gift, IdCard, LogOut, UserRound, Volume2, VolumeX } from 'lucide-react'
import { useState } from 'react'
import { logout } from '../data/api'
import { messageOf } from '../lib/errors'
import { useMenu } from '../lib/menu'
import { requireLogin, setUser, useSession } from '../lib/session'
import { setSoundOn, useSoundOn } from '../lib/sound'
import { toast } from '../lib/toast'
import { BlocksDialog } from './BlocksDialog'
import { RenewKeyCardDialog } from './KeyCardDialog'

export function TopBar({ capsuleCount, onBlocksChanged }: { capsuleCount: number; onBlocksChanged: () => void }) {
  const { user, keyCard } = useSession()
  const menu = useMenu()
  const soundOn = useSoundOn()
  const [dialog, setDialog] = useState<'keycard' | 'blocks' | null>(null)
  const items = [
    { label: '钥匙卡', Icon: IdCard, onSelect: () => setDialog('keycard') },
    { label: '拒收名单', Icon: Ban, onSelect: () => setDialog('blocks') },
    {
      label: '退出登录',
      Icon: LogOut,
      onSelect: () => {
        logout()
          .then(() => setUser(null))
          .catch((error: unknown) => toast(messageOf(error)))
      },
    },
  ]

  return (
    <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-4 pt-[max(env(safe-area-inset-top),12px)] sm:px-6">
      <a href="#top" className="flex min-h-11 shrink-0 items-baseline gap-2 py-2">
        <span className="font-display text-gold-gradient text-2xl italic">Unwrap</span>
        <span className={`text-xs tracking-[0.3em] text-ink-muted ${user ? 'max-sm:hidden' : 'max-[380px]:hidden'}`}>拆封日</span>
      </a>
      <div className="flex min-w-0 items-center gap-2 max-[359px]:gap-1">
        {/* 声音默认是关的，由访客自己点开 */}
        <button
          type="button"
          className="btn-ghost w-11 shrink-0 px-0!"
          aria-pressed={soundOn}
          aria-label={soundOn ? '关闭声音' : '打开声音'}
          title={soundOn ? '关闭声音' : '打开声音'}
          onClick={() => setSoundOn(!soundOn)}
        >
          {soundOn ? <Volume2 size={16} className="text-gold" aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
        </button>
        <a href="#capsules" className="btn-ghost" aria-label="我的胶囊">
          <Gift size={16} aria-hidden="true" />
          <span className="max-sm:hidden">我的胶囊</span>
          {capsuleCount > 0 && (
            <span className="grid min-w-5 place-items-center rounded-full bg-gold px-1.5 text-xs font-semibold text-gold-ink">
              {capsuleCount}
            </span>
          )}
        </a>
        {user ? (
          <div ref={menu.root} className="relative max-w-40 min-w-0" onBlur={menu.onBlur}>
            <button
              ref={menu.trigger}
              type="button"
              className="btn-ghost max-w-full"
              aria-expanded={menu.open}
              aria-haspopup="menu"
              onClick={() => menu.setOpen(!menu.open)}
            >
              <UserRound size={16} className="shrink-0" aria-hidden="true" />
              <span className="truncate max-[359px]:sr-only">{user.name}</span>
            </button>
            {menu.open && (
              <div role="menu" className="card absolute right-0 mt-2 w-36 p-1.5">
                <p className="px-3 pt-1.5 pb-1 text-xs break-all text-ink-faint">{user.name}</p>
                {items.map(({ label, Icon, onSelect }) => (
                  <button
                    key={label}
                    type="button"
                    role="menuitem"
                    className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-sm hover:bg-raised"
                    onClick={() => {
                      menu.setOpen(false)
                      // 弹层关掉以后，焦点回到这个按钮上
                      menu.trigger.current?.focus()
                      onSelect()
                    }}
                  >
                    <Icon size={16} aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <button type="button" className="btn-ghost" onClick={() => void requireLogin()}>
            <UserRound size={16} aria-hidden="true" />
            登录
          </button>
        )}
      </div>
      {/* 新的钥匙卡一亮出来，输密码的这一层就让开 */}
      {user && dialog === 'keycard' && !keyCard && <RenewKeyCardDialog name={user.name} onClose={() => setDialog(null)} />}
      {user && dialog === 'blocks' && <BlocksDialog onClose={() => setDialog(null)} onChanged={onBlocksChanged} />}
    </header>
  )
}
