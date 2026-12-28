// 用真浏览器走一遍容易出错的交互：npm run test:ui（会先构建一遍前端）
// 需要 Playwright。它体积大，没有写进依赖；本机没装就整个跳过。
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { createApp } from '../../server/app.ts'
import { openDb } from '../../server/db.ts'

// 没有类型声明，下面的 page、locator 都是 any
const { chromium } = (() => {
  try {
    return createRequire(import.meta.url)('playwright')
  } catch {
    return {}
  }
})()
const skip = chromium ? false : '没有装 Playwright'

const at = (iso: string) => Date.parse(iso)
const PASSWORD = 'secret-123'

const servers: Server[] = []

/** 开一个网站，它的“现在”停在 iso 那一刻，之后可以改 now 拨动 */
async function openSite(iso: string) {
  const site = { now: at(iso), url: '' }
  const app = createApp({
    db: openDb(':memory:'),
    secret: randomBytes(32),
    now: () => site.now,
    admins: ['站长本人'],
    adminSignup: true,
    powBits: 8,
    staticDir: resolve('dist'),
  })
  const server = createServer(app)
  servers.push(server)
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  site.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return site
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let browser: any
/** 跟时间无关的测试都用这一个 */
let ordinary: Awaited<ReturnType<typeof openSite>>

before(async () => {
  if (skip) return
  browser = await chromium.launch()
  ordinary = await openSite('2026-12-28T12:00:00+08:00')
})

after(async () => {
  await browser?.close()
  for (const server of servers) {
    server.close()
    server.closeAllConnections()
  }
})

/** 一个访客的手机。用平面场景、不放动画，跑得快；弹出来的确认框一律点确定，问了什么记在 asked 里 */
async function visitor(site = ordinary) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', locale: 'zh-CN' })
  context.setDefaultTimeout(8000)
  const page = await context.newPage()
  const asked: string[] = []
  const problems: string[] = []
  page.on('dialog', (dialog: { message(): string; accept(): Promise<void> }) => {
    asked.push(dialog.message())
    void dialog.accept()
  })
  page.on('pageerror', (error: Error) => problems.push(error.message))
  const open = async () => {
    await page.goto(`${site.url}/?scene=2d`)
    await page.locator('.msg-card, #wall p.card').first().waitFor()
  }
  await open()
  const top = () => page.locator('[role=dialog]').last()
  const post = async (path: string, data: object = {}) => (await page.request.post(`${site.url}/api${path}`, { data })).json()
  const button = (scope: { getByRole: (role: string, options: object) => unknown }, name: string) => scope.getByRole('button', { name, exact: true }) as { click(): Promise<void> }
  return {
    page,
    asked,
    open,
    top,
    button,
    /** 以这个访客的身份直接调接口，用来准备数据 */
    post,
    capsules: page.locator('#capsules li'),
    /** 在已经打开的登录框里登录或注册，不等结果 */
    async fill(tab: '登录' | '注册', name: string) {
      if (tab === '注册') await button(top(), '注册').click()
      await top().getByLabel('账号名').fill(name)
      await top().getByLabel('密码', { exact: true }).fill(PASSWORD)
      await top().locator('button[type=submit]').click()
    },
    async signUp(name: string) {
      await button(page.locator('header'), '登录').click()
      await this.fill('注册', name)
      await button(top(), '我保存好了').click()
      await page.locator('header').getByText(name).waitFor()
    },
    async signOut() {
      await post('/logout')
      await open()
    },
    async close() {
      assert.deepEqual(problems, [], '页面上不能有没接住的错误')
      await context.close()
    },
  }
}

describe('容易出错的交互', { skip, concurrency: true }, () => {
  test('注册的请求发出去以后关掉登录框，钥匙卡照样亮出来', async () => {
    const me = await visitor()
    await me.page.route('**/api/register', async (route: { continue(): Promise<void> }) => {
      await new Promise((done) => setTimeout(done, 600))
      await route.continue()
    })
    await me.button(me.page.locator('header'), '登录').click()
    const sent = me.page.waitForRequest('**/api/register')
    await me.fill('注册', '手快的人')
    await sent
    await me.page.keyboard.press('Escape')
    await me.page.locator('[role=dialog]').waitFor({ state: 'detached' })
    await me.page.getByText('注册好了，请保存钥匙卡').waitFor()
    await me.page.keyboard.press('Escape')
    await me.page.locator('[role=dialog]').waitFor({ state: 'detached' })
    assert.equal(me.asked.length, 1, '没说存好了就关，要问一句')
    await me.page.locator('header').getByText('手快的人').waitFor()
    await me.close()
  })

  test('还在算题的时候关掉登录框，就是不注册了', async () => {
    const me = await visitor()
    // 一道永远算不完的题
    await me.page.route('**/api/challenge', (route: { fulfill(options: object): Promise<void> }) => route.fulfill({ json: { salt: 'x', bits: 200, expires: 0, sig: '' } }))
    const requests: string[] = []
    me.page.on('request', (request: { url(): string }) => requests.push(request.url()))
    await me.button(me.page.locator('header'), '登录').click()
    await me.fill('注册', '改主意的人')
    await me.page.waitForTimeout(300)
    await me.page.keyboard.press('Escape')
    await me.page.waitForTimeout(300)
    assert.ok(!requests.some((url) => url.endsWith('/api/register')))
    assert.equal(await me.page.locator('[role=dialog]').count(), 0)
    await me.close()
  })

  test('钥匙卡可以在账号菜单里重新生成', async () => {
    const me = await visitor()
    await me.signUp('丢了卡的人')
    await me.page.locator('header').getByText('丢了卡的人').click()
    await me.page.getByRole('menuitem', { name: '钥匙卡' }).click()
    await me.top().getByLabel('再输一次密码').fill('不对的密码啊')
    await me.button(me.top(), '生成新的钥匙卡').click()
    await me.top().getByText('密码不对').waitFor()
    await me.top().getByLabel('再输一次密码').fill(PASSWORD)
    await me.button(me.top(), '生成新的钥匙卡').click()
    await me.top().getByText('新的钥匙卡，请保存').waitFor()
    assert.equal(await me.page.locator('[role=dialog]').count(), 1, '输密码的那一层要让开')
    await me.button(me.top(), '我保存好了').click()
    assert.equal(await me.page.locator('[role=dialog]').count(), 0)
    await me.close()
  })

  test('没登录时写好胶囊、登录后马上封存：列表里一定有它', async () => {
    const me = await visitor()
    await me.signUp('先写后登录的人')
    await me.signOut()
    // 登录后会去取一次列表。让这一份（里面还没有新胶囊）最后才到
    let first = true
    await me.page.route('**/api/capsules', async (route: { request(): { method(): string }; fetch(): Promise<unknown>; fulfill(options: object): Promise<void>; continue(): Promise<void> }) => {
      if (route.request().method() !== 'GET' || !first) return route.continue()
      first = false
      const response = await route.fetch()
      await new Promise((done) => setTimeout(done, 700))
      await route.fulfill({ response }).catch(() => {})
    })
    await me.button(me.page.locator('#capsules'), '封给自己').click()
    await me.top().getByLabel('留言内容').fill('给元旦那天的我')
    await me.top().locator('button[type=submit]').click()
    await me.fill('登录', '先写后登录的人')
    await me.button(me.top(), '好的，过节见').click()
    await me.page.waitForTimeout(1000)
    assert.equal(await me.capsules.count(), 1)
    await me.close()
  })

  test('以前赞过的人退出后再点赞，登录进来仍然是赞', async () => {
    const me = await visitor()
    await me.signUp('点过赞的人')
    await me.post('/messages', { holiday: 'newyear', text: '新年快乐' })
    await me.open()
    const heart = me.page.locator('.msg-card button[aria-pressed]').first()
    await heart.click()
    await me.page.locator('.msg-card button[aria-label=取消点赞]').first().waitFor()
    await me.signOut()
    await me.page.locator('.msg-card button[aria-label=点赞]').first().click()
    const answered = me.page.waitForResponse('**/like')
    await me.fill('登录', '点过赞的人')
    await answered
    await me.page.waitForTimeout(300)
    assert.equal(await heart.getAttribute('aria-pressed'), 'true')
    assert.equal((await heart.innerText()).trim(), '1')
    await me.close()
  })

  test('收到的胶囊可以移除、拒收，也能从名单里取消', async () => {
    const pest = await visitor()
    const me = await visitor()
    await pest.signUp('总来打扰的人')
    await me.signUp('不想收的人')
    for (const text of ['第一个', '第二个']) await pest.post('/capsules', { holiday: 'spring', text, to: '不想收的人' })
    await me.open()
    await me.capsules.nth(1).waitFor()

    await me.capsules.first().getByLabel('更多操作').click()
    await me.page.getByRole('menuitem', { name: '移除' }).click()
    await me.capsules.nth(1).waitFor({ state: 'detached' })
    await me.capsules.first().getByLabel('更多操作').click()
    await me.page.getByRole('menuitem', { name: '拒收此人' }).click()
    await me.capsules.first().waitFor({ state: 'detached' })
    assert.equal(me.asked.length, 2)

    // 对方再送，会被告知送不过去
    await pest.button(pest.page.locator('#capsules'), '送给好友').click()
    await pest.top().getByLabel('好友的账号名').fill('不想收的人')
    await pest.top().getByLabel('留言内容').fill('还来')
    await pest.top().locator('button[type=submit]').click()
    await pest.top().getByText('对方不接收你送的胶囊').waitFor()

    await me.page.locator('header').getByText('不想收的人').click()
    await me.page.getByRole('menuitem', { name: '拒收名单' }).click()
    await me.button(me.top(), '取消拒收').click()
    await me.top().getByText('名单是空的').waitFor()
    await me.page.keyboard.press('Escape')
    await me.capsules.first().waitFor()
    assert.equal(await me.capsules.count(), 1, '移除过的不会回来')
    await pest.close()
    await me.close()
  })

  test('举报评论，管理员在面板里隐藏，墙上跟着没有了', async () => {
    const author = await visitor()
    await author.signUp('写评论的人')
    const message = await author.post('/messages', { holiday: 'newyear', text: '一条有评论的留言' })
    await author.post(`/messages/${message.id}/comments`, { text: '难听的话' })

    const reader = await visitor()
    await reader.signUp('路过的人')
    const card = (page: typeof reader.page) => page.locator('.msg-card', { hasText: '一条有评论的留言' })
    await card(reader.page).getByLabel('评论', { exact: true }).click()
    await card(reader.page).getByLabel('举报这条评论').click()
    await reader.page.getByText('已举报，谢谢').waitFor()

    const admin = await visitor()
    await admin.signUp('站长本人')
    await card(admin.page).getByLabel('评论', { exact: true }).click()
    await card(admin.page).getByText('难听的话').waitFor()
    await admin.page.getByText('写评论的人 的评论，在“一条有评论的留言”下面').waitFor()
    await admin.button(admin.page, '隐藏评论').click()
    await card(admin.page).getByText('还没有评论').waitFor()
    await admin.page.getByText('没有待处理的举报').waitFor()
    for (const each of [author, reader, admin]) await each.close()
  })

  test('元旦零点前封好，零点后拆得开', async () => {
    const site = await openSite('2026-12-28T12:00:00+08:00')
    const me = await visitor(site)
    await me.signUp('等元旦的人')
    await me.post('/capsules', { holiday: 'newyear', text: '元旦那天的我：新年快乐' })
    site.now = at('2027-01-01T09:00:00+08:00')
    await me.open()
    await me.page.locator('h1', { hasText: '新年快乐' }).waitFor()
    await me.page.locator('.zero-layer').waitFor({ state: 'detached', timeout: 12_000 })
    await me.capsules.first().locator('button').first().click()
    await me.top().locator('.btn-primary').click()
    await me.top().getByText('元旦那天的我：新年快乐').waitFor()
    await me.button(me.top(), '收好了').click()
    await me.close()
  })

  test('春节过后自动换成下一季，往年的墙翻得回去，也回得来', async () => {
    const me = await visitor(await openSite('2027-03-01T12:00:00+08:00'))
    await me.page.getByText('2027 年 12 月 25 日 零点').waitFor()
    await me.signUp('明年的人')
    await me.post('/messages', { holiday: 'christmas-2027', text: '写给明年的圣诞' })

    // 封胶囊只能选新的一季
    await me.button(me.page.locator('#capsules'), '封给自己').click()
    await me.top().getByLabel('留言内容').fill('封到明年')
    await me.top().locator('button[type=submit]').click()
    await me.top().getByText('2027 年 12 月 25 日 零点（北京时间）自动解锁').waitFor()
    await me.button(me.top(), '好的，过节见').click()

    await me.button(me.page, '看 2026 年的圣诞留言墙').click()
    await me.page.getByRole('heading', { name: '2026 圣诞留言墙' }).waitFor()
    await me.page.getByRole('heading', { name: '圣诞节已经过去' }).waitFor()
    await me.button(me.page, '回到现在').click()
    await me.page.locator('.msg-card', { hasText: '写给明年的圣诞' }).waitFor()
    await me.close()
  })
})

const CANVAS = "document.querySelector('.scene-canvas:not(.scene-layer)')"
/** 在页面里跑：趁舞台刚画完一帧，把画布缩小抄一份，返回每个点有多亮。这里没有浏览器的类型，所以写成字符串 */
const THUMBNAIL = `new Promise((resolve) => requestAnimationFrame(() => {
  const small = document.createElement('canvas')
  small.width = 64
  small.height = 44
  const g = small.getContext('2d')
  g.drawImage(${CANVAS}, 0, 0, 64, 44)
  const { data } = g.getImageData(0, 0, 64, 44)
  resolve(Array.from({ length: 64 * 44 }, (_, i) => (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3))
}))`

/**
 * 上面的测试都走平面场景，三维的着色器写坏了不会有人知道：three.js 只在控制台里报错，页面照常打开，只是画面是黑的。
 * 这里把三幕都真的画出来看一眼。没有显卡的机器上用软件渲染，所以窗口开得小
 */
describe('三维场景', { skip, concurrency: true }, () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let studio: any
  before(async () => {
    studio = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  })
  after(() => studio?.close())

  for (const name of ['圣诞', '元旦', '春节']) {
    test(`${name}画得出来，着色器没有报错`, async () => {
      const page = await studio.newPage({ viewport: { width: 520, height: 360 } })
      const problems: string[] = []
      page.on('console', (message: { type(): string; text(): string }) => {
        if (message.type() === 'error') problems.push(message.text())
      })
      page.on('pageerror', (error: Error) => problems.push(error.message))
      await page.goto(ordinary.url)
      await page.locator('.seg-item', { hasText: name }).click()
      // 换世界时画布先淡出：等选中的那个节日的世界建好、淡入完
      const theme = { 圣诞: 'christmas', 元旦: 'newyear', 春节: 'spring' }[name]
      // 不用 waitForFunction：它在页面里反复 eval 一段字符串，会被本站的 CSP 拦下，时灵时不灵
      const ready = `document.documentElement.dataset.holiday === '${theme}' && ${CANVAS}?.style.opacity === '1'`
      const deadline = Date.now() + 40_000
      while (!(await page.evaluate(ready))) {
        assert.ok(Date.now() < deadline, '等了 40 秒，场景还没画出来')
        await page.waitForTimeout(100)
      }
      await page.waitForTimeout(900)
      const light: number[] = await page.evaluate(THUMBNAIL)
      const mean = light.reduce((a, b) => a + b, 0) / light.length
      const spread = Math.sqrt(light.reduce((sum, value) => sum + (value - mean) ** 2, 0) / light.length)
      assert.deepEqual(problems, [])
      assert.ok(mean > 6 && mean < 150, `画面的平均亮度是 ${mean.toFixed(1)}`)
      assert.ok(spread > 10, `画面几乎是一片平的：明暗的起伏只有 ${spread.toFixed(1)}`)
      await page.close()
    })
  }
})
