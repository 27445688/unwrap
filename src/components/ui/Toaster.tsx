import { useEffect, useState } from 'react'
import { onToast } from '../../lib/toast'

export function Toaster() {
  const [item, setItem] = useState<{ id: number; message: string } | null>(null)

  useEffect(() => {
    onToast((message) => setItem({ id: Date.now(), message }))
    return () => onToast(null)
  }, [])

  useEffect(() => {
    if (!item) return
    const timer = window.setTimeout(() => setItem(null), 3200)
    return () => window.clearTimeout(timer)
  }, [item])

  return (
    <div role="status" aria-live="polite">
      {item && (
        <div key={item.id} className="toast">
          {item.message}
        </div>
      )}
    </div>
  )
}
