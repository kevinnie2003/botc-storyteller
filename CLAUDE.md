# 说书人（botc-storyteller）

给线下《血染钟楼》说书人用的网页魔典工具，加上让玩家用手机收夜晚信息的“说书人联机”。最早从原版 iPad app（txstc55/storytellerplus）移植过来，现在只做网页版。

- 说书人网址：https://kevinnie2003.github.io/botc-storyteller/
- 玩家联机页：https://kevinnie2003.github.io/botc-storyteller/online/
- 旧仓库 kevinnie2003/storytellerplus 只剩跳转页，不要再往那里提交功能。

## 和用户交流

- 一律用中文回复，包括长任务后的总结。
- 写给用户看的文字（README、说明、提交说明以外的总结）要简短，少用破折号，用逗号、“比如”之类代替；段落不要在句子中间手动换行。
- 只有用户说“提交推送”时才 commit 和 push。推送后中转和网页都会自动部署（见“部署”一节），不用再手动 `wrangler deploy`。
- 更新截图、图片这类生成物时，只重做受改动影响的那部分，不要整套重来。

## 目录

- `web/`：网页版（Vite + React 19 + TypeScript + zustand）。
  - `index.html` 是说书人页，`online/index.html` 是玩家联机页（多页面打包，见 `vite.config.ts`）。
  - 两个页面的入口 `src/main.tsx`、`src/player/main.tsx` 只先加载英文字典（英文界面才下载），再 `import('./boot')` 启动；有模块顶层就调用 `t()` 的，所以字典要在别的模块之前就绪。`vite.config.ts` 的 `preloadBoot` 给 boot 用到的文件加 modulepreload，不多一轮等待。玩家页（`player/PlayerApp.tsx`）的账号页、战绩成就、结算复盘、全部角色存图都是用到时才加载，入座几秒后空闲时提前下载结算要用的；往玩家页加大块功能时也这样按需加载，别直接 import 进首屏。
  - logo：两个首页标题上方的是 `src/ui/AppLogo.tsx`（就是主屏幕图标 `icon-192.png`，屏幕矮时不显示）；JS 还没下载好时显示的那个写在 `index.html`、`online/index.html` 里（0.3 秒后才淡入，加载快就看不到），React 渲染时换掉。两个首页底下都是账号卡片（`src/account/AccountCard.tsx`，玩家页写几局、胜率，说书人开始页写带过几局，点开是账号页）。说书人在小镇里时记 localStorage 的 `ResumeTown`（`nav.ts`），游戏中途关掉网页再打开直接回到这一局，点“离开城镇”才回开始页。存档列表里结束了的局按点“结束游戏”的时间排（`persistence.ts` 的 `gameEndedAt`），重新打开旧存档不会跑到最上面。
  - `src/game/` 游戏状态和存档，`src/town/` `src/panels/` `src/overlays/` 魔典界面，`src/mobile/` 手机布局。
  - `src/net/` 联机：`protocol.ts` 是网页和中转共用的消息格式，`host.ts` 说书人端，`player.ts` 玩家端，`push.ts` 推送通知，`demoRoom.ts` 新手教程用的演示房间（本机模拟中转和演示玩家，不连网）。
  - `src/tutorial/` 新手教程（动手的一步圈的地方被别的页面整个盖住时放开整个屏幕，免得点错打开别的设置页就卡住；换步骤、“帮我做”时 `closePanels` 连私信和夜晚顺序里的设置页一起关）：开头选“举设备给玩家看”或“玩家用手机接收信息”两条路线，步骤在 `demo.ts`（共用的步骤只写一份，联机路线在 `phoneRoute` 里插入和替换）。
  - `src/online/` 说书人这边的联机界面（房间面板、夜晚顺序里的按钮、结束游戏），`src/player/` 玩家页。玩家结算页和战绩里点开一局都有“我的表现 / 全场表现”卡片（`online/PerfCard.tsx`；数和“发生了的事”用 `playMetrics.ts` 的 `seatPerf` 算，战绩里“我的”用存下的 `perf`；时间线用 `net/timeline.ts` 从整局记录算：我的表现按第几夜、第几天列出选了谁、收到的信息、私信和打字回答、被放的标记、提名、被提名、投票、换角色、怎么死的（说书人发出的记录里有 `sentTo` / `sentKind`，以前的从“发给3号：”的文字认，`timeline.ts` 的 `sentInfo`），全场表现是一张表每人一行（按阵营分组）、每个阶段一列，每行画成一条生命线（活着是阵营色粗线，颜色跟着阵营变：挂阵营标记、换成另一边的角色（舞蛇人和恶魔对换）都算，被变成爪牙又挂“善良”、旅行者入场定阵营不算；半路换成旅行者的线从入场那一格才开始；死后淡虚线，线上是提名的座位号圆标、死亡和处决的圆点、换角色的菱形，线下小点是投票），点一行在下面看这个人的时间线，图上他夜里选了（橙）、提名了（绿）、投票给（粉）的那几格标上底色（私信也照样给大家看，2026-12-08 定的：说书人的回复和信息分不开，只藏玩家那边反而像单边对话）；死亡按记录里的位置算，白天点的就是白天死的（分不出是不是昨晚的，精神病患者这类白天也会杀人）；说书人结算页和结算图也用它，结算图里的表不能滑、挤进宽度）；这两个页面整页一起滑，`ai/FinalReview.tsx` 自己不单独滑。
  - `src/ai/` AI 功能（配版、顾问、复盘）。生成都交给 `ai/jobs.ts` 在模块里跑，关掉面板照样生成，面板关着时生成完弹通知条；切到后台连接被掐断的，回到前台自动重来一次（网页没法在后台一直连着）。AI 说书的对话按 gameID 存在 localStorage 的 `AIChat`（只存最近一局），刷新还在。
  - `public/sw.js` 说书人页的离线缓存和通知，`public/online/sw.js` 玩家页的通知和程序文件缓存（页面先上网取，assets 存过就用，发新版时清掉旧的；`player/offline.ts` 打开页面时注册，开发服务器上不注册）。
  - `PORTING.md` 是当初对照 iPad 版移植的笔记。
  - `src/i18n/` 中英文界面（见下面“中英文”一节）。`src/game/officialRoles.en.json` 是英文官方角色库，`scripts/build-official-roles.mjs` 生成。
- `relay/`：联机中转，Cloudflare Workers + Durable Objects（每个房间一个），WebSocket。推送用 WebCrypto 自己实现的 VAPID 和 aes128gcm（`src/push.ts`）。账号也在这里（`src/accounts.ts`、`src/accountRoutes.ts`）：用 Google 账号登录（`src/google.ts` 验证 Google 的 ID token，客户端 ID 在 `wrangler.jsonc` 的 vars 和 `web/src/net/account.ts` 里，Google Cloud 项目叫 storyteller-login），`Accounts` 全站一个存用户和登录口令（只存哈希），`UserData` 每个用户一个存他的存档、AI 复盘和战绩（战绩每局还存一份精简的复盘，`web/src/net/playDetail.ts` 精简，账号页点开一局看，画法和结算页一样用 `web/src/ai/FinalReview.tsx`；还记提名投票、怎么死的、换角色换阵营、AI 复盘 MVP 和同桌登录了的人，在 `web/src/net/playMetrics.ts` 里算，角色专属的项在 `web/src/net/roleFeats.ts` 的表里，一个角色一行（僧侣、占卜师红鲱鱼这类靠说书人在魔典上放的标记认，看记录里标记的 `source` 是哪个角色，精简的复盘也留着它，开局就放好的标记也算；玩家用手机选的座位记在那条发言记录的 `playerNumbers` 里（占卜师验了谁这类），以前的记录从“选了 3号”的文字里认，选的角色（奥赫猜的这类）只在文字里；F4 成就按 `F4_ROLES` 认）（加了新的项就把 `PERF_VERSION` / `HOSTED_VERSION` 加一，旧战绩和说书人摘要读的时候从存下的复盘、存档重算），处决的判断和 `web/src/game/deathRules.ts` 的 `executionOf` 共用（只和上一次处决之后的提名比，屠夫一天处决两次也认得）；说书人同步上来的存档另存一份摘要给“说书人战绩”用；统计在 `web/src/account/stats.ts`，所有成就（分类、图标、名字、说明、怎么算、稀不稀有）都在 `web/src/account/achievements.ts` 一个文件里，成就一览表 `docs/achievements.md` 由 `achievements.test.ts` 自动生成（改了成就在 web 目录跑 `npx vitest run -u` 更新，不更新测试会报错；不做错过了就永远拿不到的成就，比如“第一局就赢”“带的第一局就好评”，也不做限定日期的，比如万圣夜、跨年；也不做“当某个角色（比如军团）赢一局”这种，按角色类型的恶魔、爪牙、外来者得胜保留；也不做“当某角色活到最后，善良赢了”这种；用户点名要的例外：罂粟种植者活到最后、异端分子善良赢），徽章底色在 `web/src/account/badgeLook.ts`（分级成就一律做成四级，按级铜、银、金、彩色；局数、次数、小时、赞这类门槛都不超过 100，按大概玩 100 局能拿到来定，比如当恶魔赢最多 10 局；和某类角色有关的（角色专属成就按那个角色、按阵营算的、中途变成恶魔或换阵营的）用那类角色的颜色，表在 `TEAM_IDS`，“全部成就”里阵营和角色那一类也按它排成镇民、外来者、爪牙、恶魔、旅行者（和哪类角色都无关的放最前），加了角色成就要记得加进去，其他黑底，稀有的套金圈，没达成的是虚线框、框和图标淡淡带上达成后的颜色；徽章图标都用 game-icons.net 的剪影（react-icons 的 `gi`，CC BY 3.0，README 致谢和全部成就页底下署了名；挑小圆里看得清的，不重复），不用官方角色图标），界面在 `StatsView.tsx`（账号页只放两行成就，“全部成就”单独一页 `AchievementsPage`，按分类分页，阵营和角色再按综合、镇民、外来者、爪牙、恶魔、旅行者分页，两栏最前面都有“全部”（一页里按分类、角色类型分段列），可以只看达成的、没达成的、稀有的），“分享”画的战绩分享图在 `StatsPoster.tsx`（和 AI 复盘长图一样用 html-to-image，永远浅色）；成就不存，每次按战绩现算，数同一个数的（局数、胜场、连胜等）合成分级成就，到了更高的数升级换名字（每一级写在 `achievements.ts` 里），玩家结算页用 `EndAchievements` 显示这局新达成的，只在游戏结束后显示；不想看战绩的可以在账号页隐藏，存在账号上（`users.hide_stats`，`AccountUser.hideStats`），隐藏时账号页和结算页都不显示，战绩照样记），都是 SQLite 版的 Durable Object。网页这边是 `web/src/net/account.ts`（登录）、`web/src/game/cloudSync.ts`（存档自动同步，规则在 `web/src/net/accountSync.ts`）、`web/src/account/`（账号页和战绩）。
- `docs/images/`：README 用的图；`docs/icon/` 图标的 SVG 源文件；`tools/readme-images/` 生成 README 图的脚本。

## 常用命令

```bash
cd web && npm install && npm run dev        # 说书人页 http://localhost:5173/ ，玩家页 /online/
cd web && npx tsc --noEmit -p tsconfig.app.json && npm run build
cd web && npm test && npm run lint          # 规则测试（Vitest）和 oxlint，部署前 CI 也会跑，出错就不发布
cd relay && npm install && npm run dev      # 本地中转 http://localhost:8787 ，网页在 localhost 上会自动连它
cd relay && npx tsc --noEmit -p . && npm test   # 中转的联机规则测试（test/relay.test.ts），部署前 CI 也会跑
cd relay && npx wrangler deploy             # 手动部署中转（平时推送后自动部署），要先 npx wrangler login（用户的 Google 账号）
```

桌面版 Claude 的预览配置在 `.claude/launch.json`：`web`（5180）、`web-lan`（5181，局域网里用手机打开）、`relay`（8787）。

## 部署

- 推到 main 后由 `.github/workflows/deploy.yml` 自动部署：改了 `relay/`（或中转引用的 `web/src/net/`、`web/src/game/`、`web/src/account/`、`web/src/i18n/`）先跑中转测试、部署中转到 Cloudflare，改了 `web/` 再跑 lint、规则测试、打包，发布到 GitHub Pages。两个都改了的话，中转部署成功才发布网页。推送后用 `gh run watch` 确认部署成功。
- 网页的网址前缀来自仓库名，中转地址来自仓库 Variables 里的 `RELAY_URL`。部署中转用仓库 Secrets 里的 `CLOUDFLARE_API_TOKEN`（只有部署 Workers 的权限，名字是“GitHub Actions - storyteller-relay deploy”）和 Variables 里的 `CLOUDFLARE_ACCOUNT_ID`。
- 中转名是 `storyteller-relay`，地址 https://storyteller-relay.storytellerplus.workers.dev 。推送私钥已经用 `wrangler secret put VAPID_PRIVATE_JWK` 存在 Cloudflare 上，公钥写在 `relay/wrangler.jsonc`。本地测推送要 `relay/.dev.vars`（不在 Git 里，是私钥，不要提交、不要贴进聊天）。
- 定时任务 `relay/src/daily.ts`（`wrangler.jsonc` 的 crons，每小时一次，每次一小批用户）：清 90 天没用过的登录口令（`SESSION_TTL`，用一次续一次；账号页“退出登录”里有“退出所有设备”），PERF_VERSION / HOSTED_VERSION 变了在后台把每个人的战绩重算存好，每天把账号数据备份到 R2（`BACKUP` 绑定，桶叫 `storyteller-backup`，私有，存 30 天）。R2 超出免费额度会扣钱、Cloudflare 没有硬性花费上限，所以 `daily.ts` 自己限了：备份总大小超过 2 GB、当月写入超过 20 万次就停止备份，原因在 `/admin/stats` 的 `backupUsage` 里、日志里报错；Cloudflare 的账单预算提醒设成了 0.01 美元，一产生费用就发邮件。开房间按 IP 限流（每分钟 10 个，`ROOM_LIMIT`）。读数据的请求验证过的口令在 Worker 里记 30 秒，少问全站唯一的 Accounts。Workers Logs 开着（Cloudflare 后台 storyteller-relay → Logs，留 7 天）。
- 管理接口 `relay/src/admin.ts`：查某一局记在了哪些账号上、看存下的复盘、按实际座位重算、换编号、按别人账号里的复盘重记、整局删掉（修正记错的战绩），看统计（`/admin/stats`），马上跑一次定时任务（`/admin/daily`），列出、恢复备份（`/admin/backups`、`/admin/restore`）。同一个存档里结束第二次（说书人没开新的一局接着玩），中转按结束记录的编号（`FinalInfo.endId`）另起战绩编号，不盖掉上一局；这个编号放在 `ended.playId` 里发给玩家页，结算页按它找这局的战绩算新达成的成就（以前按存档编号找，拿到的是第一次结束那局的，成就统计里会冒出上一局的 AI 点赞这类）。口令是 Cloudflare 上的 secret `ADMIN_TOKEN`，本机存在 `relay/.admin-token`（不在 Git 里，不要贴进聊天）。改生产数据前先问用户。

## 中英文

- 界面默认中文，不管设备是什么语言（2026-12-05 用户定的，现在只有中国人用；以后要跟系统，`i18n/index.ts` 里留着 `systemLang`）。说书人在设置里靠下（存储上面）改，玩家页没有设置、在账号页靠下（删除账号上面）改（中文、English），存在 localStorage 的 `Language`，换了刷新页面。
- 写法：界面文字照旧写中文，包一层 `t('中文')`（`src/i18n/index.ts`），英文写在 `src/i18n/en/*.ts`（由 `english.ts` 合成一份，英文界面才加载），键就是中文原文。带变量写 `t('{n}号', { n })`，英文单复数写 `{n:game|games}`。日期用 `locale`。
- 新加或改了界面文字，跑 `cd web && node scripts/i18n-check.mjs` 查漏翻（缺英文、没包 t() 的中文都要清零，故意不翻的行尾写 `// i18n-ignore`）。
- 不翻的：剧本 JSON（角色名、能力照剧本显示，老外有英文 JSON），`ai/prompts.ts` 和 `ai/knowledge.ts`（提示词保持中文，英文模式下 `client.ts` 让 AI 用英文回答），`game/builtins.ts`。存下来或拿来比较的值（投票的“负”“正”、消息状态等）不翻，只在显示时翻。
- 英文官方剧本里官方角色只写 id（`"washerwoman"`），读剧本时从英文官方角色库补全（`game/officialRoles.ts`）。数据来自 TPI 给社区工具作者公开的 botc-release 仓库 `resources/data`，按 Community Created Content Policy 使用（非商用，要显示 CCC 标志）。
- 规则里认角色不要写 `c.name === '某角色'`，用 `rules.ts` 的 `cardIs` / `seatIs` / `isRoleName`，传中文名，英文名和官方 id 也认（表在 `game/roleNames.ts` 的 `ROLES`，中转算战绩也用它，所以那个文件不能引用界面、翻译）；“是某某”标记英文写 `Is The Drunk`，“善良”“邪恶”标记英文是 Good / Evil。
- 中转只写中文的错误文字，网页用 `t(message)` 翻译（`en/relay.ts`）；推送文字按订阅时那台设备的语言（`PushSub.lang`）。

## 不要碰的东西

- 存储键不要改：IndexedDB 的 `storytellerplus` / `storytellerplus-recap`，localStorage 的 `SavedGameState`、`ResumeTown`、`Room*`、`AccountToken` / `AccountUser`（登录口令和用户）、`Language`（界面语言）等。改了会让用户以前的存档、设置和登录读不到。
- 账号的数据（用户、存档、战绩）在 Cloudflare 的 Durable Objects 里，`relay/wrangler.jsonc` 的 migrations 只能往后加，不要改或删已有的（会丢数据）。
- 不要替用户点 AI 生成、AI 发送这类按钮，会花用户的 API 额度；也不要读取、填写或打印用户的 API Key。测试结束游戏时，确认浏览器里没设 AI Key 再跑。
- `test-assets/` 里的剧本图是别人的美术作品，不提交。

## 测试的经验

- 行内文字要调淡用 `color: 'color-mix(in srgb, currentColor 60%, transparent)'`，别用 `opacity`：iPhone 的 Safari 会把带透明度的加粗字最右边一笔裁掉（“分钟”的“钟”缺一竖）。
- 要输中文的框一律用 `ui/PlainTextArea`（单行加 `singleLine`），不用 `<input>`：iPhone 会在表单框上方放“自动填充联系人”挡住候选词；PlainTextArea 在输入法拼字时也不改写框里的内容（改了候选词就没了），截长度用它的 `maxLength`，别在 onChange 里 `slice`。房间号那种要整理大小写的 `<input>` 要自己处理 compositionstart/end。

- 开发服务器热更新后，用 `import('/src/...')` 拿到的模块可能是另一份（store 不是同一个）。要在页面里直接调用模块做测试，就另开一个干净的 vite（比如 `npx vite --port 5190 --strictPort`），别在正在用的那个上测。
- 多人联机流程用 Playwright 驱动无头 Chrome，加几个 `ws` 机器人玩家入座（`tools/readme-images/` 里有现成写法）。
- 给用户试联机功能：开本地中转和网页，说书人页开新房间（本地中转会留着旧房间），后台跑 `node tools/local-room/bots.mjs <房间号>` 让机器人坐 2 号以后的座位（自动已读、随机选人、问话回“好的”），再开一个标签用玩家页坐 1 号。
- 推送通知只能在有界面的真 Chrome 里测（无头 Chrome 拿到的订阅会被 FCM 拒绝），用临时配置目录启动，授予通知权限后看 `registration.getNotifications()`。
- iPhone 的 Safari 有些行为只能在模拟器或真机上看（比如自动填充联系人），Windows 上没有 iOS 模拟器，需要时请用户用手机试。

## 游戏规则上的约定（改联机功能时要遵守）

- 夜里的死亡不同步给玩家，天亮后才同步；白天的死亡可以同步。
- 入夜、天亮时玩家手机弹一张提示卡片（`player/PhaseBanner.tsx`，点“知道了”或 10 秒后关掉，点外面不关，刷新不再弹）：入夜写今天谁被处决、被流放、死了，没人被处决写“今天没有人被处决”；天亮写昨晚谁死了，没人死是平安夜；第一个白天先写“说书人吊死在钟楼上”。死因（`PublicDeath`，`game/deaths.ts` 的 `publicDeaths`）跟着死活一起只在白天同步，天亮后 3 分钟内、还没人提名时点死的算昨晚死的。玩家列表里死了的写被处决、被流放或死亡。
- 玩家手机上显示出信息（页面在前台）就算“已读”，说书人看到“已读，正在选/正在写”；玩家点“这次不发动”显示“这次不发动”。
- 玩家看不到别人在不在线、掉没掉线（会让人猜出谁被唤醒）：中转只给说书人和还没入座的人发真实的在线状态（`broadcastRoom`）。
- 新的一晚开始：夜晚顺序里只显示这一晚发的消息的状态；上一晚没回的选人、发动能力在玩家手机上自动收回（角色除外）。
- 说书人往玩家手机发文字只走私信窗口（`online/RoomPanel.tsx` 的 `SeatChat`，`net/host.ts` 的 `openWhisper`）：上面是和这个座位这一局的往来，下面直接写、直接发，有和记事本一样的词块（默认展开，分组列着座位和角色、伪装、不在场的角色、常用词）。开着房间时手机底栏、电脑左边菜单的“记事本”换成“私信”（红色数字是未读条数），点开是私信列表（上面是群聊，下面每个座位一行，最后一句、几条未读），点进去就是私信窗口；联机面板的“私信”、点昵称、通知条“回复”、夜晚顺序的“发信息”也都打开它；打开着就把他的私信标成已读。私信窗口里还有“展示”（全屏大字举给玩家看），所以开着房间时用不到记事本；记事本留给不开房间、举设备给玩家看的局，只是大字板，不往手机发；记录页底下那栏只是把谁说了什么记进记录（按钮写“记下”），不发给任何人；开着房间时只能记说书人自己的话，不能选座位替玩家记（2026-12-08 改的，说书人老把它当成私信；玩家的私信、回复和发出的信息本来就自动记进去）。联机面板里不放玩家私信、拉群、本局 MVP（2026-12-08 去掉了，私信列表够用，MVP 在复盘页的结算里）。
- 说书人给某个座位发了任何东西（不管从私信窗口、通知条“回复”还是夜晚顺序），这个座位之前的私信都算已读（中转 `send` 里标）。
- 玩家发的私信、群聊、确认、回复、选人先记在手机上，中转回了才算送到，重新连上后自动补发（`net/player.ts` 的 `outbox`，中转按 id 去重）；发了几秒没回音就当连接是假的，马上重连（`RoomSocket.expectReply`）。
- 玩家私信、回复发动能力用屏幕顶上的通知条（`ui/Toasts.tsx`），不弹出要点掉的窗口，不挡说书人夜里操作；同一个人连发的合并成一条，屏幕上最多两条，多的写“还有几条”；没回的在私信列表里。
- 发角色默认发魔典上这个座位拿的那张牌，也可以给某个人另挑一个（2026-12-08 恢复的，认知覆盖这类板子要用，免得在魔典里改了再改回来）；另挑的写进记录（“真实是某某”），魔典上的牌没变时再打开发角色还选着另挑的那个；联机面板座位列表里单发一个人时，“另挑一个…”直接列出剧本角色，点哪个发哪个；发角色页点某人的角色名也是这个按角色类型分组的页面，点了只是换成它，再点“发”。
- 开着联机房间时，魔典卡片和说书人联机面板（座位、发角色、私信）显示玩家昵称；夜晚顺序里不显示。
- 选多人时按玩家点的顺序发给说书人（有些能力顺序有用），用顿号隔开，不排序。
- 夜晚顺序每行只有“发信息”“让他选”（间谍、寡妇多“发魔典”）。“让他选”是一个设置面板（`online/OrderActions.tsx` 的 `ChooseSheet`）：选几名玩家、几个角色（从剧本里选，可以限定镇民、外来者、爪牙、恶魔），不能选自己、只能选活着的或死了的（教授、集骨者）、不能选上一晚选过的（驱魔人、魔鬼代言人，发的时候换成具体座位 `notSeats`，`net/host.ts` 的 `lastPicks`）、可以不发动、可以附带说明（默认空着：手机上大标题已经写了“请选 2 名玩家”；不要自动带角色名，认知覆盖这类板子写了会露馅；设置页最上面是“他手机上看到”的预览），一条消息发完（麻脸巫婆、洗脑师选一人一角色，哲学家只选角色、能不发动），默认按能力原文猜（`net/choose.ts` 的 `guessChoose`），这一局给这个座位（同一个角色）发过就沿用上次的设置（localStorage 的 `ChooseLast`，按 `gameID` 记）。玩家选好人后那一行有“给 3号 放上‘中毒’”按钮（`MarkButtons`，按 `guessMarks` 猜：官方角色按官方 id 查 `OFFICIAL_MARKS` 表，全部官方夜里选人的角色都列了，有每人都放、其中一人放（旅店老板的醉酒，每人一个按钮让说书人挑）、按点的顺序一人一个（鹰身女妖、哈迪寂亚）、首夜不同（痢蛭）；标记名对不上（中文剧本）就看夜晚提示里“标记那名玩家……”；剧本没写标记、提示里也没有（很多中文自制剧本，比如“让他攻击一名玩家”）就从能力原文认“选择一名玩家：他死亡/中毒/醉酒”，首夜和之后分开认，标记现做一个，`choose.ts` 的 `abilityMarks`），一点放到魔典上、记进记录，能撤销。同一个阶段再让他选同样的（几人几个角色、说明一样）而他还没回，先收回旧的那条（`sendChoose`，以前连点两次他手机上两条都要回）。人和角色都不选就是只让他打字回答（`isTextChoose`，代替了以前的“要他发动”按钮，以前发的 `ask` 消息照常显示）。玩家手机上不能选的座位变灰；没收到剧本时选角色改成打字。
- 间谍、寡妇可以收“魔典”（`web/src/net/grimoire.ts`）：发的是魔典此刻的全部数据，不让说书人挑；玩家点开查看（全屏、能滑动，不用长按，短屏手机也看得全），只能看一次，看完不能再看（刷新也不行；许不许截图是线下说书人自己说，页面上不提）；中转在玩家看完、发了新的一份、天亮时删掉内容（`relay/src/index.ts` 的 `revokeGrimoires`）。
- 首夜爪牙/恶魔信息：没有罂粟种植者时爪牙得知恶魔和其他爪牙；罂粟种植者在场时互相不知道，恶魔只得知伪装；魔术师在场时双方名单里都混进魔术师；提线木偶不收爪牙信息但恶魔知道他；疯子不算恶魔，爪牙只得知真恶魔，真恶魔得知谁是疯子（罂粟种植者在场也一样），疯子也收一条格式相同的恶魔信息（爪牙先写真爪牙，伪装由说书人填，一般和真恶魔的不一样）；拿着爪牙牌、挂“是炼金术士”的炼金术士，和挂着“善良”标记的爪牙，都不算爪牙，不收爪牙信息，恶魔名单里也没有他。
- 酒鬼、提线木偶、疯子、炼金术士不会有人直接拿着这张牌，都是拿着别的牌、挂“是某某”标记（角色自带的或说书人手写的都算）。比如酒鬼：抽卡堆里放一张镇民牌代替，抽到的人挂“是酒鬼”，手机上发的也是这张镇民牌。演示、截图、测试里造对局也照这样，不要把酒鬼牌直接发给某个座位。
- 这些规则的判断写在 `web/src/game/rules.ts` 和 `traveler.ts`，测试在 `rules.test.ts`；中转那边的规则（在线状态、魔典收回、新的一晚收回、只发给对应座位）测试在 `relay/test/relay.test.ts`。改规则时同时改测试；新规则先写进这一节。
- 玩家评选 MVP（和 AI 复盘的 MVP 分开）：游戏结束后入座的玩家每人投一票选全场 MVP，可以投自己，公布前能改；公布前大家只看到几个人投了，入座的人都投完自动公布，说书人也可以提前公布，说书人不投；票最多的当选，平票并列。票按座位口令记，换了人的座位那票不算，新的一局清掉。公布后记进登录玩家的战绩（`peerMvp`、`peerVotes`，没当选记 false 好算 MVP 率），战绩页 MVP 以玩家投的为主，AI 评的写在下面。
- 说书人点了结束游戏，游戏时长、白天/夜晚时长、计时器都停在那一刻，不再往上走，也不能再点计时器（`town/timer.ts` 的 `endedAt`，测试在 `timer.test.ts`）。存档里记着开始、结束游戏的时刻（`GameSaveData.startedAt` / `endedAt`，以前的存档从“游戏开始”“游戏结束”记录里认），本机没存过计时的局（换设备、打开以前的存档）按它们算（`timesFromSave`）；说书人结算页和结算图写几点开始、几点结束、玩了多久。
- 结束游戏判胜负：爪牙、恶魔（含提线木偶）算邪恶，挂“善良”标记的除外；其他角色（含疯子、炼金术士、旅行者）算善良，挂“邪恶”标记的除外。
- 旅行者（牌是旅行者，或挂着“是某某旅行者”标记）只有因为被提名流放（票数过半）而死才没有死人票；夜里死的、白天因为别的原因死的（比如被女巫诅咒后发起提名）都还有死人票。战绩里流放不算提名、投票，也不是处决（`SeatPerf.death` 记 `exiled`，死人投流放票不算用掉死人票）；旅行者入场时说书人挂的“善良”“邪恶”是定阵营，不算中途换阵营；换角色跟着换了阵营（舞蛇人和恶魔对换、方古跳到外来者身上）算换阵营。挂上和现在一样的阵营标记不算换阵营（被麻脸巫婆变成爪牙、挂“善良”保持阵营）。“上了处决台”是票数过半、比之前的都多，平票时两个人都下台（`playMetrics.ts` 的 `onBlock`）。提名和投票是投完票才一起记下的，提名当场死的人（女巫诅咒的人提名、提名贞洁者、魔像提名）记录里死亡排在那次提名前面，`seatPerf` 往后看下一次提名认它；没投票就放弃的提名不进记录，只认得出女巫（死的人挂着女巫昨晚放的标记）。角色专属的项里靠夜里选人的（麻脸巫婆、洗脑师、鹰身女妖），那晚用手机选过就只认选中的人。
- 通知只写“说书人拍了拍你”“有玩家在找你”，不写内容；页面在前台时不推送。
- 拉群：说书人在私信列表最上面挑座位拉群（可以几个群，群聊页里能改群），群里的人和说书人都能发，中转只把群发给群里的座位；有新消息推送“群里有新消息”（不写内容，页面在前台不推送），说书人那边弹通知条。新的一局自动解散。玩家页人人都有“群聊”按钮（不写群名，有新消息只在右上角放一个和字同色的小点，不用红色数字），没被拉群的点进去是空的，免得有群聊按钮的人被盘出是邪恶。说书人的私信列表最上面列着群聊。玩家也能在群聊页右上角“拉群”选人申请（`groupAsk`），只有说书人和申请的人看得到，说书人在私信列表最上面点同意才建群（申请的人自动在群里），不同意时申请的人看到“说书人没有同意”；每个座位同时只有一个申请，离开座位、新的一局清掉。用户那桌的本地规矩是邪恶阵营可以拉群、夜里也能沟通。
- 旁观：玩家页选座位时点“旁观”，不占座位，不能发言、投票、投 MVP；说书人在联机面板里点“允许”后才看得到和说书人一样的东西：完整魔典、夜晚顺序（说书人正在看哪一晚就是哪一晚，正在唤醒的那行亮着）、记录（说书人这边一变就发 `grimoireLive`，夜晚顺序和记录在 `story` 里，由 `game/nightOrder.ts` 排好；中转另存在 `live` 键下，不允许时删掉）。记事本（给玩家看的大字板）不发。旁观的人和玩家一样看不到别人在不在线，旁观名单只发给说书人。
- 沿用房间开下一局（“接着用这个房间”）：所有人一律重新选座位（大家常换位置，沿用座位会把结算、战绩记到别人头上）；上一局的信息、结果、赞踩清掉，没公布的 MVP 评选先公布；结束过几局一直往上数（`endedSeq`，复盘编号不从 1 重来）。玩家页账号里有“换座位”，不用退出房间。
- 说书人战绩里同步上来的存档可以设“不计入战绩”（比如别人发来查问题的）；记录留着，统计和成就不算，能恢复（`hidden`）。玩家自己的战绩不能设（2026-12-06 去掉了，以前设过的照样算），记错了用管理接口改。
- 战绩按结束游戏那一刻的座位记：中转在结束时存下每个座位是谁（`endSeats`：座位口令、账号、昵称），之后再记（AI 复盘再传、公布 MVP、结束后才登录）都只认这份名单，人数、昵称也用它的；结束后才坐下、换了座位（座位口令变了）的人不记这局，也不能投 MVP、点赞点踩。以前没有这份名单，结束后改座位数、互换座位再重连，上一局就记到了现在坐那个位置的人头上。
- 给说书人点赞点踩：游戏结束后入座的玩家在结算页给说书人点赞或点踩，说书人点“公布”之前可以改、可以取消，公布后锁住（`ratingClosed`）；匿名，只有赞、踩的数量（`ended.rating`）：公布前中转只发给说书人，公布后玩家、旁观的人也看得到（结算页按钮上显示数量）；换了人的座位不算，新的一局清掉。数量存进这一局存档的 `endSummary.rating`，画进说书人结算分享图，说书人战绩的成就（口碑、好评如潮、众口难调）按它算。
- 玩家代替生成 AI 复盘：说书人没设 AI、还没有复盘时，房间里坐着的玩家在结算页“AI 复盘”那一页用自己的 AI Key 生成（`ai/PlayerRecap.tsx`，玩家页的 AI 设置和说书人页共用 localStorage；进度存在模块里的 store，切到时间线再切回来不会断），先 `GET /rooms/<房间号>/recap` 问能不能传（免得 AI 白花钱），生成好 `POST` 上去（带座位口令，中转 `setRecap` 认结束时的座位，也认结束后才坐下的人，比如大家离座后有人回来补生成；只在还没有复盘时收），中转像说书人传的一样发给大家、记进战绩（AI 评的 MVP），`recapBy` 写是谁生成的。说书人那边看到 `ended.recapBy` 就取来存进这一局（`net/host.ts` 的 `keepPlayerRecap`，自己已经有了就不动）。说书人同一次结束再传没带复盘时，中转留着玩家那份；说书人自己生成了就换成说书人的。同一次结束换了一份 AI 复盘、MVP 换了人时，中转把旧复盘算出的“AI 点赞”“双料 MVP”从成就统计里撤掉（`dropStaleMvp`，已经离开的玩家不会再按新复盘重算）。
- 说书人结算页（复盘页的“结算”，`online/HostEndSummary.tsx`）：玩家评选 MVP、说书人自己这局新达成的说书人成就（登录了、没隐藏战绩才有，这局的摘要在本机现算，和账号里之前的局比，`account/achievements.ts` 的 `hostGameAchievements`）、全场表现、成就统计，能存图分享（`online/EndPoster.tsx`）。成就统计靠登录了的玩家手机上算好这局新达成的发给中转（`achievements`，隐藏了战绩的不发），只给说书人看；稀有成就是 `account/achievements.ts` 里按经验挑的（`rare`），玩家的成就墙、结算页和战绩里的徽章左上角画一颗星，点开写“稀有成就”。MVP 结果、成就统计、座位昵称收到后存进这一局的存档（`GameSaveData.endSummary`，`net/host.ts` 的 `keepEndSummary`，按 `ended.gameId` 认是不是这一局），房间关了、从存档打开也看得到。成就统计结束时是快照，战绩算法改了以后会过时：说书人打开结算页时按 `endSummary.playId`（没有就用 gameID）取 `GET /plays/<id>/achievements`（不用登录），中转按 `Accounts` 的 `play_users` 表找到这局记在了哪些账号上，按每个人现在的全部战绩现算这局新达成的（`UserData.endNotes`，隐藏了战绩的不给）；早鸟、夜猫子、一天几局、连续几天按本地时间算，中转是 UTC，所以请求带上说书人设备的时差（`?tz=`，`achievements.ts` 的 `withTimezone` / `localTime`，成就里算时间一律用 `localTime`，别直接 `getHours`），换掉对应座位的快照，房间关了以后存回存档。中转直接引用 `account/achievements.ts` 算，所以那个文件和 `stats.ts` 不能引用 React、图标、界面（图标只写名字，画的时候用 `account/badgeIcons.tsx` 的 `BadgeGlyph`；`t` 从 `i18n/core.ts` 拿）。玩家战绩里点开一局也显示玩家评选 MVP（复盘里存了 `mvp`、`names`，以前的只写我得了几票）和那局达成的成就（`gameAchievements` 只算到那一局为止）。

## 协议

沿用原项目的 CC BY-NC 4.0：要署名，不能商用。README 的“致谢”一节要保留。
