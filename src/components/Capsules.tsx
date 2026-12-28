import { Ban, Gift, Lock, LockOpen, Trash } from 'lucide-react'
import { useState } from 'react'
import { addCapsuleComment, deleteCapsule, listCapsuleComments, openCapsule, removeCapsule, setBlocked } from '../data/api'
import type { Capsule } from '../data/types'
import { useNow } from '../lib/clock'
import { messageOf } from '../lib/errors'
import { beijingDate, remainingText } from '../lib/format'
import { datedName, holidayOf, seasonAt } from '../lib/holidays'
import { markOpened, useOpened } from '../lib/opened'
import { useSession } from '../lib/session'
import { toast } from '../lib/toast'
import { CapsuleArt } from './CapsuleArt'
import { CommentThread } from './CommentThread'
import { UnwrapDialog } from './UnwrapDialog'
import { ActionMenu } from './ui/Menu'

function CapsuleCard({
  capsule,
  nowMs,
  me,
  opened,
  onDeleted,
  onBlocked,
}: {
  capsule: Capsule
  nowMs: number
  me: string
  opened: boolean
  onDeleted: () => void
  onBlocked: () => void
}) {
  const holiday = holidayOf(capsule.holiday)
  const opensOn = datedName(holiday, seasonAt(nowMs))
  const ready = nowMs >= capsule.unlockAt
  const [text, setText] = useState<string | null>(null)
  const [unwrapping, setUnwrapping] = useState(false)
  const [shaking, setShaking] = useState(false)
  // 给自己的、送出去的、收到的
  const whose = capsule.from !== me ? `来自 ${capsule.from}` : capsule.to !== me ? `送给 ${capsule.to}` : '给自己'

  function onPress() {
    if (!ready) {
      setShaking(true)
      toast(`还没到时间，${holiday.name}零点见`)
    } else if (!opened) {
      // 第一次：郑重其事地拆
      setUnwrapping(true)
    } else if (text === null) {
      // 拆过的：直接看
      openCapsule(capsule.id)
        .then(setText)
        .catch((error: unknown) => toast(messageOf(error)))
    } else {
      setText(null)
    }
  }

  async function onDelete() {
    const question =
      capsule.to === me
        ? '删除这个写给自己的胶囊？删掉以后不能恢复。'
        : `删除送给 ${capsule.to} 的这个胶囊？删掉以后不能恢复，${capsule.to} 那边也会一起消失。`
    if (!window.confirm(question)) return
    try {
      await deleteCapsule(capsule.id)
      toast('胶囊已删除')
      onDeleted()
    } catch (error) {
      toast(messageOf(error))
    }
  }

  // 收到了不想要的：只能从自己这边移除，封的人那边还在；或者干脆不再接收这个人送的
  async function onRemove() {
    if (!window.confirm(`把 ${capsule.from} 送的这个胶囊移除？移除以后找不回来。对方那边还在，也不会知道。`)) return
    try {
      await removeCapsule(capsule.id)
      toast('已移除')
      onDeleted()
    } catch (error) {
      toast(messageOf(error))
    }
  }

  async function onBlock() {
    if (!window.confirm(`拒收 ${capsule.from} 送的胶囊？以后送不过来，已经收到的也都收起来。想取消，点右上角的账号名，再点“拒收名单”。`)) return
    try {
      await setBlocked(capsule.from, true)
      toast(`已拒收 ${capsule.from}`)
      onBlocked()
    } catch (error) {
      toast(messageOf(error))
    }
  }

  return (
    <li className={`card p-4 ${ready && !opened ? 'card-ready' : ''}`}>
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onPress}
          onAnimationEnd={() => setShaking(false)}
          className={`shrink-0 rounded-2xl ${shaking ? 'shake' : ''}`}
          aria-expanded={ready && opened ? text !== null : undefined}
          aria-label={
            !ready
              ? `${whose}的${holiday.capsule}，${opensOn}开封，还没到时间`
              : opened
                ? `${whose}的${holiday.capsule}，已经拆开，${text === null ? '再看一遍' : '收起来'}`
                : `拆开${whose}的${holiday.capsule}`
          }
        >
          {/* 晃的是里面的图形，按钮本身不动，点起来不会落空 */}
          <span className={`block ${ready && !opened ? 'capsule-ready' : ''}`}>
            <CapsuleArt theme={holiday.theme} className="size-24" />
          </span>
        </button>
        <div className="min-w-0">
          <p className="truncate text-xs text-gold">{whose}</p>
          <p className="mt-0.5 flex items-center gap-1.5 font-medium">
            {ready ? (
              <LockOpen size={15} className="text-gold" aria-hidden="true" />
            ) : (
              <Lock size={15} className="text-ink-faint" aria-hidden="true" />
            )}
            {opensOn}开封
          </p>
          <p className="mt-0.5 text-sm text-ink-muted tabular-nums">
            {!ready
              ? `还有 ${remainingText(capsule.unlockAt - nowMs)}`
              : opened
                ? text === null
                  ? '已经拆开，点一下再看'
                  : '已经拆开'
                : '到时间了，点一下拆开'}
          </p>
          <div className="mt-0.5 flex items-center text-xs text-ink-faint">
            封于 {beijingDate(capsule.createdAt, nowMs)}
            {capsule.from === me ? (
              <button
                type="button"
                aria-label="删除这个胶囊"
                title="删除这个胶囊"
                onClick={() => void onDelete()}
                className="-my-3.5 ml-0.5 inline-grid size-11 place-items-center rounded-full transition-colors hover:bg-raised hover:text-ink"
              >
                <Trash size={14} aria-hidden="true" />
              </button>
            ) : (
              <ActionMenu
                className="-my-3.5 ml-0.5"
                label="收到的胶囊：更多操作"
                actions={[
                  { label: '移除', icon: <Trash size={15} aria-hidden="true" />, onSelect: () => void onRemove() },
                  { label: '拒收此人', icon: <Ban size={15} aria-hidden="true" />, danger: true, onSelect: () => void onBlock() },
                ]}
              />
            )}
          </div>
        </div>
      </div>
      {text !== null && (
        <>
          <p className="mt-3 border-t border-line pt-3 leading-relaxed break-words whitespace-pre-wrap">{text}</p>
          <CommentThread
            load={() => listCapsuleComments(capsule.id)}
            add={(comment) => addCapsuleComment(capsule.id, comment)}
          />
        </>
      )}
      {unwrapping && (
        <UnwrapDialog
          capsule={capsule}
          me={me}
          onOpened={(body) => {
            setText(body)
            markOpened(capsule.id)
          }}
          onClose={() => setUnwrapping(false)}
        />
      )}
    </li>
  )
}

export function Capsules({
  capsules,
  onSeal,
  onGift,
  onDeleted,
  onBlocked,
}: {
  capsules: Capsule[]
  onSeal: () => void
  onGift: () => void
  onDeleted: (id: string) => void
  onBlocked: () => void
}) {
  const nowMs = useNow()
  const { user } = useSession()
  const opened = useOpened()
  return (
    <section id="capsules" className="mx-auto max-w-6xl scroll-mt-4 px-4 pt-20 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-xl">
          <h2 className="font-display text-3xl sm:text-4xl">我的胶囊</h2>
          <p className="mt-1 text-sm text-ink-muted">
            封给自己的，和好友之间互送的。到所选节日的零点（北京时间）自动解锁，在那之前谁也打不开。
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost" onClick={onSeal}>
            <Lock size={16} aria-hidden="true" />
            封给自己
          </button>
          <button type="button" className="btn-ghost" onClick={onGift}>
            <Gift size={16} aria-hidden="true" />
            送给好友
          </button>
        </div>
      </div>
      {!user || capsules.length === 0 ? (
        <p className="card mt-6 p-6 text-ink-muted">
          {user ? '还没有胶囊。写一句给节日那天的自己，或者悄悄送一个给好友。' : '登录后，你封的和别人送你的胶囊都会出现在这里。'}
        </p>
      ) : (
        <ul className="mt-6 grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {capsules.map((capsule) => (
            <CapsuleCard
              key={capsule.id}
              capsule={capsule}
              nowMs={nowMs}
              me={user.name}
              opened={opened.has(capsule.id)}
              onDeleted={() => onDeleted(capsule.id)}
              onBlocked={onBlocked}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
