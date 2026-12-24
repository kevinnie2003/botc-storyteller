# 三叉戟魔典（botc-storyteller）

给线下《血染钟楼》说书人用的网页魔典工具“三叉戟魔典”，加上让玩家用手机收夜晚信息的“三叉戟联机”（2026-12-20 改的名字，以前叫说书人魔典、说书人联机；三叉戟取自小恶魔的图标和 UCSD 的海神吉祥物，名字和图标里不用 Triton 和学校的形象；英文是 Trident Grimoire、Trident Online）。最早参考一个 iPad app 做的（README 的“致谢”里有），2026-12-19 整个界面重做过，往后改界面照现在的样子来，不要往原来那个 app 的样子靠（2026-12-19 用户定的：不想做得像复刻）。

- 网站：https://tridentbotc.com/ （主网站），说书人 `/grimoire/`，玩家 `/online/`，剧本工坊 `/maker/`
- 旧网址 https://kevinnie2003.github.io/botc-storyteller/ 只跳转到新网址（`old-site/`，见“换域名”）
- 旧仓库 kevinnie2003/storytellerplus 只剩跳转页，不要再往那里提交功能。

## 和用户交流

- 一律用中文回复，包括长任务后的总结。
- 写给用户看的文字（README、说明、提交说明以外的总结）要简短，少用破折号，用逗号、“比如”之类代替；段落不要在句子中间手动换行。
- 只有用户说“提交推送”时才 commit 和 push。推送后中转和网页都会自动部署（见“部署”一节），不用再手动 `wrangler deploy`。
- 提交时不加 Claude 署名和 Co-Authored-By 这类行，作者用用户自己（2026-12-20 用户定的）。
- 更新截图、图片这类生成物时，只重做受改动影响的那部分，不要整套重来。
- 要用一个随便定的数字时（测试、示例、随机数种子这类），用 0120（用户那桌每周开血染的房间号，2026-12-20 用户说的）。真的房间号不能有 0 和 1（`CODE_CHARS`），截图里的房间号照旧用字母。

## 目录

- 各功能的细节和用户定过的做法按路径放在 `.claude/rules/` 里（`home`、`player`、`grimoire`、`library`、`maker`、`ai`、`account`、`online`、`ops`），用 Read 打开对应文件时会自动加载，用命令行（cat、sed、脚本）读改时不会，所以动手前先用 Read 读对应的那一份；游戏规则上的约定在 `online.md`（改联机、规则、中转时要遵守）。加新功能时把说明写进对应的那个文件，别再堆回这里。
- `web/`：网页版（Vite + React 19 + TypeScript + zustand）。
  - 四个页面：`index.html` 是主网站（`src/home/`），`grimoire/index.html` 是说书人页，`online/index.html` 是玩家联机页，`maker/index.html` 是剧本工坊。页面之间的网址、分享图底下的网址一律从 `src/site.ts` 拿，不要自己拼 `BASE_URL`。
  - 三个页面的入口 `src/main.tsx`、`src/player/main.tsx`、`src/maker/main.tsx` 只先加载英文字典（英文界面才下载），再 `import('./boot')` 启动；有模块顶层就调用 `t()` 的，所以字典要在别的模块之前就绪。`vite.config.ts` 的 `preloadBoot` 给 boot 用到的文件加 modulepreload，不多一轮等待。玩家页（`player/PlayerApp.tsx`）的账号页、战绩成就、结算复盘、全部角色存图都是用到时才加载，入座几秒后空闲时提前下载结算要用的；往玩家页加大块功能时也这样按需加载，别直接 import 进首屏。
  - 玩家页 2026-12-21 拆成了几个文件（`player/` 下的 `styles.ts` 共用样式、`lazyParts.tsx` 按需加载的部分、`groups.tsx` 群聊、`watch.tsx` 旁观、`choose.tsx` 选人、`messages.tsx` 角色信息魔典、`pages.tsx` 私信玩家剧本笔记、`EndView.tsx` 结算、`bars.tsx` 顶上的提醒条和倒计时），`PlayerApp.tsx` 只留入座和主页面。魔典里的 AI 面板（AI 说书、抽完补完、复盘）第一次打开才下载（`ui/useOpened.ts`，打开过就一直挂着），配版页里的 AI 部分也是用到才下载（`setup/aiParts.ts`）；主网站不加载英文官方角色库，判断是不是官方角色用 `game/officialIds.ts`（从角色库生成，`officialIds.test.ts` 保证一致，角色库更新后跟着改）；打包时 game-icons 的路径数字留一位小数（`scripts/roundPaths.mjs`，圆弧不动，徽章图标小了三成，像素比过没差）。
  - 界面风格（2026-12-19 改版，用户定的）：底色是带一点暖色的灰（`theme.css`，浅色 `--mainbg` #efe8e6、`--paper` #fbf7f6，深色 #1e191a、#2b2325），字体用系统的圆体（iPhone 上是 SF 圆体和苹方）。选中、主要按钮、强调色（`--accent`，正在唤醒的卡片和那一行、“下一个”、开始游戏、首页的“继续”、昼夜切换）一律黑白：浅色下黑底白字，深色下白底黑字；用户试过酒红、暗金、暖铜都不要。没选中的按钮是 `--panel2` 灰底、没有框，弹框里的危险按钮（删除、退出房间）是灰底红字（`ui/Alert.tsx`）；卡片、分组是 `--paper` 块、没有框，分隔线是 `1px solid var(--line)`。不要再用以前的粗黑框（3px `var(--ink)`）、米色圆点底纹、整块饱和的阵营色：阵营色只用在字、细框、卡片顶上一道线和浅浅的底（`color-mix(in srgb, ${teamInk} 14%, var(--paper))`，深色下 `teamInk` 自己会变亮，`game/teams.ts` 的 `teamInk`、`teamIdInk`、`inkOf`；爪牙是橙色、恶魔是深酒红，2026-12-22 用户嫌以前两个红分不清改的，别再调近；整块填色的 `--minion`、`--demon` 2026-12-23 也换成一样的了，说“邪恶方”用恶魔的酒红，橙色只代表爪牙；`ui/lightVars.ts`、AI 复盘长图、教程封面里另写了一份，要一起改）。魔典座位有三种摆法，在设置里选（`settings.seatLayout`：卡片 `cards`、圆桌 `ring`、名册 `ledger`，以前存的 `settings.circleLayout` 照旧认）：卡片一行高，没标签时 ⊕ 在这一行右边；圆桌的标签从座位往圈里长、连一道线，号码在座位左上角、⊕ 在右上角（`town/RingView.tsx`；角色名和标签字多时换行、最多两行，英文长词的标签不放图标，2026-12-19）；手机底部的夜晚顺序、提名投票面板点标题栏展开收起，也能按住标题栏拖，拖到多高就停在多高（小镇区域的三成到九成，拖到很矮就收起），高度记在 localStorage 的 `MobileSheetHeight`，下次展开还是这么高（`mobile/MobileTown.tsx` 的 `PhaseSheet`）；名册一人一行（`town/LedgerView.tsx`，大屏多一列能力）。标签前面写的数字是放标签的人坐几号（和以前一样）。iPad 大屏没有左边的图标栏，顶栏从左到右是退出、剧本名、昼夜、存活和计时、AI 等按钮和“更多”（齿轮面板），右栏下面的夜晚顺序、提名投票占大半。设置页是分组列表（`settings/SettingsKit.tsx`：`SetGroup`、`SetRow`、`SetSwitch`、`SetSegments`），“卡片上的字”下面有一张示例卡片。配版选牌页没选的牌是灰卡，选中的有阵营色底、粗框和右上角的勾（`setup/cards.tsx` 的 `selected`）。分享图（结算图、战绩分享图、AI 复盘长图）用同一套浅色，AI 复盘长图里赢的一方的总结放左边、和下面的胜方 MVP 对齐，战绩分享图右上角是这个页面自己的彩色图标。
  - 界面文案用书面一点的说法（2026-12-11 用户定的）：移除、关闭、移到、加上、唤醒，不写拿掉、去掉、关掉、挪到、放上、叫；网络不通写“连接失败”或“网络异常”，不写连不上、没连上（2026-12-21 用户定的）；报错和状态写“某某失败”“无法某某”“请稍后重试”，不写没有传上去、转不了、试了几次都不行、过一会儿再试这种聊天的说法（2026-12-24 用户定的，新手规则、成就、年度总结照旧轻松一点）；同一个动作全站用同一个词。魔典上放在座位上的东西界面上一律叫“标记”（全局标记、加标记、提醒标记，2026-12-21 用户定的），英文是 reminder；代码、注释和这些说明里还叫“标签”，不用改。
  - 发新版本提示：打包时在网站根目录生成 `version.json`（`vite.config.ts` 的 `buildVersion`），两个页面开着时回到前台、每 15 分钟比对一次，不一样就在顶上弹“有新版本 · 刷新”（`ui/UpdateBanner.tsx`），几个 service worker 都不缓存它。
  - 读不出来、断网时一律用 `ui/LoadState.tsx`（图标、原因、“再试一次”），别自己写。页面崩了由 `ui/CrashScreen.tsx` 接住（四个页面的根都包着），显示“刷新”“回到首页”；网页出错（崩溃、没接住的报错、程序文件下载失败）由 `src/errorReport.ts` 发给中转 `POST /errors`（`relay/src/errors.ts`，按 IP 限流，存在 `Accounts` 的 `client_errors` 表，同样的合成一条记次数，留 7 天、最多 300 条，不备份），每页最多报 5 条，开发服务器上不报，断网（`Load failed`、`Failed to fetch` 这类）和别的网站的脚本（Cloudflare 统计）不报，用户点开的页面程序文件下载失败，先刷新一次再试（`vite:preloadError`，10 秒内又失败才报），后台提前下载的失败了不刷新；第一次打开就没连上时，12 秒后图标下面写“连接失败”和“再试一次”（`src/bootWait.html.js`，打包时塞进四个页面），站长在后台“出错”里看、修好了删掉。电脑这类宽屏上剧本工坊和主网站用同一条顶栏（`home/SiteTopBar.tsx`）。
- `public/grimoire/sw.js` 说书人页的离线缓存和通知，`public/online/sw.js` 玩家页的通知和程序文件缓存（页面先上网取，assets 存过就用，发新版时清掉旧的；`src/offline.ts` 打开页面时注册，开发服务器上不注册），`public/maker/sw.js` 剧本工坊的，`public/sw.js` 主网站的。各管各的目录：根目录那个的范围盖住了整个站，所以它只处理 `/`、`/library/`、`/roles/`、`/rules/`、`/community/`（以前社区的网址，打开回首页）、`/me/` 和程序文件，别的一律不碰；几个页面里别用 `navigator.serviceWorker.ready`（可能拿到根目录的），用 `offline.ts` 的 `activeWorker(scope)`。
- 整个站是一个主屏幕 app（2026-12-19 用户定的）：所有页面都链接根目录的 `manifest.webmanifest`，全名“三叉戟·血染钟楼万能工具”（2026-12-20 用户要的，光写“三叉戟”别人不知道是什么；网页标题、首页左上角也这样写）、主屏幕上的短名“三叉戟”，`id` 是 `/`，不要改，改了装过的会变成另一个 app。通知权限全站只问一次，玩家页和说书人页各自的 service worker 各收各的推送。iPhone 模拟器里没有苹果的推送服务，收推送要用真 iPhone 或者有界面的 Chrome 测。
- 图标全站只有一个，源文件是 `docs/icon/h-site.svg`（2026-12-21 大家投票选的“银月钟面 金红”：深蓝夜空里一轮像钟面的白月亮，三叉戟左金右红；文件名是以前留下的，没改），`tools/readme-images/icons.mjs` 导出各种大小到 `web/public/`；分享图、页面里的也用它（`site.ts` 的 `APP_ICON`），不分功能。
  - `src/i18n/` 中英文界面（见下面“中英文”一节）。`src/game/officialRoles.en.json` 是英文官方角色库，`scripts/build-official-roles.mjs` 生成。
- `relay/`：联机中转，Cloudflare Workers + Durable Objects（每个房间一个），WebSocket；账号、剧本库、推送也在这里。

## 常用命令

```bash
cd web && npm install && npm run dev        # 说书人页 http://localhost:5173/grimoire/ ，玩家页 /online/，剧本工坊 /maker/
cd web && npx tsc --noEmit -p tsconfig.app.json && npm run build
cd web && npm test && npm run lint          # 规则测试（Vitest）和 oxlint，部署前 CI 也会跑，出错就不发布
cd relay && npm install && npm run dev      # 本地中转 http://localhost:8787 ，网页在 localhost 上会自动连它
cd relay && npx tsc --noEmit -p . && npm test   # 中转的联机规则测试（test/relay.test.ts），部署前 CI 也会跑
cd relay && npx wrangler deploy             # 手动部署中转（平时推送后自动部署），要先 npx wrangler login（用户的 Google 账号）
```

桌面版 Claude 的预览配置在 `.claude/launch.json`：`web`（5180）、`web-lan`（5181，局域网里用手机打开）、`relay`（8787）、`site`（5200，用 Cloudflare 的本机环境跑打包好的网站，先 `npm run build`）。

## 部署

- 推到 main 后由 `.github/workflows/deploy.yml` 自动部署：改了 `relay/`（或中转引用的 `web/src/net/`、`web/src/game/`、`web/src/account/`、`web/src/i18n/`）先跑中转测试、部署中转到 Cloudflare，改了 `web/` 再跑 lint、规则测试、打包，过了就打包发到 Cloudflare（`web/wrangler.jsonc`，Worker 名 `trident-web`，只有静态文件；`web/www/` 是 www 跳转，Worker 名 `trident-www`）；改了 `old-site/` 把跳转页发到 GitHub Pages。中转和网页都改了的话，中转部署成功才发布网页。改了哪些是和上一次发布成功的提交比（2026-12-22），上次中转没部署成功的，下次只改网页也会先补上中转。回归流程（`tools/regress/check.cjs`，见“测试的经验”）在 `.github/workflows/regress.yml` 里单独跑，要 6 分钟左右，不挡发布（2026-12-20 用户嫌慢），没过时那次提交标红，要回头修。推送后用 `gh run watch` 确认部署成功。
- 网页连的中转写在 `deploy.yml` 里，是 https://api.tridentbotc.com （2026-12-20 国内试过能直接连上）。部署中转用仓库 Secrets 里的 `CLOUDFLARE_API_TOKEN`（只有部署 Workers 的权限，加上 tridentbotc.com 的 Workers Routes 编辑，绑域名用，名字是“GitHub Actions - storyteller-relay deploy”）和 Variables 里的 `CLOUDFLARE_ACCOUNT_ID`。
- 中转名是 `storyteller-relay`，有两个地址：https://api.tridentbotc.com （2026-12-20 加的，workers.dev 在国内常被墙）和 https://storyteller-relay.storytellerplus.workers.dev ，连的是同一批房间和账号。旧地址一直留着（还开着的旧页面在用，剧本工坊存下的图标网址也是它），所以 `relay/wrangler.jsonc` 里要写明 `workers_dev: true`：有了 `routes` 又没写，一部署旧地址就关了。推送私钥已经用 `wrangler secret put VAPID_PRIVATE_JWK` 存在 Cloudflare 上，公钥写在 `relay/wrangler.jsonc`。本地测推送要 `relay/.dev.vars`（不在 Git 里，有私钥，不要提交、不要贴进聊天）。

## 中英文

- 界面默认中文，不管设备是什么语言（2026-12-05 用户定的，现在只有中国人用；以后要跟系统，`i18n/index.ts` 里留着 `systemLang`）。说书人在设置里靠下（存储上面）改，玩家页没有设置、在账号页靠下（删除账号上面）改（中文、English），存在 localStorage 的 `Language`，换了刷新页面。
- 写法：界面文字照旧写中文，包一层 `t('中文')`（`src/i18n/index.ts`），英文写在 `src/i18n/en/*.ts`（由 `english.ts` 合成一份，英文界面才加载），键就是中文原文。带变量写 `t('{n}号', { n })`，英文单复数写 `{n:game|games}`。日期用 `locale`。
- 新加或改了界面文字，跑 `cd web && node scripts/i18n-check.mjs` 查漏翻（缺英文、没包 t() 的中文都要清零，故意不翻的行尾写 `// i18n-ignore`）。
- 不翻的：剧本 JSON（角色名、能力照剧本显示，老外有英文 JSON），`ai/prompts.ts` 和 `ai/knowledge.ts`（提示词保持中文，英文模式下 `client.ts` 让 AI 用英文回答），`game/builtins.ts`。存下来或拿来比较的值（投票的“负”“正”、消息状态等）不翻，只在显示时翻。
- 英文官方剧本里官方角色只写 id（`"washerwoman"`），读剧本时从英文官方角色库补全（`game/officialRoles.ts`）。数据来自 TPI 给社区工具作者公开的 botc-release 仓库 `resources/data`，按 Community Created Content Policy 使用（非商用，要显示 CCC 标志）。
- 规则里认角色不要写 `c.name === '某角色'`，用 `rules.ts` 的 `cardIs` / `seatIs` / `isRoleName`，传中文名，英文名和官方 id 也认（表在 `game/roleNames.ts` 的 `ROLES`，中转算战绩也用它，所以那个文件不能引用界面、翻译）；“是某某”标记英文写 `Is The Drunk`，“善良”“邪恶”标记英文是 Good / Evil。
- 中转只写中文的错误文字，网页用 `t(message)` 翻译（`en/relay.ts`）；推送文字按订阅时那台设备的语言（`PushSub.lang`）。

## 不要碰的东西

- 存储键不要改：IndexedDB 的 `storytellerplus` / `storytellerplus-recap`，localStorage 的 `SavedGameState`、`ResumeTown`、`Room*`、`InstallTip`、`AccountToken` / `AccountUser`（登录口令和用户）、`Language`（界面语言）、`ImageScript`（图片生成的剧本）等。改了会让用户以前的存档、设置和登录读不到。
- 账号的数据（用户、存档、战绩）在 Cloudflare 的 Durable Objects 里，`relay/wrangler.jsonc` 的 migrations 只能往后加，不要改或删已有的（会丢数据）。
- 不要替用户点 AI 生成、AI 发送这类按钮，会花用户的 API 额度；也不要读取、填写或打印用户的 API Key。测试结束游戏时，确认浏览器里没设 AI Key 再跑。
- `test-assets/` 里的剧本图、剧本 JSON（`剧本JSON/`，用户的剧本大全，一千多个）是别人的作品，不提交，只读（内容导入了剧本库，存在中转里，不进 Git）。

## 测试的经验

- 行内文字要调淡用 `color: 'color-mix(in srgb, currentColor 60%, transparent)'`，别用 `opacity`：iPhone 的 Safari 会把带透明度的加粗字最右边一笔裁掉（“分钟”的“钟”缺一竖）。
- 要输中文的框一律用 `ui/PlainTextArea`（单行加 `singleLine`），不用 `<input>`：iPhone 会在表单框上方放“自动填充联系人”挡住候选词；PlainTextArea 在输入法拼字时也不改写框里的内容（改了候选词就没了），截长度用它的 `maxLength`，别在 onChange 里 `slice`。房间号那种要整理大小写的 `<input>` 要自己处理 compositionstart/end。

- 改魔典、配版的代码前后跑一遍回归流程（`tools/regress/`，2026-12-19 重写原版界面时加的）：Playwright 固定随机数种子，真的点界面走一局，最后把存档（去掉时间、编号）写成 JSON。改之前在干净的 vite（`npx vite --port 5190 --strictPort`）上跑出基准，改完再跑，两份应该一模一样；四条流程：默认一整局、`FLOW=setup` 配版的另一条路、`FLOW=reserve` 提前定角色、`FLOW=tags` 标签菜单、全局标签、死活、撤销、加减人。`SHOTS=<目录>` 每一步截图，用 `tools/regress/compare.py` 比两次的截图。四条的基准存在 `tools/regress/baseline/`，开着 vite 跑 `node tools/regress/check.cjs` 一次比完，推到 main 时 CI 也跑（不挡发布，不一样时那次提交标红）；故意改了存下来的内容（加了记录、改了标签这类），确认无误后用 `UPDATE=1` 跑一次更新基准，和代码一起提交。
- 开发服务器热更新后，用 `import('/src/...')` 拿到的模块可能是另一份（store 不是同一个）。要在页面里直接调用模块做测试，就另开一个干净的 vite（比如 `npx vite --port 5190 --strictPort`），别在正在用的那个上测。
- 多人联机流程用 Playwright 驱动无头 Chrome，加几个 `ws` 机器人玩家入座（`tools/readme-images/` 里有现成写法）。
- 给用户试联机功能：开本地中转和网页，说书人页开新房间（本地中转会留着旧房间），后台跑 `node tools/local-room/bots.mjs <房间号>` 让机器人坐 2 号以后的座位（自动已读、随机选人、问话回“好的”），再开一个标签用玩家页坐 1 号。
- 推送通知只能在有界面的真 Chrome 里测（无头 Chrome 拿到的订阅会被 FCM 拒绝），用临时配置目录启动，授予通知权限后看 `registration.getNotifications()`。
- iPhone 的 Safari 有些行为只能在模拟器或真机上看（比如自动填充联系人），Windows 上没有 iOS 模拟器，需要时请用户用手机试。

## 协议

沿用原项目的 CC BY-NC 4.0：要署名，不能商用。README 的“致谢”一节要保留。
