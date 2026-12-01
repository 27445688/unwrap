import { splitDuration } from '../lib/format'
import { HOLIDAYS, phaseOf, type HolidayId } from '../lib/holidays'
import { Segmented } from './ui/Segmented'

export function HolidaySwitcher({
  value,
  nowMs,
  onChange,
}: {
  value: HolidayId
  nowMs: number
  onChange: (id: HolidayId) => void
}) {
  const options = HOLIDAYS.map((h) => {
    const phase = phaseOf(h, nowMs)
    const days = splitDuration(h.startMs - nowMs).days
    const sub = phase === 'past' ? '已过' : phase === 'today' ? '今天' : days > 0 ? `${days} 天` : '明天'
    return {
      value: h.id,
      label: (
        <>
          <span className="font-medium">{h.short}</span>
          <span className="text-xs tabular-nums text-ink-faint">{sub}</span>
        </>
      ),
    }
  })
  return (
    <Segmented
      label="选择节日"
      value={value}
      options={options}
      onChange={onChange}
      className="w-full max-w-sm"
    />
  )
}
