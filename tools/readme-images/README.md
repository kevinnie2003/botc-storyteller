# README 图片和图标

生成 `docs/images/` 里的 README 图，以及网站用的图标。脚本用本机装的 Google Chrome（`channel: 'chrome'`），Windows 和 Mac 都能跑；没装 Chrome 的机器用 `CHROME_PATH=浏览器路径` 指定一个 Chromium。

```bash
cd tools/readme-images
npm install
```

## 截图和排版

1. 另开一个干净的网页开发服务器和本地中转（别用正在开发的那个，热更新会让脚本拿到另一份状态）：

   ```bash
   cd web && npx vite --port 5190 --strictPort
   cd relay && npm run dev
   ```

2. 拍截图，两个脚本各拍一半，截图存在 `shots/`：
   - `node site.mjs` 拍主网站：首页（电脑和手机）、剧本库、剧本工坊（宽屏两栏和三张剧本图）、社区、新手规则、选教程的卡片、玩家演示房间（每一步一张 `tour-*.png`，挑着用）、“我的”和加到主屏幕的教程。`ONLY=home,maker` 只拍这几组（home、library、maker、community、learn、tour、me）。
   - `node shots.mjs` 拍对局：用《暗流涌动》排一个固定的 8 人板子，开房间、让机器人和两个玩家页面入座，依次拍选座位、首夜、白天（含录公聊）、联机面板、玩家手机、结束游戏和复盘（含“公聊”分页）、看表现、查战绩。拍战绩时要等礼炮放完，会停 30 秒。
3. 排成 README 用的图：`node compose.mjs`，输出到 `docs/images/`。只想重做某一张就带文件名，比如 `node compose.mjs start.jpg`。

英文版：命令前加 `README_LANG=en`（`README_LANG=en node site.mjs`、`README_LANG=en node shots.mjs`、`README_LANG=en node compose.mjs`）。浏览器语言设成 en-US，对局用 `web/public/grimoire/demo-trouble-brewing-en.json`，截图存在 `shots-en/`，图输出到 `docs/images/en/`，文件名和中文版一样。

### 数据从哪来

- 剧本库、角色总表：本地中转的剧本库是空的。`fake.mjs` 的 `liveLibrary` 拦下网页发给 `localhost:8787/library…` 的 GET，转去线上 https://api.tridentbotc.com 取（只读，`LIBRARY_URL` 能换）；POST（开过几局的计数、反馈、上传）一律拦掉，不往线上记。
- 拍到的剧本都用过客的（没有版权问题）：剧本库点开的是《死有对证》，剧本工坊里改的是《逆流而下》，最近用过、收藏和社区里分享的是《军团征兵》《天外来客》《血染阿瓦隆》。编号写在 `site.mjs` 开头。
- 账号、社区：没法真的登录，`fake.mjs` 的 `fakeAccount` 拦下 `/me…` 和 `/community…`，喂造好的账号（2号 小红）、49 局战绩加上这一局（`statsPlays`）、好友和社区帖子（周五晚上组局、分享一局暗流涌动、推荐剧本、问规则，站长叫小鸭鸭）。返回里照线上一样不带别人的账号编号。站长接口一律 403，不拍站长后台。
- 截图里的房间号只用字母：开出带数字的房间号就关掉重开。

造的对局里不给任何座位发酒鬼牌（酒鬼是“是酒鬼”标记），外来者用管家。

手机说书是主力，所以说书人这边几乎都拍手机（`shots.mjs` 拍到这几张时把窗口换成手机大小再换回来），平板只拍一张（`tablet.jpg`），电脑只拍主网站的首页、剧本工坊和新手规则。卡片、圆桌、名册三种摆法（`grimoire.jpg`）也在开着房间的那一局里拍，座位下面有昵称。几处不在那一局里拍：配版选牌页另开一个还没发角色的局拍；`choose.jpg` 中间那台手机另开一个《梦殒春宵》房间拍麻脸巫婆选一人一角色（暗流涌动里没人夜里选角色）。英文版用只写 id 的官方剧本；中文的梦殒春宵剧本不在仓库里，从本机 iCloud 的 `血染钟楼剧本JSON/官方已发行剧本/#梦殒春宵.json` 读，别的位置用 `SV_SCRIPT=路径` 指定，没有这个文件那一张会拍失败（其他照常）。

只改了一部分界面时，只重拍、重排受影响的那几张，别整套重来。

网页用的是系统字体（SF 圆体、苹方），标题用 SF 圆体和圆体（Yuanti SC），Mac 上拍出来就是这样。不是 Mac 的机器（Windows、Linux、云端）上，`appleFonts.mjs` 往页面里换上长得像的开源字体：英文 Nunito（`npm install` 时装好）、中文思源黑体（Noto Sans CJK SC，系统要装）、等宽 JetBrains Mono；`compose.mjs` 的标题在没有圆体时用有爱圆体（Nowar Rounded CN，要自己装进系统字体）。看着接近，但不完全一样。Mac 上不换，想在 Mac 上也换就加 `APPLE_LIKE_FONTS=1`。

## 图标

图标的源文件是 `docs/icon/h-site.svg`，全站只用这一个。改完 SVG 后运行：

```bash
node icons.mjs
```

会重新生成 `web/public/` 下的 `icon-192.png`、`icon-512.png`、`icon-maskable-512.png`、`apple-touch-icon.png`、`favicon.png`，以及 README 顶上的圆角 `docs/images/icon.png`。
