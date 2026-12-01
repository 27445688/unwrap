// 往空的开发数据库里放一些演示留言：npm run seed
// 只用于本地开发，不要在线上运行。
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { HOLIDAYS, type HolidayId } from '../src/lib/holidays.ts'
import { nameKey } from './auth.ts'
import { openDb, transaction } from './db.ts'

type Row = [author: string, text: string, likes: number, minutesAgo: number, comments?: [string, string][]]

const SEED: Record<HolidayId, Row[]> = {
  christmas: [
    ['阿树', '希望平安夜那天下雪，哪怕只下五分钟。', 16, 14, [['晚风', '南方人表示同款愿望'], ['Momo', '会下的']]],
    ['橘子汽水', '今年第一次一个人过圣诞，给自己买了一棵小树，挺好的。', 12, 52, [['山野来信', '一个人也要好好过节']]],
    ['不加糖', '圣诞老人如果真的存在，请帮我把 offer 塞进袜子里。', 26, 95, [['七月', '同求，袜子已经挂好了'], ['老陈', '会有的']]],
    ['南风', '和她约好了 12 月 25 号一起去看灯。先写在这里，到时候回来还愿。', 22, 180],
    ['鲸落', '妈妈说圣诞节不是我们的节日，但她每年都会给我留一个苹果。', 38, 260, [['阿树', '看哭了'], ['小鹿不迷路', '妈妈都是这样的']]],
    ['小鹿不迷路', '想对三个月前的自己说：别怕，你后来过得还不错。', 11, 340],
    ['Kiki', 'Merry Christmas，给屏幕前刚好刷到的你。', 6, 420],
    ['七月', '今年的愿望很小：按时下班，好好吃饭。', 8, 600],
    ['上岸', '考研还剩最后几天，上岸了回来拆胶囊。', 19, 800, [['不加糖', '一定上岸']]],
    ['老陈', '给家里的猫也挂了一只袜子，它很不满意。', 7, 1100],
    ['晚风', '愿所有在外地的人，今晚都有热汤喝。', 15, 1500],
    ['Momo', '悄悄许愿：明年圣诞不再是一个人。', 9, 2100],
  ],
  newyear: [
    ['山野来信', '2027，请对我好一点。', 30, 20, [['晚风', '也请对我好一点']]],
    ['老陈', '新的一年不立目标了，立了也是倒。只求身体健康。', 24, 75],
    ['晚风', '跨年那晚想站在江边看烟花，身边有没有人都行。', 10, 160],
    ['七月', '去年写的计划完成了三分之一，已经比前年强了。', 17, 300, [['Kiki', '三分之一已经很厉害了']]],
    ['Kiki', '今年最重要的一件事：把驾照考下来。', 5, 500],
    ['阿树', '给 2027 年 1 月 1 日的自己：起床第一件事，给爸妈打个电话。', 7, 720],
    ['不加糖', '希望新的一年，存款和头发都能留住。', 33, 1000, [['老陈', '真实'], ['Momo', '头发比较难']]],
    ['Momo', '零点的时候，想听见你说新年快乐。', 12, 1600],
  ],
  spring: [
    ['归途', '今年终于抢到回家的票了，除夕见。', 35, 30, [['鲸落', '一路平安']]],
    ['鲸落', '奶奶包的饺子里总有一个硬币，今年我想吃到它。', 25, 110, [['阿树', '小心牙'], ['归途', '我家也是']]],
    ['老陈', '羊年大吉，愿家人平安，万事顺遂。', 19, 240],
    ['不加糖', '压岁钱从收变成发的第三年，痛并快乐着。', 28, 380, [['七月', '发红包的快乐你不懂']]],
    ['南风', '今年不回家过年，在这里给爸妈拜个早年。', 18, 560],
    ['小鹿不迷路', '想念小时候守岁放鞭炮的晚上。', 11, 900],
    ['晚风', '愿新的一年风调雨顺，家人常在身边。', 8, 1300],
    ['Kiki', '初一早上第一句话要说吉利的，先在这里练习：新年好！', 5, 1900],
  ],
}

const dataDir = resolve(process.env.DATA_DIR ?? 'data')
mkdirSync(dataDir, { recursive: true })
const db = openDb(join(dataDir, 'unwrap.db'))
if ((db.prepare('SELECT count(*) AS n FROM messages').get() as { n: number }).n > 0) {
  console.log('数据库里已经有留言了，没有改动。')
  process.exit(0)
}

const now = Date.now()
const users = new Map<string, number>()
// 演示账号的密码栏填的不是合法的哈希，所以谁也登录不上
const userId = (name: string) => {
  if (!users.has(name)) {
    const result = db
      .prepare('INSERT INTO users (name, name_key, password_hash, recovery_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(name, nameKey(name), '!', '!', now)
    users.set(name, Number(result.lastInsertRowid))
  }
  return users.get(name)!
}

transaction(db, () => {
  // 点赞得有人来点：再造一批只负责点赞的演示账号
  const fans = Array.from({ length: 40 }, (_, i) => userId(`演示用户${i + 1}`))
  for (const holiday of HOLIDAYS) {
    // 时间早的先插入，id 的先后和时间先后才一致
    for (const [author, text, likes, minutesAgo, comments = []] of [...SEED[holiday.id]].reverse()) {
      const createdAt = now - minutesAgo * 60_000
      const id = Number(
        db
          .prepare('INSERT INTO messages (holiday, user_id, text, created_at, likes, comments) VALUES (?, ?, ?, ?, ?, ?)')
          .run(holiday.id, userId(author), text, createdAt, likes, comments.length).lastInsertRowid,
      )
      for (const fan of fans.slice(0, likes)) {
        db.prepare('INSERT INTO likes (message_id, user_id, created_at) VALUES (?, ?, ?)').run(id, fan, createdAt)
      }
      comments.forEach(([who, reply], i) => {
        db.prepare('INSERT INTO comments (message_id, user_id, text, created_at) VALUES (?, ?, ?, ?)').run(id, userId(who), reply, createdAt + (i + 1) * 180_000)
      })
    }
  }
})
console.log('已放入演示留言。')
