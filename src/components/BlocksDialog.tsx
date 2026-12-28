import { X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { listBlocks, setBlocked } from '../data/api'
import { messageOf } from '../lib/errors'
import { toast } from '../lib/toast'
import { Dialog } from './ui/Dialog'

/** 拒收名单：不接收谁送的胶囊，在这里取消 */
export function BlocksDialog({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const titleId = useId()
  const [names, setNames] = useState<string[] | null>(null)

  useEffect(() => {
    let alive = true
    listBlocks()
      .then((list) => alive && setNames(list))
      .catch((error: unknown) => toast(messageOf(error)))
    return () => {
      alive = false
    }
  }, [])

  async function restore(name: string) {
    try {
      await setBlocked(name, false)
      setNames((list) => (list ?? []).filter((other) => other !== name))
      toast(`又可以收到 ${name} 送的胶囊了`)
      onChanged()
    } catch (error) {
      toast(messageOf(error))
    }
  }

  return (
    <Dialog onClose={onClose} labelledBy={titleId}>
      <div className="flex items-center gap-3">
        <h2 id={titleId} className="font-display flex-1 text-2xl">
          拒收名单
        </h2>
        <button type="button" data-autofocus className="btn-ghost w-11 shrink-0 px-0!" onClick={onClose} aria-label="关闭">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <p className="mt-3 text-sm text-ink-muted">
        名单里的人送不了你胶囊，以前送的也都收起来了。取消以后，没移除过的会重新出现。
      </p>
      {names === null ? (
        <p className="mt-5 text-sm text-ink-faint">加载中…</p>
      ) : names.length === 0 ? (
        <p className="mt-5 text-sm text-ink-faint">名单是空的。收到不想要的胶囊，点它的“更多”就能拒收送的人。</p>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {names.map((name) => (
            <li key={name} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 break-words">{name}</span>
              <button type="button" className="btn-ghost shrink-0" onClick={() => void restore(name)}>
                取消拒收
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
