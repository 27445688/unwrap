// 在服务器上建管理员账号，或者把它收回来：DATA_DIR=数据目录 node server/admin-account.ts 账号名
//
// ADMIN_NAMES 里的名字在线上不能从网页注册，不然谁先注册谁就成了管理员。要由能登录服务器的人在这里建。
// 已经有这个账号的话，换掉它的密码和恢复码，在别处的登录全部作废：忘了密码、或者早先被别人抢注了，都这样收回来。
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { cleanName, formatRecoveryCode, hashPassword, hashToken, nameKey, newRecoveryCode } from './auth.ts'
import { openDb } from './db.ts'

function stop(message: string): never {
  console.error(message)
  process.exit(1)
}

const name = cleanName(process.argv[2]) ?? stop('用法：DATA_DIR=数据目录 node server/admin-account.ts 账号名')
const file = join(resolve(process.env.DATA_DIR ?? 'data'), 'unwrap.db')
if (!existsSync(file)) stop(`没有找到数据库 ${file}，看看 DATA_DIR 对不对`)

// 先接管终端的输入、关掉回显，再提示输密码
const silent = new Writable({ write: (_chunk, _encoding, done) => done() })
const prompt = createInterface({ input: process.stdin, output: silent, terminal: process.stdin.isTTY })
process.stdout.write(`给“${name}”设一个密码（至少 6 位，输入时不显示）：`)
const password = await prompt.question('')
prompt.close()
console.log()
if (password.length < 6) stop('密码至少 6 位。什么都没有改动')

const db = openDb(file)
const recovery = newRecoveryCode()
const passwordHash = await hashPassword(password)
const existing = db.prepare('SELECT id FROM users WHERE name_key = ?').get(nameKey(name)) as { id: number } | undefined
if (existing) {
  db.prepare('UPDATE users SET password_hash = ?, recovery_hash = ?, banned = 0 WHERE id = ?').run(passwordHash, hashToken(recovery), existing.id)
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(existing.id)
  console.log('这个账号本来就有，已经换成刚才设的密码，在别处的登录都作废了。')
} else {
  db.prepare('INSERT INTO users (name, name_key, password_hash, recovery_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(
    name,
    nameKey(name),
    passwordHash,
    hashToken(recovery),
    Date.now(),
  )
  console.log('账号建好了。')
}
console.log(`恢复码（忘记密码时用，只显示这一次）：${formatRecoveryCode(recovery)}`)
console.log('它要有管理权限，ADMIN_NAMES 里还得写着这个名字。')
