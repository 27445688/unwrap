import type { IncomingMessage, ServerResponse } from 'node:http'
import type { DatabaseSync } from 'node:sqlite'
import { HOLIDAYS, phaseOf, seasonAt, type Holiday } from '../src/lib/holidays.ts'
import {
  cleanName,
  formatRecoveryCode,
  hashPassword,
  hashToken,
  isReserved,
  issueChallenge,
  mixesLookalikes,
  nameKey,
  newRecoveryCode,
  newSessionToken,
  normalizeRecoveryCode,
  sameHash,
  verifyChallenge,
  verifyPassword,
} from './auth.ts'
import { DEFAULT_BLOCKLIST, checkVisible, cleanText, hasBlockedWord, hasLink, prepareBlocklist } from './content.ts'
import { isUniqueViolation, transaction } from './db.ts'
import { HttpError, Router, readCookie, readJson, sendJson, sendStatic, setCookie, type Ctx } from './http.ts'
import { RateLimiter } from './limits.ts'
import { capsuleKeyOf, seal, subkey, unseal } from './secrets.ts'

export interface AppOptions {
  db: DatabaseSync
  /** 主密钥：胶囊加密和人机验证的签名都从它派生 */
  secret: Buffer
  now?: () => number
  /** 这些账号名登录后有管理权限 */
  admins?: string[]
  /** 能不能从网页注册上面这些账号名。线上不能：谁先注册谁就成了管理员，要在服务器上用 admin-account.ts 来建 */
  adminSignup?: boolean
  /** 部署在 Cloudflare 这类反向代理后面时为 true：从请求头里取访客的真实 IP */
  trustProxy?: boolean
  /** 构建好的前端所在目录；不传就只提供接口 */
  staticDir?: string
  secureCookies?: boolean
  blocklist?: string[]
  /** 人机验证的难度（哈希开头的零比特数）；测试里调低 */
  powBits?: number
  /**
   * 仅开发用：把“现在”拨到某一刻（null 是拨回真实时间）。
   * 传了它才有 /api/dev/clock 这个接口；生产环境不传，接口就不存在
   */
  setNow?: (target: number | null) => void
}

interface User {
  id: number
  name: string
  name_key: string
  banned: number
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const COOKIE = 'unwrap_session'
const SESSION_MS = 180 * DAY
const PAGE = 60

const holidayOf = (id: unknown): Holiday => {
  const holiday = HOLIDAYS.find((h) => h.id === id)
  if (!holiday) throw new HttpError(400, '没有这个节日')
  return holiday
}

const idOf = (value: string): number => {
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(404, '没有找到')
  return id
}

export function createApp(options: AppOptions): (req: IncomingMessage, res: ServerResponse) => void {
  const { db } = options
  const now = options.now ?? Date.now
  const admins = new Set((options.admins ?? []).map((name) => nameKey(cleanName(name) ?? '')))
  const blocked = prepareBlocklist(options.blocklist ?? DEFAULT_BLOCKLIST)
  const capsuleKey = capsuleKeyOf(options.secret)
  const powKey = subkey(options.secret, 'pow')
  const powBits = options.powBits ?? 16
  const limiter = new RateLimiter()
  const usedChallenges = new Map<string, number>()
  let sweptAt = now()
  const router = new Router()

  const limit = (key: string, max: number, windowMs: number, message = '操作太频繁了，歇一会儿再试') => {
    if (!limiter.take(key, max, windowMs, now())) throw new HttpError(429, message)
  }

  // ---------- 登录状态 ----------

  const findSession = db.prepare(
    `SELECT u.id, u.name, u.name_key, u.banned, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
  )
  const extendSession = db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
  const insertSession = db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
  const deleteSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?')
  const deleteSessionsOf = db.prepare('DELETE FROM sessions WHERE user_id = ?')
  const findUser = db.prepare('SELECT id, name, name_key, banned, password_hash, recovery_hash FROM users WHERE name_key = ?')

  const viewer = (ctx: Ctx): User | null => {
    const token = readCookie(ctx.req, COOKIE)
    if (!token) return null
    const tokenHash = hashToken(token)
    const row = findSession.get(tokenHash) as (User & { expires_at: number }) | undefined
    if (!row || row.expires_at < now() || row.banned) return null
    // 常回来的人一直保持登录：有效期过了一半就续满
    if (row.expires_at - now() < SESSION_MS / 2) {
      extendSession.run(now() + SESSION_MS, tokenHash)
      setCookie(ctx.res, COOKIE, token, SESSION_MS / 1000, options.secureCookies ?? false)
    }
    return row
  }

  const need = (ctx: Ctx): User => {
    const user = viewer(ctx)
    if (!user) throw new HttpError(401, '请先登录')
    return user
  }

  const isAdmin = (user: User) => admins.has(user.name_key)

  const needAdmin = (ctx: Ctx): User => {
    const user = need(ctx)
    if (!isAdmin(user)) throw new HttpError(403, '没有权限')
    return user
  }

  const startSession = (ctx: Ctx, userId: number) => {
    const token = newSessionToken()
    insertSession.run(hashToken(token), userId, now() + SESSION_MS)
    setCookie(ctx.res, COOKIE, token, SESSION_MS / 1000, options.secureCookies ?? false)
  }

  const publicUser = (user: User) => ({ name: user.name, admin: isAdmin(user) })

  const readPassword = (value: unknown): string => {
    if (typeof value !== 'string' || value.length < 6) throw new HttpError(400, '密码至少 6 位')
    if (value.length > 200) throw new HttpError(400, '密码太长了')
    return value
  }

  // ---------- 账号 ----------

  router.add('GET', '/api/me', (ctx) => {
    const user = viewer(ctx)
    return { user: user ? publicUser(user) : null, now: now() }
  })

  if (options.setNow) {
    const setNow = options.setNow
    // 开发时页面上的“拨时间”面板用：看零点前后和开封的效果，不用重启服务
    router.add('POST', '/api/dev/clock', (ctx) => {
      const target = ctx.body.now
      if (target !== null && (typeof target !== 'number' || !Number.isFinite(target))) throw new HttpError(400, 'now 要么是毫秒时间戳，要么是 null')
      setNow(target)
      return { now: now() }
    })
  }

  router.add('GET', '/api/challenge', (ctx) => {
    limit(`challenge:${ctx.ip}`, 30, MINUTE)
    return issueChallenge(powKey, now(), powBits)
  })

  router.add('POST', '/api/register', async (ctx) => {
    // 手机网络和校园网常常很多人共用一个出口 IP，这个数不能定得太小
    limit(`register:${ctx.ip}`, 20, HOUR, '注册得太频繁了，过一会儿再试')
    if (!verifyChallenge(powKey, ctx.body.challenge, ctx.body.nonce, now(), usedChallenges)) {
      throw new HttpError(400, '验证没有通过，请再试一次')
    }
    const name = cleanName(ctx.body.name)
    if (!name) throw new HttpError(400, '账号名要在 1 到 20 个字之间')
    const key = nameKey(name)
    // 账号名别人都看得到，和留言一样要过内容检查
    const allowed = admins.has(key) ? options.adminSignup : !isReserved(key) && !mixesLookalikes(name) && !hasLink(name) && !hasBlockedWord(name, blocked)
    if (!allowed) throw new HttpError(400, '这个账号名不能用，换一个吧')
    const password = readPassword(ctx.body.password)
    const recovery = newRecoveryCode()
    const passwordHash = await hashPassword(password)
    let id: number
    try {
      const result = db
        .prepare('INSERT INTO users (name, name_key, password_hash, recovery_hash, created_at, created_ip) VALUES (?, ?, ?, ?, ?, ?)')
        .run(name, key, passwordHash, hashToken(recovery), now(), ctx.ip)
      id = Number(result.lastInsertRowid)
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, '这个账号名已经有人用了')
      throw error
    }
    startSession(ctx, id)
    return { user: publicUser({ id, name, name_key: key, banned: 0 }), recoveryCode: formatRecoveryCode(recovery) }
  })

  router.add('POST', '/api/login', async (ctx) => {
    const name = cleanName(ctx.body.name)
    const password = typeof ctx.body.password === 'string' ? ctx.body.password : ''
    limit(`login:${ctx.ip}`, 20, 10 * MINUTE, '尝试次数太多了，十分钟后再试')
    if (name) limit(`login-name:${nameKey(name)}`, 10, 10 * MINUTE, '尝试次数太多了，十分钟后再试')
    const user = name ? (findUser.get(nameKey(name)) as (User & { password_hash: string }) | undefined) : undefined
    if (!user || !(await verifyPassword(password, user.password_hash))) throw new HttpError(400, '账号名或密码不对')
    if (user.banned) throw new HttpError(403, '这个账号已被停用')
    startSession(ctx, user.id)
    return { user: publicUser(user) }
  })

  router.add('POST', '/api/logout', (ctx) => {
    const token = readCookie(ctx.req, COOKIE)
    if (token) deleteSession.run(hashToken(token))
    setCookie(ctx.res, COOKIE, '', 0, options.secureCookies ?? false)
    return { ok: true }
  })

  // 凭钥匙卡上的恢复码重设密码
  router.add('POST', '/api/reset', async (ctx) => {
    const name = cleanName(ctx.body.name)
    limit(`reset:${ctx.ip}`, 10, HOUR, '尝试次数太多了，一小时后再试')
    if (name) limit(`reset-name:${nameKey(name)}`, 6, HOUR, '尝试次数太多了，一小时后再试')
    const code = typeof ctx.body.recoveryCode === 'string' ? normalizeRecoveryCode(ctx.body.recoveryCode) : ''
    const user = name ? (findUser.get(nameKey(name)) as (User & { recovery_hash: string }) | undefined) : undefined
    if (!user || !sameHash(user.recovery_hash, hashToken(code))) throw new HttpError(400, '账号名或恢复码不对')
    if (user.banned) throw new HttpError(403, '这个账号已被停用')
    const passwordHash = await hashPassword(readPassword(ctx.body.password))
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, user.id)
    // 别处的登录状态一并作废
    deleteSessionsOf.run(user.id)
    startSession(ctx, user.id)
    return { user: publicUser(user) }
  })

  // 重新生成钥匙卡：注册时没来得及存，或者弄丢了，只要还登录着就能换一张，旧的随即作废。
  // 要再输一次密码：别人拿到一台没锁的手机，不能就此把账号换走
  router.add('POST', '/api/recovery-code', async (ctx) => {
    const user = need(ctx)
    limit(`recovery:${user.id}`, 10, 10 * MINUTE, '尝试次数太多了，十分钟后再试')
    const { password_hash } = findUser.get(user.name_key) as unknown as { password_hash: string }
    const password = typeof ctx.body.password === 'string' ? ctx.body.password : ''
    if (!(await verifyPassword(password, password_hash))) throw new HttpError(400, '密码不对')
    const recovery = newRecoveryCode()
    db.prepare('UPDATE users SET recovery_hash = ? WHERE id = ?').run(hashToken(recovery), user.id)
    return { recoveryCode: formatRecoveryCode(recovery) }
  })

  /** 往一个节日里写之前调用：只有当前这一季的能写。过去了的各处另有说法，这里不管 */
  const needOpenSeason = (holiday: Holiday) => {
    if (phaseOf(holiday, now()) !== 'past' && !seasonAt(now()).includes(holiday)) throw new HttpError(400, `${holiday.year} 年的${holiday.name}还没开放`)
  }

  // ---------- 留言墙 ----------

  const messageColumns = `m.id, m.holiday, u.name AS author, m.text, m.created_at, m.likes, m.pinned_at, m.edited_at,
    (SELECT count(*) FROM comments k JOIN users ku ON ku.id = k.user_id WHERE k.message_id = m.id AND k.hidden = 0 AND ku.banned = 0) AS comments,
    EXISTS (SELECT 1 FROM likes l WHERE l.message_id = m.id AND l.user_id = :viewer) AS liked`
  const visible = 'm.hidden = 0 AND u.banned = 0'
  const listNew = db.prepare(
    `SELECT ${messageColumns} FROM messages m JOIN users u ON u.id = m.user_id
     WHERE m.holiday = :holiday AND ${visible} AND m.pinned_at IS NULL AND m.id < :before ORDER BY m.id DESC LIMIT ${PAGE}`,
  )
  // 置顶的留言：排在“最新”的最前面，后置顶的在上
  const listPinned = db.prepare(
    `SELECT ${messageColumns} FROM messages m JOIN users u ON u.id = m.user_id
     WHERE m.holiday = :holiday AND ${visible} AND m.pinned_at IS NOT NULL ORDER BY m.pinned_at DESC`,
  )
  const listTop = db.prepare(
    `SELECT ${messageColumns} FROM messages m JOIN users u ON u.id = m.user_id
     WHERE m.holiday = :holiday AND ${visible} ORDER BY m.likes DESC, m.id DESC LIMIT ${PAGE}`,
  )
  const oneMessage = db.prepare(
    `SELECT ${messageColumns} FROM messages m JOIN users u ON u.id = m.user_id WHERE m.id = :id AND ${visible}`,
  )
  const anyMessage = db.prepare(`SELECT ${messageColumns} FROM messages m JOIN users u ON u.id = m.user_id WHERE m.id = :id`)

  interface MessageRow {
    id: number
    holiday: string
    author: string
    text: string
    created_at: number
    likes: number
    comments: number
    pinned_at: number | null
    edited_at: number | null
    liked: number
  }
  const toMessage = (row: MessageRow) => ({
    id: String(row.id),
    holiday: row.holiday,
    author: row.author,
    text: row.text,
    createdAt: row.created_at,
    likes: row.likes,
    liked: row.liked === 1,
    comments: row.comments,
    pinned: row.pinned_at !== null,
    edited: row.edited_at !== null,
  })

  const needMessage = (id: number, viewerId: number): MessageRow => {
    const row = oneMessage.get({ id, viewer: viewerId }) as MessageRow | undefined
    if (!row) throw new HttpError(404, '这条留言不在了')
    return row
  }

  const ownMessage = (ctx: Ctx): { user: User; id: number } => {
    const user = need(ctx)
    const id = idOf(ctx.params.id)
    const row = db.prepare('SELECT user_id, hidden FROM messages WHERE id = ?').get(id) as { user_id: number; hidden: number } | undefined
    if (!row || (row.hidden && !isAdmin(user))) throw new HttpError(404, '这条留言不在了')
    if (row.user_id !== user.id && !isAdmin(user)) throw new HttpError(403, '这不是你的留言')
    return { user, id }
  }

  router.add('GET', '/api/messages', (ctx) => {
    const holiday = holidayOf(ctx.url.searchParams.get('holiday'))
    const viewerId = viewer(ctx)?.id ?? 0
    if (ctx.url.searchParams.get('sort') === 'top') {
      return (listTop.all({ holiday: holiday.id, viewer: viewerId }) as unknown as MessageRow[]).map(toMessage)
    }
    // before 是上一页最后一条的 id：从它往前再取一页。第一页的最前面是置顶的留言
    const before = Number(ctx.url.searchParams.get('before'))
    const page = listNew.all({ holiday: holiday.id, viewer: viewerId, before: before || Number.MAX_SAFE_INTEGER }) as unknown as MessageRow[]
    const pinned = before ? [] : (listPinned.all({ holiday: holiday.id, viewer: viewerId }) as unknown as MessageRow[])
    return [...pinned, ...page].map(toMessage)
  })

  router.add('POST', '/api/messages', (ctx) => {
    const user = need(ctx)
    const holiday = holidayOf(ctx.body.holiday)
    needOpenSeason(holiday)
    if (phaseOf(holiday, now()) === 'past') throw new HttpError(400, `${holiday.name}已经过去，这面墙不能再贴了`)
    const text = cleanText(ctx.body.text)
    checkVisible(text, blocked)
    limit(`post:${user.id}`, 6, MINUTE)
    limit(`post-day:${user.id}`, 60, DAY, '今天发得够多了，明天再来')
    const result = db
      .prepare('INSERT INTO messages (holiday, user_id, text, created_at) VALUES (?, ?, ?, ?)')
      .run(holiday.id, user.id, text, now())
    return toMessage(needMessage(Number(result.lastInsertRowid), user.id))
  })

  router.add('POST', '/api/messages/:id/edit', (ctx) => {
    const { user, id } = ownMessage(ctx)
    const text = cleanText(ctx.body.text)
    checkVisible(text, blocked)
    limit(`edit:${user.id}`, 12, MINUTE)
    db.prepare('UPDATE messages SET text = ?, edited_at = ? WHERE id = ? AND text <> ?').run(text, now(), id, text)
    return toMessage(anyMessage.get({ id, viewer: user.id }) as unknown as MessageRow)
  })

  router.add('POST', '/api/messages/:id/delete', (ctx) => {
    const { id } = ownMessage(ctx)
    db.prepare('DELETE FROM messages WHERE id = ?').run(id)
    return { ok: true }
  })

  // 点赞和取消。一个账号对一条留言只算一次。body.liked 说明要赞上还是取消，重复发送结果不变：
  // 要是当成开关，忘了自己赞过的人再点一次，反而取消了。没带这一项的是发布之前就开着的旧页面，仍然当开关
  router.add('POST', '/api/messages/:id/like', (ctx) => {
    const user = need(ctx)
    const id = idOf(ctx.params.id)
    limit(`like:${user.id}`, 60, MINUTE)
    const message = needMessage(id, user.id)
    const liked = typeof ctx.body.liked === 'boolean' ? ctx.body.liked : !message.liked
    return transaction(db, () => {
      if (liked) db.prepare('INSERT OR IGNORE INTO likes (message_id, user_id, created_at) VALUES (?, ?, ?)').run(id, user.id, now())
      else db.prepare('DELETE FROM likes WHERE message_id = ? AND user_id = ?').run(id, user.id)
      db.prepare('UPDATE messages SET likes = (SELECT count(*) FROM likes WHERE message_id = ?) WHERE id = ?').run(id, id)
      const { likes } = db.prepare('SELECT likes FROM messages WHERE id = ?').get(id) as { likes: number }
      return { liked, likes }
    })
  })

  interface CommentRow {
    id: number
    author: string
    text: string
    created_at: number
    edited_at: number | null
  }
  const toComment = (row: CommentRow, decrypt = false) => ({
    id: String(row.id),
    author: row.author,
    text: decrypt ? unseal(capsuleKey, row.text) : row.text,
    createdAt: row.created_at,
    edited: row.edited_at !== null,
  })
  const commentColumns = 'c.id, u.name AS author, c.text, c.created_at, c.edited_at'

  router.add('GET', '/api/messages/:id/comments', (ctx) => {
    const id = idOf(ctx.params.id)
    needMessage(id, 0)
    const rows = db
      .prepare(
        `SELECT ${commentColumns} FROM comments c JOIN users u ON u.id = c.user_id
         WHERE c.message_id = ? AND c.hidden = 0 AND u.banned = 0 ORDER BY c.id`,
      )
      .all(id) as unknown as CommentRow[]
    return rows.map((row) => toComment(row))
  })

  router.add('POST', '/api/messages/:id/comments', (ctx) => {
    const user = need(ctx)
    const id = idOf(ctx.params.id)
    needMessage(id, user.id)
    const text = cleanText(ctx.body.text)
    checkVisible(text, blocked)
    limit(`comment:${user.id}`, 12, MINUTE)
    const result = db.prepare('INSERT INTO comments (message_id, user_id, text, created_at) VALUES (?, ?, ?, ?)').run(id, user.id, text, now())
    return { id: String(result.lastInsertRowid), author: user.name, text, createdAt: now(), edited: false }
  })

  interface OwnComment {
    id: number
    user_id: number
    message_id: number | null
    capsule_id: number | null
    text: string
    hidden: number
  }
  const ownComment = (ctx: Ctx): { user: User; comment: OwnComment } => {
    const user = need(ctx)
    const comment = db
      .prepare('SELECT id, user_id, message_id, capsule_id, text, hidden FROM comments WHERE id = ?')
      .get(idOf(ctx.params.id)) as OwnComment | undefined
    if (!comment || (comment.capsule_id !== null && comment.user_id !== user.id)) throw new HttpError(404, '这条评论不在了')
    if (comment.hidden && !isAdmin(user)) throw new HttpError(404, '这条评论不在了')
    if (comment.user_id !== user.id && !isAdmin(user)) throw new HttpError(403, '这不是你的评论')
    return { user, comment }
  }

  router.add('POST', '/api/comments/:id/edit', (ctx) => {
    const { user, comment } = ownComment(ctx)
    const text = cleanText(ctx.body.text)
    const sealed = comment.capsule_id !== null
    const toSelf = sealed && db.prepare('SELECT 1 FROM capsules WHERE id = ? AND from_id = to_id').get(comment.capsule_id) !== undefined
    if (!toSelf) checkVisible(text, blocked)
    limit(`edit:${user.id}`, 12, MINUTE)
    if (text !== (sealed ? unseal(capsuleKey, comment.text) : comment.text)) {
      db.prepare('UPDATE comments SET text = ?, edited_at = ? WHERE id = ?').run(sealed ? seal(capsuleKey, text) : text, now(), comment.id)
    }
    const row = db.prepare(`SELECT ${commentColumns} FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?`).get(comment.id)
    return toComment(row as unknown as CommentRow, sealed)
  })

  router.add('POST', '/api/comments/:id/delete', (ctx) => {
    const { comment } = ownComment(ctx)
    db.prepare('DELETE FROM comments WHERE id = ?').run(comment.id)
    return { ok: true }
  })

  const report = (column: 'message_id' | 'comment_id', id: number, user: User) => {
    limit(`report:${user.id}`, 10, HOUR)
    const already = db.prepare(`SELECT 1 FROM reports WHERE ${column} = ? AND user_id = ? AND resolved = 0`).get(id, user.id)
    if (!already) db.prepare(`INSERT INTO reports (${column}, user_id, created_at) VALUES (?, ?, ?)`).run(id, user.id, now())
    return { ok: true }
  }

  router.add('POST', '/api/messages/:id/report', (ctx) => {
    const user = need(ctx)
    const id = idOf(ctx.params.id)
    needMessage(id, user.id)
    return report('message_id', id, user)
  })

  // 只有留言墙上的评论能举报。胶囊是两个人之间的事，管理员不碰；不想看的，收件人可以移除或者拒收
  router.add('POST', '/api/comments/:id/report', (ctx) => {
    const user = need(ctx)
    const id = idOf(ctx.params.id)
    const comment = db.prepare('SELECT message_id FROM comments WHERE id = ? AND hidden = 0 AND message_id IS NOT NULL').get(id) as { message_id: number } | undefined
    if (!comment) throw new HttpError(404, '这条评论不在了')
    needMessage(comment.message_id, user.id)
    return report('comment_id', id, user)
  })

  // ---------- 胶囊 ----------

  interface CapsuleRow {
    id: number
    holiday: string
    created_at: number
    unlock_at: number
    from_id: number
    to_id: number
    from_name: string
    to_name: string
    text: string
    comments: number
  }
  const capsuleColumns = `c.id, c.holiday, c.created_at, c.unlock_at, c.from_id, c.to_id, c.text,
    f.name AS from_name, t.name AS to_name,
    (SELECT count(*) FROM comments k WHERE k.capsule_id = c.id) AS comments`
  const capsuleJoin = 'capsules c JOIN users f ON f.id = c.from_id JOIN users t ON t.id = c.to_id'
  // 和 :me 有关的胶囊：自己封的，和别人送来的。收件人移除了的、来自被拒收的人的，对收件人来说都当作没有，封的人那边照旧
  const capsuleMine = `(c.from_id = :me OR (c.to_id = :me AND c.removed_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.user_id = :me AND b.blocked_id = c.from_id)))`

  // 列表里永远不带正文：到没到时间，都要单独来取
  const toCapsule = (row: CapsuleRow) => ({
    id: String(row.id),
    holiday: row.holiday,
    createdAt: row.created_at,
    unlockAt: row.unlock_at,
    from: row.from_name,
    to: row.to_name,
    comments: row.unlock_at <= now() ? row.comments : 0,
  })

  /** 取一个已经到开封时间、并且和当前用户有关的胶囊 */
  const needOpenCapsule = (ctx: Ctx): { user: User; capsule: CapsuleRow } => {
    const user = need(ctx)
    const capsule = db
      .prepare(`SELECT ${capsuleColumns} FROM ${capsuleJoin} WHERE c.id = :id AND ${capsuleMine}`)
      .get({ id: idOf(ctx.params.id), me: user.id }) as CapsuleRow | undefined
    if (!capsule) throw new HttpError(404, '没有找到这个胶囊')
    // 以服务器的时间为准
    if (now() < capsule.unlock_at) throw new HttpError(403, '还没到开封时间')
    return { user, capsule }
  }

  router.add('GET', '/api/capsules', (ctx) => {
    const user = need(ctx)
    const rows = db
      .prepare(`SELECT ${capsuleColumns} FROM ${capsuleJoin} WHERE ${capsuleMine} ORDER BY c.unlock_at, c.id`)
      .all({ me: user.id }) as unknown as CapsuleRow[]
    return rows.map(toCapsule)
  })

  router.add('POST', '/api/capsules', (ctx) => {
    const user = need(ctx)
    const holiday = holidayOf(ctx.body.holiday)
    needOpenSeason(holiday)
    if (phaseOf(holiday, now()) !== 'upcoming') throw new HttpError(400, `${holiday.name}已经到了，封不进去了`)
    const text = cleanText(ctx.body.text)
    let to: User = user
    if (ctx.body.to !== undefined && ctx.body.to !== null && ctx.body.to !== '') {
      const name = cleanName(ctx.body.to)
      const friend = name ? (findUser.get(nameKey(name)) as User | undefined) : undefined
      if (!friend || friend.banned) throw new HttpError(404, '没有这个账号，请核对好友的账号名')
      if (db.prepare('SELECT 1 FROM blocks WHERE user_id = ? AND blocked_id = ?').get(friend.id, user.id)) throw new HttpError(403, '对方不接收你送的胶囊')
      to = friend
    }
    if (to.id !== user.id) {
      // 送给别人的要过内容检查，也限制数量，免得被拿来骚扰人
      checkVisible(text, blocked)
      limit(`gift-day:${user.id}`, 20, DAY, '今天送出的胶囊够多了，明天再送')
    }
    limit(`capsule:${user.id}`, 10, MINUTE)
    limit(`capsule-day:${user.id}`, 60, DAY, '今天封得够多了，明天再来')
    const result = db
      .prepare('INSERT INTO capsules (holiday, from_id, to_id, text, created_at, unlock_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(holiday.id, user.id, to.id, seal(capsuleKey, text), now(), holiday.startMs)
    return {
      id: String(result.lastInsertRowid),
      holiday: holiday.id,
      createdAt: now(),
      unlockAt: holiday.startMs,
      from: user.name,
      to: to.name,
      comments: 0,
    }
  })

  router.add('GET', '/api/capsules/:id', (ctx) => {
    const { capsule } = needOpenCapsule(ctx)
    return { text: unseal(capsuleKey, capsule.text) }
  })

  router.add('GET', '/api/capsules/:id/comments', (ctx) => {
    const { capsule } = needOpenCapsule(ctx)
    const rows = db
      .prepare(`SELECT ${commentColumns} FROM comments c JOIN users u ON u.id = c.user_id WHERE c.capsule_id = ? ORDER BY c.id`)
      .all(capsule.id) as unknown as CommentRow[]
    return rows.map((row) => toComment(row, true))
  })

  router.add('POST', '/api/capsules/:id/comments', (ctx) => {
    const { user, capsule } = needOpenCapsule(ctx)
    const text = cleanText(ctx.body.text)
    if (capsule.from_id !== capsule.to_id) checkVisible(text, blocked)
    limit(`comment:${user.id}`, 12, MINUTE)
    const result = db
      .prepare('INSERT INTO comments (capsule_id, user_id, text, created_at) VALUES (?, ?, ?, ?)')
      .run(capsule.id, user.id, seal(capsuleKey, text), now())
    return { id: String(result.lastInsertRowid), author: user.name, text, createdAt: now(), edited: false }
  })

  router.add('POST', '/api/capsules/:id/delete', (ctx) => {
    const user = need(ctx)
    const id = idOf(ctx.params.id)
    const capsule = db.prepare(`SELECT c.from_id FROM capsules c WHERE c.id = :id AND ${capsuleMine}`).get({ id, me: user.id }) as { from_id: number } | undefined
    if (!capsule) throw new HttpError(404, '没有找到这个胶囊')
    if (capsule.from_id !== user.id) throw new HttpError(403, '只有封这个胶囊的人可以删')
    db.prepare('DELETE FROM capsules WHERE id = ?').run(id)
    return { ok: true }
  })

  // 收件人把收到的胶囊从自己这边移除。封的人那边还在，也不会知道
  router.add('POST', '/api/capsules/:id/remove', (ctx) => {
    const user = need(ctx)
    const changed = db
      .prepare('UPDATE capsules SET removed_at = ? WHERE id = ? AND to_id = ? AND from_id <> ? AND removed_at IS NULL')
      .run(now(), idOf(ctx.params.id), user.id, user.id).changes
    if (!changed) throw new HttpError(404, '没有找到这个胶囊')
    return { ok: true }
  })

  // 拒收：某个人以后送不过来，已经送来的也不再显示。取消拒收，没移除过的又会显示出来
  router.add('GET', '/api/blocks', (ctx) => {
    const user = need(ctx)
    const rows = db
      .prepare('SELECT u.name FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.user_id = ? ORDER BY b.created_at DESC')
      .all(user.id) as unknown as { name: string }[]
    return rows.map((row) => row.name)
  })

  router.add('POST', '/api/blocks', (ctx) => {
    const user = need(ctx)
    const name = cleanName(ctx.body.name)
    const other = name ? (findUser.get(nameKey(name)) as User | undefined) : undefined
    if (!other) throw new HttpError(404, '没有这个账号')
    if (other.id === user.id) throw new HttpError(400, '不能拒收自己')
    limit(`block:${user.id}`, 60, HOUR)
    if (ctx.body.blocked === false) db.prepare('DELETE FROM blocks WHERE user_id = ? AND blocked_id = ?').run(user.id, other.id)
    else db.prepare('INSERT OR IGNORE INTO blocks (user_id, blocked_id, created_at) VALUES (?, ?, ?)').run(user.id, other.id, now())
    return { ok: true }
  })

  // ---------- 管理 ----------

  // 每个节日的留言墙各管各的：这两个列表都只看 :holiday 那一面墙，留言和留言下面的评论放在一起
  interface ModerationRow {
    kind: 'message' | 'comment'
    id: number
    holiday: string
    author: string
    text: string
    created_at: number
    banned: number
    reports: number
    under: string | null
  }
  const toModeration = (row: ModerationRow, hidden: boolean) => ({
    kind: row.kind,
    id: String(row.id),
    holiday: row.holiday,
    author: row.author,
    text: row.text,
    createdAt: row.created_at,
    hidden,
    authorBanned: row.banned === 1,
    reports: row.reports,
    // 评论贴在哪条留言下面，截开头一段，好让管理员对得上
    under: row.under,
  })
  const flaggedMessage = "'message' AS kind, m.id, m.holiday, u.name AS author, m.text, m.created_at AS created_at, u.banned, NULL AS under"
  const flaggedComment = "'comment' AS kind, c.id, m.holiday, u.name AS author, c.text, c.created_at AS created_at, u.banned, substr(m.text, 1, 40) AS under"
  const commentOnWall = 'comments c JOIN messages m ON m.id = c.message_id JOIN users u ON u.id = c.user_id'

  // 被举报、还没处理的。举报之后照常显示，等管理员来看
  router.add('GET', '/api/admin/reports', (ctx) => {
    needAdmin(ctx)
    const rows = db
      .prepare(
        `SELECT ${flaggedMessage}, count(r.id) AS reports, max(r.created_at) AS reported_at
         FROM reports r JOIN messages m ON m.id = r.message_id JOIN users u ON u.id = m.user_id
         WHERE r.resolved = 0 AND m.hidden = 0 AND m.holiday = :holiday GROUP BY m.id
         UNION ALL
         SELECT ${flaggedComment}, count(r.id) AS reports, max(r.created_at) AS reported_at
         FROM ${commentOnWall} JOIN reports r ON r.comment_id = c.id
         WHERE r.resolved = 0 AND c.hidden = 0 AND m.hidden = 0 AND m.holiday = :holiday GROUP BY c.id
         ORDER BY reported_at DESC LIMIT 100`,
      )
      .all({ holiday: holidayOf(ctx.url.searchParams.get('holiday')).id }) as unknown as ModerationRow[]
    return rows.map((row) => toModeration(row, false))
  })

  // 已经隐藏的：隐藏错了可以从这里恢复
  router.add('GET', '/api/admin/hidden', (ctx) => {
    needAdmin(ctx)
    const rows = db
      .prepare(
        `SELECT ${flaggedMessage}, 0 AS reports FROM messages m JOIN users u ON u.id = m.user_id WHERE m.hidden = 1 AND m.holiday = :holiday
         UNION ALL
         SELECT ${flaggedComment}, 0 AS reports FROM ${commentOnWall} WHERE c.hidden = 1 AND m.holiday = :holiday
         ORDER BY created_at DESC LIMIT 100`,
      )
      .all({ holiday: holidayOf(ctx.url.searchParams.get('holiday')).id }) as unknown as ModerationRow[]
    return rows.map((row) => toModeration(row, true))
  })

  // 置顶或取消置顶
  router.add('POST', '/api/admin/messages/:id/pin', (ctx) => {
    needAdmin(ctx)
    const changed = db
      .prepare('UPDATE messages SET pinned_at = ? WHERE id = ?')
      .run(ctx.body.pinned === false ? null : now(), idOf(ctx.params.id)).changes
    if (!changed) throw new HttpError(404, '这条留言不在了')
    return { ok: true }
  })

  // 留言和留言下面的评论，处理起来一样。胶囊里的评论（message_id 是空的）管理员动不了
  for (const { table, reported, onWall, gone } of [
    { table: 'messages', reported: 'message_id', onWall: '', gone: '这条留言不在了' },
    { table: 'comments', reported: 'comment_id', onWall: 'AND message_id IS NOT NULL', gone: '这条评论不在了' },
  ]) {
    // 隐藏或恢复，并把针对它的举报标为已处理
    router.add('POST', `/api/admin/${table}/:id/hide`, (ctx) => {
      needAdmin(ctx)
      const id = idOf(ctx.params.id)
      const changed = db.prepare(`UPDATE ${table} SET hidden = ? WHERE id = ? ${onWall}`).run(ctx.body.hidden === false ? 0 : 1, id).changes
      if (!changed) throw new HttpError(404, gone)
      db.prepare(`UPDATE reports SET resolved = 1 WHERE ${reported} = ?`).run(id)
      return { ok: true }
    })

    // 举报不成立：内容保留，举报标为已处理
    router.add('POST', `/api/admin/${table}/:id/dismiss`, (ctx) => {
      needAdmin(ctx)
      db.prepare(`UPDATE reports SET resolved = 1 WHERE ${reported} = ?`).run(idOf(ctx.params.id))
      return { ok: true }
    })
  }

  // 停用或恢复一个账号。停用后登录状态作废，他发的留言和评论都不再显示
  router.add('POST', '/api/admin/users/ban', (ctx) => {
    const admin = needAdmin(ctx)
    const name = cleanName(ctx.body.name)
    const user = name ? (findUser.get(nameKey(name)) as User | undefined) : undefined
    if (!user) throw new HttpError(404, '没有这个账号')
    if (user.id === admin.id) throw new HttpError(400, '不能停用自己')
    const banned = ctx.body.banned === false ? 0 : 1
    db.prepare('UPDATE users SET banned = ? WHERE id = ?').run(banned, user.id)
    if (banned) deleteSessionsOf.run(user.id)
    return { ok: true }
  })

  // ---------- 请求入口 ----------

  const clientIp = (req: IncomingMessage): string => {
    if (options.trustProxy) {
      const forwarded = req.headers['cf-connecting-ip'] ?? String(req.headers['x-forwarded-for'] ?? '').split(',')[0]
      const ip = String(forwarded).trim()
      if (ip) return ip
    }
    return req.socket.remoteAddress ?? ''
  }

  const sweep = () => {
    const at = now()
    if (at - sweptAt < 10 * MINUTE) return
    sweptAt = at
    limiter.sweep(at, DAY)
    for (const [salt, expires] of usedChallenges) if (expires < at) usedChallenges.delete(salt)
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(at)
  }

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    const url = URL.parse(req.url ?? '/', 'http://localhost')
    if (!url) throw new HttpError(400, '请求格式不对')
    const method = req.method ?? 'GET'

    if (!url.pathname.startsWith('/api/')) {
      if (!options.staticDir || (method !== 'GET' && method !== 'HEAD')) throw new HttpError(404, '没有找到')
      await sendStatic(res, options.staticDir, url.pathname, method)
      return
    }

    sweep()
    const found = router.match(method, url.pathname)
    if (!found) throw new HttpError(404, '没有这个接口')
    if (found === 'method') throw new HttpError(405, '不支持这种请求方式')

    let body: Record<string, unknown> = {}
    if (method !== 'GET') {
      // 浏览器发来的跨站请求带着别的站点的 Origin，一律拒绝。
      // 经过反向代理时 Host 可能被改写，原来的域名在 X-Forwarded-Host 里；别的网站的页面加不了这个头
      const origin = req.headers.origin
      if (origin) {
        const from = URL.parse(origin)?.host
        if (!from || (from !== req.headers.host && from !== req.headers['x-forwarded-host'])) throw new HttpError(403, '请求来源不对')
      }
      body = await readJson(req)
    }
    const result = await found.handler({ req, res, url, params: found.params, ip: clientIp(req), body })
    sendJson(res, 200, result)
  }

  return (req, res) => {
    handle(req, res).catch((error: unknown) => {
      if (res.headersSent) {
        res.destroy()
        return
      }
      if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.message })
        return
      }
      console.error(error)
      sendJson(res, 500, { error: '服务器出了点问题，请稍后再试' })
    })
  }
}
