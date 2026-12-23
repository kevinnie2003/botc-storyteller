---
paths:
  - "relay/**"
  - "old-site/**"
  - ".github/**"
  - "web/wrangler.jsonc"
  - "web/www/**"
  - "tools/**"
---

# 中转的定时任务、管理接口、站长后台，换域名

从根目录 `CLAUDE.md` 挪出来的细节，改到上面这些路径的文件时自动加载。改了做法就更新这里。

- 定时任务 `relay/src/daily.ts`（`wrangler.jsonc` 的 crons，每小时一次，每次一小批用户，一次几个跟着人数走（`batchOf`）；一天没做完的，第二天从后面接着做，进度在 `dailyProgress`，站长后台“数据”写着今天备份到第几个、几个没成，2026-12-22）：清 90 天没用过的登录口令（`SESSION_TTL`，用一次续一次；账号页“退出登录”里有“退出所有设备”），PERF_VERSION / HOSTED_VERSION 变了在后台把每个人的战绩重算存好，每天把账号数据备份到 R2（`BACKUP` 绑定，桶叫 `storyteller-backup`，私有，存 30 天）。R2 超出免费额度会扣钱、Cloudflare 没有硬性花费上限，所以 `daily.ts` 自己限了：备份总大小超过 2 GB、当月写入超过 20 万次就停止备份（停着的时候每天照样删过期的、重新量大小，降下来自己恢复），原因在 `/admin/stats` 的 `backupUsage` 里、日志里报错；Cloudflare 的账单预算提醒设成了 0.01 美元，一产生费用就发邮件。开房间按 IP 限流（每分钟 10 个，`ROOM_LIMIT`）。读数据的请求验证过的口令在 Worker 里记 30 秒，少问全站唯一的 Accounts。Workers Logs 开着（Cloudflare 后台 storyteller-relay → Logs，留 7 天）。
- 管理接口 `relay/src/admin.ts`：查某一局记在了哪些账号上、看存下的复盘、按实际座位重算、换编号、按别人账号里的复盘重记（`rebuild`，玩家在说书人结算前就离开了座位、没记上的用它补，要知道他坐几号）、补上离座的人的昵称（`names`）、列出所有账号（`/admin/users`）、看某个账号正在说书的房间和替他补上结束（`/admin/hosting`，结束的结果没送到中转时用，2026-12-19）、换角色图标（剧本里嵌了大图时换成小的；战绩只记网址和 1 万字以内的嵌图）、整局删掉（修正记错的战绩）、改某几个座位的真实身份（`POST /admin/plays/<id>/roles`，结束时认错了的）、补上漏记的记录再重算表现（`POST /admin/plays/<id>/logs`，传说书人存档里改好的整份 `allLogs`，只能补不能少，2026-12-23），看统计（`/admin/stats`），马上跑一次定时任务（`/admin/daily`），列出、恢复备份（`/admin/backups`、`/admin/restore`），找回一局存档被换掉之前的旧版本（`/admin/games/<id>/versions`，每局最多 3 份、留 7 天，存在 `UserData` 的 `game_versions` 表，不同步、不备份）。同一个存档里结束第二次（说书人没开新的一局接着玩），中转按结束记录的编号（`FinalInfo.endId`）另起战绩编号，不盖掉上一局；这个编号放在 `ended.playId` 里发给玩家页，结算页按它找这局的战绩算新达成的成就（以前按存档编号找，拿到的是第一次结束那局的，成就统计里会冒出上一局的 AI 点赞这类）。口令是 Cloudflare 上的 secret `ADMIN_TOKEN`，本机存在 `relay/.admin-token`（不在 Git 里，不要贴进聊天）。改生产数据前先问用户。
- 站长后台（2026-12-20 用户要的）：站长（`Community` 的 `admins` 表 role 是 owner，就是用户自己，用 `POST /admin/owners` 设）用自己的登录口令在“我的”里打开（`home/OwnerPage.tsx`，中转 `relay/src/owner.ts` 的 `/me/owner/*`，不是站长返回 403）：房间（24 小时内登录了的说书人开着的房间，说书人走了忘了点结束，按他同步上来的存档选胜利方替他结束，和他点结束一样，结束后的存档存回他的账号；输赢按 `game/seatRoles.ts` 算，和说书人结束游戏共用）、对局（全站说书人同步的局和只记在玩家战绩里的局，点开看记录和复盘，结束了的能看“结算”页、替说书人存结算图分享（`HostEndSummary` 的 `owner`，房间还在时用房间里的 MVP、打分，站长不能公布）；结束了的用站长自己的 AI Key 补 AI 复盘：存进说书人账号，房间还在就像说书人传的一样发给大家，房间没了直接改各人战绩里的复盘和 AI MVP；`ai/ReviewView` 的 `source` 打开别人的局，生成的复盘不存进这台设备）、数据（用户数、账号列表、录公聊转文字每天用了多少分钟，对着 `ASR_LIMITS`）、出错（网页报上来的错误，见上面）、反馈（剧本库反馈，处理完删掉）。删一局、按备份恢复、改座位重算这些改不回来的不放进 app（用户定的），照旧用管理口令。

### 换域名（2026-12-20 定的方案，分几次做）

- 域名 tridentbotc.com 在用户的 Cloudflare 账号里（和中转同一个）。中转加 api.tridentbotc.com、新网站上线、旧网址改成跳转、邮箱登录都做了。
- 路径：`/` 是主网站（首页、剧本库 `/library/`、我的 `/me/`），说书人魔典 `/grimoire/`，三叉戟联机 `/online/`，剧本工坊 `/maker/`。都在一个域名下，登录、存档、AI Key 才通用。网站用 Cloudflare Workers 静态资源（Worker 名 `trident-web`）。带旧参数打开根目录的，首页会转到对应的页面。Cloudflare 后台 tridentbotc.com 的 SSL/TLS → Edge Certificates 里开着“Always Use HTTPS”（2026-12-20），不要关：http 打开的话登录、通知、离线都用不了，存档也和 https 分开。
- 旧网址现在全部直接跳到新网址（2026-12-20 用户改的，不再留着旧网站、也不做搬家提示）。GitHub Pages 只发 `old-site/` 里几个手写的小页面，不用打包：打开就用 `location.replace` 跳过去，参数和 # 后面的照带，没开 JS 的用 meta refresh。对应关系：根目录跳 `/grimoire/`（`?script=`、`?review=`），`?maker` 和 `/maker/` 跳 `/maker/`，`/online/`、`/pro/` 跳 `/online/`（`?room=`、`?friend=`），`privacy.html` 跳 `/privacy`，别的由 `404.html` 按第一段路径转。这些页面一直留着，不要删。
- `old-site/` 里的三个 `sw.js`（根目录、`online/`、`maker/`，内容一样）只做清理：删掉这个网站的缓存、注销自己、刷新开着的旧页面，不然回访的人会一直打开缓存里的旧网页，所以也不能删。只删 `st-`、`online-`、`maker-` 开头的缓存，因为 kevinnie2003.github.io 下面别的项目共用同一份缓存空间；IndexedDB、localStorage 不动。`version.json` 的编号永远和打包的不一样，开着旧页面的人会看到“有新版本”。
- 不做本机数据搬家，也不做搬家码（2026-12-20 用户定的）。登录过、同步过的存档、复盘、战绩、收藏在新网址登录就回来；没登录过的存档还在那个浏览器的旧网址下面，但没有页面能打开了。设置、AI Key、剧本工坊草稿要重新设，通知要重新开（旧的 service worker 注销后收不到了，年度总结的推送也一样），主屏幕图标要重新加。
