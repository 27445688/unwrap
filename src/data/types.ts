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

/** 被举报的、或者已经隐藏的留言和评论（管理员可见） */
export interface ModerationItem {
  kind: 'message' | 'comment'
  id: string
  holiday: HolidayId
  author: string
  text: string
  createdAt: number
  hidden: boolean
  authorBanned: boolean
  reports: number
  /** 评论贴在哪条留言下面：那条留言的开头一段。留言自己没有这一项 */
  under: string | null
}
