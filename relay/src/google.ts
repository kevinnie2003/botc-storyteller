// 验证“用 Google 账号登录”拿到的 ID token（一个 Google 签名的 JWT）：签名、签发方、接收方（我们的客户端 ID）、有效期。
// 客户端 ID 可以是逗号隔开的几个：网页一个，iOS、安卓 App 的原生登录各一个（wrangler.jsonc 的 GOOGLE_CLIENT_ID）。
// 公钥从 Google 取（https://www.googleapis.com/oauth2/v3/certs），缓存一小时；测试时用环境变量 GOOGLE_TEST_JWKS 里的公钥
import { idList, verifyIdToken } from './jwt'

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs'
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com'])

/** email：这个邮箱确定归他时才有（见 ownEmail） */
export interface GoogleProfile { sub: string; name: string; email?: string }

/**
 * 邮箱是不是确定归这个 Google 账号：Gmail，或者学校、公司用 Google 管理的邮箱（有 hd）。
 * 拿别家邮箱注册的 Google 账号，邮箱后来可能换了主人，不能拿来认账号（Google 的文档也这么说）
 */
function ownEmail(c: { email?: string; email_verified?: boolean; hd?: string }): string {
  return c.email_verified === true && c.email && (c.hd || /@gmail\.com$/i.test(c.email)) ? c.email : ''
}

/** 验证通过返回 Google 账号的固定编号和名字，不通过返回 null */
export async function verifyGoogleToken(token: string, clientId: string, testJwks?: string): Promise<GoogleProfile | null> {
  const claims = await verifyIdToken<{ iss?: string; aud?: string; exp?: number; sub?: string; name?: string; given_name?: string; email?: string; email_verified?: boolean; hd?: string }>(
    token, { keysUrl: CERTS_URL, issuers: ISSUERS, audiences: idList(clientId), testJwks },
  )
  if (!claims) return null
  const email = ownEmail(claims)
  return { sub: String(claims.sub), name: String(claims.name ?? claims.given_name ?? ''), ...(email ? { email } : {}) }
}
