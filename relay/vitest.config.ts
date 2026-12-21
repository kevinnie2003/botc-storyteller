// 中转的自动测试：在本机模拟的 Workers 运行环境里开房间、连 WebSocket（npm test）
import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'
import { TEST_APP_CLIENT_ID, TEST_APPLE_ID, TEST_CLIENT_ID, TEST_PUBLIC_JWKS } from './test/googleTestKey'

export default defineConfig({
  plugins: [cloudflareTest({
    wrangler: { configPath: './wrangler.jsonc' },
    // AI（转文字）是远程绑定，测试里不连 Cloudflare，接口用 ASR_FAKE 假装转好了
    remoteBindings: false,
    // Google 登录、通过 Apple 登录：测试里用自己的密钥假装是 Google、Apple（Google 有网页和 App 两个客户端 ID）
    // BACKUP：线上还没绑 R2，测试里先模拟一个，测备份和恢复
    miniflare: { r2Buckets: ['BACKUP'], bindings: { GOOGLE_CLIENT_ID: `${TEST_CLIENT_ID},${TEST_APP_CLIENT_ID}`, GOOGLE_TEST_JWKS: JSON.stringify(TEST_PUBLIC_JWKS), APPLE_CLIENT_IDS: TEST_APPLE_ID, APPLE_TEST_JWKS: JSON.stringify(TEST_PUBLIC_JWKS), ADMIN_TOKEN: 'test-admin', RESEND_API_KEY: 'test-key', ASR_FAKE: '1' } },
  })],
})
