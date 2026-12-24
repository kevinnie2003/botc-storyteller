---
paths:
  - "web/src/account/**"
  - "web/src/net/{account,accountSync,playDetail,playMetrics}.ts"
  - "web/src/game/{cloudSync,persistence,savedBy}.ts"
  - "relay/src/{accounts,accountRoutes}.ts"
---

# 账号、同步、战绩、成就

- 邮箱只发给本人，账号编号不给别的用户。好友看不到单局复盘和同桌是谁，要在中转里就不给，不能只在界面上藏。
- 旧的存档不能盖掉新的，没结束的不能盖掉结束了的。换了账号登录，另一个账号的局先问再传。
- 战绩按结束那一刻的座位记，结束后才坐下的不算。
- `playMetrics.ts` 加了新的项，把 `PERF_VERSION`、`HOSTED_VERSION` 加一，旧战绩才会重算。
- `achievements.ts`、`stats.ts` 中转也用，不能引用 React 和界面，算时间用 `localTime`。
- 改了成就，在 `web` 跑 `npx vitest run -u` 更新 `docs/achievements.md`。分级的一律四级，门槛最多 100。加了角色成就要写进 `badgeLook.ts` 的 `TEAM_IDS`。
- 头像的编号不能改，只往后加。
- 年度总结明年要改 `REVIEW_YEAR`、`REVIEW_OPENS` 和 `relay/wrangler.jsonc` 里那条 cron。
