// 验证“用 Google 账号登录”拿到的 ID token（一个 Google 签名的 JWT）：签名、签发方、接收方（我们的客户端 ID）、有效期。
// 公钥从 Google 取（https://www.googleapis.com/oauth2/v3/certs），缓存一小时；测试时用环境变量 GOOGLE_TEST_JWKS 里的公钥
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

interface Jwk extends JsonWebKey { kid?: string }
let cached: { keys: Jwk[]; until: number } | null = null

async function googleKeys(testJwks?: string): Promise<Jwk[]> {
  if (testJwks) return (JSON.parse(testJwks) as { keys: Jwk[] }).keys
  if (cached && cached.until > Date.now()) return cached.keys
  const res = await fetch(CERTS_URL)
  if (!res.ok) throw new Error('取不到 Google 的公钥')
  const keys = ((await res.json()) as { keys: Jwk[] }).keys
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('Cache-Control') ?? '')?.[1] ?? 3600)
  cached = { keys, until: Date.now() + Math.min(maxAge, 6 * 3600) * 1000 }
  return keys
}

function b64urlBytes(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
  return Uint8Array.from(b, (c) => c.charCodeAt(0))
}
const b64urlJSON = <T>(s: string): T => JSON.parse(new TextDecoder().decode(b64urlBytes(s))) as T

/** 验证通过返回 Google 账号的固定编号和名字，不通过返回 null */
export async function verifyGoogleToken(token: string, clientId: string, testJwks?: string): Promise<GoogleProfile | null> {
  if (!token || !clientId) return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  let header: { alg?: string; kid?: string }
  let claims: { iss?: string; aud?: string; exp?: number; sub?: string; name?: string; given_name?: string; email?: string; email_verified?: boolean; hd?: string }
  try {
    header = b64urlJSON(parts[0])
    claims = b64urlJSON(parts[1])
  } catch { return null }
  if (header.alg !== 'RS256') return null
  const jwk = (await googleKeys(testJwks)).find((k) => k.kid === header.kid)
  if (!jwk) return null
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))
  if (!ok) return null
  const now = Date.now() / 1000
  if (!claims.iss || !ISSUERS.has(claims.iss) || claims.aud !== clientId || !claims.sub || !claims.exp || claims.exp < now - 60) return null
  const email = ownEmail(claims)
  return { sub: String(claims.sub), name: String(claims.name ?? claims.given_name ?? ''), ...(email ? { email } : {}) }
}
