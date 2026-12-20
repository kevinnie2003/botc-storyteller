# 三叉戟联机 中转服务

三叉戟联机用的中转服务，跑在 Cloudflare Workers 上。每个房间是一个 Durable Object，存座位、说书人发的信息、玩家的已读和选择，用 WebSocket 推给说书人和玩家。房间一天没人用就自动删掉。

消息格式和网页共用一份：`web/src/net/protocol.ts`。

## 本机开发

```bash
npm install
npm run dev
```

中转跑在 8787 端口。网页（`web/`）在 localhost 上打开时会自动连这个端口。

推送通知要一对 VAPID 密钥：公钥写在 `wrangler.jsonc` 的 `VAPID_PUBLIC`，私钥（JWK 格式）本机放在 `.dev.vars` 里，写成 `VAPID_PRIVATE_JWK='{"kty":"EC",...}'`。没有私钥时只是不推送，其他功能照常。

## 部署

1. 注册一个免费的 Cloudflare 账号。
2. `wrangler.jsonc` 的 `routes` 写的是我们自己的域名 api.tridentbotc.com，换成你在 Cloudflare 上的域名，没有就删掉那一行。然后在这个目录运行 `npx wrangler login` 登录，再 `npm run deploy`。
3. 第一次部署前设置推送私钥：`npx wrangler secret put VAPID_PRIVATE_JWK`，粘贴 JWK。换密钥的话 `VAPID_PUBLIC` 也要一起换，玩家要重新开一次通知。
4. 部署后会得到一个地址，比如 `https://storyteller-relay.<你的子域名>.workers.dev`。把它填到 GitHub 仓库的 Settings → Secrets and variables → Actions → Variables 里，名字叫 `RELAY_URL`，再重新部署一次网页。
5. 之后推到 main 时，`relay/` 有改动会自动部署（`.github/workflows/deploy.yml`）。这需要在 Cloudflare 建一个用“Edit Cloudflare Workers”模板的 API Token（绑了域名的话，Zone Resources 里要选上那个域名），存到仓库 Secrets 的 `CLOUDFLARE_API_TOKEN`，账号 ID 存到 Variables 的 `CLOUDFLARE_ACCOUNT_ID`。
