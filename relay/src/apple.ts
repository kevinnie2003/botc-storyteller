// 验证“通过 Apple 登录”拿到的 identity token（Apple 签名的 JWT）：iOS App 里有 Google 登录，就必须有它（App Store 审核指南 4.8）。
// 接收方是 App 的 Bundle ID（com.tridentbotc.app），网页以后要用的话再加 Services ID，都写在 wrangler.jsonc 的 APPLE_CLIENT_IDS（逗号隔开）。
// 公钥从 https://appleid.apple.com/auth/keys 取；测试时用环境变量 APPLE_TEST_JWKS 里的公钥
import { idList, verifyIdToken } from './jwt'

const KEYS_URL = 'https://appleid.apple.com/auth/keys'
const ISSUERS = new Set(['https://appleid.apple.com'])

/** email：Apple 给的真实邮箱，验证过的才有；“隐藏邮箱”（privaterelay.appleid.com 的转发地址）不算，不拿来认账号 */
export interface AppleProfile { sub: string; email?: string }

const yes = (v: unknown) => v === true || v === 'true'

export function appleEmail(c: { email?: string; email_verified?: unknown; is_private_email?: unknown }): string {
  if (!c.email || !yes(c.email_verified) || yes(c.is_private_email) || /@privaterelay\.appleid\.com$/i.test(c.email)) return ''
  return c.email
}

/** 验证通过返回 Apple 账号的固定编号（和 App 的开发者团队绑定），不通过返回 null */
export async function verifyAppleToken(token: string, clientIds: string, testJwks?: string): Promise<AppleProfile | null> {
  const claims = await verifyIdToken<{ iss?: string; aud?: string; exp?: number; sub?: string; email?: string; email_verified?: unknown; is_private_email?: unknown }>(
    token, { keysUrl: KEYS_URL, issuers: ISSUERS, audiences: idList(clientIds), testJwks },
  )
  if (!claims) return null
  const email = appleEmail(claims)
  return { sub: String(claims.sub), ...(email ? { email } : {}) }
}
