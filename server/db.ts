import { DatabaseSync } from 'node:sqlite'
import { cleanName, nameKey } from './auth.ts'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  -- 归一化后的账号名：判重和查找都用它，大小写、全半角不同的算同一个
  name_key TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  recovery_hash TEXT NOT NULL,
  banned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  created_ip TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  holiday TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  -- 管理员置顶的时间；没置顶是 NULL
  pinned_at INTEGER,
  edited_at INTEGER,
  -- 点赞数存一份在这里，排榜单时不用每次去数。comments 这一列不再使用：评论数现用现数，停用账号的评论不算在内
  likes INTEGER NOT NULL DEFAULT 0,
  comments INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS messages_top ON messages (holiday, likes DESC);

CREATE TABLE IF NOT EXISTS likes (
  message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS capsules (
  id INTEGER PRIMARY KEY,
  holiday TEXT NOT NULL,
  -- 给自己的胶囊，两个都是自己
  from_id INTEGER NOT NULL REFERENCES users(id),
  to_id INTEGER NOT NULL REFERENCES users(id),
  -- 密文
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  unlock_at INTEGER NOT NULL,
  -- 收件人把它从自己这边移除的时间；封的人那边不受影响
  removed_at INTEGER
);
CREATE INDEX IF NOT EXISTS capsules_from ON capsules (from_id);
CREATE INDEX IF NOT EXISTS capsules_to ON capsules (to_id);

-- 留言墙上的评论挂在 message_id 下（明文），胶囊里的评论挂在 capsule_id 下（密文）
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY,
  message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE,
  capsule_id INTEGER REFERENCES capsules(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  edited_at INTEGER
);
CREATE INDEX IF NOT EXISTS comments_message ON comments (message_id);
CREATE INDEX IF NOT EXISTS comments_capsule ON comments (capsule_id);

-- user_id 不再接收 blocked_id 送的胶囊
CREATE TABLE IF NOT EXISTS blocks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, blocked_id)
) WITHOUT ROWID;

-- 被举报的是留言（message_id）或者留言下面的评论（comment_id），两个里只有一个有值
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY,
  message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE,
  comment_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0
);
`

// 后来才加的列。老的数据库里没有，打开时补上
const ADDED_COLUMNS = [
  ['messages', 'pinned_at'],
  ['messages', 'edited_at'],
  ['comments', 'edited_at'],
  ['capsules', 'removed_at'],
]

// 用到了上面那些列的索引要等列补齐了再建。
// 留言墙按 id 从新到旧翻页，置顶的单独取：没有这两个索引，每打开一次都要把整面墙过一遍
const LATE_INDEXES = `
DROP INDEX IF EXISTS messages_new;
CREATE INDEX IF NOT EXISTS messages_wall ON messages (holiday, id);
CREATE INDEX IF NOT EXISTS messages_pinned ON messages (holiday, pinned_at) WHERE pinned_at IS NOT NULL;
`

export function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;')
  db.exec(SCHEMA)
  for (const [table, column] of ADDED_COLUMNS) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[]
    if (!columns.some((existing) => existing.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} INTEGER`)
  }
  db.exec(LATE_INDEXES)
  tidyNames(db)
  return db
}

/**
 * 2026-12-28 起账号名里看不见的字符一个不留。在那之前注册的名字照新规则整理一遍，不然本人照着名字登录会对不上。
 * 整理后和别人撞了名的（多半就是拿来冒充的），后面加上编号
 */
function tidyNames(db: DatabaseSync) {
  const rows = db.prepare('SELECT id, name, name_key FROM users ORDER BY id').all() as unknown as { id: number; name: string; name_key: string }[]
  const messy = rows.filter(({ name, name_key }) => cleanName(name) !== name || nameKey(name) !== name_key)
  if (!messy.length) return
  const taken = db.prepare('SELECT 1 FROM users WHERE name_key = ? AND id <> ?')
  transaction(db, () => {
    for (const { id, name } of messy) {
      const clean = cleanName(name) ?? `用户${id}`
      let next = clean
      for (let n = 2; taken.get(nameKey(next), id); n++) next = `${clean}${n}`
      db.prepare('UPDATE users SET name = ?, name_key = ? WHERE id = ?').run(next, nameKey(next), id)
      if (next !== name) console.log(`账号 ${id} 的名字按新规则整理过，现在是“${next}”`)
    }
  })
}

/** 在一个事务里执行；中途抛错就整体回滚 */
export function transaction<T>(db: DatabaseSync, run: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = run()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export const isUniqueViolation = (error: unknown) => {
  const code = (error as { errcode?: number }).errcode
  // SQLITE_CONSTRAINT_UNIQUE / SQLITE_CONSTRAINT_PRIMARYKEY
  return code === 2067 || code === 1555
}
