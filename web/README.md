# 三叉戟魔典 网页版

在线使用：https://kevinnie2003.github.io/botc-storyteller/

给线下《血染钟楼》说书人用的魔典，加上让玩家用手机收信息的“三叉戟联机”。用浏览器打开就能用，可以“添加到主屏幕”全屏使用，打开过一次之后断网也能用。

## 发布

main 分支上 `web/` 有改动时，GitHub Actions 会先跑 lint 和规则测试，再打包发布到 Cloudflare 和 GitHub Pages（`.github/workflows/deploy.yml`）。

## 开发

```bash
npm install
npm run dev      # 开发服务器
npm run build    # 打包到 dist/（tridentbotc.com）
npm run build:old  # 打包到 dist-old/（GitHub Pages 上的旧网址）
npm test         # 游戏规则的自动测试（src/game/rules.test.ts）
npm run lint     # oxlint
```

各模块的说明和开发约定见仓库根目录的 [CLAUDE.md](../CLAUDE.md)。
