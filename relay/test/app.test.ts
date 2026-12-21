// iOS、安卓 App 用到的：通过 Apple 登录、App 原生 Google 登录的客户端 ID、App 的推送订阅（FCM）（npm test）
import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { AuthResult, PushSub } from '../../web/src/net/protocol'
import { appleEmail } from '../src/apple'
import { fcmMessage, pushAllowed } from '../src/push'
import { TEST_APP_CLIENT_ID, TEST_APPLE_ID, TEST_CLIENT_ID, TEST_PRIVATE_JWK } from './googleTestKey'

async function call<T = unknown>(path: string, init: { body?: unknown; token?: string } = {}): Promise<{ status: number; body: T }> {
  const res = await exports.default.fetch(`https://relay.test${path}`, {
    method: init.body !== undefined ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  return { status: res.status, body: await res.json() as T }
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const b64json = (v: unknown) => b64url(new TextEncoder().encode(JSON.stringify(v)))
/** 用测试密钥签一个 ID token，假装是 Google 或 Apple */
async function idToken(claims: Record<string, unknown>): Promise<string> {
  const header = b64json({ alg: 'RS256', kid: TEST_PRIVATE_JWK.kid, typ: 'JWT' })
  const now = Math.floor(Date.now() / 1000)
  const payload = b64json({ iat: now, exp: now + 3600, ...claims })
  const key = await crypto.subtle.importKey('jwk', TEST_PRIVATE_JWK, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${payload}`)))
  return `${header}.${payload}.${b64url(sig)}`
}
type Login = AuthResult & { newUser: boolean; error?: string }
const apple = async (claims: Record<string, unknown>, name?: string) =>
  call<Login>('/auth/apple', { body: { credential: await idToken({ iss: 'https://appleid.apple.com', aud: TEST_APPLE_ID, ...claims }), name } })
const google = async (claims: Record<string, unknown>) =>
  call<Login>('/auth/google', { body: { credential: await idToken({ iss: 'https://accounts.google.com', aud: TEST_CLIENT_ID, ...claims }) } })
const id = () => crypto.randomUUID()

describe('通过 Apple 登录', () => {
  it('第一次新建账号（用 App 传上来的名字），再登录还是这个账号', async () => {
    const sub = `a-${id()}`
    const first = await apple({ sub }, '小苹果')
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({ newUser: true, user: { username: '小苹果', apple: true } })
    const again = await apple({ sub }, '改了')
    expect(again.body).toMatchObject({ newUser: false, user: { id: first.body.user.id, username: '小苹果' } })
  })

  it('签发方、接收方、签名不对的不认', async () => {
    expect((await apple({ sub: `a-${id()}`, aud: 'com.example.other' })).status).toBe(400)
    expect((await apple({ sub: `a-${id()}`, iss: 'https://accounts.google.com' })).status).toBe(400)
    const token = await idToken({ iss: 'https://appleid.apple.com', aud: TEST_APPLE_ID, sub: `a-${id()}` })
    expect((await call('/auth/apple', { body: { credential: `${token.slice(0, -4)}AAAA` } })).status).toBe(400)
  })

  it('真实邮箱和同一个邮箱的账号算同一个，隐藏邮箱不算', async () => {
    const email = `p${id().slice(0, 8)}@gmail.com`
    const g = (await google({ sub: `g-${id()}`, name: '小明', email, email_verified: true })).body
    const a = (await apple({ sub: `a-${id()}`, email, email_verified: 'true', is_private_email: 'false' })).body
    expect(a).toMatchObject({ newUser: false, user: { id: g.user.id, apple: true, google: true } })
    const relay = `${id().slice(0, 8)}@privaterelay.appleid.com`
    const hidden = (await apple({ sub: `a-${id()}`, email: relay, email_verified: true, is_private_email: true })).body
    expect(hidden.newUser).toBe(true)
    expect(hidden.user.email).toBeUndefined()
  })

  it('已经有的账号能绑定 Apple，别人的 Apple 账号不能绑', async () => {
    const mine = (await google({ sub: `g-${id()}`, name: '小红' })).body
    const sub = `a-${id()}`
    const bound = await call<{ apple?: boolean }>('/me/apple', { body: { credential: await idToken({ iss: 'https://appleid.apple.com', aud: TEST_APPLE_ID, sub }) }, token: mine.token })
    expect(bound.body.apple).toBe(true)
    expect((await apple({ sub })).body.user.id).toBe(mine.user.id)
    const other = (await google({ sub: `g-${id()}`, name: '小刚' })).body
    const taken = await call<{ error: string }>('/me/apple', { body: { credential: await idToken({ iss: 'https://appleid.apple.com', aud: TEST_APPLE_ID, sub }) }, token: other.token })
    expect(taken.body.error).toBe('这个 Apple 账号已经有另一个账号了')
  })

  it('Apple 的邮箱：没验证过、隐藏邮箱都不拿来认账号', () => {
    expect(appleEmail({ email: 'a@example.com', email_verified: 'true' })).toBe('a@example.com')
    expect(appleEmail({ email: 'a@example.com', email_verified: false })).toBe('')
    expect(appleEmail({ email: 'x@privaterelay.appleid.com', email_verified: true })).toBe('')
    expect(appleEmail({ email: 'a@example.com', email_verified: true, is_private_email: 'true' })).toBe('')
  })
})

describe('App 的 Google 原生登录', () => {
  it('App 的客户端 ID 和网页的都认，别的不认', async () => {
    const sub = `g-${id()}`
    const web = (await google({ sub, name: '小李' })).body
    const app = (await google({ sub, aud: TEST_APP_CLIENT_ID })).body
    expect(app.user.id).toBe(web.user.id)
    expect((await google({ sub, aud: 'someone-else.apps.googleusercontent.com' })).status).toBe(400)
  })
})

describe('App 的推送订阅（FCM）', () => {
  const token = 'dGVzdC10b2tlbi0wMTIw:APA91b-0120_abcdefghijklmnop'
  it('fcm:<token> 的订阅能存，格式不对的不收', () => {
    expect(pushAllowed({ endpoint: `fcm:${token}`, fcm: token, keys: { p256dh: '', auth: '' } })).toBe(true)
    expect(pushAllowed({ endpoint: 'fcm:other', fcm: token, keys: { p256dh: '', auth: '' } })).toBe(false)
    expect(pushAllowed({ endpoint: 'fcm:x', fcm: 'x', keys: { p256dh: '', auth: '' } })).toBe(false)
    expect(pushAllowed({ endpoint: `fcm:${token} bad`, fcm: `${token} bad`, keys: { p256dh: '', auth: '' } } as PushSub)).toBe(false)
  })
  it('登录后能把 App 的订阅存到账号上', async () => {
    const me = (await google({ sub: `g-${id()}`, name: '小王' })).body
    const r = await call<{ ok?: boolean }>('/me/push', { body: { sub: { endpoint: `fcm:${token}`, fcm: token } }, token: me.token })
    expect(r.body.ok).toBe(true)
  })
  it('发给 FCM 的内容：标题、点开去哪、安卓高优先级、iOS 有声音', () => {
    const m = fcmMessage(token, { title: '说书人拍了拍你', body: '', url: '?room=ABCD', tag: 'poke' }).message
    expect(m).toMatchObject({ token, notification: { title: '说书人拍了拍你' }, data: { url: '?room=ABCD', tag: 'poke' }, android: { priority: 'high' }, apns: { payload: { aps: { sound: 'default', 'thread-id': 'poke' } } } })
    expect('body' in m.notification).toBe(false)
  })
})
