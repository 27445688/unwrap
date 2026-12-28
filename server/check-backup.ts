// 核对一份备份能不能用：DATA_DIR=放着 unwrap.db 和 secret.key 的目录 node server/check-backup.ts
// 只读，不改动备份。
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { capsuleKeyOf, loadSecret, unseal } from './secrets.ts'

const dataDir = resolve(process.env.DATA_DIR ?? 'data')
const keyFile = join(dataDir, 'secret.key')
if (!existsSync(keyFile)) throw new Error(`没有 ${keyFile}。少了它，胶囊一个也打不开`)
const db = new DatabaseSync(join(dataDir, 'unwrap.db'), { readOnly: true })

const { integrity_check: verdict } = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }
if (verdict !== 'ok') throw new Error(`数据库不完整：${verdict}`)

const capsules = db.prepare('SELECT id, text FROM capsules').all() as unknown as { id: number; text: string }[]
const key = capsuleKeyOf(loadSecret(keyFile, capsules[0]?.text))
for (const { id, text } of capsules) {
  try {
    unseal(key, text)
  } catch {
    throw new Error(`密钥打不开第 ${id} 个胶囊`)
  }
}

const count = (table: string) => (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n
console.log(`备份是好的：${count('users')} 个账号，${count('messages')} 条留言，${capsules.length} 个胶囊都打得开`)
