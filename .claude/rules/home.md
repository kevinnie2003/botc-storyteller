---
paths:
  - "web/src/home/**"
  - "web/src/learn/**"
  - "web/src/tutorial/**"
  - "web/index.html"
  - "web/vite.config.ts"
  - "web/public/sw.js"
---

# 主网站（首页、剧本、我的、新手规则）和新手教程

从根目录 `CLAUDE.md` 挪出来的细节，改到上面这些路径的文件时自动加载。改了做法就更新这里。

- 主网站（`src/home/`，2026-12-19 重做的，版块照用户给的两张示意图分）：手机（和竖着的 iPad）是底部标签栏 首页／剧本／我的，电脑是顶栏（多了剧本工坊，右上角的账号进“我的”）。路由 `/`、`/library/`、`/community/`、`/me/` 是同一个页面，打包时把 `index.html` 复制过去（`vite.config.ts` 的 `HOME_PAGES`，加了新页要写进去，`public/sw.js` 里的也要加）。首页顶上是一块夜空横幅（`NightBanner.tsx`，永远是深色，不跟着浅色深色变：月亮、屋顶、钟楼都是手写 SVG），里面两块一样大（`NightCard`，2026-12-19 用户要的：“开始说书”要和“进房间”一样显眼，玩家在上、说书人在下）：“我是玩家”四格输房间号，“我是说书人”一个“开始说书”，有没结束的房间、没带完的局时各多一行；下面是剧本库，电脑上右边一列是我的战绩（登录了才有）、更多工具。标题用的宋体 `title.woff2` 是思源宋体切出来的，只有“天黑请闭眼，说书人请睁眼。三叉戟”和英文字母，改标题要重新切。剧本、我的用到时才加载。
- 社区 2026-12-21 删掉了（用户定的：自己做的公开社区在国内要实名、审核、留日志，不合规，以后也不打算做），完整的代码在分支 `archive/community`（从删之前的 main 建的，里面的 CLAUDE.md 有当时的说明）。中转的 `Community` Durable Object 类不能删（删了要加 `deleted_classes` 迁移，数据就没了），`relay/src/community.ts` 只剩一个小壳：站长是谁（`admins` 表 role 是 owner，用管理口令 `POST /admin/owners {id, on}` 设、撤）、删账号时删掉他以前的帖子回复、每天清过期的组局联系方式；以前的帖子还在里面，没有地方能看，不再备份。`/community/` 这个网址留着（`HOME_PAGES`、`public/sw.js`），以前分享的帖子链接打开回首页。以前在社区里发出的好友申请还能在“我的”好友一节同意、忽略，没有新的了。
- 打开根目录该去哪在 `home/launch.ts`：旧参数转到对应的页面；从主屏幕打开的（manifest 的 `start_url` 带 `?app=1`）坐在没结束的房间里就进 `/online/`（玩家页把房间状态记在 localStorage 的 `RoomState`，`net/roomState.ts`），有没带完的局（`ResumeTown`）就进 `/grimoire/`。浏览器里直接打开 `/` 不跳，在横幅里显示“回到房间”“继续带局”。剧本工坊左上角的图标点了回 `/`，游戏中、房间里不放（免得点错）。
- “加到主屏幕”的教程（`home/InstallTip.tsx`，怎么加在 `home/install.ts`，2026-12-19 用户要的）：手机上第一次打开首页时从底部弹一次（记在 localStorage 的 `InstallTip`），“我的”里能再打开；按浏览器写不同的步骤（iOS 26 的 Safari 标签栏选“底部”时共享按钮在底栏上，选“紧凑”“顶部”时在地址栏旁边的 ··· 里，网页分不出来，两种都写，微信里要先换浏览器，安卓 Chrome 直接弹系统的安装框）。从房间链接直接进玩家页的不弹，免得挡住入座。
- 全站只有主网站这一个首页（2026-12-19 用户定的，以前魔典、联机各有一个，合并掉了）：魔典页只有小镇，玩家页只有房间里的页面。直接打开 `/grimoire/`、`/online/`，没有要接着的局、房间就回 `/`（`home/launch.ts` 的 `grimoireTarget`、`onlineTarget`，测试在 `launch.test.ts`；`?stay` 停在空白页，回归流程和拍图脚本用）。离开城镇、教程结束由 `screens/LeaveTown.tsx` 存好再回 `/`（换一局、被接管时 `useNav` 的 `stay` 先别走）；退出房间、房间没了由 `PlayerApp.tsx` 的 `BackHome` 回 `/`，进不去的先弹原因。
- 开一局：首页“开始说书”到“剧本”一栏（标题换成“选剧本开局”），点一份剧本，或者用最上面的导入剧本、图片生成、剧本工坊（`home/OwnScripts.tsx`），都走 `playInGrimoire`（`?play`）。说书记录、新手教程（`tutorial/ask.ts` 选路线，打开 `/grimoire/?tutorial=hold`；选哪个教程、哪条路线的弹框是 `tutorial/TutorialPicker.tsx`，一个选项一张卡片，上面是手写 SVG 的夜空小插图，2026-12-20 用户要的）、说书设置（和魔典里是同一个 `SettingsView`）在“我的”；分享剧本的链接是 `/library/?script=`，好友链接、年度总结是 `/me/?friend=`、`/me/?review=`，旧的照样转。剧本封面本机记在 `LibraryShelfCache`（`net/library.ts` 的 `rememberShelf`，首页一天才取一次目录）。右上角的账号是 `account/AccountCard.tsx` 的 `AccountChip`。JS 还没下载好时显示的 logo 写在各页的 `index.html` 里（0.3 秒后才淡入，加载快就看不到）。说书人在小镇里时记 localStorage 的 `ResumeTown`（`nav.ts`），游戏中途关掉网页再打开直接回到这一局，点“离开城镇”才清掉。存档列表里结束了的局按点“结束游戏”的时间排（`persistence.ts` 的 `gameEndedAt`），重新打开旧存档不会跑到最上面。
- 新手规则（2026-12-20 用户要的，`src/learn/`）：主网站的 `/rules/`（和剧本、我的一样是首页的一个路由，在 `HOME_PAGES` 和 `public/sw.js` 里），手机上盖一层、电脑左边目录右边正文；九章加小测验（14 道）和名词解释，用《暗流涌动》举例，每章有能动手点的小例子（`learn/widgets.tsx`：翻牌、人数配置、第一夜唤醒、算票、死人票、中毒、最后三人），角色图和能力取 `grimoire/demo-trouble-brewing.json`（`learn/roles.ts`）；章节放在网址 # 后面，看过哪几章记在 localStorage 的 `RulesRead`。入口：首页“我是玩家”的“新手教程”、更多工具、“我的”的新手教程（`tutorial/ask.ts` 的 `startAnyTutorial`），玩家页第一次入座的使用说明和账号页（盖一层 `RulesPage overlay`）。
- “我的”设置里有“通知”一行（`home/MeTab.tsx` 的 `NotifyRow`）：显示权限状态，点了问权限，登录着的话把玩家页的订阅存到账号上；被拒绝时写怎么到系统设置里打开，iPhone 没添加到主屏幕时打开添加教程。
- `src/tutorial/` 新手教程（动手的一步圈的地方被别的页面整个盖住时放开整个屏幕，免得点错打开别的设置页就卡住；换步骤、“帮我做”时 `closePanels` 连私信和夜晚顺序里的设置页一起关）：开头选“举设备给玩家看”或“玩家用手机接收信息”两条路线，步骤在 `demo.ts`（共用的步骤只写一份，联机路线在 `phoneRoute` 里插入和替换）。说明卡片有“上一步”（进入每一步时 `captureDemo` 存一份魔典、配版和手机面板的状态，退回时恢复再 prepare；演示房间不退回）；只看不做的介绍（计时器、局势和相克、传奇角色、AI 说书、角色能力）放在主线最后，标 `extra`，主线最后一步有“继续了解”和“完成”（`branch`），步数分开数。教程文字用书面的说法（2026-12-11 用户要的）。
- 滑动返回（浏览器的返回键）只退一层（2026-12-22 用户要的，以前在剧本库里点开一份剧本，一滑就回了首页）：主网站里盖在同一个网址上的层（一份剧本、反馈、剧本图、AI 选、上传、图片生成、我的战绩和里面的一局、好友、成就、说书记录、说书设置、站长后台、年度总结）都用 `ui/backLayer.ts` 的 `useBackLayer(开没开, 关掉)`，开着时多一条历史，滑回去就是关最上面那一层，和左上角的“返回”一样。主网站里加新的层时也要写上这一句。`HomeApp.tsx` 和玩家页的 `player/boot.tsx` 调了 `startBackLayers()`（玩家页 2026-12-22 加的），魔典、工坊里用同一个组件时它什么都不做；自己 `pushState` 换栏以后要叫一次 `syncBackLayers()`。规则页的章节网址自己会变，不用它。
