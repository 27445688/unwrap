// 生成中文标题字体的子集：只包含界面标题里用到的那几十个字，体积很小，可以随站点一起发布。
// 标题就是用了 font-display 的地方，还有钥匙卡图片上的“拆封日 · 钥匙卡”（src/lib/keycard.ts）。
// 文案改了、出现了新的字，就把字加进下面的 TEXT，再运行：node scripts/title-font.mjs
// 漏了的字会掉回系统字体，一行标题里两种字体混在一起
// 字体是思源宋体（Noto Serif SC，SIL OFL 1.1 许可，允许再分发）。
// 这里只在生成时访问一次 Google Fonts，网站运行时不依赖它。
import { writeFile } from 'node:fs/promises'

const TEXT = '圣诞节元旦春节快乐新年已经过去留言墙我的胶囊写一句封存中好了天福…登录后继续注册重设密码新生成钥匙卡，请保存拆封日·拒收名单管理被举报'
const WEIGHT = 600
const OUT = new URL('../src/assets/fonts/title-sc.woff2', import.meta.url)

const chars = [...new Set(TEXT)].join('')
const css = await fetch(
  `https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@${WEIGHT}&text=${encodeURIComponent(chars)}`,
  // 带上新版浏览器的 UA 才会给 woff2
  { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36' } },
).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`获取字体样式失败：HTTP ${r.status}`))))

const url = css.match(/url\((https:[^)]+)\)\s*format\('woff2'\)/)?.[1]
if (!url) throw new Error('没有在返回的样式里找到 woff2 地址')
const font = Buffer.from(await fetch(url).then((r) => r.arrayBuffer()))
await writeFile(OUT, font)
console.log(`${chars.length} 个字，${(font.length / 1024).toFixed(1)} KB -> src/assets/fonts/title-sc.woff2`)
