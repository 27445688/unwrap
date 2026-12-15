import type { HolidayId } from '../lib/holidays'

export type WallSort = 'new' | 'top'

export interface Message {
  id: string
  holiday: HolidayId
  author: string
  text: string
  createdAt: number
  likes: number
  liked: boolean
  comments: number
  pinned: boolean
  edited: boolean
}

export interface Comment {
  id: string
  author: string
  text: string
  createdAt: number
  edited: boolean
}

/** 封存的胶囊。列表里不带正文，到开封时间后才能用 openCapsule 取回 */
export interface Capsule {
  id: string
  holiday: HolidayId
  createdAt: number
  unlockAt: number
  /** 谁封的、给谁的。给自己的胶囊两者相同；送给好友的，双方到点后都能拆开和评论 */
  from: string
  to: string
  comments: number
}

export interface SessionUser {
  name: string
  admin: boolean
}

/** 被举报的、或者已经隐藏的留言（管理员可见） */
export interface ModerationItem {
  id: string
  holiday: HolidayId
  author: string
  text: string
  createdAt: number
  hidden: boolean
  authorBanned: boolean
  reports: number
}
