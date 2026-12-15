import { DatabaseSync } from 'node:sqlite'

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
CREATE INDEX IF NOT EXISTS messages_new ON messages (holiday, created_at DESC);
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
  unlock_at INTEGER NOT NULL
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

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY,
  message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE,
  comment_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0
);
`

export function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;')
  db.exec(SCHEMA)
  // 老的数据库是在加“置顶”和“编辑时间”之前建的，表里没有这几列：补上
  for (const [table, column] of [['messages', 'pinned_at'], ['messages', 'edited_at'], ['comments', 'edited_at']]) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[]
    if (!columns.some((existing) => existing.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} INTEGER`)
  }
  return db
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
