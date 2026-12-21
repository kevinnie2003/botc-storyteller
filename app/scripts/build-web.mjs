// 打包 web/ 的网页放进 app/www，App 里本地加载（不是打开网址）。
// 中转默认连线上的 https://api.tridentbotc.com，和网页互通；本机测试用 RELAY=http://localhost:8787 npm run web
// （安卓模拟器先 adb reverse tcp:8787 tcp:8787，见 README.md）
import { execSync } from 'node:child_process'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..', '..')
const relay = process.env.RELAY || 'https://api.tridentbotc.com'
// AI=off 打一个没有 AI 功能的版本（入口全都不显示，见 web/src/ai/enabled.ts）；不写就是完整版
const ai = process.env.AI === 'off' ? 'off' : 'on'
execSync('npx vite build --outDir ../app/www --emptyOutDir', {
  cwd: resolve(root, 'web'),
  stdio: 'inherit',
  env: { ...process.env, VITE_RELAY_URL: relay, VITE_AI: ai },
})
console.log(`\nwww 好了，中转：${relay}${ai === 'off' ? '，没有 AI 功能' : ''}`)
