---
paths:
  - "web/src/{home,learn,tutorial,roles,screens,maker}/**"
  - "web/src/game/{scriptLibrary,librarySets,roleCatalog}.ts"
  - "web/public/**"
  - "web/vite.config.ts"
  - "relay/src/library.ts"
  - "tools/library/**"
---

# 主网站、剧本库、剧本工坊、离线

- `manifest.webmanifest` 的 `id` 不要改，改了装过的会变成另一个 app。
- 根目录的 `sw.js` 范围盖住整个站，只处理主网站的路由，别的一律不碰。页面里用 `offline.ts` 的 `activeWorker(scope)`，不要用 `navigator.serviceWorker.ready`。
- 图标全站只有一个，源文件 `docs/icon/h-site.svg`，用 `tools/readme-images/icons.mjs` 导出。
- 首页的标题字体 `title.woff2` 切过字，改标题要重新切。
- 界面改了位置，新手教程（`tutorial/demo.ts`）圈的地方要跟着看一遍。规则教程强调这是逻辑游戏，不盘场外。
- 相克有两种写法（单独一条 `a jinxed`，和写在角色身上的 `jinxes`），读和写都要顾到。
- 剧本图逐项对齐用户另一个仓库 botc-script-sheet 的 classic。有意不同的不要改回去：logo 放进标题区，夜晚图标大一些，没写作者就不写。
- 往剧本库加了一批剧本以后，跑一次 `tools/library/icons.mjs` 再部署中转。作者不同意公开的，删掉以后还要写进 `import.mjs` 的 `OLD`，不然再导入又回来了。
- 剧本库的“开过 N 局”只算结束了的局，开局不算。剧本评分只有登录了、用它玩完过一局的说书人和玩家能打，一人一票可以改，只公开平均分和人数。
