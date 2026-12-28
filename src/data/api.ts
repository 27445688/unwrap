// 和后端通信的全部接口。组件只通过这里的函数读写数据。
import { syncClock } from '../lib/clock'
import type { HolidayId } from '../lib/holidays'
import { solveChallenge } from '../lib/pow'
import type { Capsule, Comment, Message, ModerationItem, SessionUser, WallSort } from './types'

/** 接口返回的错误；message 是可以直接给用户看的中文 */
export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
    })
  } catch {
    throw new ApiError(0, '网络连不上，请稍后再试')
  }
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(response.status, (data as { error?: string } | null)?.error ?? '服务器出了点问题，请稍后再试')
  }
  return data as T
}

const get = <T>(path: string) => request<T>('GET', path)
const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body)

// ---------- 账号 ----------

/** 当前登录的人（没登录是 null）。顺便用服务器时间校正本机的钟 */
export async function fetchSession(): Promise<SessionUser | null> {
  const sentAt = Date.now()
  const { user, now } = await get<{ user: SessionUser | null; now: number }>('/me')
  syncClock(now, sentAt)
  return user
}

/**
 * 注册。返回的恢复码只有这一次机会看到。
 * signal 只管得住请求发出去之前：发出去以后账号可能已经建好了，这时中断只会让人看不到恢复码，所以不理会
 */
export async function register(name: string, password: string, signal: AbortSignal): Promise<{ user: SessionUser; recoveryCode: string }> {
  const challenge = await get<{ salt: string; bits: number }>('/challenge')
  const nonce = await solveChallenge(challenge.salt, challenge.bits, signal)
  signal.throwIfAborted()
  return post('/register', { name, password, challenge, nonce })
}

/** 重新生成恢复码，旧的随即作废 */
export const renewRecoveryCode = (password: string) => post<{ recoveryCode: string }>('/recovery-code', { password }).then((r) => r.recoveryCode)

export const login = (name: string, password: string) =>
  post<{ user: SessionUser }>('/login', { name, password }).then((r) => r.user)

export const logout = () => post('/logout')

export const resetPassword = (name: string, recoveryCode: string, password: string) =>
  post<{ user: SessionUser }>('/reset', { name, recoveryCode, password }).then((r) => r.user)

// ---------- 留言墙 ----------

/** 每页的条数。返回的留言里没置顶的条数等于它，说明后面可能还有（置顶的都在第一页，不占这个数） */
export const PAGE_SIZE = 60

/** before 传上一页最后一条的 id，取更早的一页（只对按最新排序有效） */
export const listMessages = (holiday: HolidayId, sort: WallSort, before?: string) =>
  get<Message[]>(`/messages?holiday=${holiday}&sort=${sort}${before ? `&before=${before}` : ''}`)

export const createMessage = (holiday: HolidayId, text: string) => post<Message>('/messages', { holiday, text })

export const editMessage = (messageId: string, text: string) => post<Message>(`/messages/${messageId}/edit`, { text })

export const deleteMessage = (messageId: string) => post(`/messages/${messageId}/delete`)

/** 点赞（liked 为 true）或者取消 */
export const likeMessage = (messageId: string, liked: boolean) => post<{ liked: boolean; likes: number }>(`/messages/${messageId}/like`, { liked })

export const listComments = (messageId: string) => get<Comment[]>(`/messages/${messageId}/comments`)

export const addComment = (messageId: string, text: string) => post<Comment>(`/messages/${messageId}/comments`, { text })

export const reportMessage = (messageId: string) => post(`/messages/${messageId}/report`)

export const editComment = (commentId: string, text: string) => post<Comment>(`/comments/${commentId}/edit`, { text })

export const deleteComment = (commentId: string) => post(`/comments/${commentId}/delete`)

export const reportComment = (commentId: string) => post(`/comments/${commentId}/report`)

// ---------- 胶囊 ----------

/** 自己封的和别人送给自己的都在这里。列表里不带正文 */
export const listCapsules = () => get<Capsule[]>('/capsules')

/** to 不填是封给自己；填了就是送给那位用户 */
export const sealCapsule = (holiday: HolidayId, text: string, to?: string) => post<Capsule>('/capsules', { holiday, text, to })

/** 开封时间之前服务器不会给正文 */
export const openCapsule = (capsuleId: string) => get<{ text: string }>(`/capsules/${capsuleId}`).then((r) => r.text)

export const listCapsuleComments = (capsuleId: string) => get<Comment[]>(`/capsules/${capsuleId}/comments`)

export const addCapsuleComment = (capsuleId: string, text: string) => post<Comment>(`/capsules/${capsuleId}/comments`, { text })

/** 删掉自己封的胶囊，两边都没有了 */
export const deleteCapsule = (capsuleId: string) => post(`/capsules/${capsuleId}/delete`)

/** 把收到的胶囊从自己这边移除，封的人那边还在 */
export const removeCapsule = (capsuleId: string) => post(`/capsules/${capsuleId}/remove`)

/** 拒收名单：不接收这些人送的胶囊 */
export const listBlocks = () => get<string[]>('/blocks')

export const setBlocked = (name: string, blocked: boolean) => post('/blocks', { name, blocked })

// ---------- 管理 ----------

export const listReports = (holiday: HolidayId) => get<ModerationItem[]>(`/admin/reports?holiday=${holiday}`)

export const listHidden = (holiday: HolidayId) => get<ModerationItem[]>(`/admin/hidden?holiday=${holiday}`)

export const pinMessage = (messageId: string, pinned: boolean) => post(`/admin/messages/${messageId}/pin`, { pinned })

/** 留言和评论处理起来一样，只差在接口的路径上 */
type Moderated = Pick<ModerationItem, 'kind' | 'id'>
const adminPath = ({ kind, id }: Moderated) => `/admin/${kind === 'message' ? 'messages' : 'comments'}/${id}`

export const setHidden = (item: Moderated, hidden: boolean) => post(`${adminPath(item)}/hide`, { hidden })

export const dismissReports = (item: Moderated) => post(`${adminPath(item)}/dismiss`)

export const banUser = (name: string, banned = true) => post('/admin/users/ban', { name, banned })
