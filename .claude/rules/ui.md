---
paths:
  - "web/src/**/*.tsx"
  - "web/src/theme.css"
  - "web/src/index.css"
  - "web/src/i18n/**"
---

# 界面和中英文

- 改版、画图先出截图给用户看，先手机（375 宽），再大屏。不要往最早参考的那个 iPad app 靠。
- 浅色是暖灰底，深色是纯黑底加不带色偏的深灰卡片，系统圆体。深色下浮在页面上的面板、菜单、弹框加 `st-raised`，不然和背后分不开。选中、主要按钮、强调色一律黑白，按钮和卡片都没有框。酒红、暗金、暖铜、蓝绿、粗黑框、整块饱和的阵营色用户都不要。
- 阵营色只用在字、细框和浅底，从 `game/teams.ts` 拿。爪牙橙、恶魔深酒红，别再调近。`ui/lightVars.ts`、AI 复盘长图、教程封面里各另写了一份，要一起改。
- 大块功能用到才下载：说书人页 `ui/lazyPart.tsx`，玩家页 `player/lazyParts.tsx`。读取中和断网用 `ui/LoadState.tsx`。
- 主网站、玩家页里盖在同一个网址上的层，都要写 `useBackLayer`（`ui/backLayer.ts`），滑动返回才只退一层。
- 要输中文的框用 `ui/PlainTextArea`，截长度用它的 `maxLength`，别在 onChange 里改内容，iPhone 拼字会断。
- 行内文字调淡用 `color-mix(in srgb, currentColor 60%, transparent)`，别用 `opacity`，Safari 会裁掉加粗字的最右一笔。
- 中英文：变量 `t('{n}号', { n })`，单复数 `{n:game|games}`，同一句中文要两种英文写 `t('角色能力##顶栏')`，故意不翻的行尾写 `// i18n-ignore`。剧本 JSON、AI 提示词、`game/builtins.ts` 不翻，存下来或拿来比较的值只在显示时翻。中转的错误文字翻在 `en/relay.ts`。
