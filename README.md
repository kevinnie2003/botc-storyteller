<p align="center">
  <img src="docs/images/icon.png" width="128" alt="三叉戟图标" />
</p>

<h1 align="center">三叉戟·血染钟楼万能工具</h1>

<p align="center">线下玩《血染钟楼》的一整套网页工具：说书人用手机带局，玩家用手机收夜晚信息，上千份剧本随便挑，自己做剧本、学规则、约人开局也都在这里。</p>

<p align="center">
  <a href="https://tridentbotc.com/"><b>打开 tridentbotc.com</b></a>
  &nbsp;·&nbsp;
  <a href="README.en.md">English</a>
</p>

![三叉戟](docs/images/home.jpg)

打开网址就能用，手机、平板、电脑都行，不用下载。首页上面两块：玩家输房间号进房间，说书人点“开始说书”挑剧本开局。

## 说书人

### 手机就是魔典

一只手就能带完一局：上面是座位，下面是夜晚顺序或提名投票。座位可以摆成卡片、圆桌或名册，点角色名看能力，大部分操作都能撤销。

![手机就是魔典](docs/images/grimoire.jpg)

### 开局

在剧本库里挑一份，或者导入剧本 JSON、拍张剧本图让 AI 读出来。自己配版或者让 AI 配，再把手机递给玩家抽，也可以一键随机发。

![开局](docs/images/start.jpg)

### 夜晚

夜晚顺序只列在场的角色，点一行就唤醒，提醒标记、中毒醉酒一眼看得到。首夜的爪牙和恶魔信息按场上情况写好，罂粟种植者、疯子、魔术师这些都考虑到了。

![夜晚顺序](docs/images/night.jpg)

平板和电脑上，座位、夜晚顺序和投票摆在同一屏。

![平板和电脑](docs/images/tablet.jpg)

### 三叉戟联机

开一个房间，玩家用手机输入房间号入座。夜里的信息、要选的人直接发到玩家手机上，不用闭眼睁眼，也不怕场外。白天的提名投票照旧在桌上进行。

![三叉戟联机](docs/images/online.jpg)

“让他选”可以设选几个人、几个角色，能不能选自己、选死人，默认按能力猜好。玩家选完，魔典上一点就加上对应的标记。

![夜里选人](docs/images/choose.jpg)

私信列表里有每个座位的往来和群聊，点常用词块拼一句话就能发。

![私信](docs/images/whisper.jpg)

### 录公聊

白天点一下麦克风，公聊每 30 秒转一段文字存进这一局，复盘时能翻，AI 复盘也会参考。手机上不留录音，录之前记得告诉大家。

![录公聊](docs/images/record.jpg)

### 结束和复盘

点结束游戏选胜利方，每个玩家手机上都显示输赢和复盘时间线，大家评 MVP、给说书人点赞点踩。整局自动存档，登录后同步到云端，换设备也能接着带。

![结束和复盘](docs/images/ending.jpg)

## 玩家

### 收信息、记笔记

入座后夜里看手机选人、收信息，长按才显示自己的角色。笔记只存在自己手机上，可以打字，也可以在座位圆盘上标谁像好人、谁报了什么身份。

![玩家收信息](docs/images/player-night.jpg)

![记笔记](docs/images/player-day.jpg)

### 看表现、查战绩

结算页按每一夜、每一天列出自己做了什么，全场一张图看完。登录后每局自动记战绩，有胜率、MVP 和两百多个成就。

![看表现](docs/images/perf.jpg)

![查战绩](docs/images/stats.jpg)

### 我的

头像、战绩、好友和通知都在“我的”。一起玩过的人自动加成好友，好友在哪个房间点一下就能进。

![我的](docs/images/me.jpg)

## 做剧本的

### 剧本库

上千份剧本，官方的、比赛的、大家上传的都有。能按剧本名、作者、角色搜，按特点和用了哪一套角色筛；点开先看全部角色，可以收藏、分享链接，登录后能上传自己的。不知道玩什么就点“AI 选”。

![剧本库](docs/images/library.jpg)

### 角色大全

搜一个角色，看能力、夜晚怎么唤醒、相克，还有哪些剧本用到它。对局里不认识的角色，在“全部角色能力”里点一下也能看。

### 剧本工坊

不用写 JSON：从角色总表里挑角色，或者自己写原创角色，夜晚顺序拖一拖就排好。做好能直接开局、导出 JSON、上传到剧本库。

![剧本工坊](docs/images/maker.jpg)

### 剧本图

经典样式的剧本图，七种配色、九种标题。剧本工坊里做的、剧本库里的、手上只有 JSON 的都能直接生成。

![剧本图](docs/images/sheets.jpg)

手上只有剧本图的，用“图片生成剧本”拍一张，AI 照着图抄出角色和能力，库里有的角色自动补上图标和夜晚提示。

## 新人

新手规则一共九章，每章配能动手点的小例子，最后有小测验。

![新手规则](docs/images/learn.jpg)

想先试试的，玩家有演示房间，说书人有演示小镇，都在真界面上一步一步带着点，不连网，不留下东西。

![先试一遍](docs/images/tutorial.jpg)

## AI 功能

AI 用你自己的 Key：在设置里选提供商，填 Key 和模型，支持 Claude、DeepSeek、OpenAI、Gemini、OpenRouter 以及 OpenAI 兼容的接口。Key 只存在这个浏览器里，不上传；只有开着联机房间、用自己的 OpenAI Key 录音转文字时，Key 会暂存在这个房间里，房间删除时一起删掉。不填也能用除 AI 以外的所有功能。

- **AI 配版**：按剧本和人数直接在牌上选好，也可以先点几张让它补齐，写一句“换掉酒鬼”只改那一张，自己配的也能请它点评。抽完还能补上醉酒、红鲱鱼、恶魔伪装。
- **AI 说书**：局中随时问，它会看魔典、整局记录、录音和群聊的文字回答，要给玩家看的话点一下就能发到他手机。
- **夜晚信息**：开着联机房间时，每晚自动写好该告诉每个人的话，标明真假和原因（比如“涡流在场，但 5号僧侣保护了他”），看过再点发送。
- **AI 复盘**：结束后生成一张复盘长图，有关键转折和双方 MVP。说书人没设 AI 时，玩家也能用自己的 Key 代替生成。
- **AI 选剧本**：写一句想玩什么样的，从上千份里挑三份并说明理由。
- **图片生成剧本**：拍张剧本图，读出角色、能力和夜晚顺序。
- **剧本工坊里的 AI**：照能力补夜晚提示和标记，用 OpenAI 的 Key 画图标和 logo。

## 其他

- **加到主屏幕**：手机上可以把网站加到主屏幕，像 app 一样全屏打开，能收通知，没结束的房间、没带完的局会直接接上。首页第一次打开时有步骤。
- **账号**：用 Google 账号或邮箱验证码登录。说书人的存档和 AI 复盘自动同步，当玩家时记战绩。不登录也能用，账号随时能删。
- **断网可用**：打开过一次以后，不开房间带局不用网络。
- **中英文**：界面默认中文，在“我的”里能换成 English。

## 开发

- `web/`：网页（Vite + React），推到 main 后自动发布。说明见 [web/README.md](web/README.md)。
- `relay/`：联机中转和账号，跑在 Cloudflare Workers 上。说明见 [relay/README.md](relay/README.md)。
- `tools/readme-images/`：这份 README 的截图脚本。

## 致谢

本项目最早参考 [txstc55](https://github.com/txstc55) 的 [storytellerplus](https://github.com/txstc55/storytellerplus)（说书人普拉斯，iPad app）制作，在此感谢。

之前的网页版仓库是 [kevinnie2003/storytellerplus](https://github.com/kevinnie2003/storytellerplus)，以前的网址会自动跳到这里。

英文版的官方角色文字和图标来自 The Pandemonium Institute 公开给社区工具作者的资源（[botc-release](https://github.com/ThePandemoniumInstitute/botc-release)），按 [Community Created Content Policy](https://bloodontheclocktower.com/pages/community-created-content-policy) 使用。

成就徽章的图标来自 [game-icons.net](https://game-icons.net)，作者是 Lorc、Delapouite 等，按 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) 使用。

剧本图的字体是思源宋体（Noto Serif SC，Google 和 Adobe）和标题用的马善政毛笔楷书、站酷小薇、志莽行书、站酷庆科黄油体、龙藏体、站酷快乐体（都来自 [Google Fonts](https://fonts.google.com)），都按 [SIL Open Font License 1.1](https://openfontlicense.org) 使用。剧本图的版式照 [botc-script-sheet](https://github.com/kevinnie2003/botc-script-sheet) 经典风格。

本项目沿用原项目的 [CC BY-NC 4.0](LICENSE) 协议：可以分享和修改，但要署名，不能用于商业用途。

## 免责声明 / Disclaimer

- 本应用为非官方第三方工具，与 Blood on the Clocktower 及其官方制作方无任何隶属、授权、赞助或认可关系。
- 本应用仅用于个人娱乐和教学目的，旨在帮助线下游戏的顺利进行，不得用于任何商业用途。
- 应用中所使用的游戏名称、图像、角色及其他相关素材，其版权和商标归原版权方所有。
- 为了能读官方英文剧本，本应用内置了 TPI 公开给社区工具作者的英文角色文字，除此之外不包含游戏素材。所有图像均通过网络从原始来源加载，仅在运行时显示。为了断网时也能显示，图标会缓存在本机，不会分发这些文件。README 里的截图仅用于说明和演示。
- 所有素材的使用仅用于说明、演示和非营利目的，符合合理使用（Fair Use）原则。
