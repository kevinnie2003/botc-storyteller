// 验证第三方登录给的 ID token（RS256 签名的 JWT）：Google 登录（google.ts）、通过 Apple 登录（apple.ts）共用。
// 公钥从对方取，按网址缓存；测试时用环境变量里的公钥（GOOGLE_TEST_JWKS、APPLE_TEST_JWKS）
interface Jwk extends JsonWebKey { kid?: string }
const cache = new Map<string, { keys: Jwk[]; until: number }>()

async function keysFrom(url: string, testJwks?: string): Promise<Jwk[]> {
  if (testJwks) return (JSON.parse(testJwks) as { keys: Jwk[] }).keys
  const hit = cache.get(url)
  if (hit && hit.until > Date.now()) return hit.keys
  const res = await fetch(url)
  if (!res.ok) throw new Error('取不到登录服务的公钥')
  const keys = ((await res.json()) as { keys: Jwk[] }).keys
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('Cache-Control') ?? '')?.[1] ?? 3600)
  cache.set(url, { keys, until: Date.now() + Math.min(maxAge, 6 * 3600) * 1000 })
  return keys
}

function b64urlBytes(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
  return Uint8Array.from(b, (c) => c.charCodeAt(0))
}
const b64urlJSON = <T>(s: string): T => JSON.parse(new TextDecoder().decode(b64urlBytes(s))) as T

/** 逗号隔开的几个客户端 ID（网页、iOS、安卓各一个）拆成一组 */
export const idList = (ids: string | undefined): string[] => (ids ?? '').split(',').map((s) => s.trim()).filter(Boolean)

/**
 * 签名、签发方、接收方（audiences 里任一个）、有效期都对，返回 JWT 里的内容；不对返回 null。
 * 取不到公钥会抛错，调用的地方接住
 */
export async function verifyIdToken<C extends { iss?: string; aud?: string; exp?: number; sub?: string }>(
  token: string, o: { keysUrl: string; issuers: Set<string>; audiences: string[]; testJwks?: string },
): Promise<C | null> {
  if (!token || !o.audiences.length) return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  let header: { alg?: string; kid?: string }
  let claims: C
  try {
    header = b64urlJSON(parts[0])
    claims = b64urlJSON(parts[1])
  } catch { return null }
  if (header.alg !== 'RS256') return null
  const jwk = (await keysFrom(o.keysUrl, o.testJwks)).find((k) => k.kid === header.kid)
  if (!jwk) return null
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))
  if (!ok) return null
  const now = Date.now() / 1000
  if (!claims.iss || !o.issuers.has(claims.iss) || !claims.aud || !o.audiences.includes(claims.aud) || !claims.sub || !claims.exp || claims.exp < now - 60) return null
  return claims
}
