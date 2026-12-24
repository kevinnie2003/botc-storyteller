---
paths:
  - "tools/{regress,local-room,readme-images}/**"
  - "web/src/{town,setup,panels,mobile,overlays}/**"
---

# 测试的经验

- 回归流程：在 `web` 里开 `npx vite --port 5190 --strictPort`，在根目录跑 `NODE_PATH=$(npm root -g) node tools/regress/check.cjs`。跑的时候不要改 `web/src`，跑完删掉根目录的 `regress.json`。故意改了存下来的内容，确认没错后用 `UPDATE=1` 更新基准，和代码一起提交。
- 热更新以后，在页面里 `import('/src/...')` 拿到的可能是另一份模块，要直接调模块就另开一个干净的 vite。
- 试联机：本地中转加 `node tools/local-room/bots.mjs <房间号>`，机器人坐 2 号以后。
- AI 用本机假的服务测（localStorage 的 `ai.baseURL.anthropic`），录音、邮箱登录在 `relay/.dev.vars` 写 `ASR_FAKE=1`、`EMAIL_DEV=1`。
- 推送只能用有界面的真 Chrome 或真 iPhone 测。
