---
paths:
  - "relay/wrangler.jsonc"
  - "relay/src/{daily,admin,owner,community}.ts"
  - ".github/**"
  - "web/wrangler.jsonc"
  - "web/www/**"
---

# 部署和运维

- 改了 `relay/`，或中转引用的 `web/src/{net,game,account,i18n}/`，会先部署中转，成功了才发布网页。
- 中转有新旧两个地址，旧的 workers.dev 还有人在用，不能关。
- Cloudflare 没有花费上限，收费的服务都要在代码里自己限量。
- 管理接口用 curl 调（Python 的 urllib 会回 403），口令在 `relay/.admin-token`。改不回来的操作（删一局、恢复备份）不放进站长后台。
- 中转的 `Community` 类不能删，站长是谁存在里面。社区的代码在分支 `archive/community`。
- 旧网址 kevinnie2003.github.io/botc-storyteller 的跳转页和清旧缓存的 `sw.js` 在个人主页仓库 `kevinnie2003.github.io` 的 `botc-storyteller/`，都不能删。
- 仓库以前叫 botc-storyteller，不要再建同名的仓库，不然 GitHub 不再把旧链接转过来，旧网址也会被它占掉。
- Cloudflare 的 “Always Use HTTPS” 不要关。
