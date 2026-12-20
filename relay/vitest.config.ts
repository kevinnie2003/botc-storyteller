// 中转的自动测试：在本机模拟的 Workers 运行环境里开房间、连 WebSocket（npm test）
import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'
import { TEST_CLIENT_ID, TEST_PUBLIC_JWKS } from './test/googleTestKey'

export default defineConfig({
  plugins: [cloudflareTest({
    wrangler: { configPath: './wrangler.jsonc' },
    // Google 登录：测试里用自己的密钥假装是 Google
    // BACKUP：线上还没绑 R2，测试里先模拟一个，测备份和恢复
    miniflare: { r2Buckets: ['BACKUP'], bindings: { GOOGLE_CLIENT_ID: TEST_CLIENT_ID, GOOGLE_TEST_JWKS: JSON.stringify(TEST_PUBLIC_JWKS), ADMIN_TOKEN: 'test-admin', RESEND_API_KEY: 'test-key' } },
  })],
})
