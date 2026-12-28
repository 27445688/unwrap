import { argon2, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

// ---------- 账号名 ----------

/**
 * 屏幕上什么也不显示的字符：控制字符和零宽字符，各种填充符和变体选择符（DI 是 Unicode 里“默认忽略”的一类），
 * 以及不归这两类、但画出来是一片空白的几个（盲文空格之类）。
 * 开头那一段是例外：跟在表情后面的 U+FE0F 管着表情是彩色的还是黑白的（❄️ 和 ❄），要留着
 */
const INVISIBLE = /((?![0-9#*])\p{Emoji}\ufe0f)|[\p{C}\p{DI}\u2800\u303f\ufffc\u{1d159}]/gu

/**
 * 清理账号名：全角转半角，去掉看不见的字符，连续空白并成一个空格。
 * 看起来一样的名字，清理后也一样。返回 null 表示不能用。
 */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw
    .normalize('NFKC')
    .replace(INVISIBLE, (_, emoji?: string) => emoji ?? '')
    .replace(/\p{Z}+/gu, ' ')
    .trim()
  const length = [...name].length
  return length >= 1 && length <= 20 ? name : null
}

/** 判重和查找用的形式：不分大小写，也不分表情是彩色的还是黑白的 */
export const nameKey = (name: string) => name.replaceAll('\ufe0f', '').toLowerCase()

const RESERVED = ['admin', 'administrator', 'root', 'system', 'official', 'moderator', 'unwrap', '拆封日', '站长', '版主']
const RESERVED_PARTS = ['管理员', '管理員', '官方', '客服', '系统消息']

/** 容易被拿来冒充站方的名字。中间夹着空格、标点也算 */
export function isReserved(key: string): boolean {
  const compact = key.replace(/[\s\p{P}\p{S}]+/gu, '')
  return RESERVED.includes(compact) || RESERVED_PARTS.some((part) => compact.includes(part))
}

/** 拉丁字母里混着西里尔或希腊字母：这两种文字里有好些字母和拉丁字母长得一模一样，是冒充别人的老办法 */
export const mixesLookalikes = (name: string) => /\p{Script=Latin}/u.test(name) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(name)

// ---------- 密码 ----------

// OWASP 对 argon2id 的最低建议：19 MiB 内存、2 轮
const ARGON = { parallelism: 1, tagLength: 32, memory: 19456, passes: 2 }

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2('argon2id', { message: password, nonce: salt, ...ARGON }, (error, key) => (error ? reject(error) : resolve(key)))
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await derive(password, salt)
  return `argon2id.${salt.toString('base64url')}.${hash.toString('base64url')}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split('.')
  if (scheme !== 'argon2id' || !salt || !hash) return false
  const expected = Buffer.from(hash, 'base64url')
  const actual = await derive(password, Buffer.from(salt, 'base64url'))
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

// ---------- 恢复码（印在钥匙卡上，忘记密码时凭它重设） ----------

// 去掉了容易看混的 I、L、O、0、1
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function newRecoveryCode(): string {
  let code = ''
  for (let i = 0; i < 16; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
  return code
}

export const formatRecoveryCode = (code: string) => code.match(/.{4}/g)!.join('-')

/** 用户输入的恢复码：不管大小写，也不管有没有横线和空格 */
export const normalizeRecoveryCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, '')

// 恢复码本身是 16 位随机字符，不怕穷举，用普通哈希存就够了
export const hashToken = (value: string) => createHash('sha256').update(value).digest('hex')

export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export const newSessionToken = () => randomBytes(32).toString('base64url')

// ---------- 人机验证：让浏览器先做一小段计算 ----------
// 对正常用户是不到一秒的后台计算，对批量注册的脚本则是实打实的成本。

export interface Challenge {
  salt: string
  /** 要求哈希值开头有多少个零比特 */
  bits: number
  expires: number
  sig: string
}

const sign = (key: Buffer, salt: string, bits: number, expires: number) =>
  createHmac('sha256', key).update(`${salt}.${bits}.${expires}`).digest('base64url')

export function issueChallenge(key: Buffer, now: number, bits: number): Challenge {
  const salt = randomBytes(12).toString('base64url')
  const expires = now + 5 * 60_000
  return { salt, bits, expires, sig: sign(key, salt, bits, expires) }
}

export function leadingZeroBits(hash: Uint8Array): number {
  let bits = 0
  for (const byte of hash) {
    if (byte === 0) {
      bits += 8
      continue
    }
    return bits + Math.clz32(byte) - 24
  }
  return bits
}

/** used 记着已经用过的题目，同一道题不能交两次 */
export function verifyChallenge(
  key: Buffer,
  challenge: unknown,
  nonce: unknown,
  now: number,
  used: Map<string, number>,
): boolean {
  const c = challenge as Partial<Challenge> | null
  if (!c || typeof c.salt !== 'string' || typeof c.bits !== 'number' || typeof c.expires !== 'number') return false
  if (typeof c.sig !== 'string' || typeof nonce !== 'string' || nonce.length > 20) return false
  if (!sameHash(c.sig, sign(key, c.salt, c.bits, c.expires))) return false
  if (now > c.expires || used.has(c.salt)) return false
  const hash = createHash('sha256').update(`${c.salt}:${nonce}`).digest()
  if (leadingZeroBits(hash) < c.bits) return false
  used.set(c.salt, c.expires)
  return true
}
