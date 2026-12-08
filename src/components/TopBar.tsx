import { Gift, LogOut, UserRound, Volume2, VolumeX } from 'lucide-react'
import { useState } from 'react'
import { logout } from '../data/api'
import { requireLogin, setUser, useSession } from '../lib/session'
import { setSoundOn, useSoundOn } from '../lib/sound'

export function TopBar({ capsuleCount }: { capsuleCount: number }) {
  const { user } = useSession()
  const [menu, setMenu] = useState(false)
  const soundOn = useSoundOn()

  return (
    <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-4 pt-[max(env(safe-area-inset-top),12px)] sm:px-6">
      <a href="#top" className="flex min-h-11 items-baseline gap-2 py-2">
        <span className="font-display text-gold-gradient text-2xl italic">Unwrap</span>
        <span className="text-xs tracking-[0.3em] text-ink-muted max-[380px]:hidden">拆封日</span>
      </a>
      <div className="flex items-center gap-2 max-[359px]:gap-1">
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
          <div className="relative">
            <button
              type="button"
              className="btn-ghost max-w-40"
              aria-expanded={menu}
              aria-haspopup="menu"
              onClick={() => setMenu(!menu)}
              onBlur={() => setMenu(false)}
            >
              <UserRound size={16} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{user.name}</span>
            </button>
            {menu && (
              <div role="menu" className="card absolute right-0 mt-2 w-36 p-1.5">
                {/* onMouseDown 先于按钮的 onBlur，菜单才来得及响应点击 */}
                <button
                  type="button"
                  role="menuitem"
                  className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-sm hover:bg-raised"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setMenu(false)
                    void logout().then(() => setUser(null))
                  }}
                >
                  <LogOut size={16} aria-hidden="true" />
                  退出登录
                </button>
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
    </header>
  )
}
