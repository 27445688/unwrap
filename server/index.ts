import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { createApp } from './app.ts'
import { DEFAULT_BLOCKLIST } from './content.ts'
import { openDb } from './db.ts'
import { loadSecret } from './secrets.ts'

// 配置全部来自环境变量：
//   PORT          监听端口，默认 8787
//   HOST          监听地址，默认 127.0.0.1（前面由 Cloudflare 或反向代理接入）
//   DATA_DIR      数据库和密钥放在哪里，默认 ./data
//   ADMIN_NAMES   有管理权限的账号名，逗号分隔。production 时这些账号不能从网页注册，要用 server/admin-account.ts 来建
//   TRUST_PROXY   设为 1：从 CF-Connecting-IP / X-Forwarded-For 取访客 IP
//   NODE_ENV      production 时 Cookie 只走 HTTPS
//   FAKE_NOW      仅开发用：把服务器的“现在”定在某个时刻，如 2026-12-24T23:59:40+08:00

const production = process.env.NODE_ENV === 'production'
const dataDir = resolve(process.env.DATA_DIR ?? 'data')
mkdirSync(dataDir, { recursive: true })

// 服务器的“现在”比真实时间快多少毫秒。生产环境永远是 0；开发时可以用 FAKE_NOW 或页面上的“拨时间”面板改
let shift = 0
if (!production && process.env.FAKE_NOW) {
  shift = Date.parse(process.env.FAKE_NOW) - Date.now()
  if (Number.isNaN(shift)) throw new Error('FAKE_NOW 不是合法的时间')
  console.log(`[开发] 服务器时间定在 ${process.env.FAKE_NOW}`)
}
const now = () => Date.now() + shift

// 站长自己追加的屏蔽词：数据目录下的 blocklist.txt，一行一个
const extraWords = join(dataDir, 'blocklist.txt')
const blocklist = existsSync(extraWords)
  ? [...DEFAULT_BLOCKLIST, ...readFileSync(extraWords, 'utf8').split('\n').map((line) => line.trim())]
  : DEFAULT_BLOCKLIST

const db = openDb(join(dataDir, 'unwrap.db'))
const sealed = db.prepare('SELECT text FROM capsules ORDER BY id DESC LIMIT 1').get() as { text: string } | undefined

const staticDir = resolve('dist')
const app = createApp({
  db,
  secret: loadSecret(join(dataDir, 'secret.key'), sealed?.text),
  now,
  admins: (process.env.ADMIN_NAMES ?? '').split(',').filter(Boolean),
  adminSignup: !production,
  trustProxy: process.env.TRUST_PROXY === '1',
  staticDir: existsSync(staticDir) ? staticDir : undefined,
  secureCookies: production,
  blocklist,
  setNow: production
    ? undefined
    : (target) => {
        shift = target === null ? 0 : target - Date.now()
        console.log(`[开发] 服务器时间拨到 ${new Date(now()).toISOString()}`)
      },
})

const port = Number(process.env.PORT ?? 8787)
const host = process.env.HOST ?? '127.0.0.1'
createServer(app).listen(port, host, () => {
  console.log(`Unwrap 已启动：http://${host}:${port}（数据目录 ${dataDir}）`)
})
