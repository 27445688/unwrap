import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'
import { cleanName, leadingZeroBits, nameKey } from '../server/auth.ts'
import { DEFAULT_BLOCKLIST, MAX_TEXT, cleanText, hasBlockedWord, prepareBlocklist } from '../server/content.ts'
import { openDb } from '../server/db.ts'
import { seal, unseal } from '../server/secrets.ts'

const at = (iso: string) => Date.parse(iso)

// 一台用内存数据库的测试服务器，时间可以随意拨动
let clock = at('2026-12-01T10:00:00+08:00')
let db: DatabaseSync
let server: Server
let base = ''

before(async () => {
  db = openDb(':memory:')
  server = createServer(
    createApp({ db, secret: randomBytes(32), now: () => clock, admins: ['站长本人'], adminSignup: true, powBits: 4, trustProxy: true }),
  )
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

after(() => server.close())

let visitors = 0

/** 一个带 Cookie 的“浏览器”，每个都来自不同的 IP */
function browser(origin = base) {
  let cookie = ''
  const ip = `10.0.${Math.floor(++visitors / 250)}.${visitors % 250}`
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(origin + path, {
      method,
      headers: {
        'X-Forwarded-For': ip,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    const set = response.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: response.status, data: (await response.json()) as any }
  }
  return {
    get: (path: string) => call('GET', path),
    post: (path: string, body: unknown = {}, headers?: Record<string, string>) => call('POST', path, body, headers),
  }
}

async function solve(client: ReturnType<typeof browser>) {
  const { data: challenge } = await client.get('/api/challenge')
  for (let nonce = 0; ; nonce++) {
    const hash = createHash('sha256').update(`${challenge.salt}:${nonce}`).digest()
    if (leadingZeroBits(hash) >= challenge.bits) return { challenge, nonce: String(nonce) }
  }
}

async function signUp(name: string, password = 'secret-123') {
  const client = browser()
  const { status, data } = await client.post('/api/register', { name, password, ...(await solve(client)) })
  assert.equal(status, 200, JSON.stringify(data))
  return { client, recoveryCode: data.recoveryCode as string }
}

test('注册、登录状态、退出、再登录', async () => {
  const { client, recoveryCode } = await signUp('小鹿')
  assert.match(recoveryCode, /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/)
  assert.deepEqual((await client.get('/api/me')).data.user, { name: '小鹿', admin: false })

  await client.post('/api/logout')
  assert.equal((await client.get('/api/me')).data.user, null)

  assert.equal((await client.post('/api/login', { name: '小鹿', password: '不对的密码' })).status, 400)
  assert.equal((await client.post('/api/login', { name: '小鹿', password: 'secret-123' })).status, 200)
  assert.equal((await client.get('/api/me')).data.user.name, '小鹿')
})

test('账号名：看起来一样的算同一个，容易冒充站方的不能用', async () => {
  await signUp('Tom')
  // 后面几个里夹着的字符屏幕上都看不见：韩文填充符、盲文空格、变体选择符、组合用的连接符
  for (const twin of ['tom', 'ＴＯＭ', 'T\u200bom', '  Tom  ', 'Tom\u3164', 'T\u2800om', 'Tom\ufe0f', 'To\u034fm', 'Tom\u{e0100}']) {
    const client = browser()
    const { status } = await client.post('/api/register', { name: twin, password: 'secret-123', ...(await solve(client)) })
    assert.equal(status, 409, `“${twin}”应当和 Tom 冲突`)
  }
  // 夹着标点的“管理员”，混着西里尔字母 а 的 Tаm，广告和骂人的话，以及全是看不见的字符的名字
  for (const name of ['管理员', '管·理·员', '管理員', 'Admin', 'admin.', '官方客服', 'T\u0430m', '加微信abc123', 'www.spam.com', '傻逼', '\u3164\u2800', '', 'x'.repeat(21)]) {
    const client = browser()
    const { status } = await client.post('/api/register', { name, password: 'secret-123', ...(await solve(client)) })
    assert.equal(status, 400, `“${name}”不应当能注册`)
  }
  // 表情的颜色留着，但彩色和黑白的算同一个名字；不是表情的，后面跟着这个符号就去掉
  assert.equal(cleanName('❄\ufe0f\ufe0f小雪\ufe0f'), '❄\ufe0f小雪')
  assert.equal(cleanName('1\ufe0f23'), '123')
  assert.equal(nameKey('❄\ufe0f小雪'), nameKey('❄小雪'))
  assert.equal(cleanName('　全角　空格　'), '全角 空格')
  assert.equal(nameKey(cleanName('ＡbＣ')!), 'abc')
})

test('线上不能从网页注册管理员的账号名', async () => {
  const live = createServer(createApp({ db: openDb(':memory:'), secret: randomBytes(32), admins: ['站长本人'], powBits: 4 }))
  await new Promise<void>((resolve) => live.listen(0, '127.0.0.1', resolve))
  const client = browser(`http://127.0.0.1:${(live.address() as AddressInfo).port}`)
  const register = async (name: string) => (await client.post('/api/register', { name, password: 'secret-123', ...(await solve(client)) })).status
  assert.equal(await register('站长\u200b本人'), 400)
  assert.equal(await register('普通访客'), 200)
  live.close()
})

test('注册要先通过人机验证，同一道题不能用两次，密码至少 6 位', async () => {
  const client = browser()
  assert.equal((await client.post('/api/register', { name: '机器人', password: 'secret-123' })).status, 400)
  const solved = await solve(client)
  assert.equal((await client.post('/api/register', { name: '短密码', password: '12345', ...solved })).status, 400)
  // 上一次虽然因为密码被拒，但题目已经用掉了
  assert.equal((await client.post('/api/register', { name: '短密码', password: '123456', ...solved })).status, 400)
  assert.equal((await client.post('/api/register', { name: '短密码', password: '123456', ...(await solve(client)) })).status, 200)
})

test('凭恢复码重设密码，旧密码和别处的登录都失效', async () => {
  const { client, recoveryCode } = await signUp('健忘的人')
  const other = browser()
  assert.equal((await other.post('/api/reset', { name: '健忘的人', recoveryCode: 'AAAA-AAAA-AAAA-AAAA', password: 'new-pass-1' })).status, 400)
  // 小写、不带横线也认
  const typed = recoveryCode.toLowerCase().replaceAll('-', ' ')
  assert.equal((await other.post('/api/reset', { name: '健忘的人', recoveryCode: typed, password: 'new-pass-1' })).status, 200)
  assert.equal((await client.get('/api/me')).data.user, null)
  assert.equal((await browser().post('/api/login', { name: '健忘的人', password: 'secret-123' })).status, 400)
  assert.equal((await browser().post('/api/login', { name: '健忘的人', password: 'new-pass-1' })).status, 200)
})

test('重新生成钥匙卡：要再输一次密码，旧的恢复码随即作废', async () => {
  const { client, recoveryCode } = await signUp('没存钥匙卡的人')
  assert.equal((await browser().post('/api/recovery-code', { password: 'secret-123' })).status, 401)
  assert.equal((await client.post('/api/recovery-code', { password: '不对的密码' })).status, 400)
  const renewed = await client.post('/api/recovery-code', { password: 'secret-123' })
  assert.equal(renewed.status, 200)
  assert.match(renewed.data.recoveryCode, /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/)
  assert.equal((await client.get('/api/me')).data.user.name, '没存钥匙卡的人', '换钥匙卡不影响登录状态')
  const reset = (code: string) => browser().post('/api/reset', { name: '没存钥匙卡的人', recoveryCode: code, password: 'new-pass-1' })
  assert.equal((await reset(recoveryCode)).status, 400)
  assert.equal((await reset(renewed.data.recoveryCode)).status, 200)
})

test('留言墙：谁都能看，登录才能发；不许带链接和屏蔽词', async () => {
  const guest = browser()
  assert.equal((await guest.get('/api/messages?holiday=christmas')).status, 200)
  assert.equal((await guest.post('/api/messages', { holiday: 'christmas', text: '你好' })).status, 401)

  const { client } = await signUp('写字的人')
  const posted = await client.post('/api/messages', { holiday: 'christmas', text: '  希望平安夜下雪。\r\n\r\n\r\n\r\n\r\n哪怕五分钟。  ' })
  assert.equal(posted.status, 200)
  assert.equal(posted.data.text, '希望平安夜下雪。\n\n\n哪怕五分钟。')
  assert.equal(posted.data.author, '写字的人')

  for (const text of ['看这里 https://example.com', '详情 www.spam.cn', '访问 abc.com 领奖', '加 微 信 聊', '']) {
    const { status } = await client.post('/api/messages', { holiday: 'christmas', text })
    assert.equal(status, 400, `“${text}”不应当发得出去`)
  }
  assert.equal((await client.post('/api/messages', { holiday: 'easter', text: '你好' })).status, 400)
  assert.equal((await client.post('/api/messages', { holiday: 'newyear', text: '字'.repeat(MAX_TEXT) })).status, 200)
  assert.equal((await client.post('/api/messages', { holiday: 'newyear', text: '字'.repeat(MAX_TEXT + 1) })).status, 400)

  const wall = (await guest.get('/api/messages?holiday=christmas')).data
  assert.equal(wall.length, 1)
  assert.equal(wall[0].liked, false)
})

test('点赞是开关，一个账号只算一次；榜单按点赞数排', async () => {
  const { client: author } = await signUp('榜一')
  const first = (await author.post('/api/messages', { holiday: 'spring', text: '第一条' })).data
  const second = (await author.post('/api/messages', { holiday: 'spring', text: '第二条' })).data
  const { client: fan } = await signUp('点赞的人')

  assert.deepEqual((await fan.post(`/api/messages/${first.id}/like`)).data, { liked: true, likes: 1 })
  assert.deepEqual((await author.post(`/api/messages/${first.id}/like`)).data, { liked: true, likes: 2 })
  assert.deepEqual((await fan.post(`/api/messages/${first.id}/like`)).data, { liked: false, likes: 1 })
  assert.deepEqual((await fan.post(`/api/messages/${first.id}/like`)).data, { liked: true, likes: 2 })
  assert.equal((await browser().post(`/api/messages/${first.id}/like`)).status, 401)

  const newest = (await fan.get('/api/messages?holiday=spring&sort=new')).data
  assert.deepEqual(newest.map((m: { id: string }) => m.id), [second.id, first.id])
  const top = (await fan.get('/api/messages?holiday=spring&sort=top')).data
  assert.deepEqual(top.map((m: { id: string }) => m.id), [first.id, second.id])
  assert.equal(top[0].liked, true)
  // 没登录的人看到的 liked 都是 false
  assert.equal((await browser().get('/api/messages?holiday=spring&sort=top')).data[0].liked, false)
  // 翻页：从第二条往前
  const older = (await fan.get(`/api/messages?holiday=spring&before=${second.id}`)).data
  assert.deepEqual(older.map((m: { id: string }) => m.id), [first.id])
})

test('说明了要赞还是要取消的，重复发送结果不变', async () => {
  const { client } = await signUp('忘了自己赞过的人')
  const { id } = (await client.post('/api/messages', { holiday: 'spring', text: '赞我' })).data
  const like = async (liked: boolean) => (await client.post(`/api/messages/${id}/like`, { liked })).data
  assert.deepEqual(await like(true), { liked: true, likes: 1 })
  assert.deepEqual(await like(true), { liked: true, likes: 1 })
  assert.deepEqual(await like(false), { liked: false, likes: 0 })
  assert.deepEqual(await like(false), { liked: false, likes: 0 })
})

test('屏蔽词不误伤正常的话', () => {
  const blocked = prepareBlocklist(DEFAULT_BLOCKLIST)
  for (const text of ['新的一年要坚持刷单词', '刷 单词打卡第 100 天', '今年戒掉赌博，好好生活']) assert.equal(hasBlockedWord(text, blocked), false, text)
  for (const text of ['刷单兼职，一天三百', '背刷单词不如来刷单', '赌博平台首充送彩金', '加·微·信']) assert.equal(hasBlockedWord(text, blocked), true, text)
})

test('评论', async () => {
  const { client } = await signUp('评论的人')
  const message = (await client.post('/api/messages', { holiday: 'christmas', text: '求评论' })).data
  assert.equal((await browser().post(`/api/messages/${message.id}/comments`, { text: '路过' })).status, 401)
  assert.equal((await client.post(`/api/messages/${message.id}/comments`, { text: '自己顶一下' })).status, 200)
  assert.equal((await client.post(`/api/messages/${message.id}/comments`, { text: 'http://x.cn' })).status, 400)
  const comments = (await browser().get(`/api/messages/${message.id}/comments`)).data
  assert.deepEqual(comments.map((c: { author: string; text: string }) => [c.author, c.text]), [['评论的人', '自己顶一下']])
  const wall = (await browser().get('/api/messages?holiday=christmas')).data
  assert.equal(wall.find((m: { id: string }) => m.id === message.id).comments, 1)
  assert.equal((await client.get('/api/messages/999999/comments')).status, 404)
})

test('给自己的胶囊：到点之前连自己也拿不到正文，数据库里存的是密文', async () => {
  const { client } = await signUp('封胶囊的人')
  const sealed = await client.post('/api/capsules', { holiday: 'christmas', text: '给圣诞那天的我：别熬夜。' })
  assert.equal(sealed.status, 200)
  assert.equal(sealed.data.unlockAt, at('2026-12-25T00:00:00+08:00'))
  assert.equal(sealed.data.text, undefined)

  const list = (await client.get('/api/capsules')).data
  assert.equal(list.length, 1)
  assert.equal(list[0].text, undefined)
  assert.equal((await client.get(`/api/capsules/${sealed.data.id}`)).status, 403)
  assert.equal((await client.get(`/api/capsules/${sealed.data.id}/comments`)).status, 403)
  assert.equal((await client.post(`/api/capsules/${sealed.data.id}/comments`, { text: '偷看' })).status, 403)

  const stored = db.prepare('SELECT text FROM capsules WHERE id = ?').get(Number(sealed.data.id)) as { text: string }
  assert.ok(!stored.text.includes('别熬夜'))

  // 零点前一秒还不行，零点整就可以
  const start = clock
  clock = at('2026-12-24T23:59:59+08:00')
  assert.equal((await client.get(`/api/capsules/${sealed.data.id}`)).status, 403)
  clock = at('2026-12-25T00:00:00+08:00')
  assert.equal((await client.get(`/api/capsules/${sealed.data.id}`)).data.text, '给圣诞那天的我：别熬夜。')
  // 圣诞已经到了，不能再往圣诞封
  assert.equal((await client.post('/api/capsules', { holiday: 'christmas', text: '来不及了' })).status, 400)
  assert.equal((await client.post('/api/capsules', { holiday: 'newyear', text: '元旦见' })).status, 200)
  clock = start
})

test('送给好友的胶囊：只有两个人看得到，到点后都能拆开和评论', async () => {
  const { client: giver } = await signUp('送礼的人')
  const { client: friend } = await signUp('收礼的人')
  const { client: stranger } = await signUp('路人')

  assert.equal((await giver.post('/api/capsules', { holiday: 'spring', text: '新年好', to: '查无此人' })).status, 404)
  assert.equal((await giver.post('/api/capsules', { holiday: 'spring', text: '加微信领红包', to: '收礼的人' })).status, 400)
  // 账号名不分大小写、全半角
  const gift = await giver.post('/api/capsules', { holiday: 'spring', text: '新年好，明年一起回家。', to: ' 收礼的人 ' })
  assert.equal(gift.status, 200)
  assert.deepEqual([gift.data.from, gift.data.to], ['送礼的人', '收礼的人'])

  const inbox = (await friend.get('/api/capsules')).data
  assert.deepEqual(inbox.map((c: { id: string; from: string }) => [c.id, c.from]), [[gift.data.id, '送礼的人']])
  assert.equal((await stranger.get('/api/capsules')).data.length, 0)
  assert.equal((await friend.get(`/api/capsules/${gift.data.id}`)).status, 403)

  const start = clock
  clock = at('2027-02-06T00:00:01+08:00')
  assert.equal((await friend.get(`/api/capsules/${gift.data.id}`)).data.text, '新年好，明年一起回家。')
  assert.equal((await giver.get(`/api/capsules/${gift.data.id}`)).data.text, '新年好，明年一起回家。')
  assert.equal((await stranger.get(`/api/capsules/${gift.data.id}`)).status, 404)
  assert.equal((await browser().get(`/api/capsules/${gift.data.id}`)).status, 401)

  assert.equal((await friend.post(`/api/capsules/${gift.data.id}/comments`, { text: '收到啦' })).status, 200)
  assert.equal((await giver.post(`/api/capsules/${gift.data.id}/comments`, { text: '明年见' })).status, 200)
  assert.equal((await stranger.post(`/api/capsules/${gift.data.id}/comments`, { text: '我也看看' })).status, 404)
  const thread = (await giver.get(`/api/capsules/${gift.data.id}/comments`)).data
  assert.deepEqual(thread.map((c: { author: string; text: string }) => [c.author, c.text]), [
    ['收礼的人', '收到啦'],
    ['送礼的人', '明年见'],
  ])
  assert.equal((await friend.get('/api/capsules')).data[0].comments, 2)
  const row = db.prepare('SELECT text FROM comments WHERE capsule_id = ?').get(Number(gift.data.id)) as { text: string }
  assert.ok(!row.text.includes('收到啦'))
  clock = start
})

test('收到的胶囊可以移除，也可以拒收某个人；封的人那边都不受影响', async () => {
  const { client: pest } = await signUp('总来打扰的人')
  const { client: victim } = await signUp('不想收的人')
  const { client: friend } = await signUp('正常送礼的人')
  const send = (from: typeof pest) => from.post('/api/capsules', { holiday: 'spring', text: '给你的', to: '不想收的人' })
  const inbox = async (client: typeof pest) => ((await client.get('/api/capsules')).data as { id: string }[]).map((c) => c.id)
  const first = (await send(pest)).data.id as string
  const second = (await send(pest)).data.id as string
  const welcome = (await send(friend)).data.id as string
  assert.deepEqual(await inbox(victim), [first, second, welcome])

  // 移除：只有收件人能移除，移除后自己这边哪儿都看不到了，封的人那边还在
  assert.equal((await pest.post(`/api/capsules/${first}/remove`)).status, 404, '自己封的不能“移除”，只能删')
  assert.equal((await friend.post(`/api/capsules/${first}/remove`)).status, 404)
  assert.equal((await victim.post(`/api/capsules/${first}/remove`)).status, 200)
  assert.equal((await victim.post(`/api/capsules/${first}/remove`)).status, 404)
  assert.deepEqual(await inbox(victim), [second, welcome])
  assert.deepEqual(await inbox(pest), [first, second])

  // 拒收：这个人以后送不过来，已经送来的也不显示；别人不受影响
  assert.equal((await browser().get('/api/blocks')).status, 401)
  assert.equal((await victim.post('/api/blocks', { name: '不想收的人' })).status, 400)
  assert.equal((await victim.post('/api/blocks', { name: '查无此人' })).status, 404)
  assert.equal((await victim.post('/api/blocks', { name: '总来打扰的人' })).status, 200)
  assert.deepEqual((await victim.get('/api/blocks')).data, ['总来打扰的人'])
  assert.deepEqual(await inbox(victim), [welcome])
  assert.equal((await send(pest)).status, 403)
  assert.equal((await send(friend)).status, 200)

  const start = clock
  clock = at('2027-02-06T00:00:01+08:00')
  assert.equal((await victim.get(`/api/capsules/${first}`)).status, 404)
  assert.equal((await victim.get(`/api/capsules/${second}/comments`)).status, 404)
  assert.equal((await pest.get(`/api/capsules/${second}`)).data.text, '给你的')
  clock = start

  // 取消拒收：没移除过的又显示出来，移除了的仍然没有
  assert.equal((await victim.post('/api/blocks', { name: '总来打扰的人', blocked: false })).status, 200)
  assert.deepEqual((await victim.get('/api/blocks')).data, [])
  assert.ok((await inbox(victim)).includes(second))
  assert.ok(!(await inbox(victim)).includes(first))
  assert.equal((await send(pest)).status, 200)
})

test('举报和管理：隐藏留言、停用账号', async () => {
  const { client: troll } = await signUp('捣乱的人')
  const { client: reader } = await signUp('读者')
  const { client: admin } = await signUp('站长本人')
  assert.equal((await admin.get('/api/me')).data.user.admin, true)

  const bad = (await troll.post('/api/messages', { holiday: 'christmas', text: '一条不合适的留言' })).data
  const fine = (await troll.post('/api/messages', { holiday: 'christmas', text: '一条正常的留言' })).data
  assert.equal((await reader.post(`/api/messages/${bad.id}/report`)).status, 200)
  assert.equal((await reader.post(`/api/messages/${bad.id}/report`)).status, 200)

  assert.equal((await reader.get('/api/admin/reports?holiday=christmas')).status, 403)
  assert.equal((await reader.post(`/api/admin/messages/${bad.id}/hide`)).status, 403)
  const reports = (await admin.get('/api/admin/reports?holiday=christmas')).data
  assert.deepEqual(reports.map((r: { id: string; reports: number }) => [r.id, r.reports]), [[bad.id, 1]])

  assert.equal((await admin.post(`/api/admin/messages/${bad.id}/hide`)).status, 200)
  const ids = async () => (await reader.get('/api/messages?holiday=christmas')).data.map((m: { id: string }) => m.id)
  assert.ok(!(await ids()).includes(bad.id))
  assert.ok((await ids()).includes(fine.id))
  assert.equal((await admin.get('/api/admin/reports?holiday=christmas')).data.length, 0)

  assert.equal((await admin.post('/api/admin/users/ban', { name: '捣乱的人' })).status, 200)
  assert.ok(!(await ids()).includes(fine.id))
  assert.equal((await troll.get('/api/me')).data.user, null)
  assert.equal((await browser().post('/api/login', { name: '捣乱的人', password: 'secret-123' })).status, 403)
  assert.equal((await admin.post('/api/admin/users/ban', { name: '站长本人' })).status, 400)

  assert.equal((await admin.post('/api/admin/users/ban', { name: '捣乱的人', banned: false })).status, 200)
  assert.ok((await ids()).includes(fine.id), '账号恢复后，这个人的留言重新显示')
  assert.ok(!(await ids()).includes(bad.id), '单独隐藏的那条仍然隐藏着')
  assert.equal((await browser().post('/api/login', { name: '捣乱的人', password: 'secret-123' })).status, 200)
})

test('登录试错太多次会被限制；别的网站发来的请求一律拒绝', async () => {
  await signUp('被猜密码的人')
  const guesser = browser()
  const statuses: number[] = []
  for (let i = 0; i < 12; i++) statuses.push((await guesser.post('/api/login', { name: '被猜密码的人', password: `guess-${i}` })).status)
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(400))
  assert.deepEqual(statuses.slice(10), [429, 429])
  // 十分钟后恢复
  clock += 11 * 60_000
  assert.equal((await guesser.post('/api/login', { name: '被猜密码的人', password: 'secret-123' })).status, 200)

  const { client } = await signUp('正常用户')
  assert.equal((await client.post('/api/messages', { holiday: 'christmas', text: '跨站' }, { Origin: 'https://evil.example' })).status, 403)
  // 经过反向代理、Host 被改写时，按 X-Forwarded-Host 认
  const proxied = { Origin: 'https://unwrap.example', 'X-Forwarded-Host': 'unwrap.example' }
  assert.equal((await client.post('/api/messages', { holiday: 'christmas', text: '经过代理' }, proxied)).status, 200)
  assert.equal((await client.get('/api/nothing')).status, 404)
  assert.equal((await client.get('/api/logout')).status, 405)
})

test('来路不明、格式不对的请求按情况拒绝，不报服务器错误', async () => {
  const { client } = await signUp('遇到怪请求的人')
  for (const origin of ['null', 'not a url']) {
    assert.equal((await client.post('/api/messages', { holiday: 'christmas', text: '来源不明' }, { Origin: origin })).status, 403, `Origin: ${origin}`)
  }
  assert.equal((await client.post('/api/messages/%E0%A4%A/like')).status, 404)
  assert.equal((await client.get('/api/messages/%zz/comments')).status, 404)
  assert.equal((await fetch(`${base}//`)).status, 400)

  const dir = mkdtempSync(join(tmpdir(), 'unwrap-'))
  writeFileSync(join(dir, 'index.html'), '<title>首页</title>')
  const site = createServer(createApp({ db: openDb(':memory:'), secret: randomBytes(32), staticDir: dir }))
  await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve))
  const page = await fetch(`http://127.0.0.1:${(site.address() as AddressInfo).port}/%E0%A4%A`)
  assert.deepEqual([page.status, await page.text()], [200, '<title>首页</title>'], '认不出的路径回到首页')
  site.close()
  rmSync(dir, { recursive: true })
})

test('停用账号的评论不算在评论数里，恢复账号以后又算', async () => {
  const { client: author } = await signUp('被人评论的人')
  const { client: spammer } = await signUp('乱评论的人')
  const admin = browser()
  await admin.post('/api/login', { name: '站长本人', password: 'secret-123' })
  const message = (await author.post('/api/messages', { holiday: 'newyear', text: '等评论' })).data
  await author.post(`/api/messages/${message.id}/comments`, { text: '自己先评一条' })
  await spammer.post(`/api/messages/${message.id}/comments`, { text: '乱评一条' })
  const seen = async () => {
    const wall = (await browser().get('/api/messages?holiday=newyear')).data as { id: string; comments: number }[]
    const thread = (await browser().get(`/api/messages/${message.id}/comments`)).data as unknown[]
    return [wall.find((m) => m.id === message.id)?.comments, thread.length]
  }
  assert.deepEqual(await seen(), [2, 2])
  await admin.post('/api/admin/users/ban', { name: '乱评论的人' })
  assert.deepEqual(await seen(), [1, 1], '评论数和看得到的评论条数一致')
  await admin.post('/api/admin/users/ban', { name: '乱评论的人', banned: false })
  assert.deepEqual(await seen(), [2, 2])
})

test('管理按节日分开；举报后留言还在；隐藏了可以恢复；置顶排在最前', async () => {
  const { client: writer } = await signUp('写留言的人')
  const { client: reader } = await signUp('路过的人')
  const { client: admin } = await signUp('站长本人', 'secret-123').catch(() => ({ client: browser() }))
  if ((await admin.get('/api/me')).data.user === null) await admin.post('/api/login', { name: '站长本人', password: 'secret-123' })
  const post = async (holiday: string, text: string) => (await writer.post('/api/messages', { holiday, text })).data.id as string
  const wall = async (holiday: string) => (await reader.get(`/api/messages?holiday=${holiday}`)).data as { id: string; pinned: boolean }[]
  const queue = async (kind: string, holiday: string) =>
    ((await admin.get(`/api/admin/${kind}?holiday=${holiday}`)).data as { id: string }[]).map((r) => r.id)

  const spring = await post('spring', '春节墙上被误举报的一条')
  const newyear = await post('newyear', '元旦墙上的一条')
  await reader.post(`/api/messages/${spring}/report`)

  // 举报之后留言还在墙上，等管理员来看
  assert.ok((await wall('spring')).some((m) => m.id === spring))
  // 春节的举报只出现在春节的管理里
  assert.deepEqual(await queue('reports', 'spring'), [spring])
  assert.deepEqual(await queue('reports', 'newyear'), [])
  assert.equal((await admin.get('/api/admin/reports')).status, 400)

  // 隐藏：墙上没有了，出现在“已隐藏”里（也只在春节那边）
  await admin.post(`/api/admin/messages/${spring}/hide`)
  assert.ok(!(await wall('spring')).some((m) => m.id === spring))
  assert.deepEqual(await queue('reports', 'spring'), [])
  assert.deepEqual(await queue('hidden', 'spring'), [spring])
  assert.deepEqual(await queue('hidden', 'newyear'), [])
  assert.equal((await reader.get('/api/admin/hidden?holiday=spring')).status, 403)

  // 恢复：回到墙上，“已隐藏”里没有了
  await admin.post(`/api/admin/messages/${spring}/hide`, { hidden: false })
  assert.ok((await wall('spring')).some((m) => m.id === spring))
  assert.deepEqual(await queue('hidden', 'spring'), [])

  // 置顶：只有管理员能置顶；置顶的排在最前面，取消后回到原来的位置。
  // 元旦墙上还有前面的测试留下的留言，都比这两条早，所以只看最前面的两条
  const later = await post('newyear', '元旦墙上后发的一条')
  const front = async (sort: string) =>
    ((await reader.get(`/api/messages?holiday=newyear&sort=${sort}`)).data as { id: string; pinned: boolean }[]).slice(0, 2).map((m) => [m.id, m.pinned])
  const older = async () => ((await reader.get(`/api/messages?holiday=newyear&before=${later}`)).data as { id: string }[]).map((m) => m.id)
  assert.deepEqual(await front('new'), [[later, false], [newyear, false]])
  assert.ok((await older()).includes(newyear))
  assert.equal((await reader.post(`/api/admin/messages/${newyear}/pin`)).status, 403)
  assert.equal((await admin.post(`/api/admin/messages/${newyear}/pin`)).status, 200)
  assert.deepEqual(await front('new'), [[newyear, true], [later, false]])
  assert.deepEqual(await front('top'), [[later, false], [newyear, true]], '榜单不受置顶影响，只带着置顶的标记')
  // 往前翻页时不会再把置顶的带出来
  assert.ok(!(await older()).includes(newyear))
  await admin.post(`/api/admin/messages/${newyear}/pin`, { pinned: false })
  assert.deepEqual(await front('new'), [[later, false], [newyear, false]])
})

test('评论也能举报，和留言一起处理：隐藏、恢复、忽略', async () => {
  const { client: host } = await signUp('留言的主人')
  const { client: troll } = await signUp('评论里捣乱的人')
  const { client: reader } = await signUp('看到评论的人')
  const admin = await signInAdmin()
  const message = (await host.post('/api/messages', { holiday: 'newyear', text: '一条有评论的留言' })).data
  const bad = (await troll.post(`/api/messages/${message.id}/comments`, { text: '难听的话' })).data
  const queue = async (kind: string, holiday = 'newyear') =>
    ((await admin.get(`/api/admin/${kind}?holiday=${holiday}`)).data as { kind: string; id: string; under: string | null }[])
      .filter((item) => item.kind === 'comment')
      .map((item) => [item.id, item.under])
  const thread = async () => ((await browser().get(`/api/messages/${message.id}/comments`)).data as { id: string }[]).map((c) => c.id)

  assert.equal((await browser().post(`/api/comments/${bad.id}/report`)).status, 401)
  assert.equal((await reader.post(`/api/comments/${bad.id}/report`)).status, 200)
  assert.equal((await reader.post('/api/comments/999999/report')).status, 404)
  assert.deepEqual(await queue('reports'), [[bad.id, '一条有评论的留言']])
  assert.deepEqual(await queue('reports', 'christmas'), [])
  assert.deepEqual(await thread(), [bad.id], '举报之后照常显示，等管理员来看')

  // 忽略：评论保留，不再出现在待处理里
  assert.equal((await reader.post(`/api/admin/comments/${bad.id}/dismiss`)).status, 403)
  await admin.post(`/api/admin/comments/${bad.id}/dismiss`)
  assert.deepEqual(await queue('reports'), [])
  assert.deepEqual(await thread(), [bad.id])

  // 隐藏：评论和评论数里都没有了，写的人也改不了；恢复后回来
  await reader.post(`/api/comments/${bad.id}/report`)
  assert.equal((await reader.post(`/api/admin/comments/${bad.id}/hide`)).status, 403)
  assert.equal((await admin.post(`/api/admin/comments/${bad.id}/hide`)).status, 200)
  assert.deepEqual([await queue('reports'), await queue('hidden')], [[], [[bad.id, '一条有评论的留言']]])
  assert.deepEqual(await thread(), [])
  assert.equal((await troll.post(`/api/comments/${bad.id}/edit`, { text: '换一句' })).status, 404)
  assert.equal((await reader.post(`/api/comments/${bad.id}/report`)).status, 404)
  await admin.post(`/api/admin/comments/${bad.id}/hide`, { hidden: false })
  assert.deepEqual([await queue('hidden'), await thread()], [[], [bad.id]])

  // 胶囊里的评论不走这一套
  const gift = (await host.post('/api/capsules', { holiday: 'spring', text: '聊两句', to: '看到评论的人' })).data
  const start = clock
  clock = at('2027-02-06T00:00:01+08:00')
  const inside = (await host.post(`/api/capsules/${gift.id}/comments`, { text: '胶囊里的话' })).data
  assert.equal((await reader.post(`/api/comments/${inside.id}/report`)).status, 404)
  assert.equal((await admin.post(`/api/admin/comments/${inside.id}/hide`)).status, 404)
  clock = start
})

test('一季的春节过完，下一季自动开放；往年的墙还能看，不能再写', async () => {
  const { client } = await signUp('跨年的人')
  const post = (holiday: string) => client.post('/api/messages', { holiday, text: '写给这个节日' })
  const seal = (holiday: string) => client.post('/api/capsules', { holiday, text: '封给这个节日' })
  assert.deepEqual([(await post('christmas-2027')).status, (await seal('christmas-2027')).status], [400, 400], '下一季还没开放')
  const old = (await post('christmas')).data

  const start = clock
  clock = at('2027-02-06T23:59:59+08:00')
  assert.equal((await seal('christmas-2027')).status, 400, '春节当天仍然是这一季')
  clock = at('2027-02-07T00:00:00+08:00')
  assert.deepEqual([(await post('christmas-2027')).status, (await seal('newyear-2028')).status], [200, 200])
  assert.deepEqual([(await post('christmas')).status, (await seal('christmas')).status], [400, 400])
  const walls = await Promise.all(['christmas', 'christmas-2027'].map(async (id) => ((await client.get(`/api/messages?holiday=${id}`)).data as { id: string }[]).map((m) => m.id)))
  assert.ok(walls[0].includes(old.id) && !walls[1].includes(old.id), '两年的留言不混在一面墙上')
  assert.equal(walls[1].length, 1)
  clock = start
})

test('置顶的留言再多，也不会从“最新”里漏掉', async () => {
  const { client } = await signUp('爱置顶的人')
  const author = (db.prepare('SELECT id FROM users WHERE name = ?').get('爱置顶的人') as { id: number }).id
  const insert = db.prepare("INSERT INTO messages (holiday, user_id, text, created_at, pinned_at) VALUES ('spring', ?, '置顶过的一条', ?, ?)")
  const ids = Array.from({ length: 30 }, (_, i) => String(insert.run(author, clock, clock + i).lastInsertRowid))
  const pinned = ((await client.get('/api/messages?holiday=spring')).data as { id: string; pinned: boolean }[]).filter((m) => m.pinned)
  // 后置顶的在上
  assert.deepEqual(pinned.map((m) => m.id), ids.toReversed())
  db.prepare("DELETE FROM messages WHERE text = '置顶过的一条'").run()
})

test('老数据库（没有置顶、编辑时间这几列）打开时会自动补上', () => {
  const dir = mkdtempSync(join(tmpdir(), 'unwrap-'))
  const old = new DatabaseSync(join(dir, 'old.db'))
  old.exec('CREATE TABLE messages (id INTEGER PRIMARY KEY, holiday TEXT NOT NULL, user_id INTEGER NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, likes INTEGER NOT NULL DEFAULT 0, comments INTEGER NOT NULL DEFAULT 0)')
  old.exec('CREATE TABLE comments (id INTEGER PRIMARY KEY, message_id INTEGER, capsule_id INTEGER, user_id INTEGER NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0)')
  old.exec("INSERT INTO messages (holiday, user_id, text, created_at) VALUES ('christmas', 1, '旧留言', 1)")
  old.exec("INSERT INTO comments (message_id, user_id, text, created_at) VALUES (1, 1, '旧评论', 1)")
  old.close()
  const reopened = openDb(join(dir, 'old.db'))
  assert.deepEqual({ ...reopened.prepare('SELECT text, pinned_at, edited_at FROM messages').get() }, { text: '旧留言', pinned_at: null, edited_at: null })
  assert.deepEqual({ ...reopened.prepare('SELECT text, edited_at FROM comments').get() }, { text: '旧评论', edited_at: null })
  // 再打开一次也没问题
  reopened.close()
  openDb(join(dir, 'old.db')).close()
  rmSync(dir, { recursive: true })
})

async function signInAdmin() {
  const admin = browser()
  assert.equal((await admin.post('/api/login', { name: '站长本人', password: 'secret-123' })).status, 200)
  return admin
}

test('留言的编辑和删除：本人和管理员可以，别人不行', async () => {
  const { client: author } = await signUp('写了又想改的人')
  const { client: other } = await signUp('想动别人留言的人')
  const admin = await signInAdmin()
  const onWall = async (id: string) =>
    ((await other.get('/api/messages?holiday=christmas')).data as { id: string; text: string; edited: boolean }[]).find((m) => m.id === id)

  const posted = (await author.post('/api/messages', { holiday: 'christmas', text: '第一版' })).data
  assert.equal(posted.edited, false)
  assert.equal((await browser().post(`/api/messages/${posted.id}/edit`, { text: '没登录的人改的' })).status, 401)
  assert.equal((await browser().post(`/api/messages/${posted.id}/delete`)).status, 401)
  assert.equal((await other.post(`/api/messages/${posted.id}/edit`, { text: '别人改的' })).status, 403)
  assert.equal((await other.post(`/api/messages/${posted.id}/delete`)).status, 403)
  assert.equal((await author.post(`/api/messages/${posted.id}/edit`, { text: '看这里 https://example.com' })).status, 400)
  assert.equal((await author.post(`/api/messages/${posted.id}/edit`, { text: '   ' })).status, 400)

  const same = await author.post(`/api/messages/${posted.id}/edit`, { text: '  第一版  ' })
  assert.deepEqual([same.status, same.data.edited], [200, false], '内容没变，不算编辑过')
  const edited = await author.post(`/api/messages/${posted.id}/edit`, { text: '第二版' })
  assert.deepEqual([edited.status, edited.data.text, edited.data.edited, edited.data.author], [200, '第二版', true, '写了又想改的人'])
  const byAdmin = await admin.post(`/api/messages/${posted.id}/edit`, { text: '管理员改的第三版' })
  assert.deepEqual([byAdmin.status, byAdmin.data.author], [200, '写了又想改的人'], '管理员改了以后，署名仍然是原作者')
  assert.deepEqual(await onWall(posted.id), { ...(await onWall(posted.id)), text: '管理员改的第三版', edited: true })

  await other.post(`/api/messages/${posted.id}/like`)
  await other.post(`/api/messages/${posted.id}/comments`, { text: '评论一条' })
  await other.post(`/api/messages/${posted.id}/report`)
  const attached = () =>
    ['likes', 'comments', 'reports'].map((table) => (db.prepare(`SELECT count(*) AS n FROM ${table} WHERE message_id = ?`).get(Number(posted.id)) as { n: number }).n)
  assert.deepEqual(attached(), [1, 1, 1])
  assert.equal((await author.post(`/api/messages/${posted.id}/delete`)).status, 200)
  assert.equal(await onWall(posted.id), undefined)
  assert.deepEqual(attached(), [0, 0, 0], '点赞、评论、举报跟着留言一起删掉')
  assert.equal((await author.post(`/api/messages/${posted.id}/delete`)).status, 404)
  assert.equal((await author.post(`/api/messages/${posted.id}/edit`, { text: '已经删掉了' })).status, 404)

  const hidden = (await author.post('/api/messages', { holiday: 'christmas', text: '会被隐藏的一条' })).data
  await admin.post(`/api/admin/messages/${hidden.id}/hide`)
  assert.equal((await author.post(`/api/messages/${hidden.id}/edit`, { text: '隐藏以后想改' })).status, 404)
  assert.equal((await author.post(`/api/messages/${hidden.id}/delete`)).status, 404)
  assert.equal((await admin.post(`/api/messages/${hidden.id}/delete`)).status, 200, '管理员可以删已经隐藏的留言')
  assert.ok(!((await admin.get('/api/admin/hidden?holiday=christmas')).data as { id: string }[]).some((m) => m.id === hidden.id))

  const others = (await author.post('/api/messages', { holiday: 'christmas', text: '管理员要删的一条' })).data
  assert.equal((await admin.post(`/api/messages/${others.id}/delete`)).status, 200)
  assert.equal(await onWall(others.id), undefined)
})

test('评论的编辑和删除：留言墙上本人和管理员可以，胶囊里只有本人可以', async () => {
  const { client: writer } = await signUp('写评论的人')
  const { client: other } = await signUp('看评论的人')
  const admin = await signInAdmin()
  const message = (await writer.post('/api/messages', { holiday: 'spring', text: '下面会有评论' })).data
  const first = (await writer.post(`/api/messages/${message.id}/comments`, { text: '第一版评论' })).data
  const second = (await other.post(`/api/messages/${message.id}/comments`, { text: '别人的评论' })).data
  assert.equal(first.edited, false)
  const thread = async (path: string, client = browser()) =>
    ((await client.get(path)).data as { author: string; text: string; edited: boolean }[]).map((c) => [c.author, c.text, c.edited])
  const counted = async () =>
    ((await browser().get('/api/messages?holiday=spring')).data as { id: string; comments: number }[]).find((m) => m.id === message.id)?.comments

  assert.equal((await browser().post(`/api/comments/${first.id}/edit`, { text: '没登录的人改的' })).status, 401)
  assert.equal((await other.post(`/api/comments/${first.id}/edit`, { text: '别人改的' })).status, 403)
  assert.equal((await other.post(`/api/comments/${first.id}/delete`)).status, 403)
  assert.equal((await writer.post(`/api/comments/${first.id}/edit`, { text: 'http://x.cn' })).status, 400)
  const edited = await writer.post(`/api/comments/${first.id}/edit`, { text: '第二版评论' })
  assert.deepEqual([edited.status, edited.data.text, edited.data.edited], [200, '第二版评论', true])
  const byAdmin = await admin.post(`/api/comments/${second.id}/edit`, { text: '管理员改过的评论' })
  assert.deepEqual([byAdmin.status, byAdmin.data.author], [200, '看评论的人'], '管理员改了以后，署名仍然是原作者')
  assert.deepEqual(await thread(`/api/messages/${message.id}/comments`), [
    ['写评论的人', '第二版评论', true],
    ['看评论的人', '管理员改过的评论', true],
  ])
  assert.equal(await counted(), 2)
  assert.equal((await writer.post(`/api/comments/${first.id}/delete`)).status, 200)
  assert.equal(await counted(), 1, '留言上的评论数跟着减')
  assert.equal((await admin.post(`/api/comments/${second.id}/delete`)).status, 200)
  assert.deepEqual(await thread(`/api/messages/${message.id}/comments`), [])
  assert.equal(await counted(), 0)
  assert.equal((await writer.post(`/api/comments/${first.id}/delete`)).status, 404)

  const gift = (await writer.post('/api/capsules', { holiday: 'spring', text: '拆开以后聊两句', to: '看评论的人' })).data
  const start = clock
  clock = at('2027-02-06T00:00:01+08:00')
  const mine = (await writer.post(`/api/capsules/${gift.id}/comments`, { text: '胶囊里的第一版' })).data
  await other.post(`/api/capsules/${gift.id}/comments`, { text: '收到啦' })
  assert.equal((await other.post(`/api/comments/${mine.id}/edit`, { text: '好友改的' })).status, 404)
  assert.equal((await other.post(`/api/comments/${mine.id}/delete`)).status, 404)
  assert.equal((await admin.post(`/api/comments/${mine.id}/edit`, { text: '管理员改的' })).status, 404, '管理员不碰胶囊里的评论')
  assert.equal((await admin.post(`/api/comments/${mine.id}/delete`)).status, 404)
  assert.equal((await writer.post(`/api/comments/${mine.id}/edit`, { text: '加微信聊' })).status, 400)
  const sealedEdit = await writer.post(`/api/comments/${mine.id}/edit`, { text: '胶囊里的第二版' })
  assert.deepEqual([sealedEdit.status, sealedEdit.data.text, sealedEdit.data.edited], [200, '胶囊里的第二版', true])
  const stored = db.prepare('SELECT text FROM comments WHERE id = ?').get(Number(mine.id)) as { text: string }
  assert.ok(!stored.text.includes('第二版'), '改过以后存的仍然是密文')
  assert.deepEqual(await thread(`/api/capsules/${gift.id}/comments`, other), [
    ['写评论的人', '胶囊里的第二版', true],
    ['看评论的人', '收到啦', false],
  ])
  assert.equal((await writer.post(`/api/comments/${mine.id}/delete`)).status, 200)
  assert.deepEqual(await thread(`/api/capsules/${gift.id}/comments`, other), [['看评论的人', '收到啦', false]])
  clock = start
})

test('胶囊只有封的人能删；送给好友的删掉以后，两边都没有了', async () => {
  const { client: giver } = await signUp('后悔送礼的人')
  const { client: friend } = await signUp('等着收礼的人')
  const { client: stranger } = await signUp('不相干的人')
  const admin = await signInAdmin()
  const listed = async (client: ReturnType<typeof browser>) => ((await client.get('/api/capsules')).data as { id: string }[]).map((c) => c.id)

  const gift = (await giver.post('/api/capsules', { holiday: 'spring', text: '写错了，想撤回', to: '等着收礼的人' })).data
  const own = (await giver.post('/api/capsules', { holiday: 'spring', text: '给春节那天的自己' })).data
  assert.deepEqual(await listed(friend), [gift.id])
  assert.equal((await browser().post(`/api/capsules/${gift.id}/delete`)).status, 401)
  assert.equal((await stranger.post(`/api/capsules/${gift.id}/delete`)).status, 404)
  assert.equal((await admin.post(`/api/capsules/${gift.id}/delete`)).status, 404, '管理员不碰别人的胶囊')
  assert.equal((await friend.post(`/api/capsules/${gift.id}/delete`)).status, 403)
  assert.equal((await giver.post(`/api/capsules/${gift.id}/delete`)).status, 200, '没到开封时间也能删')
  assert.deepEqual(await listed(friend), [])
  assert.deepEqual(await listed(giver), [own.id])
  assert.equal((await giver.post(`/api/capsules/${gift.id}/delete`)).status, 404)

  const start = clock
  clock = at('2027-02-06T00:00:01+08:00')
  assert.equal((await giver.post(`/api/capsules/${own.id}/comments`, { text: '拆开以后写的' })).status, 200)
  const comments = () => (db.prepare('SELECT count(*) AS n FROM comments WHERE capsule_id = ?').get(Number(own.id)) as { n: number }).n
  assert.equal(comments(), 1)
  assert.equal((await giver.post(`/api/capsules/${own.id}/delete`)).status, 200)
  assert.equal(comments(), 0, '胶囊下面的评论跟着一起删掉')
  assert.deepEqual(await listed(giver), [])
  clock = start
})

test('拨时间的接口只在开发时存在', async () => {
  // 这台测试服务器和生产环境一样，没有传 setNow：接口不存在
  const visitor = browser()
  const absent = await visitor.post('/api/dev/clock', { now: at('2026-12-25T00:00:00+08:00') })
  assert.equal(absent.status, 404)

  // 传了 setNow 的服务器（开发模式）才能拨
  let shifted: number | null | undefined
  const dev = createServer(createApp({ db: openDb(':memory:'), secret: randomBytes(32), setNow: (target) => (shifted = target) }))
  await new Promise<void>((resolve) => dev.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(dev.address() as AddressInfo).port}/api/dev/clock`
  const post = (body: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  assert.equal((await post({ now: 1234 })).status, 200)
  assert.equal(shifted, 1234)
  assert.equal((await post({ now: null })).status, 200)
  assert.equal(shifted, null)
  assert.equal((await post({ now: 'tomorrow' })).status, 400)
  dev.close()
})

test('零散的工具函数', () => {
  assert.equal(leadingZeroBits(Uint8Array.from([0, 0, 0b00010000])), 19)
  assert.equal(leadingZeroBits(Uint8Array.from([0xff])), 0)
  const key = randomBytes(32)
  const sealed = seal(key, '悄悄话 🎁')
  assert.notEqual(sealed, seal(key, '悄悄话 🎁'))
  assert.equal(unseal(key, sealed), '悄悄话 🎁')
  assert.throws(() => unseal(randomBytes(32), sealed))
  assert.equal(cleanText('a\u0000b\tc'), 'ab\tc')
  assert.throws(() => cleanText('   \n '))
})

test('常回来的人，登录状态连同浏览器里的 Cookie 一起续期', async () => {
  await signUp('常回来的人')
  const login = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.9.9' },
    body: JSON.stringify({ name: '常回来的人', password: 'secret-123' }),
  })
  const cookie = login.headers.get('set-cookie')!.split(';')[0]
  const me = () => fetch(`${base}/api/me`, { headers: { Cookie: cookie } })
  const day = 86_400_000
  const start = clock
  clock = start + 80 * day
  assert.equal((await me()).headers.get('set-cookie'), null, '有效期还剩一多半，不用续')
  clock = start + 100 * day
  assert.ok((await me()).headers.get('set-cookie')?.startsWith(`${cookie}; Path=/; Max-Age=15552000`), '续期时浏览器里的 Cookie 也要续上')
  clock = start + 250 * day
  assert.equal(((await (await me()).json()) as { user: { name: string } | null }).user?.name, '常回来的人', '续过以后，过了最初的 180 天仍然登录着')
  clock = start
})
