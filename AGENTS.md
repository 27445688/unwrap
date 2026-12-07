# Unwrap 拆封日

节日时光胶囊。圣诞、元旦、春节三个倒计时；公开留言贴在节日留言墙上，私密留言封存到所选节日的零点才解锁，也可以封一个送给好友。
已上线：`https://unwrap.amoroneself.com`（2026-12-01；DNS 在 Cloudflare 并开了代理；服务器是洛杉矶的 Debian 11，2G 内存）。

## 当前状态

- 前端：三个节日的三维场景、倒计时、留言墙、榜单、评论、点赞、写留言（给自己、给好友、公开）、封存动画、我的胶囊、登录注册、钥匙卡、举报、管理面板。
- 后端：`server/`，已接通。账号、留言、点赞、评论、胶囊、举报、管理、频率限制、人机验证都已实现并有测试。
- 已部署到服务器，见“部署”。
- 还没做：拆封动画和节日当天模式；拆开后一键公开到墙上；删除自己的留言。
- 2026-12-07 重做了三个场景：整圈环绕，元旦和春节重新设计，圣诞补了四周的景物。

## 命令

- `npm run dev`：同时启动后端（8787，改代码自动重启）和 Vite（5173，`/api` 转给后端）
- `npm run seed`：往空的开发数据库里放演示留言（只用于本地）
- `npm run build`：类型检查并构建前端到 `dist/`
- `npm start`：生产方式启动，一个进程同时提供接口和 `dist/` 里的页面
- `npm run backup`：备份数据库到数据目录的 `backups/`，保留最近 14 份
- `npm run lint`：oxlint，没有问题时不输出任何内容
- `npm test`：Node 自带测试运行器，跑 `tests/*.test.ts`（后端接口测试用内存数据库）
- `node scripts/title-font.mjs`：重新生成中文标题字体子集（标题里出现新的字时才需要）

改动后 build、lint、test 三项都要过。

后端的配置全部来自环境变量，列在 `server/index.ts` 开头。开发时常用的两个：
`ADMIN_NAMES=账号名` 让这个账号有管理权限；`FAKE_NOW=2026-12-24T23:59:40+08:00` 把服务器时间定在某一刻，用来测开封（生产环境下不生效）。

## 技术栈与约定

- React 19 + Vite 8 + TypeScript 7 + Tailwind v4。开启了 React Compiler，不要手写 `useMemo` / `useCallback`。
- tsconfig 开了 `erasableSyntaxOnly`：不能用 enum、构造函数参数属性、namespace。
- 界面上需要编排的动画用 GSAP（`useGSAP`），简单过渡用 CSS。
- 所有动效都要尊重系统的“减少动态效果”：场景只画静止的一帧，GSAP 和粒子直接跳过。
- 配色是 CSS 变量，随 `<html data-holiday>` 切换，定义在 `src/index.css` 顶部。三个节日共用暖金主色。
- 图标用 lucide-react，不用 emoji。
- 字体：数字和西文用 DM Serif Display；中文标题用思源宋体的子集（`src/assets/fonts/title-sc.woff2`，只含标题里用到的字）；正文用系统字体。不要引用 Google Fonts 等国内打不开的地址。
- 按手机优先设计。改动后至少看 375×667、390×844、768×1024、1440×900 四个尺寸。
- `.npmrc` 设了 `min-release-age=7`，新增依赖直接 `npm install`，不要绕过。
- 前端的时间以服务器为准（`src/lib/clock.ts`，每次加载时校正），不要直接用 `Date.now()`。
- 浏览器自动化截图放 `output/playwright/`（已忽略，不提交）。

## 场景

- `src/scene3d/`：三维场景（three.js）。整页只有一块画布、一个渲染器（`stage.ts`），每个节日是一个 `World`（`worlds/<节日>/index.ts`），切节日时暗转换世界。three.js 和各个世界都是按需加载的独立分块。
  - 所有模型和贴图都是代码生成的（Canvas 2D 画贴图），没有外部图片和模型文件。
  - 三个场景是同一种构图：主角立在正中，镜头绕着它走，四周一整圈都有东西看。
    - 圣诞（`worlds/christmas/`）：圣诞树；树下是礼物、绕树跑的玩具火车、一圈纸灯笼；四周是木屋、雪人一家、邮筒、凉亭、雪橇和驯鹿、篝火、林间的小村子和教堂；天上有极光、月亮、飞过的圣诞老人。
    - 元旦（`worlds/newyear/`）：湖心岛上的钟楼（指针走北京时间）和广场；环湖一圈城市，有摩天轮、悬索桥、电视塔、几座地标楼；湖上有喷泉、游船、放烟花的驳船。各样东西的方位写在 `layout.ts`。
    - 春节（`worlds/spring/`）：湖心岛上的八角塔，龙灯绕着塔跑；环湖一圈水乡民居，夹着城楼、鼓楼、大殿；湖上有石拱桥、湖心亭、画舫、河灯；天上是孔明灯。方位同样在 `layout.ts`。
  - 镜头：`frameHero`（`stage.ts`）按首屏文字的实际占位，把主角摆到文字右边或下面。拖动可以转满一圈，没有角度限制；几秒没人碰，镜头自己慢慢绕。
  - 公用的部分：`common.ts`（天穹、星空、云、光点、雪、粒子、点阵字）、`fireworks.ts`（烟花，九种花型）、`water.ts`（带倒影的水面）、`textures.ts`、`props.ts`（人群）。
- `src/scene/`：早先的平面场景（Canvas 2D）。不支持 WebGL2、或帧率太低时自动退回到这里；地址加 `?scene=2d` 可以强制使用。
- 首屏本身是场景的触控面（`Hero.tsx`）：原地点一下是 `tap`，横向拖动是 `drag`，统一经 `src/scene/input.ts` 交给当前场景。场景想通知界面走 `src/scene/events.ts`：点树下的礼物跳到“我的胶囊”，点邮筒打开写留言，其余是一句提示。
- 性能：`stage.ts` 会监测帧率，先关泛光并降分辨率，仍然很卡就退回平面场景。手机上（`env.low`）各场景会减少粒子、人群和灯。真机（尤其安卓和微信内置浏览器）还没有实测过。

改场景时容易踩的坑：

- 镜头绕行的圈（各场景的 `ORBIT`）上和圈外不远处不能有挡视线的东西；圈里靠近圈边的高个子（雪人、邮筒、路灯）会在镜头经过时挡掉半个画面，要么放到圈外，要么离主角近一些。
- 春节那几只“福”字大灯笼是挂在镜头上的（每帧按镜头位置摆），不在世界里。不要让它们响应拖动或鼠标移动：用户明确指出过灯笼跟着鼠标跑是 bug。
- 不受光照的材质（`MeshBasicMaterial`）颜色分量超过 1 才会泛光，但太亮的饱和色经过色调映射会褪色（大红变粉）。要保持鲜艳就把最大的分量压到 0.9 以下。
- 自定义着色器里 `pow` 的底数、`smoothstep` 的边界要保证合法：一个 NaN 像素经过泛光会把整幅画面抹黑。
- 把几块几何体用 `mergeGeometries` 拼起来时，属性要一致：拉伸出来的没有索引，先过一遍 `tinted()`（`common.ts`）。
- 看效果：开发模式下 `window.__stage` 是舞台对象，`__stage.turn = 1.57` 把镜头转到指定角度（弧度）。改完至少看四个方向（0、1.57、3.14、4.71），桌面和手机各一遍。

## 已和用户确认的产品规则

- 三个节日：2026-12-25、2027-01-01、2027-02-06，一律按北京时间零点。节日列表在 `src/lib/holidays.ts`，以后要能加下一年。
- 每条留言都归属一个节日。公开留言进该节日的墙和榜，胶囊在该节日零点解锁。
- 公开留言马上可见，可点赞、评论。留言墙默认按最新排，榜单按点赞数排。
- 给自己的胶囊只有作者可见，解锁前连作者本人也看不到。
- 给好友的胶囊：封存时填好友的账号名（必须是已注册的账号）。封好后双方的胶囊列表里都有，解锁前都看不到内容；到点后双方都能拆开、都能在下面评论，别人看不到。
- 后端必须按服务器时间判断是否解锁，解锁前正文和评论都不能下发给浏览器。
- 字数不设上限（留言、胶囊、评论都是）。留言墙上的长留言先折叠，点“展开全文”。后端要有一个防滥用的技术上限，具体数值待和用户确认。
- 节日当天是庆祝模式；拆开的私密留言可以一键公开到墙上（待做）。
- 账号：账号名加密码，不绑手机和邮箱。
  - 账号名全站唯一，看起来可用任意字符，但要去掉不可见字符、限制长度、大小写和全半角视为同名、保留“管理员”“官方”等名字。
  - 密码至少 6 位，注册时可切换明文显示；登录状态保持半年；登录要限制尝试次数。
  - 注册后生成“钥匙卡”图片（账号名加恢复码），凭恢复码重设密码。
- 逛留言墙不用登录；发言、点赞、评论要登录；一个账号对一条留言只能赞一次。
- 防刷和管理：按 IP 限制注册、发言、点赞频率，自托管人机验证，留言禁止链接，敏感词过滤，举报按钮，管理员可隐藏留言和封号。
- 用户明确表示：不升级服务器系统；网站不收集手机号等真实隐私信息，安全做到常规水平即可。
- 用户希望背景真实、细节多、互动多；字体和美术方案交给我们决定。
- 用户对场景的要求（2026-12-07）：镜头要能转满一圈，不能转到一半就卡住；三个场景的细节和画面都要丰富，元旦和春节不能比圣诞简陋。

## 后端

- `server/` 用 Node 26 直接运行 TypeScript，零第三方依赖：`node:http`、`node:sqlite`、`node:crypto`（argon2id）。
- `app.ts` 是全部接口；`createApp` 接收数据库、时钟等依赖，测试里换成内存数据库和可拨动的时钟。
- 数据目录（默认 `./data`，已忽略）里有 `unwrap.db` 和 `secret.key`。胶囊正文和胶囊下的评论用主密钥加密后入库；主密钥丢了，胶囊就再也打不开，备份时要单独保存一份。
- 开封只认服务器时间：没到 `unlock_at`，正文和评论接口一律拒绝，列表接口永远不带正文。
- 登录状态是 HttpOnly Cookie，保持 180 天，常回来会自动续期。写操作要求请求来源是本站。
- 防刷：按 IP 和账号的频率限制都在 `app.ts` 里，数值就写在调用处；注册前浏览器要先解一道计算题（`src/lib/pow.ts`）；别人看得到的内容不许带链接，并过屏蔽词表（`server/content.ts`，可在数据目录的 `blocklist.txt` 里追加）。
- 字数上限 2 万字（`MAX_TEXT`），留言、胶囊、评论相同。
- 送给好友的胶囊每人每天最多 20 个，并且要过内容检查，免得被拿来骚扰人。

## 部署

2026-12-01 上线。服务器上还跑着站长自己的其他服务（nginx 默认站点、sing-box、x-ui、xray、argo 隧道），用户明确要求不能影响它们：只加自己的文件，不改别人的配置，不升级系统软件。

- 平时发布：在有 `src/data/` 的检出里运行下面两行。先把部署密钥（本机 `~/.ssh/unwrap_deploy_rsa`，已加进服务器 root 的 `authorized_keys`）交给 ssh-agent，再跑脚本。`COPYFILE_DISABLE=1` 让 macOS 的 tar 不夹带 `._` 文件；服务器解包时提示 `Ignoring unknown extended header keyword 'LIBARCHIVE.xattr...'` 是无害的。
  - `ssh-add ~/.ssh/unwrap_deploy_rsa`
  - `COPYFILE_DISABLE=1 deploy/deploy.sh root@服务器地址`
  - 脚本打包的是所在检出里的整个 `server/`，没提交的文件也会被带上服务器。所以要从待发布提交的干净检出里运行：`git worktree add --detach output/release HEAD`，进到 `output/release` 里跑上面的脚本（依赖会从上层的 `node_modules` 找到，不用再装），发布完 `git worktree remove --force output/release`。这样线上的内容和仓库里的提交一致，漏提交的文件在构建时就会报错。
- Node：官方 `linux-x64.tar.gz`（服务器没有 xz，不能用 `.tar.xz`），校验 SHASUMS256 后解压到 `/opt/node`，版本和本机一致（v26.13.1）。官方二进制需要 `libatomic1`，已用 apt 装上（只新增这一个包）；glibc 2.31 够用。`/opt/node/bin` 不在 PATH 里，服务器上的 `npm` 不能用，也用不到。
- 运行：代码在 `/opt/unwrap`（归 root），数据在 `/var/lib/unwrap`（归系统用户 `unwrap`，700），以 `unwrap` 身份运行 `deploy/unwrap.service`，只监听 `127.0.0.1:8787`。`/etc/unwrap.env` 里只有 `ADMIN_NAMES=zhangzengzeng`。
- 转发：没装 Caddy，因为服务器的 80 端口已经被 nginx 占着。用的是现有的 nginx，加了一个只匹配 `unwrap.amoroneself.com` 的站点（`deploy/nginx/unwrap` → `/etc/nginx/sites-available/unwrap`，`sites-enabled` 里有链接）。
  - `/etc/nginx/unwrap/` 里还有：`proxy.conf`（即 `deploy/nginx/proxy.conf`）；自签证书 `origin.crt`/`origin.key`（10 年，`openssl req -x509` 生成）；`cloudflare-allow.conf`（从 `https://www.cloudflare.com/ips-v4` 和 `ips-v6` 拉的地址，每行 `allow 网段;`，最后一行 `deny all;`）。
  - 只接受 Cloudflare 回源的请求，直连源站一律 403，所以后端信任的 `CF-Connecting-IP` 没法被伪造。Cloudflare 以后增加回源网段时要重新生成这份列表。
  - Cloudflare 的 SSL 模式是“完全”（Full），自签证书可以用；如果改成“完全（严格）”，要换成 Cloudflare 源站证书。
  - 访客用 http 打开时按 `CF-Visitor` 跳到 https，即使改成“灵活”模式也不会来回跳。443 上的其他域名直接断开。
  - 改 nginx 前先备份 `/etc/nginx`（第一次的备份在服务器的 `/root/unwrap-install/`），改完 `nginx -t` 通过再 `systemctl reload nginx`，不要 restart。撤掉站点：删掉 `sites-enabled/unwrap` 后 reload。
- 备份：`/etc/cron.d/unwrap-backup` 每天 04:17（服务器时区 Europe/London，即北京时间 12:17）以 `unwrap` 身份运行 `server/backup.ts`，存到 `/var/lib/unwrap/backups/`，保留 14 份。还没做：把备份和 `secret.key` 定期传到服务器之外。
- 管理员账号名是 `zhangzengzeng`，谁先注册这个名字谁就是管理员，由用户自己注册。不要预先替用户建这个账号。
- Cloudflare 开着 Web Analytics，会往页面里注入 `beacon.min.js`。它被本站的 CSP 拦下，控制台里有一条报错，不影响使用。
- 不要把服务器地址、口令和私钥写进仓库。

## 分期

1. 先上线：三个场景、倒计时、账号、公开留言、点赞、评论、榜单、胶囊（给自己和给好友）、防刷和管理。
2. 2026-12-25 零点前：拆封动画、节日当天模式。
3. 之后：零点终场烟花、真机性能调优。
