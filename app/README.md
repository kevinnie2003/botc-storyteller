# 三叉戟 App（iOS、安卓）

用 Capacitor 把 `web/` 的网页打包进 App：程序文件放在 App 里本地加载，不是打开网址。界面、功能和网页是同一份代码，连同一个中转（https://api.tridentbotc.com），账号、存档、战绩、房间都互通，App 里的说书人能和网页玩家一起玩，反过来也一样。

## 怎么跑

```bash
cd app && npm install
npm run web                 # 打包网页到 www/，连线上中转
npx cap sync                # 拷进 iOS、安卓工程，装好原生插件
npx cap open ios            # 用 Xcode 打开（或 npm run ios）
npx cap open android        # 用 Android Studio 打开（或 npm run android）
```

没有 AI 功能的版本：`AI=off npm run web`。AI 说书、AI 配版、AI 复盘、AI 选剧本、图片生成剧本、剧本工坊的 AI 补全和画图、AI Key 设置这些入口都不显示，就像没有这个功能（`web/src/ai/enabled.ts` 的 `AI_ON`，加 AI 入口时记得看它）；别人生成的复盘照样能看。不写就是完整版，网页一直是完整版。

本机测试连本地中转：先 `cd relay && npm run dev`，再 `RELAY=http://localhost:8787 npm run web && npx cap sync`。安卓模拟器要先 `adb reverse tcp:8787 tcp:8787`，模拟器里的 localhost 才是电脑；debug 版允许 http（`android/app/src/debug/AndroidManifest.xml`），正式版只能 https。

命令行打包：iOS 用 `xcodebuild -project ios/App/App.xcodeproj -scheme App -sdk iphonesimulator build`；安卓要 JDK 21（`brew install openjdk@21`），`cd android && JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home ./gradlew assembleDebug`。

图标和启动图从 `docs/icon/h-site.svg` 生成：`node scripts/icons.mjs`（用 `tools/readme-images` 里的 playwright-core 和本机 Chrome）。

## 和网页不一样的地方

- 几个页面（`/`、`/grimoire/`、`/online/`、`/maker/`）在 App 里也是几个网址：Capacitor 默认把没有扩展名的路径都当成首页，所以 iOS 换了路由（`ios/App/App/CapacitorView.swift` 的 `TridentRouter`），安卓换了 WebViewClient（`MainActivity.java` 的 `TridentWebViewClient`），`/online/` 读 `online/index.html`。
- 网页那边按 `window.Capacitor` 认出在 App 里（`web/src/native.ts`），不引用 `@capacitor/core`，网页什么都不多下载：
  - 没有“加到主屏幕”的教程，不注册 service worker，不检查“有新版本”（App 的更新走商店）。
  - 打开 App 像从主屏幕打开网页一样，坐在没结束的房间里就进玩家页，有没带完的局就进魔典（`appJustOpened`）。
  - `navigator.share` 换成系统分享，`<a download>` 存图改成分享（面板里有“存储图像”），屏幕常亮用 KeepAwake，选人、投票、“下一个”轻震一下。
  - 分享出去的链接写 https://tridentbotc.com/…（`site.ts` 的 `shareURL`），不是 App 里的本地地址。
  - 通知走 Firebase Cloud Messaging，Google、Apple 登录用系统的（见下面）。装好插件前 App 里只有邮箱登录，通知写“这个版本的 App 还收不了通知”。
- iOS 的网页从状态栏下面开始、底下铺到底，键盘弹出时不缩小网页（`App.swift`），和 Safari 里从主屏幕打开的一样。
- 安卓弹键盘时 Capacitor 会把网页压扁（改 `windowSoftInputMode` 没用，SystemBars 自己垫高度），所以键盘弹着时藏起底部标签栏（`native.ts` 的 `watchAndroidKeyboard`，带 `hide-on-keyboard` 的栏），看起来和 Chrome 一样被键盘盖住。
- 点 tridentbotc.com 的链接（房间、剧本、帖子、好友）直接打开 App 里同一个页面（`native.ts` 的 `openSiteLinks`，iOS 的 `App.entitlements`、安卓 manifest 里的 intent-filter）。网站上还要放两个文件才生效，见下面。
- 第一次用 AI 功能前弹一次说明，讲清楚发给哪家、发什么，同意了才发（`web/src/ai/consent.ts`，网页也一样，苹果审核 5.1.2 要求）。
- iOS 的隐私清单是 `ios/App/App/PrivacyInfo.xcprivacy`：不跟踪，收集邮箱、名字、账号编号、推送编号、存档和社区内容（都是为了功能）、录音（转完就扔）、报错。装了 Firebase 插件后它们自带一份，不用改这个。

## 还要用户做的（上架前）

1. **Firebase 项目**（推送）：在 Firebase 后台建项目（最好直接加在现有的 Google Cloud 项目 storyteller-login 上，Google 登录的客户端就在同一个项目里），加 iOS（Bundle ID `com.tridentbotc.app`）和安卓（包名同上）两个应用，下载 `GoogleService-Info.plist` 放进 `ios/App/App/`、`google-services.json` 放进 `android/app/`。苹果开发者后台建 APNs 密钥（.p8）传到 Firebase。然后 `npm install @capacitor-firebase/messaging firebase && npx cap sync`，Xcode 里给 App 加 Push Notifications 和 Background Modes › Remote notifications。
   中转那边：Firebase 后台“服务账号”生成私钥 JSON，`cd relay && npx wrangler secret put FCM_SERVICE_ACCOUNT` 把整个 JSON 贴进去。中转已经会发（`relay/src/push.ts`），订阅是 `fcm:<token>`，和网页推送存在同一张表里。
2. **Google、Apple 登录**：`npm install @capacitor-firebase/authentication && npx cap sync`，`capacitor.config.json` 的 plugins 里加 `"FirebaseAuthentication": { "skipNativeAuth": true, "providers": ["google.com", "apple.com"] }`（只拿 ID token 交给我们的中转，不登录 Firebase）。
   - Google：Google Cloud 项目 storyteller-login 里建 iOS 客户端（Bundle ID 同上）和安卓客户端（填 debug、正式签名的 SHA-1），iOS 客户端 ID 加到 `relay/wrangler.jsonc` 的 `GOOGLE_CLIENT_ID`（逗号隔开，中转都认），iOS 的反向客户端 ID 写进 Info.plist 的 URL Types。
   - Apple：苹果开发者后台给 App ID 开 Sign in with Apple，Xcode 里加这个 Capability；`relay/wrangler.jsonc` 的 vars 加 `"APPLE_CLIENT_IDS": "com.tridentbotc.app"`。中转已经能验证（`relay/src/apple.ts`，`POST /auth/apple`、`/me/apple`）；Apple 给的真实邮箱和同一个邮箱的账号算同一个，“隐藏邮箱”不算。审核要求有 Google 登录就要有 Apple 登录，所以 iOS 上两个一起出。
3. **商店**：苹果开发者账号（每年 99 美元）、Google Play 开发者账号（一次 25 美元）；隐私政策网址用 https://tridentbotc.com/privacy（已经写了 App、AI、录音、Apple 登录）；隐私清单已经有了；麦克风权限的说明已经写在 Info.plist。商店的“隐私营养标签”照 `PrivacyInfo.xcprivacy` 填。账号删除网页里已经有（审核要求 App 里能删账号）。
4. **知识产权**：名字、角色图标、“血染钟楼 / Blood on the Clocktower”这些字样，审核（App Store 5.2）可能要 TPI 或集石的授权证明，原生写也绕不开，要用户自己去问。
5. **链接打开 App**：把 `well-known/` 里两个文件填好放到网站的 `web/public/.well-known/`：`apple-app-site-association` 的 `TEAMID` 换成苹果开发者账号的 Team ID，`assetlinks.json` 填 Play 管理中心“应用签名”里的 SHA-256 指纹（本机测试再加一行 debug 签名的）。`apple-app-site-association` 没有扩展名，要在 `web/public/_headers` 里给它 `Content-Type: application/json`。苹果后台的 App ID 要开 Associated Domains。
6. **国内安卓**：没有 Google 服务的手机收不到 FCM，要接极光推送或各家厂商通道，另外做。

## 以后可以做

- 热更新：现在网页改了要重新上架才更新；可以接 Capgo 这类在线更新（只能更新网页部分，苹果允许）。
