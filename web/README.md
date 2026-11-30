# 说书人 网页版

在线使用：https://kevinnie2003.github.io/botc-storyteller/

最早是从原版 iPad app（[txstc55/storytellerplus](https://github.com/txstc55/storytellerplus)）移植过来的，大屏上的界面和交互和原版一致，之后加了手机布局、说书人联机等功能。用浏览器打开就能用，可以“添加到主屏幕”全屏使用，打开过一次之后断网也能用。

## 发布

main 分支上 `web/` 有改动时，GitHub Actions 会先跑 lint 和规则测试，再打包并发布到 GitHub Pages（`.github/workflows/deploy.yml`）。

## 开发

```bash
npm install
npm run dev      # 开发服务器
npm run build    # 打包到 dist/
npm test         # 游戏规则的自动测试（src/game/rules.test.ts）
npm run lint     # oxlint
```

移植时的对照规则和各模块说明见 [PORTING.md](PORTING.md)。
