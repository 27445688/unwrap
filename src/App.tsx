import { lazy, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AdminPanel } from './components/AdminPanel'
import { AuthDialog } from './components/AuthDialog'
import { Capsules } from './components/Capsules'
import { ComposeDialog, type ComposeMode } from './components/ComposeDialog'
import { FxOverlay } from './components/FxOverlay'
import { Hero } from './components/Hero'
import { TopBar } from './components/TopBar'
import { Wall } from './components/Wall'
import { ZeroMoment } from './components/ZeroMoment'
import { Toaster } from './components/ui/Toaster'
import { listCapsules } from './data/api'
import type { Capsule, Message } from './data/types'
import { now, settleClock } from './lib/clock'
import { messageOf } from './lib/errors'
import { currentHoliday, holidayOf, phaseOf, type HolidayId } from './lib/holidays'
import { loadSession, useSession } from './lib/session'
import { preloadSounds, useSoundOn } from './lib/sound'
import { toast } from './lib/toast'
import { onSceneEvent } from './scene/events'
import { SceneStage, type ContentBox } from './scene/SceneStage'

// 开发时的“拨时间”面板。生产构建里这个条件是 false，面板的代码不会被打包进去
const TimeDial = import.meta.env.DEV ? lazy(() => import('./dev/TimeDial')) : null

export default function App() {
  const [holidayId, setHolidayId] = useState<HolidayId>(() => currentHoliday(now()).id)
  const holiday = holidayOf(holidayId)
  const [compose, setCompose] = useState<ComposeMode | null>(null)
  const [draft, setDraft] = useState('')
  const [wallRev, setWallRev] = useState(0)
  const [freshId, setFreshId] = useState<string | null>(null)
  // 胶囊列表连同它属于谁一起存：换了账号，上一个人的列表立刻不再显示
  const [owned, setOwned] = useState<{ owner: string; list: Capsule[] }>({ owner: '', list: [] })
  const [heroVisible, setHeroVisible] = useState(true)
  const { user, asking } = useSession()
  const [heroBox, setHeroBox] = useState<ContentBox | null>(null)
  const [replay, setReplay] = useState(0)
  const [moderationRev, setModerationRev] = useState(0)
  const hero = useRef<HTMLElement>(null)

  // 配色跟着节日走（见 index.css 里的 data-holiday）
  useLayoutEffect(() => {
    document.documentElement.dataset.holiday = holidayId
  }, [holidayId])

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setHeroVisible(entry.isIntersecting), {
      threshold: 0.2,
    })
    observer.observe(hero.current!)
    return () => observer.disconnect()
  }, [])

  // 开了声音：把当前节日用得上的音效先下载好。没开的访客一个文件也不会下载
  const soundOn = useSoundOn()
  useEffect(() => {
    if (soundOn) preloadSounds(holidayId)
  }, [soundOn, holidayId])

  // 访客自己切过节日没有。没切过的话，和服务器对完表再按准确的时间选一次默认的节日：
  // 第一次渲染用的是访客设备上的钟，可能不准
  const picked = useRef(false)
  useEffect(() => {
    loadSession()
      .catch((error: unknown) => {
        settleClock()
        toast(messageOf(error))
      })
      .finally(() => {
        if (!picked.current) setHolidayId(currentHoliday(now()).id)
      })
  }, [])

  // 登录、退出、换账号后，胶囊列表跟着换
  const userName = user?.name
  const capsules = userName && owned.owner === userName ? owned.list : []
  useEffect(() => {
    if (!userName) return
    let alive = true
    listCapsules()
      .then((list) => alive && setOwned({ owner: userName, list }))
      .catch((error: unknown) => toast(messageOf(error)))
    return () => {
      alive = false
    }
  }, [userName])

  useEffect(() => {
    onSceneEvent((event) => {
      if (event.type === 'notice') toast(event.text)
      else if (event.type === 'compose') setCompose('private')
      else document.getElementById('capsules')?.scrollIntoView({ behavior: 'smooth' })
    })
    return () => onSceneEvent(null)
  }, [])

  useEffect(() => {
    if (freshId) document.getElementById('wall')?.scrollIntoView({ behavior: 'smooth' })
  }, [freshId])

  function onPosted(message: Message) {
    setDraft('')
    setCompose(null)
    setHolidayId(message.holiday)
    setFreshId(message.id)
    setWallRev((n) => n + 1)
    toast(`已贴到${holidayOf(message.holiday).short}留言墙`)
  }

  function onSealed(capsule: Capsule) {
    setDraft('')
    setOwned((current) => ({ ...current, list: [...current.list, capsule] }))
  }

  function onSelect(id: HolidayId) {
    picked.current = true
    setHolidayId(id)
  }

  const onModerated = () => setModerationRev((n) => n + 1)

  return (
    <>
      <SceneStage
        holiday={holidayId}
        quiet={!heroVisible || compose !== null}
        gifts={capsules.filter((c) => c.holiday === 'christmas').length}
        content={heroBox}
      />
      <div className="relative z-10">
        <TopBar capsuleCount={capsules.length} />
        <main>
          <Hero
            ref={hero}
            holiday={holiday}
            capsules={capsules}
            onSelect={onSelect}
            onCompose={setCompose}
            onReplay={() => setReplay((n) => n + 1)}
            onLayout={(right, bottom, floor) =>
              setHeroBox((box) =>
                box && box.right === right && box.bottom === bottom && box.floor === floor ? box : { right, bottom, floor },
              )
            }
          />
          <div className="below-hero">
            <Capsules
              capsules={capsules}
              onSeal={() => setCompose('private')}
              onGift={() => setCompose('friend')}
              onDeleted={(id) => setOwned((current) => ({ ...current, list: current.list.filter((c) => c.id !== id) }))}
            />
            <Wall
              holiday={holiday}
              viewer={userName ?? ''}
              rev={wallRev}
              freshId={freshId}
              canPost={phaseOf(holiday, now()) !== 'past'}
              onCompose={() => setCompose('public')}
              moderationRev={moderationRev}
              onModerated={onModerated}
            />
            {user?.admin && <AdminPanel holiday={holiday} rev={moderationRev} onChanged={onModerated} onSelect={onSelect} />}
            <footer className="px-5 pt-6 pb-10 text-center text-xs leading-relaxed text-ink-faint">
              <p>Unwrap 拆封日 · 现在封好，过节见</p>
              <p>所有倒计时和开封时间均为北京时间</p>
            </footer>
          </div>
        </main>
      </div>
      {compose && (
        <ComposeDialog
          initialMode={compose}
          initialHoliday={holidayId}
          draft={draft}
          onDraft={setDraft}
          onPosted={onPosted}
          onSealed={onSealed}
          onClose={() => setCompose(null)}
        />
      )}
      {asking && <AuthDialog />}
      <ZeroMoment holidayId={holidayId} capsules={capsules} replay={replay} onSwitch={setHolidayId} />
      <FxOverlay />
      <Toaster />
      {TimeDial && <TimeDial />}
    </>
  )
}
