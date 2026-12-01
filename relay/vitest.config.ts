// 中转的自动测试：在本机模拟的 Workers 运行环境里开房间、连 WebSocket（npm test）
import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' } })],
})
