import { useId } from 'react'
import type { HolidayId } from '../lib/holidays'

// 三个节日的胶囊图形。静止时就是封好的样子；
// data-part 标出的部件（note 纸条、lid 盖子、lid-back 翻开的封口、seal 封口装饰、rays 拆开时透出来的光）
// 供封存动画和拆封动画使用。

const SHADOW = 'rgba(0, 0, 0, 0.35)'

/** 拆开的一瞬间从封口里透出来的光：一圈细长的光芒，平时看不见 */
function Rays({ x, y }: { x: number; y: number }) {
  const id = useId()
  return (
    <g data-part="rays" opacity="0" style={{ transformOrigin: `${x}px ${y}px` }}>
      <defs>
        <radialGradient id={`${id}ray`} gradientUnits="userSpaceOnUse" cx={x} cy={y} r="130">
          <stop offset="0" stopColor="#FFF6D6" stopOpacity="0.95" />
          <stop offset="0.45" stopColor="#F3CF7A" stopOpacity="0.5" />
          <stop offset="1" stopColor="#E9C46A" stopOpacity="0" />
        </radialGradient>
      </defs>
      {Array.from({ length: 12 }, (_, k) => {
        const a = (k / 12) * Math.PI * 2
        const half = k % 2 ? 0.07 : 0.12
        const reach = k % 2 ? 96 : 128
        const edge = (side: number) => `${x + Math.cos(a + side * half) * reach} ${y + Math.sin(a + side * half) * reach}`
        return <path key={k} d={`M${x} ${y}L${edge(-1)}L${edge(1)}Z`} fill={`url(#${id}ray)`} />
      })}
      <circle cx={x} cy={y} r="46" fill={`url(#${id}ray)`} />
    </g>
  )
}

function Note({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  const left = x + 10
  const right = x + width - 10
  return (
    <g data-part="note">
      <rect x={x} y={y} width={width} height={height} rx="5" fill="#FBF6E9" />
      <path
        d={`M${left} ${y + 14}H${right}M${left} ${y + 25}H${right}M${left} ${y + 36}H${right - 16}`}
        stroke="#C9BFA8"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </g>
  )
}

function GiftBox({ className }: { className?: string }) {
  const id = useId()
  return (
    <svg viewBox="0 0 200 200" className={className} overflow="visible" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}box`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#E0475A" />
          <stop offset="1" stopColor="#9E1F2E" />
        </linearGradient>
        <linearGradient id={`${id}lid`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#F0606F" />
          <stop offset="1" stopColor="#C2303F" />
        </linearGradient>
        <linearGradient id={`${id}gold`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#FBE9B7" />
          <stop offset="1" stopColor="#D9A441" />
        </linearGradient>
      </defs>
      <ellipse cx="100" cy="178" rx="60" ry="7" fill={SHADOW} />
      <Rays x={100} y={98} />
      <Note x={68} y={106} width={64} height={48} />
      <rect x="46" y="96" width="108" height="78" rx="7" fill={`url(#${id}box)`} />
      <rect x="90" y="96" width="20" height="78" fill={`url(#${id}gold)`} />
      <g data-part="lid">
        <rect x="38" y="78" width="124" height="26" rx="7" fill={`url(#${id}lid)`} />
        <rect x="90" y="78" width="20" height="26" fill={`url(#${id}gold)`} />
      </g>
      <g data-part="seal">
        <path d="M100 80C84 52 54 54 60 72c4 12 26 11 40 8Z" fill={`url(#${id}gold)`} />
        <path d="M100 80c16-28 46-26 40-8-4 12-26 11-40 8Z" fill={`url(#${id}gold)`} />
        <circle cx="100" cy="79" r="8" fill="#D9A441" />
      </g>
    </svg>
  )
}

function Envelope({ className }: { className?: string }) {
  const id = useId()
  const flap = 'M36 80L100 132L164 80Z'
  return (
    <svg viewBox="0 0 200 200" className={className} overflow="visible" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}paper`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#F8EFDB" />
          <stop offset="1" stopColor="#E0CFA8" />
        </linearGradient>
        <radialGradient id={`${id}wax`} cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#E25563" />
          <stop offset="1" stopColor="#961B29" />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="178" rx="66" ry="7" fill={SHADOW} />
      <Rays x={100} y={84} />
      <path data-part="lid-back" d={flap} fill="#D9C79E" opacity="0" />
      <Note x={58} y={96} width={84} height={58} />
      <rect x="34" y="78" width="132" height="90" rx="8" fill={`url(#${id}paper)`} />
      <path d="M36 166L88 124M164 166L112 124" stroke="#CDBB93" strokeWidth="1.5" fill="none" />
      <path data-part="lid" d={flap} fill="#EFE2C0" stroke="#CDBB93" strokeWidth="1.5" strokeLinejoin="round" />
      <g data-part="seal">
        <circle cx="100" cy="128" r="16" fill={`url(#${id}wax)`} />
        <circle cx="100" cy="128" r="11" fill="none" stroke="rgba(255, 255, 255, 0.3)" strokeWidth="1.5" />
        <path d="M100 120l2.4 5.6 5.6 2.4-5.6 2.4-2.4 5.6-2.4-5.6-5.6-2.4 5.6-2.4Z" fill="#FBE9B7" />
      </g>
    </svg>
  )
}

function RedPacket({ className }: { className?: string }) {
  const id = useId()
  const flap = 'M58 46Q58 40 64 40H136Q142 40 142 46V52Q100 104 58 52Z'
  return (
    <svg viewBox="0 0 200 200" className={className} overflow="visible" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}red`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#F0503E" />
          <stop offset="1" stopColor="#B2121B" />
        </linearGradient>
        <linearGradient id={`${id}gold`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#FBE9B7" />
          <stop offset="1" stopColor="#D9A441" />
        </linearGradient>
      </defs>
      <ellipse cx="100" cy="180" rx="50" ry="7" fill={SHADOW} />
      <Rays x={100} y={50} />
      <path data-part="lid-back" d={flap} fill="#9E1016" opacity="0" />
      <Note x={72} y={74} width={56} height={80} />
      <rect x="58" y="40" width="84" height="132" rx="10" fill={`url(#${id}red)`} />
      <path d="M70 152H130M78 160H122" stroke="#E8B84A" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
      <path data-part="lid" d={flap} fill="#D5281F" stroke="#E8B84A" strokeWidth="1.2" strokeOpacity="0.7" />
      <g data-part="seal">
        <circle cx="100" cy="88" r="18" fill={`url(#${id}gold)`} />
        <text
          x="100"
          y="89"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="20"
          fontWeight="700"
          fill="#A3131A"
          style={{ fontFamily: 'var(--ff-display)' }}
        >
          福
        </text>
      </g>
    </svg>
  )
}

export function CapsuleArt({ holiday, className }: { holiday: HolidayId; className?: string }) {
  if (holiday === 'christmas') return <GiftBox className={className} />
  if (holiday === 'newyear') return <Envelope className={className} />
  return <RedPacket className={className} />
}
