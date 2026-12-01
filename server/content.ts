import { HttpError } from './http.ts'

/** 界面上不限字数，这是防滥用的技术上限 */
export const MAX_TEXT = 20_000

/** 整理用户提交的一段文字；不合格就抛出带提示的错误 */
export function cleanText(raw: unknown): string {
  if (typeof raw !== 'string') throw new HttpError(400, '内容不能为空')
  const text = raw
    .replace(/\r\n?/g, '\n')
    // 去掉控制字符，换行和制表符留着
    .replace(/[^\P{Cc}\n\t]/gu, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
  if (!text) throw new HttpError(400, '内容不能为空')
  if ([...text].length > MAX_TEXT) throw new HttpError(400, `太长了，最多 ${MAX_TEXT / 10_000} 万字`)
  return text
}

const LINK =
  /(https?:\/\/|www\.)\S|[a-z0-9][a-z0-9-]{0,62}\.(com|cn|net|org|xyz|top|cc|vip|info|io|me|co|shop|site|club|live|link|app|tv|ru|biz)(?![a-z])/i

/** 比对敏感词前先抹平写法：全角转半角、转小写、去掉空白和标点 */
const flatten = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')

/** 别人看得到的内容要过这一关：不许带链接，不许有屏蔽词 */
export function checkVisible(text: string, blocked: readonly string[]) {
  if (LINK.test(text.normalize('NFKC'))) throw new HttpError(400, '内容里不能带链接')
  const flat = flatten(text)
  if (blocked.some((word) => flat.includes(word))) throw new HttpError(400, '内容里有不合适的词，改一改再发吧')
}

/** 把屏蔽词表整理成可以直接比对的形式 */
export const prepareBlocklist = (words: readonly string[]) => [...new Set(words.map(flatten).filter(Boolean))]

// 内置的一小份屏蔽词：常见的广告引流和辱骂。站长可以在数据目录的 blocklist.txt 里一行一个地追加
export const DEFAULT_BLOCKLIST = [
  '加微信',
  '加薇信',
  '加威信',
  '加v信',
  '加vx',
  '加我vx',
  '加q群',
  '加扣扣',
  '兼职日结',
  '刷单',
  '代开发票',
  '办证刻章',
  '网贷秒批',
  '无抵押贷款',
  '博彩',
  '赌博',
  '六合彩',
  '时时彩',
  '裸聊',
  '约炮',
  '代孕',
  '冰毒',
  '傻逼',
  '操你妈',
  '草泥马',
  '你妈死了',
]
