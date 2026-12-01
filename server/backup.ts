// 备份数据库：npm run backup
// 在数据目录的 backups/ 下生成一份当天的完整副本，只保留最近 14 份。
// 网站运行着也可以备份。密钥文件 secret.key 不在备份里，要另外保存一份，丢了胶囊就再也打不开。
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const KEEP = 14
const dataDir = resolve(process.env.DATA_DIR ?? 'data')
const target = join(dataDir, 'backups')
mkdirSync(target, { recursive: true })

const file = join(target, `unwrap-${new Date().toISOString().slice(0, 10)}.db`)
rmSync(file, { force: true })
const db = new DatabaseSync(join(dataDir, 'unwrap.db'), { readOnly: true })
db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`)
db.close()

const old = readdirSync(target)
  .filter((name) => /^unwrap-\d{4}-\d{2}-\d{2}\.db$/.test(name))
  .sort()
  .slice(0, -KEEP)
for (const name of old) rmSync(join(target, name))
console.log(`已备份到 ${file}${old.length ? `，清理了 ${old.length} 份旧备份` : ''}`)
