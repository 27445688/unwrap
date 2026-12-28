import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { connect, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createApp } from '../server/app.ts'
import { hashToken, normalizeRecoveryCode, verifyPassword } from '../server/auth.ts'
import { openDb } from '../server/db.ts'
import { capsuleKeyOf, loadSecret, seal } from '../server/secrets.ts'

const dir = mkdtempSync(join(tmpdir(), 'unwrap-'))
after(() => rmSync(dir, { recursive: true }))

test('库里有胶囊，密钥却丢了或者换了：不启动，也不悄悄生成新的', () => {
  const path = join(dir, 'secret.key')
  const secret = loadSecret(path)
  assert.deepEqual(loadSecret(path), secret, '第二次读到的是同一把')
  const sealed = seal(capsuleKeyOf(secret), '元旦见')
  assert.deepEqual(loadSecret(path, sealed), secret)

  const lost = join(dir, 'lost.key')
  assert.throws(() => loadSecret(lost, sealed), /找不到密钥文件/)
  assert.ok(!existsSync(lost))
  const other = join(dir, 'other.key')
  loadSecret(other)
  assert.throws(() => loadSecret(other, sealed), /不是一套/)
})

test('核对拉到本机的备份：密钥丢了、换了都要说出来', () => {
  const data = mkdtempSync(join(dir, 'backup-'))
  const check = () => spawnSync(process.execPath, ['server/check-backup.ts'], { encoding: 'utf8', env: { ...process.env, DATA_DIR: data } })
  const db = openDb(join(data, 'unwrap.db'))
  const secret = loadSecret(join(data, 'secret.key'))
  db.exec("INSERT INTO users (name, name_key, password_hash, recovery_hash, created_at) VALUES ('甲', '甲', '!', '!', 0)")
  const insert = db.prepare("INSERT INTO capsules (holiday, from_id, to_id, text, created_at, unlock_at) VALUES ('newyear', 1, 1, ?, 0, 0)")
  for (const text of ['元旦见', '春节见']) insert.run(seal(capsuleKeyOf(secret), text))
  db.close()
  assert.match(check().stdout, /备份是好的：1 个账号，0 条留言，2 个胶囊都打得开/)

  rmSync(join(data, 'secret.key'))
  assert.match(check().stderr, /没有 .*secret\.key/)
  assert.ok(!existsSync(join(data, 'secret.key')), '只是核对，不能顺手生成一把新的')
  loadSecret(join(data, 'secret.key'))
  assert.match(check().stderr, /不是一套/)
})

test('老账号名里看不见的字符，打开数据库时整理掉；和别人撞名的加上编号', () => {
  const path = join(dir, 'names.db')
  const old = openDb(path)
  const insert = old.prepare("INSERT INTO users (name, name_key, password_hash, recovery_hash, created_at) VALUES (?, ?, '!', '!', 0)")
  // 照以前的规则，这几个都注册得上
  for (const name of ['站长', '站长\u3164', '站长\ufe0f', '❄\ufe0f小雪', '\u2800', '❤\ufe0f小明', '❤小明']) insert.run(name, name)
  old.close()
  const names = () => {
    const db = openDb(path)
    const rows = db.prepare('SELECT name, name_key FROM users ORDER BY id').all() as unknown as { name: string; name_key: string }[]
    db.close()
    return rows.map((row) => [row.name, row.name_key])
  }
  // 名字里的彩色表情原样留着，只是判重的时候不分彩色还是黑白：小雪没有人撞名，不动；两个小明撞了
  const tidy = [['站长', '站长'], ['站长2', '站长2'], ['站长3', '站长3'], ['❄\ufe0f小雪', '❄小雪'], ['用户5', '用户5'], ['❤\ufe0f小明2', '❤小明2'], ['❤小明', '❤小明']]
  assert.deepEqual(names(), tidy)
  assert.deepEqual(names(), tidy, '再打开一次不会再变')
})

test('打开留言墙不用把整面墙过一遍', () => {
  const db = openDb(':memory:')
  const plan = (sql: string) => (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all('newyear') as unknown as { detail: string }[]).map((row) => row.detail).join('\n')
  const newest = plan('SELECT text FROM messages WHERE holiday = ? AND pinned_at IS NULL AND id < 9000 ORDER BY id DESC LIMIT 60')
  assert.match(newest, /messages_wall \(holiday=\? AND id<\?\)/)
  assert.doesNotMatch(newest, /TEMP B-TREE/)
  assert.match(plan('SELECT text FROM messages WHERE holiday = ? AND pinned_at IS NOT NULL ORDER BY pinned_at DESC'), /messages_pinned/)
})

test('页面文件下载到一半断开，不会漏掉文件句柄', async () => {
  const site = join(dir, 'site')
  mkdirSync(site)
  writeFileSync(join(site, 'index.html'), 'home')
  // 要大到系统的缓冲装不下，断开时才确实还没发完
  writeFileSync(join(site, 'big.js'), randomBytes(12 << 20))
  const server = createServer(createApp({ db: openDb(':memory:'), secret: randomBytes(32), staticDir: site }))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const openFiles = () => readdirSync('/dev/fd').length
  const before = openFiles()
  const abort = () =>
    new Promise<void>((resolve) => {
      const socket = connect(port, '127.0.0.1', () => socket.write('GET /big.js HTTP/1.1\r\nHost: x\r\n\r\n'))
      socket.once('data', () => socket.destroy())
      socket.on('error', () => {}).on('close', () => resolve())
    })
  await Promise.all(Array.from({ length: 20 }, abort))
  for (let tries = 0; openFiles() > before + 2 && tries < 50; tries++) await sleep(20)
  assert.ok(openFiles() <= before + 2, `断开之前 ${before} 个，之后 ${openFiles()} 个`)
  assert.equal(await (await fetch(`http://127.0.0.1:${port}/`)).text(), 'home')
  server.close()
  server.closeAllConnections()
})

test('在服务器上建管理员账号；已经有这个账号就收回来', async () => {
  const data = mkdtempSync(join(dir, 'data-'))
  const run = (password: string, name = '站长本人') =>
    spawnSync(process.execPath, ['server/admin-account.ts', name], { input: `${password}\n`, encoding: 'utf8', env: { ...process.env, DATA_DIR: data } })
  assert.match(run('secret-123').stderr, /没有找到数据库/, '数据目录不对的时候不能凭空建一个')

  const db = openDb(join(data, 'unwrap.db'))
  const stored = () => db.prepare('SELECT id, password_hash, recovery_hash FROM users WHERE name_key = ?').get('站长本人') as { id: number; password_hash: string; recovery_hash: string }
  assert.equal(run('12345').status, 1, '密码太短')
  assert.equal(stored(), undefined)

  const created = run('secret-123')
  assert.equal(created.status, 0, created.stderr)
  assert.ok(await verifyPassword('secret-123', stored().password_hash))
  assert.equal(stored().recovery_hash, hashToken(normalizeRecoveryCode(created.stdout.match(/([A-Z2-9]{4}-){3}[A-Z2-9]{4}/)![0])))

  // 当作已经被别人抢注、还登录着
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run('stolen', stored().id, 9e15)
  assert.match(run('my-own-pass').stdout, /已经换成刚才设的密码/)
  assert.ok(await verifyPassword('my-own-pass', stored().password_hash))
  assert.equal((db.prepare('SELECT count(*) AS n FROM sessions').get() as { n: number }).n, 0)
  db.close()
})
