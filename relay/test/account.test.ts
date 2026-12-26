// 账号（Google 登录）、说书人存档同步、玩家战绩：在本机模拟的 Workers 里调接口、连房间（npm test）
import { env, exports } from 'cloudflare:workers'
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthResult, ClientMessage, FinalInfo, PlayRecord, ServerMessage, SyncPlan } from '../../web/src/net/protocol'
import { planSync } from '../../web/src/net/accountSync'
import { batchOf } from '../src/daily'
import { HOSTED_VERSION, PERF_VERSION } from '../../web/src/net/playMetrics'
import { TEST_CLIENT_ID, TEST_PRIVATE_JWK } from './googleTestKey'

const BASE = 'https://relay.test'
let n = 0
const uniq = (p = '玩家') => `${p}${Date.now() % 100000}${n++}`

async function call<T = unknown>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<{ status: number; body: T }> {
  const res = await exports.default.fetch(`${BASE}${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
    body: init.body === undefined ? undefined : typeof init.body === 'string' ? init.body : JSON.stringify(init.body),
  })
  const text = await res.text()
  let body: unknown = text
  try { body = JSON.parse(text) } catch { /* 文本 */ }
  return { status: res.status, body: body as T }
}

// ——— 假装是 Google：用测试密钥签一个 ID token ———
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const b64json = (v: unknown) => b64url(new TextEncoder().encode(JSON.stringify(v)))
async function googleToken(claims: Record<string, unknown>, opts: { kid?: string; key?: JsonWebKey } = {}): Promise<string> {
  const header = b64json({ alg: 'RS256', kid: opts.kid ?? TEST_PRIVATE_JWK.kid, typ: 'JWT' })
  const now = Math.floor(Date.now() / 1000)
  const payload = b64json({ iss: 'https://accounts.google.com', aud: TEST_CLIENT_ID, iat: now, exp: now + 3600, ...claims })
  const key = await crypto.subtle.importKey('jwk', opts.key ?? TEST_PRIVATE_JWK, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${payload}`)))
  return `${header}.${payload}.${b64url(sig)}`
}
const googleLogin = async (claims: Record<string, unknown>) =>
  call<AuthResult & { newUser: boolean; error?: string }>('/auth/google', { body: { credential: await googleToken(claims) } })

/** 一个登录好的账号（每次一个新的 Google 账号） */
async function register(name = uniq()) {
  const sub = `g-${crypto.randomUUID()}`
  const r = await googleLogin({ sub, name })
  expect(r.status).toBe(200)
  return { sub, username: r.body.user.username, token: r.body.token, user: r.body.user }
}

describe('邮箱登录', () => {
  type Login = AuthResult & { newUser: boolean; error?: string }
  let mails: { to: string[]; from: string; subject: string; text: string }[] = []
  let fail: { status: number; name: string } | null = null
  beforeEach(() => {
    mails = []
    fail = null
    const real = globalThis.fetch
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) !== 'https://api.resend.com/emails') return real(input as RequestInfo, init)
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-key')
      if (fail) return Response.json({ name: fail.name }, { status: fail.status })
      mails.push(JSON.parse(String(init?.body)))
      return Response.json({ id: 'x' })
    })
  })
  afterEach(() => { vi.restoreAllMocks() })
  const address = () => `p${crypto.randomUUID().slice(0, 12)}@example.com`
  const send = async (email: string, token?: string) => call<{ id: string; error?: string }>(token ? '/me/email' : '/auth/email', { body: { email }, token })
  const codeIn = (i = mails.length - 1) => /\d{6}/.exec(mails[i].subject)![0]
  const login = (id: string, code: string) => call<Login>('/auth/email/verify', { body: { id, code } })
  const byEmail = async (email: string) => { const r = await send(email); return (await login(r.body.id, codeIn())).body }
  /** 当作过了一会儿：把发过的时间往前拨 */
  const later = (email: string, ms: number) => runInDurableObject(env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')), (_, state) => { state.storage.sql.exec('UPDATE email_codes SET at = at - ? WHERE email = ?', ms, email) })

  it('收到验证码，第一次登录新建账号，再登录还是这个账号；用户名里没有邮箱', async () => {
    expect((await call<{ on: boolean }>('/auth/email')).body).toEqual({ on: true })
    const email = address()
    const sent = await send(`  ${email.toUpperCase()} `)
    expect(sent.status).toBe(200)
    expect(Object.keys(sent.body)).toEqual(['id'])
    expect(mails[0].to).toEqual([email])
    const first = await login(sent.body.id, codeIn())
    expect(first.body.newUser).toBe(true)
    expect(first.body.user).toMatchObject({ username: '玩家', email })
    expect(first.body.user.google).toBeUndefined()
    // 用过的不能再用
    expect((await login(sent.body.id, codeIn())).status).toBe(400)
    await later(email, 61_000)
    const again = await byEmail(email)
    expect(again.newUser).toBe(false)
    expect(again.user.id).toBe(first.body.user.id)
  })

  it('猜错 5 次、过了 10 分钟、编号不对，都登录不了', async () => {
    const a = address()
    const s = await send(a)
    const wrong = codeIn() === '000000' ? '000001' : '000000'
    // 同时发很多个也只算 5 次
    const tries = await Promise.all(Array.from({ length: 8 }, () => login(s.body.id, wrong)))
    expect(tries.every((r) => r.status === 400)).toBe(true)
    expect((await login(s.body.id, codeIn())).body.error).toBe('验证码已失效，请重新发送')
    const b = address()
    const t = await send(b)
    expect((await login('nope', codeIn())).status).toBe(400)
    await later(b, 10 * 60_000 + 1000)
    expect((await login(t.body.id, codeIn())).status).toBe(400)
  })

  it('一分钟只发一封，一小时最多 5 封；邮箱格式不对不发', async () => {
    const email = address()
    expect((await send(email)).status).toBe(200)
    expect((await send(email)).status).toBe(429)
    for (let i = 0; i < 4; i++) { await later(email, 61_000); expect((await send(email)).status).toBe(200) }
    await later(email, 61_000)
    expect((await send(email)).body.error).toBe('该邮箱请求过于频繁，请 1 小时后重试')
    expect(mails.length).toBe(5)
    for (const bad of ['', 'abc', 'a@b', 'a b@c.com', 'a@c.com,d@e.com', 'a@c.com\nBcc: x@y.com']) expect((await send(bad)).status).toBe(400)
  })

  it('邮件没发出去：说清楚原因，不算发过', async () => {
    const email = address()
    fail = { status: 429, name: 'daily_quota_exceeded' }
    expect((await send(email)).body.error).toContain('请明天再试')
    fail = { status: 500, name: 'application_error' }
    expect((await send(email)).body.error).toBe('邮件发送失败，请稍后再试')
    fail = null
    expect((await send(email)).status).toBe(200)
  })

  it('Google 账号绑定邮箱后，两种都能登录', async () => {
    const g = await register()
    expect(g.user.google).toBe(true)
    const email = address()
    const s = await send(email, g.token)
    // 绑定用的验证码不能拿来登录，别的账号也用不了
    expect((await login(s.body.id, codeIn())).status).toBe(400)
    const other = await register()
    expect((await call('/me/email/verify', { body: { id: s.body.id, code: codeIn() }, token: other.token })).status).toBe(400)
    const bound = await call<{ email: string }>('/me/email/verify', { body: { id: s.body.id, code: codeIn() }, token: g.token })
    expect(bound.body.email).toBe(email)
    await later(email, 61_000)
    expect((await byEmail(email)).user.id).toBe(g.user.id)
    // 好友看不到邮箱
    expect((await call('/me/friends', { body: { code: g.user.friendCode }, token: other.token })).status).toBe(200)
    expect(JSON.stringify((await call('/me/friends', { token: other.token })).body)).not.toContain(email)
  })

  it('已经有账号的邮箱、Google 不能绑到另一个账号；邮箱账号能绑上 Google', async () => {
    const email = address()
    const mine = await byEmail(email)
    const g = await register()
    await later(email, 61_000)
    const s = await send(email, g.token)
    expect((await call<{ error: string }>('/me/email/verify', { body: { id: s.body.id, code: codeIn() }, token: g.token })).body.error).toBe('该邮箱已绑定其他账号')
    const taken = await call<{ error: string }>('/me/google', { body: { credential: await googleToken({ sub: g.sub }) }, token: mine.token })
    expect(taken.body.error).toBe('该 Google 账号已绑定其他账号')
    const sub = `g-${crypto.randomUUID()}`
    expect((await call('/me/google', { body: { credential: await googleToken({ sub }) }, token: mine.token })).body).toMatchObject({ google: true, email })
    expect((await googleLogin({ sub, name: 'x' })).body.user.id).toBe(mine.user.id)
  })

  it('同一个邮箱算同一个账号：先 Google 后邮箱、先邮箱后 Google 都是', async () => {
    const gmail = () => `P${crypto.randomUUID().slice(0, 12)}@gmail.com`
    const a = gmail()
    const g = (await googleLogin({ sub: `g-${a}`, name: '小明', email: a, email_verified: true })).body
    expect(g.user.email).toBe(a.toLowerCase())
    expect(await byEmail(a.toLowerCase())).toMatchObject({ newUser: false, user: { id: g.user.id, username: '小明' } })
    const b = address().replace('example.com', 'ucsd.edu')
    const m = await byEmail(b)
    const linked = (await googleLogin({ sub: `g-${b}`, name: 'x', email: b, email_verified: true, hd: 'ucsd.edu' })).body
    expect(linked).toMatchObject({ newUser: false, user: { id: m.user.id, google: true } })
    // 以前就有的 Google 账号：再登录一次就记上邮箱
    const old = await register()
    const c = gmail()
    expect((await googleLogin({ sub: old.sub, email: c, email_verified: true })).body.user).toMatchObject({ id: old.user.id, email: c.toLowerCase() })
  })

  it('Google 给的邮箱不确定归他时不认：没验证过的、别家邮箱注册的；已经绑了别的 Google 的也不动', async () => {
    const email = address()
    const mine = await byEmail(email)
    for (const claims of [{ email, email_verified: true }, { email, email_verified: false, hd: 'example.com' }]) {
      const r = (await googleLogin({ sub: `g-${crypto.randomUUID()}`, name: 'x', ...claims })).body
      expect(r.newUser).toBe(true)
      expect(r.user.id).not.toBe(mine.user.id)
      expect(r.user.email).toBeUndefined()
    }
    const hd = { email, email_verified: true, hd: 'example.com' }
    expect((await googleLogin({ sub: `g-1-${email}`, ...hd })).body.user.id).toBe(mine.user.id)
    const second = (await googleLogin({ sub: `g-2-${email}`, name: 'y', ...hd })).body
    expect(second.user.id).not.toBe(mine.user.id)
    expect(second.user.email).toBeUndefined()
  })
})

describe('Google 登录', () => {
  it('第一次登录新建账号，用户名取 Google 上的名字；再登录还是这个账号', async () => {
    const sub = `g-${crypto.randomUUID()}`
    const name = uniq('小明')
    const first = await googleLogin({ sub, name })
    expect(first.status).toBe(200)
    expect(first.body.newUser).toBe(true)
    expect(first.body.user.username).toBe(name)
    const again = await googleLogin({ sub, name: '改了名字' })
    expect(again.body.newUser).toBe(false)
    expect(again.body.user.id).toBe(first.body.user.id)
    expect((await call<{ username: string }>('/me', { token: again.body.token })).body.username).toBe(name)
  })

  it('重名也可以；名字里不能用的字符去掉，剩不到两个字就叫“玩家”', async () => {
    const name = uniq('Alice')
    const a = await register(name)
    const b = await register(name)
    expect(a.username).toBe(name)
    expect(b.username).toBe(name)
    expect((await register('Bob Smith!')).username).toBe('BobSmith')
    expect((await register('!')).username).toBe('玩家')
  })

  it('签名不对、不是给我们的、过期了、签发方不对，都登录不了', async () => {
    const sub = `g-${crypto.randomUUID()}`
    const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
    const forged = await googleToken({ sub, name: 'x' }, { key: await crypto.subtle.exportKey('jwk', other.privateKey) as JsonWebKey })
    const bad = async (credential: string) => (await call<{ error: string }>('/auth/google', { body: { credential } })).status
    expect(await bad(forged)).toBe(400)
    expect(await bad(await googleToken({ sub, aud: 'someone-else' }))).toBe(400)
    expect(await bad(await googleToken({ sub, exp: Math.floor(Date.now() / 1000) - 3600 }))).toBe(400)
    expect(await bad(await googleToken({ sub, iss: 'https://evil.example' }))).toBe(400)
    expect(await bad(await googleToken({ sub }, { kid: 'unknown' }))).toBe(400)
    expect(await bad('not-a-token')).toBe(400)
  })

  it('退出后口令就不能用了；没带口令或者口令不对，/me 都不给看', async () => {
    const a = await register()
    await call('/auth/logout', { method: 'POST', token: a.token })
    expect((await call('/me', { token: a.token })).status).toBe(401)
    expect((await call('/me')).status).toBe(401)
    expect((await call('/me/plays', { token: 'nope' })).status).toBe(401)
  })

  it('退出登录：这台的推送地址从账号上摘掉，别人的不动；退出所有设备全摘掉', async () => {
    const a = await register()
    const phone2 = (await googleLogin({ sub: a.sub, name: a.username })).body.token
    const tablet = (await googleLogin({ sub: a.sub, name: a.username })).body.token
    const b = await register()
    const sub = (id: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, keys: { p256dh: 'a', auth: 'b' } })
    const mine = `${a.user.id}-1`, mine2 = `${a.user.id}-2`, theirs = `${b.user.id}-1`
    await call('/me/push', { token: a.token, body: { sub: sub(mine) } })
    await call('/me/push', { token: phone2, body: { sub: sub(mine2) } })
    await call('/me/push', { token: b.token, body: { sub: sub(theirs) } })
    const endpoints = () => runInDurableObject(env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')), (_, state) =>
      state.storage.sql.exec<{ endpoint: string }>('SELECT endpoint FROM push_subs WHERE user_id IN (?, ?)', a.user.id, b.user.id).toArray().map((r) => r.endpoint.split('/').pop()).sort())
    expect(await endpoints()).toEqual([mine, mine2, theirs].sort())
    // 带着别人的推送地址退出：不动别人的
    await call('/auth/logout', { token: a.token, body: { endpoint: sub(theirs).endpoint } })
    expect(await endpoints()).toEqual([mine, mine2, theirs].sort())
    await call('/auth/logout', { token: phone2, body: { endpoint: sub(mine2).endpoint } })
    expect(await endpoints()).toEqual([mine, theirs].sort())
    expect((await call('/auth/logout-all', { token: tablet, body: {} })).status).toBe(200)
    expect(await endpoints()).toEqual([theirs])
  })

  it('改用户名：可以和别人重名；太短、有不能用的字符不行', async () => {
    const a = await register()
    const b = await register()
    expect((await call<{ error: string }>('/me/username', { token: a.token, body: { username: 'x' } })).body.error).toContain('2 至 20')
    expect((await call<{ error: string }>('/me/username', { token: a.token, body: { username: '有 空格' } })).body.error).toContain('仅支持')
    const r = await call<{ username: string }>('/me/username', { token: a.token, body: { username: b.username } })
    expect(r.status).toBe(200)
    expect((await call<{ username: string }>('/me', { token: a.token })).body.username).toBe(b.username)
    expect((await call<{ username: string }>('/me', { token: b.token })).body.username).toBe(b.username)
  })

  it('隐藏战绩：记在账号上，换设备登录也是隐藏的；可以再打开；别人不受影响', async () => {
    const a = await register()
    const b = await register()
    expect((await call<{ hideStats?: boolean }>('/me', { token: a.token })).body.hideStats).toBeUndefined()
    const r = await call<{ hideStats?: boolean; username: string }>('/me/prefs', { token: a.token, body: { hideStats: true } })
    expect(r.body).toMatchObject({ hideStats: true, username: a.username })
    expect((await call<{ hideStats?: boolean }>('/me', { token: a.token })).body.hideStats).toBe(true)
    const other = await googleLogin({ sub: a.sub, name: 'x' })
    expect(other.body.user.hideStats).toBe(true)
    expect((await call<{ hideStats?: boolean }>('/me', { token: b.token })).body.hideStats).toBeUndefined()
    await call('/me/prefs', { token: a.token, body: { hideStats: false } })
    expect((await call<{ hideStats?: boolean }>('/me', { token: other.body.token })).body.hideStats).toBeUndefined()
  })

  it('删除账号：数据和登录都没了，同一个 Google 账号再登录是新账号', async () => {
    const a = await register()
    await call('/me/games/g1', { method: 'PUT', token: a.token, body: { savedAt: 1, data: '{"gameID":"g1"}' } })
    expect((await call('/me/delete', { method: 'POST', token: a.token })).status).toBe(200)
    expect((await call('/me', { token: a.token })).status).toBe(401)
    const again = await googleLogin({ sub: a.sub, name: 'x' })
    expect(again.body.newUser).toBe(true)
    expect((await call('/me/games/g1', { token: again.body.token })).status).toBe(404)
  })

  it('管理接口删除账号：只删这一个，同名的不动；站长、记了战绩的不删', async () => {
    const admin = 'test-admin'
    const name = uniq('重名')
    const old = await register(name)
    const now = await register(name)
    for (const x of [old, now]) await call('/me/games/g1', { method: 'PUT', token: x.token, body: { savedAt: 1, data: '{"gameID":"g1"}' } })
    const del = (id: string, token = admin) => call(`/admin/users/${id}`, { method: 'DELETE', token })
    expect((await del(old.user.id, now.token)).status).toBe(404)
    expect((await del('没有这个')).status).toBe(404)
    await call('/admin/owners', { token: admin, body: { id: now.user.id } })
    expect((await del(now.user.id)).status).toBe(400)
    await call('/admin/owners', { token: admin, body: { id: now.user.id, on: false } })
    await runInDurableObject(env.USERDATA.get(env.USERDATA.idFromName(now.user.id)), (o) => o.recordPlay({ gameId: 'p1', roomCode: '', playName: '暗流涌动', playerCount: 5, winner: 'good', endedAt: 1, nickname: '', seat: 0, role: '厨师', evil: false, win: true }))
    expect((await del(now.user.id)).status).toBe(400)
    expect(await del(old.user.id)).toMatchObject({ status: 200, body: { removed: old.user.id } })
    expect((await call('/me', { token: old.token })).status).toBe(401)
    await runInDurableObject(env.USERDATA.get(env.USERDATA.idFromName(old.user.id)), (_o, state) => {
      expect(state.storage.sql.exec('SELECT id FROM games').toArray()).toEqual([])
    })
    expect((await call('/me/games/g1', { token: now.token })).status).toBe(200)
    expect((await del(old.user.id)).status).toBe(404)
  })
})

describe('同步规则', () => {
  it('本机有、云端没有的上传；云端有、本机没有的下载；两边都有的看谁新', () => {
    const plan = planSync(
      { games: [{ id: 'a', savedAt: 5 }, { id: 'b', savedAt: 5 }, { id: 'c', savedAt: 9 }], recaps: ['a'] },
      { games: [{ id: 'b', savedAt: 8 }, { id: 'c', savedAt: 3 }, { id: 'd', savedAt: 1 }], recaps: ['d'] },
    )
    expect(plan.push).toEqual(['a', 'c'])
    expect(plan.pull).toEqual(['b', 'd'])
    expect(plan.recapPush).toEqual(['a'])
    expect(plan.recapPull).toEqual(['d'])
  })
  it('别的设备上删掉的局：这台没有再玩过就跟着删，又玩过就留着重新上传', () => {
    // 一边结束了、一边没结束：留结束了的，不管保存时间（停在半路的旧页面醒来存了一次，不能盖掉结束了的）
    const ended = planSync(
      { games: [{ id: 'a', savedAt: 50, ended: false }, { id: 'b', savedAt: 5, ended: true }, { id: 'c', savedAt: 50, ended: false }, { id: 'd', savedAt: 50, ended: true }, { id: 'e', savedAt: 50 }], recaps: [] },
      { games: [{ id: 'a', savedAt: 10, ended: true }, { id: 'b', savedAt: 10, ended: false }, { id: 'c', savedAt: 10, ended: false }, { id: 'd', savedAt: 10, ended: true }, { id: 'e', savedAt: 10, ended: true }], recaps: [] },
    )
    expect(ended.pull).toEqual(['a'])
    expect(ended.push).toEqual(['b', 'c', 'd', 'e'])
    const plan = planSync(
      { games: [{ id: 'a', savedAt: 5 }, { id: 'b', savedAt: 20 }], recaps: ['a'] },
      { games: [{ id: 'a', savedAt: 0, deletedAt: 10 }, { id: 'b', savedAt: 0, deletedAt: 10 }, { id: 'c', savedAt: 0, deletedAt: 10 }], recaps: [] },
    )
    expect(plan.remove).toEqual(['a'])
    expect(plan.push).toEqual(['b'])
    expect(plan.pull).toEqual([])
    expect(plan.recapPush).toEqual([])
  })
})

describe('说书人存档同步', () => {
  it('上传、下载一局，别人看不到', async () => {
    const a = await register()
    const b = await register()
    const data = JSON.stringify({ gameID: 'x1', playName: '暗流涌动', playersAssignedCharacters: [{ name: '厨师' }], allLogs: Array.from({ length: 200 }, (_, i) => ({ i, text: '一大段记录'.repeat(5) })) })
    expect((await call('/me/games/x1', { method: 'PUT', token: a.token, body: { savedAt: 100, data } })).status).toBe(200)
    const got = await call<{ savedAt: number; data: string }>('/me/games/x1', { token: a.token })
    expect(got.body.savedAt).toBe(100)
    expect(got.body.data).toBe(data)
    expect((await call('/me/games/x1', { token: b.token })).status).toBe(404)
    // 管理接口：列出这个账号的存档、拿整份存档和复盘（只读）
    await call('/me/recaps/x1', { method: 'PUT', token: a.token, body: '{"headline":"复盘"}' })
    const list = await call<{ id: string }[]>(`/admin/games?user=${encodeURIComponent(a.username)}`, { token: 'test-admin' })
    expect(list.body.map((g) => g.id)).toEqual(['x1'])
    const one = await call<{ savedAt: number; save: { gameID: string }; recap: { headline: string } }>(`/admin/games/x1?user=${encodeURIComponent(a.username)}`, { token: 'test-admin' })
    expect(one.body).toMatchObject({ savedAt: 100, save: { gameID: 'x1' }, recap: { headline: '复盘' } })
    expect((await call('/admin/games/x1?user=nobody-here', { token: 'test-admin' })).status).toBe(404)
    expect((await call(`/admin/games?user=${encodeURIComponent(a.username)}`, { token: 'wrong' })).status).toBe(404)
  })

  it('同步计划：两台设备之间', async () => {
    const a = await register()
    await call('/me/games/g1', { method: 'PUT', token: a.token, body: { savedAt: 10, data: '{}' } })
    await call('/me/recaps/g1', { method: 'PUT', token: a.token, body: '{"title":"复盘"}' })
    const plan = (await call<SyncPlan>('/me/sync', { token: a.token, body: { games: [{ id: 'g2', savedAt: 5 }], recaps: [] } })).body
    expect(plan.pull).toEqual(['g1'])
    expect(plan.push).toEqual(['g2'])
    expect(plan.recapPull).toEqual(['g1'])
    expect(await (await call('/me/recaps/g1', { token: a.token })).body).toEqual({ title: '复盘' })
  })

  it('没网时删的，联网后补删：云端那份后来又存过就不删', async () => {
    const a = await register()
    await call('/me/games/g1', { method: 'PUT', token: a.token, body: { savedAt: 100, data: '{"gameID":"g1"}' } })
    expect((await call<{ deleted: boolean }>('/me/games/g1?at=50', { method: 'DELETE', token: a.token })).body.deleted).toBe(false)
    expect((await call('/me/games/g1', { token: a.token })).status).toBe(200)
    expect((await call<{ deleted: boolean }>('/me/games/g1?at=100', { method: 'DELETE', token: a.token })).body.deleted).toBe(true)
    expect((await call('/me/games/g1', { token: a.token })).status).toBe(404)
  })

  it('删掉的局：别的设备同步时跟着删，复盘也删', async () => {
    const a = await register()
    await call('/me/games/g1', { method: 'PUT', token: a.token, body: { savedAt: 10, data: '{}' } })
    await call('/me/recaps/g1', { method: 'PUT', token: a.token, body: '{}' })
    await call('/me/games/g1', { method: 'DELETE', token: a.token })
    expect((await call('/me/games/g1', { token: a.token })).status).toBe(404)
    const plan = (await call<SyncPlan>('/me/sync', { token: a.token, body: { games: [{ id: 'g1', savedAt: 10 }], recaps: ['g1'] } })).body
    expect(plan.remove).toEqual(['g1'])
    expect(plan.recapPull).toEqual([])
  })
})

// ——— 房间里的玩家战绩 ———
class Client {
  log: ServerMessage[] = []
  constructor(public ws: WebSocket) { ws.addEventListener('message', (e) => { this.log.push(JSON.parse(String(e.data)) as ServerMessage) }) }
  send(msg: ClientMessage) { this.ws.send(JSON.stringify(msg)) }
  async waitFor<T extends ServerMessage['type']>(type: T, pred: (m: Extract<ServerMessage, { type: T }>) => boolean = () => true, since = 0) {
    for (let i = 0; i < 300; i++) {
      const hit = this.log.slice(since).reverse().find((m) => m.type === type && pred(m as Extract<ServerMessage, { type: T }>))
      if (hit) return hit as Extract<ServerMessage, { type: T }>
      await new Promise((r) => setTimeout(r, 10))
    }
    throw new Error(`等不到 ${type}`)
  }
}
async function connect(code: string) {
  const res = await exports.default.fetch(`${BASE}/rooms/${code}/ws`, { headers: { Upgrade: 'websocket' } })
  const ws = res.webSocket!
  ws.accept()
  return new Client(ws)
}

describe('玩家战绩', () => {
  it('登录的玩家结束游戏后记下角色、阵营、输赢；没登录的不记；同一局再传不重复', async () => {
    const alice = await register(uniq('爱丽丝'))
    const bob = await register(uniq('鲍勃'))
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 3 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    const players: Client[] = []
    for (let seat = 0; seat < 3; seat++) {
      const p = await connect(code)
      p.send({ type: 'hello' })
      p.send({ type: 'claim', seat, name: `玩家${seat + 1}` })
      await p.waitFor('seated')
      players.push(p)
    }
    players[0].send({ type: 'account', token: alice.token })
    expect((await players[0].waitFor('account')).username).toBe(alice.username)
    players[2].send({ type: 'account', token: bob.token })
    await players[2].waitFor('account')
    // 口令不对就不记
    players[1].send({ type: 'account', token: 'nope' })
    expect((await players[1].waitFor('account')).username).toBeNull()

    const final = {
      winner: 'evil', results: [false, false, true], recap: null,
      game: { gameID: 'game-42', playName: '暗流涌动', playersIsAlive: [false, true, true] },
      roles: [{ name: '酒鬼', evil: false, team: 'outsider', icon: 'https://example.com/drunk.png' }, { name: '洗衣妇', evil: false }, { name: '小恶魔', evil: true, team: 'demon', icon: 'javascript:alert(1)' }],
    }
    const up = () => exports.default.fetch(`${BASE}/rooms/${code}/final`, { method: 'POST', headers: { Authorization: `Bearer ${hostToken}` }, body: JSON.stringify(final) })
    expect((await up()).status).toBe(200)
    expect((await up()).status).toBe(200)

    const a = (await call<PlayRecord[]>('/me/plays', { token: alice.token })).body
    expect(a).toHaveLength(1)
    expect(a[0]).toMatchObject({ gameId: 'game-42', playName: '暗流涌动', seat: 0, role: '酒鬼', evil: false, win: false, winner: 'evil', nickname: '玩家1', playerCount: 3, team: 'outsider', icon: 'https://example.com/drunk.png', alive: false })
    const b = (await call<PlayRecord[]>('/me/plays', { token: bob.token })).body
    expect(b[0]).toMatchObject({ seat: 2, role: '小恶魔', evil: true, win: true, team: 'demon', alive: true })
    // 不是网址的图标不记
    expect(b[0].icon).toBeUndefined()
    // 同桌也登录了的人：显示现在的用户名
    expect(a[0].mates).toEqual([{ id: bob.user.id, evil: true, name: bob.username }])
    expect(b[0].mates).toEqual([{ id: alice.user.id, evil: false, name: alice.username }])
    // 挑了头像的带上头像
    await call('/me/prefs', { token: bob.token, body: { avatar: 'owl' } })
    expect((await call<PlayRecord[]>('/me/plays', { token: alice.token })).body[0].mates).toEqual([{ id: bob.user.id, evil: true, name: bob.username, avatar: 'owl' }])
    expect(a[0].perf).toMatchObject({ nominations: 0, votes: 0, days: 0 })
    expect(a[0].mvp).toEqual([])
  })

  it('每局存一份精简的复盘，战绩里点开看：时间线和 AI 复盘要用的都在，用不到的不存', async () => {
    const alice = await register()
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 2 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat: 0, name: '玩家1' })
    await p.waitFor('seated')
    p.send({ type: 'account', token: alice.token })
    await p.waitFor('account')
    const chef = { id: 'chef', name: '厨师', team: 'townsfolk', imageURL: 'chef.png', ability: '很长的能力', firstNightOrder: 3 }
    const imp = { id: 'imp', name: '小恶魔', team: 'demon', imageURL: 'imp.png', ability: '很长的能力', firstNightOrder: 0 }
    const log = { id: 'l1', timestamp: 1, type: 6, message: '1号玩家 厨师 死亡', messager: 0, source: '', characterName: '厨师', logText: '', audioURL: 'x', playerNumbers: [0], playerCharacters: ['厨师'], playerTeams: [0] }
    const final = {
      winner: 'evil', results: [false, true], recap: { headline: '恶魔赢了' }, roles: [{ name: '厨师', evil: false }, { name: '小恶魔', evil: true }],
      game: { gameID: 'detail-1', playName: '暗流涌动', aliveCount: 1, playersIsAlive: [false, true], playersAssignedCharacters: [chef, imp], characters: [chef, imp], allReminders: [{ from: '厨师' }], allLogs: [log] },
    }
    await exports.default.fetch(`${BASE}/rooms/${code}/final`, { method: 'POST', headers: { Authorization: `Bearer ${hostToken}` }, body: JSON.stringify(final) })

    const plays = (await call<PlayRecord[]>('/me/plays', { token: alice.token })).body
    expect(plays[0]).toMatchObject({ gameId: 'detail-1', detail: true })
    const d = await call<{ winner: string; results: boolean[]; recap: unknown; game: Record<string, unknown> }>('/me/plays/detail-1', { token: alice.token })
    expect(d.status).toBe(200)
    expect(d.body).toMatchObject({ winner: 'evil', results: [false, true], recap: { headline: '恶魔赢了' } })
    expect(d.body.game).toMatchObject({ playName: '暗流涌动', aliveCount: 1, playersIsAlive: [false, true] })
    expect(d.body.game.playersAssignedCharacters).toEqual([
      { id: 'chef', name: '厨师', team: 'townsfolk', imageURL: 'chef.png' },
      { id: 'imp', name: '小恶魔', team: 'demon', imageURL: 'imp.png' },
    ])
    expect(d.body.game.allLogs).toEqual([{ id: 'l1', type: 6, message: '1号玩家 厨师 死亡', messager: 0, characterName: '厨师', logText: '', playerNumbers: [0], playerCharacters: ['厨师'], playerTeams: [0] }])
    expect(d.body.game.characters).toBeUndefined()
    expect(d.body.game.allReminders).toBeUndefined()
    // 别人看不到，没有的局 404
    const bob = await register()
    expect((await call('/me/plays/detail-1', { token: bob.token })).status).toBe(404)
    expect((await call('/me/plays/nope', { token: alice.token })).status).toBe(404)

    // 玩家这边不能设“不计入战绩”（说书人战绩才能）
    expect((await call('/me/plays/detail-1/hidden', { method: 'POST', token: alice.token, body: { hidden: true } })).status).toBe(404)
  })

  it('结束后换了座位、改了座位数，再记战绩（重新登录、AI 复盘再传、公布 MVP）也按结束时的座位记', async () => {
    const users = [await register(), await register(), await register()]
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 3 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    const ps: Client[] = []
    for (let seat = 0; seat < 3; seat++) {
      const p = await connect(code)
      p.send({ type: 'hello' })
      p.send({ type: 'claim', seat, name: `玩家${seat + 1}` })
      await p.waitFor('seated')
      p.send({ type: 'account', token: users[seat].token })
      await p.waitFor('account')
      ps.push(p)
    }
    const st = await connect(code)
    st.send({ type: 'hello', hostToken })
    await st.waitFor('host')
    const final = { winner: 'good', results: [false, true, true], recap: null, endId: 'end-a', game: { gameID: 'shift-1', playName: '归乡' }, roles: [{ name: '小恶魔', evil: true }, { name: '厨师', evil: false }, { name: '僧侣', evil: false }] }
    const post = () => exports.default.fetch(`${BASE}/rooms/${code}/final`, { method: 'POST', headers: { Authorization: `Bearer ${hostToken}` }, body: JSON.stringify(final) })
    await post()
    // 结束后：说书人把座位改成 2 个（3 号被请下去），1 号、2 号互换位置（新的座位口令），各自又登录了一次
    st.send({ type: 'seats', count: 2 })
    ps[0].send({ type: 'leave' })
    await st.waitFor('room', (m) => m.room.seats.length === 2 && !m.room.seats[0].taken)
    ps[1].send({ type: 'claim', seat: 0, name: '玩家2' })
    await st.waitFor('room', (m) => m.room.seats[0].taken && !m.room.seats[1].taken)
    // 离开座位后再坐下：网页会带上原来的座位口令
    ps[0].send({ type: 'claim', seat: 1, name: '玩家1', left: (ps[0].log.find((m) => m.type === 'seated') as { seatToken: string }).seatToken })
    await st.waitFor('room', (m) => m.room.seats[1].taken)
    const accounts = (p: Client) => p.log.filter((m) => m.type === 'account').length
    ps[1].send({ type: 'account', token: users[1].token })
    ps[0].send({ type: 'account', token: users[0].token })
    for (let i = 0; i < 100 && (accounts(ps[0]) < 2 || accounts(ps[1]) < 2); i++) await new Promise((r) => setTimeout(r, 20))
    // 换了座位还是打了这局的人，投的 MVP 照样算（2026-12-22，以前不算）
    ps[0].send({ type: 'mvpVote', seat: 1 })
    await ps[0].waitFor('mvpPick', (m) => m.seat === 1)
    await post()
    st.send({ type: 'mvpReveal' })
    await st.waitFor('room', (m) => !!m.room.ended?.mvp?.winners)
    expect((await st.waitFor('room', (m) => !!m.room.ended?.mvp?.winners)).room.ended?.mvp?.voted).toBe(1)
    for (let seat = 0; seat < 3; seat++) {
      let plays: PlayRecord[] = []
      for (let i = 0; i < 50 && plays[0]?.peerMvp === undefined; i++) {
        plays = (await call<PlayRecord[]>('/me/plays', { token: users[seat].token })).body
        if (plays[0]?.peerMvp === undefined) await new Promise((r) => setTimeout(r, 20))
      }
      expect(plays).toHaveLength(1)
      expect(plays[0]).toMatchObject({ gameId: 'shift-1', seat, playerCount: 3, nickname: `玩家${seat + 1}`, role: final.roles[seat].name, win: final.results[seat], peerMvp: seat === 1 })
    }
  })

  it('连着发“离开座位”和“坐另一个座位”：坐下的座位留着，不会写着坐下了、其实没入座', async () => {
    const user = await register()
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 3 }) })
    const { code } = (await res.json()) as { code: string }
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat: 0, name: '玩家1' })
    const first = await p.waitFor('seated')
    p.send({ type: 'account', token: user.token })
    await p.waitFor('account')
    const n = p.log.length
    p.send({ type: 'leave' })
    p.send({ type: 'claim', seat: 2, name: '玩家1', left: first.seatToken })
    p.send({ type: 'whisper', id: 'w-0120', kind: 'text', text: '我换到 3号 了' })
    await p.waitFor('seated', (m) => m.seat === 2, n)
    expect((await p.waitFor('inbox', (m) => !!m.sent?.length, n)).sent).toMatchObject([{ seat: 2, text: '我换到 3号 了' }])
    const room = p.log.filter((m) => m.type === 'room').at(-1) as Extract<ServerMessage, { type: 'room' }>
    expect(room.room.seats.map((s) => s.taken)).toEqual([false, false, true])
  })

  describe('结算前中途退出的人', () => {
    const roles = [{ name: '小恶魔', evil: true }, { name: '厨师', evil: false }, { name: '僧侣', evil: false }]
    /** 三个登录了的玩家坐好、游戏开始，坐下的时刻改成一小时前 */
    async function game(gameID: string, phase = '第1天') {
      const users = [await register(), await register(), await register()]
      const { code, hostToken } = (await (await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 3 }) })).json()) as { code: string; hostToken: string }
      const host = await connect(code)
      host.send({ type: 'hello', hostToken })
      await host.waitFor('host')
      const sit = async (seat: number, name: string, token?: string, extra: { left?: string; share?: true } = {}) => {
        const p = await connect(code)
        p.send({ type: 'hello' })
        p.send({ type: 'claim', seat, name, ...extra })
        const { seatToken } = await p.waitFor('seated')
        if (token) { p.send({ type: 'account', token }); await p.waitFor('account') }
        return { p, seatToken }
      }
      const ps = []
      for (let i = 0; i < 3; i++) ps.push(await sit(i, `玩家${i + 1}`, users[i].token))
      const inRoom = <T>(f: (d: { seats: { at?: number }[]; leavers?: unknown[] }) => T) =>
        runInDurableObject(env.ROOM.get(env.ROOM.idFromName(code)), async (o) => f((o as unknown as { data: { seats: { at?: number }[]; leavers?: unknown[] } }).data))
      const aged = () => inRoom((d) => { for (const s of d.seats) if (s.at) s.at -= 3600e3 })
      await aged()
      host.send({ type: 'phase', phase, night: false })
      await host.waitFor('room', (m) => m.room.phase === phase)
      const leave = async (i: number, seat = i) => {
        const since = host.log.length
        ps[i].p.send({ type: 'leave' })
        await host.waitFor('room', (m) => !m.room.seats[seat].taken, since)
      }
      const end = () => exports.default.fetch(`${BASE}/rooms/${code}/final`, {
        method: 'POST', headers: { Authorization: `Bearer ${hostToken}` },
        body: JSON.stringify({ winner: 'good', results: [false, true, true], recap: null, endId: 'e1', game: { gameID, playName: '死有对证' }, roles }),
      })
      const plays = async (i: number) => (await call<PlayRecord[]>('/me/plays', { token: users[i].token })).body
      return { code, host, users, ps, sit, aged, inRoom, leave, end, plays }
    }

    it('座位还空着就照样记战绩，复盘里有昵称；结束时没走的人不受影响，再传一次也不变', async () => {
      const g = await game('gone-1')
      await g.leave(0)
      await g.leave(1)
      await g.end()
      await g.end()
      for (const i of [0, 1, 2]) {
        const list = await g.plays(i)
        expect(list).toHaveLength(1)
        expect(list[0]).toMatchObject({ seat: i, role: roles[i].name, win: i !== 0, nickname: `玩家${i + 1}`, playerCount: 3 })
        expect(list[0].mates?.map((m) => m.id).sort()).toEqual(g.users.filter((_, k) => k !== i).map((u) => u.user.id).sort())
      }
      const final = await (await exports.default.fetch(`${BASE}/rooms/${g.code}/final`)).json() as FinalInfo
      expect(final.names).toEqual(['玩家1', '玩家2', '玩家3'])
      // 结束以后再走的人，下一次不用再记
      expect(await g.inRoom((d) => d.leavers)).toBeUndefined()
    })

    it('别人坐了他的座位：记给坐着的人，退出的人不记', async () => {
      const g = await game('gone-2')
      const other = await register()
      await g.leave(0)
      await g.sit(0, '新来的', other.token)
      await g.end()
      expect(await g.plays(0)).toEqual([])
      expect((await call<PlayRecord[]>('/me/plays', { token: other.token })).body[0]).toMatchObject({ seat: 0, nickname: '新来的' })
    })

    it('退出后换了座位的，只按现在坐的记一次（带着旧口令，或者同一个账号）', async () => {
      const g = await game('gone-3')
      await g.leave(0)
      await g.leave(1)
      await g.leave(2)
      await g.sit(1, '玩家1', undefined, { left: g.ps[0].seatToken })
      await g.sit(0, '换了昵称', g.users[2].token)
      await g.end()
      expect(await g.plays(0)).toEqual([]) // 换过去以后没登录
      expect(await g.plays(1)).toEqual([]) // 座位被别人坐了
      expect((await g.plays(2)).map((p) => p.seat)).toEqual([0])
    })

    it('配版时退出的、坐下没多久就退出的、被说书人移出的不记', async () => {
      const a = await game('gone-4', '配版')
      await a.leave(0)
      await a.end()
      expect(await a.plays(0)).toEqual([])
      const b = await game('gone-5')
      await b.leave(0)
      await b.inRoom((d) => { delete d.leavers })
      const late = await register()
      const x = await b.sit(0, '点错了', late.token)
      const since = b.host.log.length
      x.p.send({ type: 'leave' })
      await b.host.waitFor('room', (m) => !m.room.seats[0].taken, since)
      b.host.send({ type: 'kick', seat: 1 })
      await b.host.waitFor('room', (m) => !m.room.seats[0].taken && !m.room.seats[1].taken, since)
      await b.end()
      expect((await call<PlayRecord[]>('/me/plays', { token: late.token })).body).toEqual([])
      expect(await b.plays(1)).toEqual([])
      expect(await b.plays(2)).toHaveLength(1)
    })

    it('两个人坐一个座位，走了一个：两个人都记', async () => {
      const g = await game('gone-6')
      const mate = await register()
      g.host.send({ type: 'shareSeats', on: true })
      await g.host.waitFor('room', (m) => !!m.room.shareSeats)
      await g.sit(0, '搭档', mate.token, { share: true })
      const since = g.host.log.length
      g.ps[0].p.send({ type: 'leave' })
      await g.host.waitFor('room', (m) => m.room.seats[0].name === '搭档', since)
      await g.end()
      expect((await g.plays(0))[0]).toMatchObject({ seat: 0, nickname: '玩家1', shared: true })
      expect((await call<PlayRecord[]>('/me/plays', { token: mate.token })).body[0]).toMatchObject({ seat: 0, nickname: '搭档', shared: true })
    })
  })

  it('游戏结束以后才登录，这一局也记进去', async () => {
    const alice = await register()
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 2 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat: 1, name: '玩家2' })
    await p.waitFor('seated')
    await exports.default.fetch(`${BASE}/rooms/${code}/final`, {
      method: 'POST', headers: { Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ winner: 'good', results: [false, true], recap: null, game: { gameID: 'late-1', playName: '黯月初升' }, roles: [{ name: '小恶魔', evil: true }, { name: '厨师', evil: false }] }),
    })
    p.send({ type: 'account', token: alice.token })
    await p.waitFor('account')
    let plays: PlayRecord[] = []
    for (let i = 0; i < 50 && !plays.length; i++) {
      plays = (await call<PlayRecord[]>('/me/plays', { token: alice.token })).body
      if (!plays.length) await new Promise((r) => setTimeout(r, 20))
    }
    expect(plays[0]).toMatchObject({ gameId: 'late-1', seat: 1, role: '厨师', win: true })
  })

  it('玩家评选的 MVP 公布后记进战绩（和 AI 的 MVP 分开），得的票也记', async () => {
    const alice = await register()
    const bob = await register()
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 3 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    const players: Client[] = []
    for (let seat = 0; seat < 3; seat++) {
      const p = await connect(code)
      p.send({ type: 'hello' })
      p.send({ type: 'claim', seat, name: `玩家${seat + 1}` })
      await p.waitFor('seated')
      players.push(p)
    }
    players[0].send({ type: 'account', token: alice.token })
    players[1].send({ type: 'account', token: bob.token })
    await players[0].waitFor('account')
    await players[1].waitFor('account')
    // 1号（间谍）看了说书人发的魔典，2号的那份没看
    const st = await connect(code)
    st.send({ type: 'hello', hostToken })
    await st.waitFor('host')
    st.send({ type: 'send', messages: [
      { id: 'g1', seat: 0, kind: 'grimoire', text: '', grimoire: { seats: [], bluffs: [], globals: [] } },
      { id: 'g2', seat: 1, kind: 'grimoire', text: '', grimoire: { seats: [], bluffs: [], globals: [] } },
    ] })
    await players[0].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'g1'))
    players[0].send({ type: 'ack', id: 'g1' })
    await st.waitFor('host', (m) => m.messages.some((x) => x.id === 'g1' && !!x.readAt))
    await exports.default.fetch(`${BASE}/rooms/${code}/final`, {
      method: 'POST', headers: { Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ winner: 'good', results: [true, true, false], recap: null, game: { gameID: 'peer-1' }, roles: [{ name: '厨师', evil: false }, { name: '僧侣', evil: false }, { name: '小恶魔', evil: true }] }),
    })
    players[0].send({ type: 'mvpVote', seat: 0 })
    players[1].send({ type: 'mvpVote', seat: 0 })
    players[2].send({ type: 'mvpVote', seat: 1 })
    let a: PlayRecord[] = []
    for (let i = 0; i < 50 && !a[0]?.peerMvp; i++) {
      a = (await call<PlayRecord[]>('/me/plays', { token: alice.token })).body
      if (!a[0]?.peerMvp) await new Promise((r) => setTimeout(r, 20))
    }
    expect(a[0]).toMatchObject({ gameId: 'peer-1', peerMvp: true, peerVotes: 2, peerVoters: 3, mvp: [], sawGrimoire: true })
    const b = (await call<PlayRecord[]>('/me/plays', { token: bob.token })).body
    expect(b[0].sawGrimoire).toBeUndefined()
    expect(b[0].peerMvp).toBe(false)
    expect(b[0].peerVotes).toBe(1)
    // 战绩里点开这一局：存着评选结果和各座位的昵称
    const d = (await call<FinalInfo>('/me/plays/peer-1', { token: alice.token })).body
    expect(d.mvp).toEqual({ counts: [2, 1, 0], winners: [0] })
    expect(d.names).toEqual(['玩家1', '玩家2', '玩家3'])

    // 以前的版本公布时没把评选结果存进战绩里的复盘：房间还在的话，说书人重新连上时补记一次
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(code)), async (room, state) => {
      const data = (room as unknown as { data: Record<string, unknown> }).data
      delete data.mvpDetail
      await state.storage.put('room', data)
    })
    await runInDurableObject(env.USERDATA.get(env.USERDATA.idFromName(alice.user.id)), (_, state) => {
      state.storage.sql.exec('DELETE FROM play_details')
    })
    expect((await call('/me/plays/peer-1', { token: alice.token })).status).toBe(404)
    const host = await connect(code)
    host.send({ type: 'hello', hostToken })
    let back: FinalInfo | undefined
    for (let i = 0; i < 50 && !back?.mvp; i++) {
      const r = await call<FinalInfo>('/me/plays/peer-1', { token: alice.token })
      if (r.status === 200) back = r.body
      if (!back?.mvp) await new Promise((r2) => setTimeout(r2, 20))
    }
    expect(back?.mvp).toEqual({ counts: [2, 1, 0], winners: [0] })
    // 战绩的时间不变（还是当时结束的时间）
    const after = (await call<PlayRecord[]>('/me/plays', { token: alice.token })).body
    expect(after[0].endedAt).toBe(a[0].endedAt)
  })

  it('记下个人表现和 AI 复盘里的 MVP', async () => {
    const alice = await register()
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 2 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat: 1, name: '玩家2' })
    await p.waitFor('seated')
    p.send({ type: 'account', token: alice.token })
    await p.waitFor('account')
    const L = (type: number, messager: number, playerNumbers: number[] = [], playerCharacters: string[] = []) => ({ id: `${type}-${messager}-${Math.random()}`, timestamp: 1, type, messager, playerNumbers, playerCharacters })
    const game = {
      gameID: 'perf-1', playName: '暗流涌动', playersIsAlive: [false, true], playersAssignedCharacters: [{ name: '小恶魔', team: 'demon' }, { name: '厨师', team: 'townsfolk' }],
      allLogs: [L(9, 0), L(10, 0), L(4, 2, [2, 1]), L(5, 2, [2], ['厨师']), L(6, 1, [1])],
    }
    await exports.default.fetch(`${BASE}/rooms/${code}/final`, {
      method: 'POST', headers: { Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ winner: 'good', results: [false, true], recap: { mvpWinPlayer: '2号 厨师' }, game, roles: [{ name: '小恶魔', evil: true, team: 'demon' }, { name: '厨师', evil: false, team: 'townsfolk' }] }),
    })
    const plays = (await call<PlayRecord[]>('/me/plays', { token: alice.token })).body
    expect(plays[0].perf).toMatchObject({ nominations: 1, votes: 1, votedOut: 1, votedDemon: 1, days: 1, nights: 1 })
    expect(plays[0].perf?.death).toBeUndefined()
    expect(plays[0].mvp).toEqual(['win'])
    // 2 个人 1 个活着，1 票刚好够：关键一票；游戏结束时活着 1 个
    expect(plays[0].perf).toMatchObject({ keyVote: 1, aliveEnd: 1, v: PERF_VERSION })
    // 旧版本算的表现（没有 v）：读的时候从存下的复盘重算
    await runInDurableObject(env.USERDATA.get(env.USERDATA.idFromName(alice.user.id)), (_, state) => {
      state.storage.sql.exec('UPDATE plays SET json = ?', JSON.stringify({ ...plays[0], detail: undefined, perf: { nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, days: 0, nights: 0, minutes: 42 } }))
    })
    const again = (await call<PlayRecord[]>('/me/plays', { token: alice.token })).body
    expect(again[0].perf).toMatchObject({ nominations: 1, keyVote: 1, aliveEnd: 1, v: PERF_VERSION })
    // 精简过的复盘没有时间戳：时长用以前记的
    expect(again[0].perf?.minutes).toBe(42)
  })

  it('退出登录（发 null）以后不再记', async () => {
    const alice = await register()
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 1 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat: 0, name: '玩家1' })
    await p.waitFor('seated')
    p.send({ type: 'account', token: alice.token })
    await p.waitFor('account', (m) => m.username !== null)
    p.send({ type: 'account', token: null })
    await p.waitFor('account', (m) => m.username === null)
    await exports.default.fetch(`${BASE}/rooms/${code}/final`, {
      method: 'POST', headers: { Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ winner: 'good', results: [true], recap: null, game: { gameID: 'g9' }, roles: [{ name: '厨师', evil: false }] }),
    })
    expect((await call<PlayRecord[]>('/me/plays', { token: alice.token })).body).toHaveLength(0)
  })
})

describe('重算过的“这局新达成的成就”', () => {
  it('中转按登录了的玩家现在的战绩算，说书人不用登录就能取；隐藏战绩的不给', async () => {
    const alice = await register(uniq('爱丽丝'))
    const bob = await register(uniq('鲍勃'))
    const gameId = `notes-${crypto.randomUUID()}`
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 3 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    for (const [seat, who] of [[0, alice], [2, bob]] as const) {
      const p = await connect(code)
      p.send({ type: 'hello' })
      p.send({ type: 'claim', seat, name: `玩家${seat + 1}` })
      await p.waitFor('seated')
      p.send({ type: 'account', token: who.token })
      await p.waitFor('account')
    }
    const final = { winner: 'good', results: [true, true, false], recap: null, game: { gameID: gameId, playName: '暗流涌动' }, roles: [{ name: '厨师', evil: false }, { name: '洗衣妇', evil: false }, { name: '小恶魔', evil: true }] }
    await exports.default.fetch(`${BASE}/rooms/${code}/final`, { method: 'POST', headers: { Authorization: `Bearer ${hostToken}` }, body: JSON.stringify(final) })

    const get = async (id = gameId) => (await call<{ seats: Record<string, { id: string; change: string }[]> }>(`/plays/${encodeURIComponent(id)}/achievements`)).body.seats
    const seats = await get()
    expect(Object.keys(seats).sort()).toEqual(['0', '2'])
    // 两个人都是第一局：初次登场；爱丽丝赢了还有首胜，鲍勃输了没有
    const ids = (k: string) => seats[k].map((a) => a.id)
    expect(ids('0')).toEqual(expect.arrayContaining(['games', 'wins']))
    expect(ids('2')).toContain('games')
    expect(ids('2')).not.toContain('wins')
    expect(await get('no-such-game')).toEqual({})
    // 早鸟按那桌的本地时间（说书人设备带来的时差）算，不按服务器的 UTC
    const tzFor = (hour: number) => ((((new Date().getUTCHours() - hour) % 24) + 36) % 24 - 12) * 60
    const at = async (hour: number) => (await call<{ seats: Record<string, { id: string }[]> }>(`/plays/${encodeURIComponent(gameId)}/achievements?tz=${tzFor(hour)}`)).body.seats['0'].map((a) => a.id)
    expect(await at(8)).toContain('earlyBird')
    expect(await at(15)).not.toContain('earlyBird')
    expect(await at(15)).not.toContain('nightOwl')
    // 隐藏了战绩：不给
    await call('/me/prefs', { token: bob.token, body: { hideStats: true } })
    expect(Object.keys(await get())).toEqual(['0'])
  })
})

describe('说书人战绩', () => {
  it('同步上来的存档算出摘要；删掉的局不算', async () => {
    const alice = await register()
    const game = (winner: string) => JSON.stringify({ gameID: 'x', playName: '暗流涌动', winner, playersAssignedCharacters: [{}, {}, {}, {}, {}, {}, {}], allLogs: [{ type: 9 }, { type: 10 }, { type: 11 }, { type: 10 }] })
    expect((await call('/me/games/h1', { method: 'PUT', token: alice.token, body: { savedAt: 10, data: game('good') } })).status).toBe(200)
    expect((await call('/me/games/h2', { method: 'PUT', token: alice.token, body: { savedAt: 20, data: game('') } })).status).toBe(200)
    expect((await call('/me/games/h3', { method: 'PUT', token: alice.token, body: { savedAt: 30, data: game('evil') } })).status).toBe(200)
    await call('/me/games/h3', { method: 'DELETE', token: alice.token })
    const hosted = (await call<{ id: string }[]>('/me/hosted', { token: alice.token })).body
    expect(hosted).toEqual([
      { id: 'h2', savedAt: 20, playName: '暗流涌动', players: 7, days: 2, nights: 2, calmNights: 1, v: HOSTED_VERSION },
      { id: 'h1', savedAt: 10, playName: '暗流涌动', players: 7, winner: 'good', days: 2, nights: 2, calmNights: 1, v: HOSTED_VERSION },
    ])
    // 别人发来查问题的存档：设成不计入说书人战绩
    expect((await call('/me/hosted/h1/hidden', { method: 'POST', token: alice.token, body: { hidden: true } })).status).toBe(200)
    expect((await call<{ id: string; hidden?: boolean }[]>('/me/hosted', { token: alice.token })).body.map((g) => [g.id, !!g.hidden])).toEqual([['h2', false], ['h1', true]])
    await call('/me/hosted/h1/hidden', { method: 'POST', token: alice.token, body: { hidden: false } })
    expect((await call<{ id: string; hidden?: boolean }[]>('/me/hosted', { token: alice.token })).body[1].hidden).toBeUndefined()
  })
  it('云端结束了的局，不收没结束的旧版本；同步计划留结束了的', async () => {
    const alice = await register()
    const game = (winner: string, logs: number) => JSON.stringify({ gameID: 'k1', playName: '冰与火之歌', winner, playersAssignedCharacters: [{}, {}, {}], allLogs: Array(logs).fill({ type: 3 }) })
    expect((await call('/me/games/k1', { method: 'PUT', token: alice.token, body: { savedAt: 10, data: game('evil', 9) } })).status).toBe(200)
    // 停在第 3 天的旧页面醒来，保存时间更新，但没有胜负：不收
    const stale = await call<{ error: string }>('/me/games/k1', { method: 'PUT', token: alice.token, body: { savedAt: 50, data: game('', 5) } })
    expect(stale.status).toBe(400)
    expect((await call<{ savedAt: number }>('/me/games/k1', { token: alice.token })).body.savedAt).toBe(10)
    // 结束后接着玩、再结束：照常收
    expect((await call('/me/games/k1', { method: 'PUT', token: alice.token, body: { savedAt: 60, data: game('good', 12) } })).status).toBe(200)
    // 新版网页带 ended：本机没结束、比云端新，改成下载云端结束了的
    const plan = (await call<SyncPlan>('/me/sync', { token: alice.token, body: { games: [{ id: 'k1', savedAt: 90, ended: false }], recaps: [] } })).body
    expect(plan.pull).toEqual(['k1'])
    expect(plan.push).toEqual([])
    // 管理接口修存档：照样写进去
    expect((await call(`/admin/games/k1?uid=${alice.user.id}`, { method: 'POST', token: 'test-admin', body: JSON.parse(game('', 3)) })).status).toBe(200)
    // 换掉之前的旧版本留着（新的在前，最多 3 份），能取回整份
    const versions = (await call<{ n: number; savedAt: number; winner?: string; logs: number }[]>(`/admin/games/k1/versions?uid=${alice.user.id}`, { token: 'test-admin' })).body
    expect(versions.map((v) => [v.savedAt, v.winner, v.logs])).toEqual([[60, 'good', 12], [10, 'evil', 9]])
    const back = (await call<{ savedAt: number; save: { winner: string; allLogs: unknown[] } }>(`/admin/games/k1/versions/${versions[0].n}?uid=${alice.user.id}`, { token: 'test-admin' })).body
    expect([back.savedAt, back.save.winner, back.save.allLogs.length]).toEqual([60, 'good', 12])
    for (let i = 0; i < 4; i++) await call(`/admin/games/k1?uid=${alice.user.id}`, { method: 'POST', token: 'test-admin', body: JSON.parse(game('good', 20 + i)) })
    expect((await call<unknown[]>(`/admin/games/k1/versions?uid=${alice.user.id}`, { token: 'test-admin' })).body.length).toBe(3)
    expect((await call(`/admin/games/k2?uid=${alice.user.id}`, { method: 'POST', token: 'test-admin', body: JSON.parse(game('', 3)) })).status).toBe(400)
    // 连 AI 复盘一起放进去
    const withRecap = { ...JSON.parse(game('evil', 30)), gameID: 'k3' }
    expect((await call(`/admin/games/k3?uid=${alice.user.id}`, { method: 'POST', token: 'test-admin', body: { save: withRecap, recap: { headline: '复盘' } } })).body).toEqual({ ok: true, recap: true })
    const k3 = (await call<{ save: { gameID: string }; recap: { headline: string } }>(`/admin/games/k3?uid=${alice.user.id}`, { token: 'test-admin' })).body
    expect(k3.save.gameID).toBe('k3')
    expect(k3.recap.headline).toBe('复盘')
  })
  it('旧版本的摘要读的时候重算', async () => {
    const alice = await register()
    const data = JSON.stringify({ gameID: 'x', playName: '暗流涌动', winner: 'good', playersIsAlive: [true, false, true], playersAssignedCharacters: [{}, {}, {}], allLogs: [] })
    await call('/me/games/h1', { method: 'PUT', token: alice.token, body: { savedAt: 10, data } })
    // 改成旧版本（没有 v、没有 aliveEnd）的摘要
    await runInDurableObject(env.USERDATA.get(env.USERDATA.idFromName(alice.user.id)), (_, state) => {
      state.storage.sql.exec('UPDATE game_summaries SET json = ?', JSON.stringify({ id: 'h1', savedAt: 10, playName: '暗流涌动', players: 3, winner: 'good', days: 0, nights: 0 }))
    })
    const hosted = (await call<{ aliveEnd?: number; v?: number }[]>('/me/hosted', { token: alice.token })).body
    expect(hosted[0]).toMatchObject({ aliveEnd: 2, v: HOSTED_VERSION })
  })
})

describe('管理接口：修正记错的战绩', () => {
  const admin = 'test-admin'
  it('没有口令就当没有；按实际座位重算角色、输赢、同桌，昵称跟着人；也能整局删掉', async () => {
    expect((await call('/admin/plays?name=x')).status).toBe(404)
    expect((await call('/admin/plays?name=x', { token: 'wrong' })).status).toBe(404)
    const alice = await register(uniq('爱丽丝'))
    const bob = await register(uniq('鲍勃'))
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 3 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    // 手机上爱丽丝坐 0 号、鲍勃坐 2 号，实际是反过来的
    for (const [seat, who] of [[0, alice], [2, bob]] as const) {
      const p = await connect(code)
      p.send({ type: 'hello' })
      p.send({ type: 'claim', seat, name: who.username })
      await p.waitFor('seated')
      p.send({ type: 'account', token: who.token })
      await p.waitFor('account')
    }
    const gameId = `fix-${uniq()}`
    const final = {
      winner: 'evil', results: [false, false, true], recap: null,
      game: { gameID: gameId, playName: '归乡邀约', playersIsAlive: [true, false, true] },
      roles: [{ name: '洗衣妇', evil: false, team: 'townsfolk' }, { name: '厨师', evil: false }, { name: '小恶魔', evil: true, team: 'demon' }],
    }
    await exports.default.fetch(`${BASE}/rooms/${code}/final`, { method: 'POST', headers: { Authorization: `Bearer ${hostToken}` }, body: JSON.stringify(final) })

    const list = await call<{ username: string; seat: number; role: string }[]>(`/admin/plays?id=${gameId}`, { token: admin })
    expect(list.body.map((x) => [x.username, x.seat, x.role]).sort()).toEqual([[alice.username, 0, '洗衣妇'], [bob.username, 2, '小恶魔']].sort())
    expect((await call(`/admin/plays/${gameId}/reseat`, { token: admin, body: { map: { 0: 2, 2: 2 } } })).status).toBe(400)
    const fixed = await call<{ fixed: unknown[] }>(`/admin/plays/${gameId}/reseat`, { token: admin, body: { map: { 0: 2, 2: 0 } } })
    expect(fixed.status).toBe(200)

    const a = (await call<PlayRecord[]>('/me/plays', { token: alice.token })).body.find((p) => p.gameId === gameId)!
    expect(a).toMatchObject({ seat: 2, role: '小恶魔', evil: true, win: true, team: 'demon', alive: true, nickname: alice.username })
    expect(a.mates).toEqual([{ id: bob.user.id, evil: false, name: bob.username }])
    const b = (await call<PlayRecord[]>('/me/plays', { token: bob.token })).body.find((p) => p.gameId === gameId)!
    expect(b).toMatchObject({ seat: 0, role: '洗衣妇', evil: false, win: false, team: 'townsfolk', nickname: bob.username })
    // 换角色图标：战绩和复盘里都换，别的不动；太大的、不是图片的不收
    const small = `data:image/png;base64,${'A'.repeat(5000)}`
    expect((await call(`/admin/plays/${gameId}/icons`, { token: 'wrong', body: { icons: { 小恶魔: small } } })).status).toBe(404)
    for (const bad of [`data:image/png;base64,${'A'.repeat(20_000)}`, 'data:text/html;base64,AAAA', 'javascript:1']) {
      expect((await call(`/admin/plays/${gameId}/icons`, { token: admin, body: { icons: { 小恶魔: bad } } })).status).toBe(400)
    }
    expect((await call(`/admin/plays/${gameId}/icons`, { token: admin, body: { icons: { 小恶魔: small } } })).status).toBe(200)
    expect((await call<PlayRecord[]>('/me/plays', { token: alice.token })).body.find((p) => p.gameId === gameId)).toEqual({ ...a, icon: small })
    expect((await call<PlayRecord[]>('/me/plays', { token: bob.token })).body.find((p) => p.gameId === gameId)).toEqual(b)
    const withIcon = (await call<FinalInfo>(`/me/plays/${gameId}`, { token: bob.token })).body
    expect(withIcon.roles!.map((r) => r.icon)).toEqual([undefined, undefined, small])
    expect(withIcon).toMatchObject({ winner: 'evil', results: [false, false, true] })
    // 复盘里的座位昵称也换过来
    const d = await call<FinalInfo>(`/me/plays/${gameId}`, { token: alice.token })
    expect(d.body.names).toEqual([bob.username, '', alice.username])

    const del = await call<{ deleted: string[] }>(`/admin/plays/${gameId}`, { method: 'DELETE', token: admin })
    expect(del.body.deleted.sort()).toEqual([alice.username, bob.username].sort())
    expect((await call<PlayRecord[]>('/me/plays', { token: alice.token })).body.some((p) => p.gameId === gameId)).toBe(false)
    expect((await call(`/me/plays/${gameId}`, { token: bob.token })).status).toBe(404)
  })
})

describe('同一个存档里接着玩的第二局', () => {
  const admin = 'test-admin'
  it('结束游戏的记录编号不一样就另起战绩编号，不盖掉上一局；管理接口能把盖掉的局分开、按别人的复盘恢复', async () => {
    const alice = await register(uniq('爱丽丝'))
    const bob = await register(uniq('鲍勃'))
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 2 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    let last: Client | null = null
    for (const [seat, who] of [[0, alice], [1, bob]] as const) {
      const p = last = await connect(code)
      p.send({ type: 'hello' })
      p.send({ type: 'claim', seat, name: who.username })
      await p.waitFor('seated')
      p.send({ type: 'account', token: who.token })
      await p.waitFor('account')
    }
    const gameID = `same-${uniq()}`
    const up = (endId: string | undefined, evilSeat: number) => exports.default.fetch(`${BASE}/rooms/${code}/final`, {
      method: 'POST', headers: { Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({
        winner: 'evil', results: [evilSeat === 0, evilSeat === 1], recap: null, game: { gameID, playName: '归乡邀约' },
        roles: [{ name: evilSeat === 0 ? '小恶魔' : '厨师', evil: evilSeat === 0 }, { name: evilSeat === 1 ? '小恶魔' : '厨师', evil: evilSeat === 1 }],
        ...(endId ? { endId } : {}),
      }),
    })
    await up('end-aaaaaaaa-1', 0)
    await up('end-aaaaaaaa-1', 0) // AI 复盘好了又传一次：还是同一局
    expect((await last!.waitFor('room', (m) => (m.room.ended?.version ?? 0) >= 2)).room.ended?.playId).toBeUndefined()
    await up('end-bbbbbbbb-2', 1) // 接着玩的第二局
    // 玩家页按 playId 找这一局的战绩（算这局新达成的成就），不拿到第一局的
    const ended = await last!.waitFor('room', (m) => !!m.room.ended?.playId)
    expect(ended.room.ended?.playId).toBe(`${gameID}-end-bbbb`)
    const plays = (await call<PlayRecord[]>('/me/plays', { token: alice.token })).body.filter((p) => p.gameId.startsWith(gameID))
    expect(plays.map((p) => [p.gameId, p.role]).sort()).toEqual([[gameID, '小恶魔'], [`${gameID}-end-bbbb`, '厨师']].sort())

    // 以前的中转没分开：第二局把第一局盖掉了。模拟：鲍勃只剩第二局（编号是第一局的），爱丽丝还有第一局
    await call(`/admin/plays/${gameID}-end-bbbb`, { method: 'DELETE', token: admin })
    await runInDurableObject(env.USERDATA.get(env.USERDATA.idFromName(bob.user.id)), (_, state) => {
      state.storage.sql.exec('DELETE FROM plays WHERE game_id = ?', gameID)
      state.storage.sql.exec('INSERT INTO plays (game_id, ended_at, json) VALUES (?, 1, ?)', gameID, JSON.stringify({ gameId: gameID, seat: 1, role: '小恶魔', playerCount: 2 }))
    })
    const d = await call<{ names: string[]; roles: string[] }>(`/admin/plays/${gameID}/detail?user=${alice.user.id}`, { token: admin })
    expect(d.body.names).toEqual([alice.username, bob.username])
    expect(d.body.roles).toEqual(['小恶魔（邪恶）', '厨师'])
    // ?all=1 列出所有记过的局
    const all = await call<{ gameId: string; users: string[] }[]>('/admin/plays?all=1', { token: admin })
    expect(all.body.find((g) => g.gameId === gameID)?.users.sort()).toEqual([alice.username, bob.username].sort())
    // ?raw=1 拿整份精简复盘（全部记录）
    const raw = await call<{ game: { allLogs: unknown[] } }>(`/admin/plays/${gameID}/detail?user=${alice.user.id}&raw=1`, { token: admin })
    expect(raw.body.game.allLogs).toEqual([])
    expect((await call<{ moved: string[] }>(`/admin/plays/${gameID}/move`, { token: admin, body: { users: [bob.user.id], to: `${gameID}-2` } })).body.moved).toEqual([bob.username])
    // 已经有这一局的不能重记
    expect((await call(`/admin/plays/${gameID}/rebuild`, { token: admin, body: { from: alice.user.id, seats: { [alice.user.id]: 0 } } })).status).toBe(400)
    const r = await call<{ rebuilt: { seat: number; role: string; nickname: string }[] }>(`/admin/plays/${gameID}/rebuild`, { token: admin, body: { from: alice.user.id, seats: { [bob.user.id]: 1 } } })
    expect(r.body.rebuilt).toEqual([{ username: bob.username, seat: 1, role: '厨师', nickname: bob.username }])
    const b = (await call<PlayRecord[]>('/me/plays', { token: bob.token })).body
    expect(b.find((p) => p.gameId === gameID)).toMatchObject({ seat: 1, role: '厨师', win: false, playName: '归乡邀约', detail: true, mates: [{ id: alice.user.id, evil: true }] })
    expect(b.find((p) => p.gameId === `${gameID}-2`)).toMatchObject({ role: '小恶魔' })

    // 结束前就离开座位的人：昵称是空的，补上；已经有的昵称不改，同桌名单按记了这一局的账号重算
    await runInDurableObject(env.USERDATA.get(env.USERDATA.idFromName(bob.user.id)), async (o) => {
      const play = (await o.rawPlays()).find((p) => p.gameId === gameID)!
      await o.replacePlay({ ...play, nickname: '', mates: [] }, JSON.stringify({ ...JSON.parse((await o.playDetail(gameID))!), names: [alice.username, ''] }))
    })
    expect((await call(`/admin/plays/${gameID}/names`, { token: admin, body: { names: { 5: '小红' } } })).status).toBe(400)
    const named = await call<{ changed: { username: string; nickname: string; names: string[] }[] }>(`/admin/plays/${gameID}/names`, { token: admin, body: { names: { 0: '别的', 1: '小红' } } })
    expect(named.body.changed.find((x) => x.username === bob.username)).toMatchObject({ nickname: '小红', names: [alice.username, '小红'] })
    expect((await call<PlayRecord[]>('/me/plays', { token: bob.token })).body.find((p) => p.gameId === gameID)).toMatchObject({ nickname: '小红', role: '厨师', mates: [{ id: alice.user.id, evil: true }] })
    expect((await call<{ id: string; name: string }[]>('/admin/users', { token: admin })).body).toContainEqual({ id: bob.user.id, name: bob.username })
    expect((await call('/admin/users', { token: alice.token })).status).toBe(404)
  })

  it('补上漏记的提名：每个人的复盘都换、表现重算，胜负昵称不动；少了原来的记录不收', async () => {
    const alice = await register(uniq('爱丽丝'))
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 3 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat: 0, name: '小红' })
    await p.waitFor('seated')
    p.send({ type: 'account', token: alice.token })
    await p.waitFor('account')
    const gameId = `logs-${uniq()}`
    const log = (id: string, type: number, messager: number, playerNumbers: number[] = []) => ({ id, type, messager, playerNumbers, playerCharacters: [], playerTeams: [], message: '', characterName: '', logText: '' })
    const logs = [log('a', 8, 0), log('b', 9, 0), log('c', 10, 0), log('d', 6, 2, [2])]
    const final = {
      winner: 'good', results: [true, true, false], recap: null,
      game: { gameID: gameId, playName: '归乡邀约', playersIsAlive: [true, false, true], playersAssignedCharacters: [{ name: '刀客', team: 'townsfolk' }, { name: '敲钟人', team: 'townsfolk' }, { name: '小恶魔', team: 'demon' }], allLogs: logs },
      roles: [{ name: '刀客', evil: false, team: 'townsfolk' }, { name: '敲钟人', evil: false, team: 'townsfolk' }, { name: '小恶魔', evil: true, team: 'demon' }],
    }
    await exports.default.fetch(`${BASE}/rooms/${code}/final`, { method: 'POST', headers: { Authorization: `Bearer ${hostToken}` }, body: JSON.stringify(final) })
    const mine = async () => (await call<PlayRecord[]>('/me/plays', { token: alice.token })).body.find((x) => x.gameId === gameId)!
    expect((await mine()).perf?.nominations).toBe(0)
    const url = `/admin/plays/${gameId}/logs`
    expect((await call(url, { token: alice.token, body: { logs } })).status).toBe(404)
    expect((await call(url, { token: admin, body: {} })).status).toBe(400)
    expect((await call(url, { token: admin, body: { logs: logs.slice(1) } })).status).toBe(400)
    const fixed = await call<{ changed: unknown[] }>(url, { token: admin, body: { logs: [...logs.slice(0, 3), log('new', 4, 1, [1, 2]), logs[3]] } })
    expect(fixed.body.changed).toEqual([{ username: alice.username, seat: 0, added: 1, nominations: 1, nominated: 0 }])
    expect(await mine()).toMatchObject({ nickname: '小红', role: '刀客', win: true, alive: true, perf: { nominations: 1 } })
    const raw = await call<{ game: { allLogs: { id: string }[] } }>(`/admin/plays/${gameId}/detail?user=${alice.user.id}&raw=1`, { token: admin })
    expect(raw.body.game.allLogs.map((l) => l.id)).toEqual(['a', 'b', 'c', 'new', 'd'])
  })
})

describe('登录口令过期、退出所有设备', () => {
  it('90 天没用的口令失效，定时任务清掉；退出所有设备后几台都要重新登录', async () => {
    const sub = `g-${crypto.randomUUID()}`
    const a = await googleLogin({ sub, name: uniq('甲') })
    const b = await googleLogin({ sub, name: uniq('甲') })
    expect((await call('/me', { token: a.body.token })).status).toBe(200)
    // 把 a 的口令改成 91 天前用过
    await runInDurableObject(env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')), async (_, state) => {
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(a.body.token))), (x) => x.toString(16).padStart(2, '0')).join('')
      state.storage.sql.exec('UPDATE sessions SET used_at = ? WHERE hash = ?', Date.now() - 91 * 24 * 3600e3, hash)
    })
    expect((await call('/me', { token: a.body.token, method: 'POST' })).status).not.toBe(200)
    expect((await call('/me', { token: b.body.token })).status).toBe(200)
    const c = await googleLogin({ sub, name: uniq('甲') })
    expect((await call('/auth/logout-all', { token: c.body.token, body: {} })).status).toBe(200)
    expect((await call('/me', { token: b.body.token })).status).toBe(401)
    expect((await call('/me', { token: c.body.token })).status).toBe(401)
  })
})

describe('开房间限流', () => {
  it('同一个 IP 一分钟最多开 10 个', async () => {
    const open = () => exports.default.fetch(`${BASE}/rooms`, { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.9' }, body: JSON.stringify({ seats: 5 }) })
    const codes = []
    for (let i = 0; i < 10; i++) codes.push((await open()).status)
    expect(codes.every((s) => s === 200)).toBe(true)
    expect((await open()).status).toBe(429)
    // 别的 IP 不受影响
    expect((await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.10' }, body: '{}' })).status).toBe(200)
  })
})

describe('定时任务：备份和恢复', () => {
  it('备份每个账号的数据，恢复后回到备份时的样子', async () => {
    const a = await register()
    await call('/me/games/bk1', { token: a.token, method: 'PUT', body: { savedAt: 1000, data: JSON.stringify({ gameID: 'bk1', playName: '备份测试' }) } })
    let report = await call<{ finished: boolean; backedUp: number; day: string }>('/admin/daily', { token: 'test-admin', body: {} })
    while (!report.body.finished) report = await call('/admin/daily', { token: 'test-admin', body: {} })
    const day = report.body.day
    expect((await call<string[]>('/admin/backups', { token: 'test-admin' })).body).toContain(day)
    // 删掉存档，再从备份恢复
    await call('/me/games/bk1', { token: a.token, method: 'DELETE' })
    expect((await call('/me/games/bk1', { token: a.token })).status).toBe(404)
    expect((await call('/admin/restore', { token: 'test-admin', body: { user: a.user.id, day } })).status).toBe(200)
    const got = await call<{ data: string }>('/me/games/bk1', { token: a.token })
    expect(got.status).toBe(200)
    expect(JSON.parse(got.body.data).playName).toBe('备份测试')
    const stats = await call<{ users: number; backup: boolean }>('/admin/stats', { token: 'test-admin' })
    expect(stats.body.users).toBeGreaterThan(0)
    expect(stats.body.backup).toBe(true)
  })
})

describe('备份不会超出 R2 免费额度', () => {
  it('这个月写入到了上限就停止备份，记下原因', async () => {
    await register()
    const month = new Date().toISOString().slice(0, 7)
    await runInDurableObject(env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')), async (_, state) => {
      await state.storage.put('dailyProgress', { day: '', done: 0 })
      await state.storage.put('backupUsage', { month, writes: 200_000, bytes: 0 })
    })
    const before = (await env.BACKUP.list()).objects.length
    const r = await call<{ backedUp: number; blocked?: string }>('/admin/daily', { token: 'test-admin', body: {} })
    expect(r.body.backedUp).toBe(0)
    expect(r.body.blocked).toContain('上限')
    expect((await env.BACKUP.list()).objects.length).toBe(before)
    const stats = await call<{ backupUsage: { blocked?: string } }>('/admin/stats', { token: 'test-admin' })
    expect(stats.body.backupUsage.blocked).toContain('上限')
  })
})

describe('好友', () => {
  type Friend = { id: string; name: string; privateStats?: boolean; room?: { code: string; role: string } }
  const friends = async (token: string) => (await call<Friend[]>('/me/friends', { token })).body
  /** 房间那边查账号是异步的，等到条件成立 */
  async function until(fn: () => Promise<boolean>) {
    for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 20)) }
    throw new Error('等不到')
  }

  it('管理接口替说书人补上没送到的结束：只认他正在带的这一局，玩家进结算，战绩按存档里的结束时刻记，不能补两次', async () => {
    const host = await register(uniq('说书人'))
    const player = await register(uniq('玩家'))
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 2 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    const h = await connect(code)
    h.send({ type: 'hello', hostToken })
    await h.waitFor('host')
    h.send({ type: 'account', token: host.token, gameId: 'late-1' })
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat: 1, name: '小红' })
    await p.waitFor('seated')
    p.send({ type: 'account', token: player.token })
    type Info = { code: string; gameId: string; ended: unknown; seats: { name: string; userId?: string }[][] } | null
    const info = async () => (await call<Info>(`/admin/hosting?uid=${host.user.id}`, { token: 'test-admin' })).body
    await until(async () => (await info())?.seats[1][0]?.userId === player.user.id)
    expect(await info()).toMatchObject({ code, gameId: 'late-1', ended: null, seats: [[], [{ name: '小红' }]] })
    const endedAt = Date.now() - 5 * 60 * 60 * 1000
    const final = (gameID: string) => ({ winner: 'evil', results: [true, false], recap: null, endId: 'e1', roles: [{ name: '小恶魔', evil: true }, { name: '洗衣妇', evil: false }], game: { gameID, playName: '晚到的局', endedAt } })
    const send = async (id: string, gameID = id, token = 'test-admin') => (await call(`/admin/hosting/${id}/final?uid=${host.user.id}`, { token, body: final(gameID) })).status
    expect(await send('late-1', 'late-1', 'wrong')).toBe(404)
    expect(await send('other')).toBe(400)
    expect(await send('late-1', 'other')).toBe(400)
    expect(await send('late-1')).toBe(200)
    expect((await p.waitFor('room', (m) => !!m.room.ended)).room.ended).toMatchObject({ winner: 'evil', gameId: 'late-1' })
    const plays = (await call<{ plays: { gameId: string; endedAt: number; role: string; win: boolean }[] }>('/me/plays', { token: player.token })).body
    const list = Array.isArray(plays) ? plays : plays.plays
    expect(list.find((x) => x.gameId === 'late-1')).toMatchObject({ role: '洗衣妇', win: false, endedAt })
    expect(await send('late-1')).toBe(400)
  })

  it('网页出错的报告：谁都能发，同样的错只记一行、数次数；只有站长看得到、能删', async () => {
    const owner = await register(uniq('站长'))
    await call('/admin/owners', { token: 'test-admin', body: { id: owner.user.id } })
    const err = { page: '/online/', msg: 'TypeError: x is undefined', stack: 'at f (boot.js:1:2)', ua: 'iPhone', ver: 'v0120' }
    expect((await call('/errors', { body: err })).status).toBe(200)
    expect((await call('/errors', { body: err })).status).toBe(200)
    expect((await call('/errors', { body: { ...err, msg: '' } })).status).toBe(400)
    expect((await call('/errors', { body: 'not json' })).status).toBe(400)
    expect((await call('/me/owner/errors', { token: (await register(uniq('玩家'))).token })).status).toBe(403)
    const list = (await call<{ key: string; msg: string; count: number }[]>('/me/owner/errors', { token: owner.token })).body
    const mine = list.find((x) => x.msg === err.msg)
    expect(mine?.count).toBe(2)
    expect((await call<{ errors: number; asr: unknown[] }>('/me/owner', { token: owner.token })).body.errors).toBeGreaterThan(0)
    await call('/me/owner/errors/' + encodeURIComponent(mine!.key), { token: owner.token, method: 'DELETE' })
    expect((await call<{ msg: string }[]>('/me/owner/errors', { token: owner.token })).body.some((x) => x.msg === err.msg)).toBe(false)
    await call('/admin/owners', { token: 'test-admin', body: { id: owner.user.id, on: false } })
  })

  it('站长自动和所有人是好友：设的时候和已有的人互相加上（删过的也恢复），之后新注册的也加上；撤了不再加新的', async () => {
    const old = await register(uniq('老玩家'))
    const owner = await register(uniq('站长'))
    type F = { id: string }[]
    const friendsOf = async (token: string) => (await call<F>('/me/friends', { token })).body.map((f) => f.id)
    await call('/me/friends', { token: old.token, body: { code: owner.user.friendCode } })
    await call(`/me/friends/${owner.user.id}/remove`, { token: old.token, body: {} })
    expect(await friendsOf(old.token)).not.toContain(owner.user.id)
    await call('/admin/owners', { token: 'test-admin', body: { id: owner.user.id } })
    expect(await friendsOf(owner.token)).toContain(old.user.id)
    expect(await friendsOf(old.token)).toContain(owner.user.id)
    const fresh = await register(uniq('新玩家'))
    expect(await friendsOf(fresh.token)).toContain(owner.user.id)
    expect(await friendsOf(owner.token)).toContain(fresh.user.id)
    await call('/admin/owners', { token: 'test-admin', body: { id: owner.user.id, on: false } })
    const later = await register(uniq('更新的玩家'))
    expect(await friendsOf(later.token)).not.toContain(owner.user.id)
    expect(await friendsOf(owner.token)).toContain(fresh.user.id)
  })

  it('站长后台：只有站长能用；看全站对局、开着的房间，替说书人结束、补 AI 复盘', async () => {
    const owner = await register(uniq('站长'))
    const host = await register(uniq('说书人'))
    const player = await register(uniq('玩家'))
    expect((await call('/me/owner', { token: owner.token })).status).toBe(403)
    await call('/admin/owners', { token: 'test-admin', body: { id: owner.user.id } })
    expect((await call<{ users: number }>('/me/owner', { token: owner.token })).body.users).toBeGreaterThan(0)
    // 网页和中转不在同一个域名：返回要带跨域头，不然浏览器拿不到（2026-12-20 上线后入口一直不出来）
    for (const path of ['/me/owner', '/me/owner/games', '/me/owner/rooms', '/me/owner/users', '/me/owner/feedback']) {
      const res = await exports.default.fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${owner.token}` } })
      expect(res.headers.get('Access-Control-Allow-Origin'), path).toBe('*')
    }
    expect((await call('/me/owner', { token: host.token })).status).toBe(403)
    // 说书人同步了一局没结束的存档、开着房间，玩家坐着
    const save = { gameID: 'owner-1', playName: '站长帮忙的局', playersAssignedCharacters: [{ name: '小恶魔' }, { name: '洗衣妇' }], allLogs: [] }
    expect((await call('/me/games/owner-1', { token: host.token, method: 'PUT', body: { savedAt: Date.now() - 60_000, data: JSON.stringify(save) } })).status).toBe(200)
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 2 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    const h = await connect(code)
    h.send({ type: 'hello', hostToken })
    await h.waitFor('host')
    h.send({ type: 'account', token: host.token, gameId: 'owner-1' })
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat: 1, name: '小红' })
    await p.waitFor('seated')
    p.send({ type: 'account', token: player.token })
    type Room = { code: string; gameId: string; uid: string; host: string; ended: unknown; seats: { name: string }[][] }
    const rooms = async () => (await call<Room[]>('/me/owner/rooms', { token: owner.token })).body
    await until(async () => (await rooms()).some((r) => r.code === code))
    expect((await rooms()).find((r) => r.code === code)).toMatchObject({ gameId: 'owner-1', uid: host.user.id, host: host.user.username, ended: null })
    // 替说书人结束：玩家进结算、战绩记上，结束了的存档存回说书人账号
    const ended = { ...save, winner: 'evil', endedAt: Date.now() }
    const final = { winner: 'evil', results: [true, false], recap: null, endId: 'e1', roles: [{ name: '小恶魔', evil: true }, { name: '洗衣妇', evil: false }], game: ended }
    expect((await call('/me/owner/rooms/' + host.user.id + '/owner-1/final', { token: host.token, body: final })).status).toBe(403)
    expect((await call('/me/owner/rooms/' + host.user.id + '/owner-1/final', { token: owner.token, body: final })).status).toBe(200)
    expect((await p.waitFor('room', (m) => !!m.room.ended)).room.ended).toMatchObject({ winner: 'evil', gameId: 'owner-1' })
    const one = await call<{ game: { winner?: string }; recap: unknown }>('/me/owner/games/' + host.user.id + '/owner-1', { token: owner.token })
    expect(one.body).toMatchObject({ game: { winner: 'evil' }, recap: null })
    const games = (await call<{ hosted: { id: string; uid: string }[]; plays: { gameId: string }[] }>('/me/owner/games', { token: owner.token })).body
    expect(games.hosted.find((g) => g.id === 'owner-1')).toMatchObject({ uid: host.user.id })
    expect(games.plays.find((g) => g.gameId === 'owner-1')).toBeUndefined()
    // 补 AI 复盘：发给房间里的人，记进玩家战绩，存进说书人账号
    const recap = { winner: '邪恶', mvp: [{ seat: 2, reason: '好' }] }
    expect((await call<{ room?: string }>('/me/owner/games/' + host.user.id + '/owner-1/recap', { token: owner.token, body: { recap } })).body.room).toBe(code)
    expect((await call<FinalInfo>('/me/plays/owner-1', { token: player.token })).body.recap).toMatchObject(recap)
    expect((await call<{ recap: unknown }>('/me/owner/games/' + host.user.id + '/owner-1', { token: owner.token })).body.recap).toMatchObject(recap)
    await call('/admin/owners', { token: 'test-admin', body: { id: owner.user.id, on: false } })
  })

  it('说书人换一台设备接着带：同一个账号、同一个存档才能接；原来那台断开、口令作废，玩家还在座位上', async () => {
    const host = await register(uniq('说书人'))
    const other = await register(uniq('别人'))
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 2 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    const mine = async (token: string) => (await call<{ code: string; gameId: string; online: boolean } | null>('/me/room', { token })).body
    const h = await connect(code)
    h.send({ type: 'hello', hostToken })
    await h.waitFor('host')
    expect(await mine(host.token)).toBeNull()
    h.send({ type: 'account', token: host.token, gameId: 'game-1' })
    await until(async () => !!(await mine(host.token)))
    expect(await mine(host.token)).toEqual({ code, gameId: 'game-1', online: true })
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat: 0, name: '小红' })
    await p.waitFor('seated')

    const take = (token: string | undefined, gameId: string) => call<{ code: string; hostToken: string; online: boolean }>('/me/room/take', { body: { gameId }, token })
    expect((await take(undefined, 'game-1')).status).toBe(401)
    expect((await take(other.token, 'game-1')).status).toBe(404)
    expect((await take(host.token, 'game-2')).status).toBe(404)
    expect(await mine(other.token)).toBeNull()

    const taken = await take(host.token, 'game-1')
    expect(taken.body).toMatchObject({ code, online: true })
    expect(taken.body.hostToken).not.toBe(hostToken)
    expect(await h.waitFor('error')).toMatchObject({ code: 'bad-token', moved: true })
    expect(await mine(host.token)).toMatchObject({ code, online: false })

    const h2 = await connect(code)
    h2.send({ type: 'hello', hostToken: taken.body.hostToken })
    await h2.waitFor('host')
    expect((await h2.waitFor('room')).room.seats[0]).toMatchObject({ taken: true, name: '小红' })
    // 原来那台后来再打开：告诉它房间换到别处了，不给它说书人的东西
    const old = await connect(code)
    old.send({ type: 'hello', hostToken })
    expect(await old.waitFor('error')).toMatchObject({ code: 'bad-token', moved: true })
    expect(old.log.some((m) => m.type === 'host')).toBe(false)
    // 随便写的口令只说不是说书人
    const fake = await connect(code)
    fake.send({ type: 'hello', hostToken: 'nope' })
    expect((await fake.waitFor('error')).moved).toBeUndefined()
    // 房间关了就没有了
    h2.send({ type: 'close' })
    await until(async () => (await mine(host.token)) === null)
  })

  it('一起玩完一局，说书人和登录了的玩家互相加好友；好友能看到谁在哪个房间、看战绩；删了不再自动加回来，好友链接能加回来', async () => {
    const host = await register(uniq('说书人'))
    const alice = await register(uniq('爱丽丝'))
    const bob = await register(uniq('鲍勃'))
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 3 }) })
    const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
    const h = await connect(code)
    h.send({ type: 'hello', hostToken })
    await h.waitFor('host')
    h.send({ type: 'account', token: host.token })
    const players: Client[] = []
    for (const [seat, who] of [[0, alice], [1, bob], [2, null]] as const) {
      const p = await connect(code)
      p.send({ type: 'hello' })
      p.send({ type: 'claim', seat, name: `玩家${seat + 1}` })
      await p.waitFor('seated')
      if (who) { p.send({ type: 'account', token: who.token }); await p.waitFor('account') }
      players.push(p)
    }
    // 还没一起玩完一局：不是好友
    expect(await friends(alice.token)).toEqual([])
    // 用的是剧本库里的剧本：结束后说书人和登录了的玩家都能给它打分
    const script = Array.from({ length: 6 }, (_, i) => ({ id: `rate${i}`, name: `评分角色${i}`, team: i === 5 ? 'demon' : 'townsfolk', ability: `能力${i}` }))
    const { id: scriptId } = (await call<{ id: string }>('/me/library', { token: host.token, body: { name: '评分剧本', author: '', items: script } })).body
    const played = async (token: string) => (await call<{ played: string[] }>('/me/library', { token })).body.played
    expect(await played(alice.token)).toEqual([])

    const final = {
      winner: 'good', results: [true, true, false], recap: null,
      game: { gameID: 'friends-1', playName: '暗流涌动', playableCharacters: script },
      roles: [{ name: '洗衣妇', evil: false }, { name: '厨师', evil: false }, { name: '小恶魔', evil: true }],
    }
    await exports.default.fetch(`${BASE}/rooms/${code}/final`, { method: 'POST', headers: { Authorization: `Bearer ${hostToken}` }, body: JSON.stringify(final) })
    await until(async () => (await friends(alice.token)).length === 2)
    for (const who of [host, alice, bob]) expect(await played(who.token)).toEqual([scriptId])
    const fa = await friends(alice.token)
    expect(fa.find((f) => f.id === host.user.id)).toMatchObject({ name: host.username, room: { code, role: 'host' } })
    expect(fa.find((f) => f.id === bob.user.id)).toMatchObject({ name: bob.username, room: { code, role: 'player' } })
    expect((await friends(host.token)).map((f) => f.id).sort()).toEqual([alice.user.id, bob.user.id].sort())

    // 好友的战绩
    const s = await call<{ name: string; plays: PlayRecord[]; hosted: unknown[] }>(`/me/friends/${alice.user.id}/plays`, { token: bob.token })
    expect(s.status).toBe(200)
    expect(s.body.name).toBe(alice.username)
    expect(s.body.plays).toHaveLength(1)
    expect(s.body.plays[0]).toMatchObject({ gameId: 'friends-1', win: true })
    // 不带同桌是谁（编号、名字）、房间号，只留“第几个人”好算成就；自己的战绩里照旧有。也不能看好友某一局的复盘
    expect(s.body.plays[0].mates?.length).toBeGreaterThan(0)
    expect(s.body.plays[0].roomCode).toBe('')
    expect(JSON.stringify(s.body)).not.toContain(bob.user.id)
    expect(JSON.stringify(s.body)).not.toContain(bob.username)
    expect(JSON.stringify((await call('/me/plays', { token: alice.token })).body)).toContain(bob.user.id)
    expect((await call('/me/plays/friends-1', { token: alice.token })).status).toBe(200)
    expect((await call(`/me/friends/${alice.user.id}/plays/friends-1`, { token: bob.token })).status).toBe(404)
    // 不是好友的看不到
    const stranger = await register()
    expect((await call(`/me/friends/${alice.user.id}/plays`, { token: stranger.token })).status).toBe(403)
    // 不给好友看
    const priv = await call<{ privateStats?: boolean }>('/me/prefs', { token: alice.token, body: { privateStats: true } })
    expect(priv.body.privateStats).toBe(true)
    expect((await friends(bob.token)).find((f) => f.id === alice.user.id)?.privateStats).toBe(true)
    expect((await call(`/me/friends/${alice.user.id}/plays`, { token: bob.token })).status).toBe(403)
    // 改 privateStats 不动 hideStats
    const both = await call<{ privateStats?: boolean; hideStats?: boolean }>('/me/prefs', { token: alice.token, body: { hideStats: true } })
    expect(both.body).toMatchObject({ privateStats: true, hideStats: true })
    // 头像：好友列表里带着；格式不对的不收；null 是不用头像
    expect((await call<{ avatar?: string }>('/me/prefs', { token: alice.token, body: { avatar: 'owl' } })).body.avatar).toBe('owl')
    expect((await friends(bob.token)).find((f) => f.id === alice.user.id)).toMatchObject({ avatar: 'owl' })
    // 换了头像再发一次 account：房间里她的座位带上头像，大家的玩家列表里显示
    players[0].send({ type: 'account', token: alice.token })
    await h.waitFor('room', (m) => m.room.seats[0].avatar === 'owl')
    expect((await players[1].waitFor('room', (m) => m.room.seats[0].avatar === 'owl')).room.seats[1].avatar).toBeUndefined()
    expect((await call('/me/prefs', { token: alice.token, body: { avatar: '<script>' } })).status).toBe(400)
    expect((await call<{ avatar?: string }>('/me/prefs', { token: alice.token, body: { avatar: null } })).body.avatar).toBeUndefined()

    // 离开座位：好友那边不再写他在这个房间
    players[1].send({ type: 'leave' })
    await until(async () => !(await friends(alice.token)).find((f) => f.id === bob.user.id)?.room)

    // 邀请好友进房间：在同一个房间里的不用邀请；离开了的能邀请，同一个人一分钟内只能一次；不是好友的不行
    expect((await call<{ error: string }>(`/me/friends/${host.user.id}/invite`, { method: 'POST', token: alice.token })).body.error).toBe('对方已在当前房间中')
    // 存推送订阅：只收几家浏览器的推送服务
    expect((await call('/me/push', { token: bob.token, body: { sub: { endpoint: 'https://evil.example/x', keys: { p256dh: 'a', auth: 'b' } } } })).status).toBe(400)
    expect((await call('/me/push', { token: bob.token, body: { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'a', auth: 'b' } } } })).status).toBe(200)
    const inv = await call<{ sent: number }>(`/me/friends/${bob.user.id}/invite`, { method: 'POST', token: alice.token })
    expect(inv.status).toBe(200)
    expect((await call<{ error: string }>(`/me/friends/${bob.user.id}/invite`, { method: 'POST', token: alice.token })).body.error).toBe('刚邀请过，请稍后再邀请')
    const passer = await register(uniq('路人'))
    expect((await call<{ error: string }>(`/me/friends/${passer.user.id}/invite`, { method: 'POST', token: alice.token })).body.error).toBe('双方还不是好友')
    // 不在房间里的人邀请不了
    expect((await call<{ error: string }>(`/me/friends/${alice.user.id}/invite`, { method: 'POST', token: bob.token })).body.error).toBe('当前不在房间中')

    // 删好友：两边都没了；再结束一次也不自动加回来
    expect((await call(`/me/friends/${bob.user.id}/remove`, { method: 'POST', token: alice.token })).status).toBe(200)
    expect((await friends(bob.token)).map((f) => f.id)).toEqual([host.user.id])
    // 好友链接（随机码）：手动加回来；拿账号编号加不了，也查不到是谁
    const link = alice.user.friendCode!
    expect(link).toMatch(/^[a-z0-9]{12}$/)
    expect((await call('/me/friends', { token: bob.token, body: { id: alice.user.id } })).status).toBe(400)
    expect((await call('/me/friends', { token: bob.token, body: { code: alice.user.id } })).status).toBe(400)
    expect((await call(`/me/users/${alice.user.id}`, { token: bob.token })).status).toBe(404)
    expect((await call(`/me/friend-code/${alice.user.id}`, { token: bob.token })).status).toBe(404)
    expect(JSON.stringify(await friends(host.token))).not.toContain(link)
    expect((await call<{ name: string }>(`/me/friend-code/${link}`, { token: bob.token })).body).toEqual({ name: alice.username })
    expect((await call<{ self?: boolean }>(`/me/friend-code/${link}`, { token: alice.token })).body.self).toBe(true)
    expect((await call('/me/friends', { token: bob.token, body: { code: link } })).status).toBe(200)
    expect((await friends(alice.token)).map((f) => f.id).sort()).toEqual([host.user.id, bob.user.id].sort())
    expect((await call('/me/friends', { token: bob.token, body: { code: bob.user.friendCode } })).status).toBe(400)
    expect((await call('/me/friends', { token: bob.token, body: { code: 'nope' } })).status).toBe(400)

    // 关掉房间：都不在房间里了
    h.send({ type: 'close' })
    await until(async () => (await friends(alice.token)).every((f) => !f.room))
  })

  it('删了好友以后又一起玩了一局：不自动加回来', async () => {
    const alice = await register()
    const bob = await register()
    const play = async (gameID: string) => {
      const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats: 2 }) })
      const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
      for (const [seat, who] of [[0, alice], [1, bob]] as const) {
        const p = await connect(code)
        p.send({ type: 'hello' })
        p.send({ type: 'claim', seat, name: `玩家${seat + 1}` })
        await p.waitFor('seated')
        p.send({ type: 'account', token: who.token })
        await p.waitFor('account')
      }
      const final = { winner: 'good', results: [true, false], recap: null, game: { gameID }, roles: [{ name: '厨师', evil: false }, { name: '小恶魔', evil: true }] }
      await exports.default.fetch(`${BASE}/rooms/${code}/final`, { method: 'POST', headers: { Authorization: `Bearer ${hostToken}` }, body: JSON.stringify(final) })
    }
    await play('again-1')
    await until(async () => (await friends(alice.token)).length === 1)
    await call(`/me/friends/${alice.user.id}/remove`, { method: 'POST', token: bob.token })
    expect(await friends(alice.token)).toEqual([])
    await play('again-2')
    expect((await call<PlayRecord[]>('/me/plays', { token: alice.token })).body).toHaveLength(2)
    expect(await friends(alice.token)).toEqual([])
  })
})

describe('年度总结推送', () => {
  const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...(b instanceof Uint8Array ? b : new Uint8Array(b)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const ec = (name: 'ECDH' | 'ECDSA', use: 'deriveBits' | 'sign') => crypto.subtle.generateKey({ name, namedCurve: 'P-256' }, true, [use]) as Promise<CryptoKeyPair>
  /** 假装是一台手机：给出订阅的公钥，收到推送后解开（RFC 8291 反过来做一遍） */
  async function phone() {
    const keys = await ec('ECDH', 'deriveBits')
    const pub = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey) as ArrayBuffer)
    const auth = crypto.getRandomValues(new Uint8Array(16))
    const hkdf = async (salt: Uint8Array, ikm: ArrayBuffer, info: Uint8Array, n: number) => crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8)
    const text = (s: string) => new TextEncoder().encode(s)
    const open = async (body: Uint8Array) => {
      const salt = body.slice(0, 16), sender = body.slice(21, 21 + body[20])
      const from = await crypto.subtle.importKey('raw', sender, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
      const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: from } as unknown as SubtleCryptoDeriveKeyAlgorithm, keys.privateKey, 256)
      const ikm = await hkdf(auth, shared, new Uint8Array([...text('WebPush: info\0'), ...pub, ...sender]), 32)
      const cek = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, text('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt'])
      const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hkdf(salt, ikm, text('Content-Encoding: nonce\0'), 12) }, cek, body.slice(21 + body[20])))
      return JSON.parse(new TextDecoder().decode(plain.slice(0, -1))) as { title: string; body: string; url: string; tag: string }
    }
    return { keys: { p256dh: b64u(pub), auth: b64u(auth) }, open }
  }

  it('到点前不发；到点后一批批发完，同一年只发一次；隐藏了战绩的不发，失效的订阅删掉；手机解得开，文字按设备语言', async () => {
    const { yearPushIfDue } = await import('../src/yearPush')
    const { REVIEW_OPENS, REVIEW_YEAR } = await import('../../web/src/account/yearReviewTime')
    const [a, hidden, device, vapid] = [await register(), await register(), await phone(), await ec('ECDSA', 'sign')]
    await call('/me/prefs', { token: hidden.token, body: { hideStats: true } })
    const at = (name: string) => `https://fcm.googleapis.com/fcm/send/year-${name}`
    const stub = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
    const secret = JSON.stringify(await crypto.subtle.exportKey('jwk', vapid.privateKey))
    // 比一批（40 台）多，要发两批以上
    await runInDurableObject(stub, (o, s) => {
      const add = (user: string, name: string, lang?: string) => s.storage.sql.exec('INSERT INTO push_subs (endpoint, user_id, sub, at) VALUES (?, ?, ?, ?)', at(name), user, JSON.stringify({ endpoint: at(name), keys: device.keys, lang }), Date.now())
      for (let i = 0; i < 90; i++) add(a.user.id, `zh-${i}`)
      add(a.user.id, 'en', 'en'); add(a.user.id, 'gone'); add(hidden.user.id, 'hidden')
      Object.assign((o as unknown as { env: object }).env, { VAPID_PRIVATE_JWK: secret })
    })
    const got = new Map<string, { headers: Headers; body: Uint8Array }>()
    const fake = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const name = String(url).replace(at(''), '')
      expect(got.has(name)).toBe(false)
      got.set(name, { headers: new Headers(init?.headers), body: init?.body as Uint8Array })
      return new Response(null, { status: name === 'gone' ? 410 : 201 })
    })
    try {
      expect(await yearPushIfDue(env, REVIEW_OPENS - 1)).toBe(false)
      expect(got.size).toBe(0)
      expect(await yearPushIfDue(env, REVIEW_OPENS)).toBe(true)
      expect(await yearPushIfDue(env, REVIEW_OPENS + 3600_000)).toBe(false)
      for (let i = 0; i < 20 && await runDurableObjectAlarm(stub); i++) { /* 一批批发完 */ }
    } finally { fake.mockRestore() }
    const state = await runInDurableObject(stub, (_, s) => s.storage.get<{ done: boolean; sent: number; gone: number }>(`yearPush:${REVIEW_YEAR}`))
    expect(state).toMatchObject({ done: true, gone: 1 })
    expect(got.has('hidden')).toBe(false)
    expect([...got.keys()].filter((k) => k.startsWith('zh-'))).toHaveLength(90)
    // 跨年夜没连网的手机，三天内连上也收得到
    expect(got.get('zh-0')!.headers.get('TTL')).toBe(String(3 * 24 * 3600))
    expect(got.get('zh-0')!.headers.get('Authorization')).toMatch(/^vapid t=.+, k=.+/)
    expect(await device.open(got.get('zh-0')!.body)).toEqual({ title: '你的 2026 年度总结来了', body: '点开看看你在钟楼里的这一年', url: '?review=2026', tag: 'year-review' })
    expect(await device.open(got.get('en')!.body)).toMatchObject({ title: 'Your 2026 in Review is here', url: '?review=2026' })
    const left = await runInDurableObject(stub, (_, s) => s.storage.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM push_subs WHERE endpoint = ?", at('gone')).one().n)
    expect(left).toBe(0)
  })
})

describe('录音转文字', () => {
  const audio = btoa('假装是一段录音'.repeat(10).replace(/[^\x00-\x7f]/g, 'a'))
  it('开着房间带说书人口令、或者登录了才能转；转的是这一段，不存', async () => {
    expect((await call('/transcribe', { body: { audio, seconds: 30 } })).status).toBe(401)
    const { token } = await register()
    const r = await call<{ text: string; left: number }>('/transcribe', { body: { audio, seconds: 30 }, token })
    expect(r.status).toBe(200)
    expect(r.body.text).toBe('转好了 30 秒')
    const room = (await call<{ code: string; hostToken: string }>('/rooms', { body: { seats: 5 } })).body
    expect((await call('/transcribe', { body: { audio, seconds: 12.3, room: room.code }, token: room.hostToken })).body).toMatchObject({ text: '转好了 13 秒' })
    expect((await call('/transcribe', { body: { audio, seconds: 12, room: room.code }, token: 'x' })).status).toBe(401)
    expect((await call('/transcribe', { body: { audio: '不是 base64', seconds: 12 }, token })).status).toBe(400)
    expect((await call('/transcribe', { body: 'x', token })).status).toBe(400)
    const res = await exports.default.fetch(`${BASE}/transcribe`, { method: 'POST', body: JSON.stringify({ audio }) })
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
  })

  it('每天的额度：只有全站上限，一个人能用满，转失败的退回去', async () => {
    const stub = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
    const limits = { all: 100 }
    const now = Date.UTC(2026, 0, 20, 1)
    await runInDurableObject(stub, async (a) => {
      expect(await a.asrUse('a', 50, limits, now)).toBe(50)
      expect(await a.asrUse('a', 40, limits, now)).toBe(10)
      expect(await a.asrUse('b', 20, limits, now)).toBeNull()
      expect(await a.asrUse('a', -40, limits, now)).toBe(50)
      expect(await a.asrUse('b', 20, limits, now)).toBe(30)
      // 第二天重新算
      expect(await a.asrUse('a', 100, limits, now + 24 * 3600_000)).toBe(0)
    })
  })
})

describe('2026-12-22 检查出来的', () => {
  const accounts = () => env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  async function room(seats: number) {
    const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats }) })
    return (await res.json()) as { code: string; hostToken: string }
  }
  async function sit(code: string, seat: number, token: string) {
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat, name: `玩家${seat + 1}` })
    await p.waitFor('seated')
    p.send({ type: 'account', token })
    await p.waitFor('account')
    return p
  }
  const end = (code: string, hostToken: string, final: unknown) => exports.default.fetch(`${BASE}/rooms/${code}/final`, { method: 'POST', headers: { Authorization: `Bearer ${hostToken}` }, body: JSON.stringify(final) })

  it('复盘在别的设备上重新生成过：带着时间的设备下次同步再下载，旧版网页照旧', async () => {
    const a = await register()
    const put = (text: string) => call<{ at: number }>('/me/recaps/r1', { method: 'PUT', token: a.token, body: text })
    await call('/me/games/r1', { method: 'PUT', token: a.token, body: { savedAt: 10, data: '{}' } })
    const first = (await put('{"v":1}')).body.at
    const sync = (extra: object) => call<SyncPlan>('/me/sync', { token: a.token, body: { games: [{ id: 'r1', savedAt: 10 }], recaps: ['r1'], ...extra } }).then((r) => r.body)
    expect(await sync({ recapAt: { r1: first } })).toMatchObject({ recapPull: [], recapAt: { r1: first } })
    await new Promise((r) => setTimeout(r, 5))
    const second = (await put('{"v":2}')).body.at
    expect(second).toBeGreaterThan(first)
    expect((await sync({ recapAt: { r1: first } })).recapPull).toEqual(['r1'])
    // 不知道自己那份是什么时候的：先不下载，只告诉它云端的时间
    expect(await sync({ recapAt: {} })).toMatchObject({ recapPull: [], recapAt: { r1: second } })
    const old = await sync({})
    expect(old.recapPull).toEqual([])
    expect(old.recapAt).toBeUndefined()
  })

  it('说书人用同一个账号又坐进自己的房间：还算在带这个房间，离开座位也不丢', async () => {
    const a = await register()
    const { code, hostToken } = await room(2)
    const host = await connect(code)
    host.send({ type: 'hello', hostToken })
    await host.waitFor('host')
    host.send({ type: 'account', token: a.token })
    const role = () => runInDurableObject(accounts(), async (_o, state) => state.storage.sql.exec<{ role: string }>('SELECT role FROM presence WHERE user_id = ?', a.user.id).toArray().map((r) => r.role))
    for (let i = 0; i < 50 && !(await role()).length; i++) await new Promise((r) => setTimeout(r, 10))
    const p = await sit(code, 0, a.token)
    expect(await role()).toEqual(['host'])
    p.send({ type: 'leave' })
    await host.waitFor('room', (m) => !m.room.seats[0].taken, host.log.length)
    expect(await role()).toEqual(['host'])
  })

  it('入座以后删了账号：结束时不再给他记战绩', async () => {
    const a = await register()
    const b = await register()
    const { code, hostToken } = await room(2)
    await sit(code, 0, a.token)
    await sit(code, 1, b.token)
    expect((await call('/me/delete', { token: a.token, method: 'POST', body: {} })).status).toBe(200)
    await end(code, hostToken, { winner: 'good', results: [true, true], recap: null, roles: [{ name: '厨师', evil: false }, { name: '洗衣妇', evil: false }], game: { gameID: 'gone-1', playName: '暗流涌动' } })
    expect((await call<PlayRecord[]>('/me/plays', { token: b.token })).body[0].mates).toEqual([])
    await runInDurableObject(env.USERDATA.get(env.USERDATA.idFromName(a.user.id)), async (_o, state) => {
      expect(state.storage.sql.exec('SELECT game_id FROM plays').toArray()).toEqual([])
    })
  })

  it('以前把“邪恶”标记记成了角色名：读战绩时换回手上那张牌，点开的复盘也改', async () => {
    const a = await register()
    const { code, hostToken } = await room(2)
    await sit(code, 0, a.token)
    const cards = [{ id: '1', name: '政客', team: 'outsider', imageURL: 'https://example.com/p.png' }, { id: '2', name: '小恶魔', team: 'demon', imageURL: '' }]
    await end(code, hostToken, { winner: 'evil', results: [true, true], recap: null, roles: [{ name: '政客', evil: true, team: 'outsider' }, { name: '小恶魔', evil: true, team: 'demon' }], game: { gameID: 'pseudo-1', playName: '暗流涌动', playersAssignedCharacters: cards, allLogs: [] } })
    // 改成以前存的样子
    await runInDurableObject(env.USERDATA.get(env.USERDATA.idFromName(a.user.id)), async (o, state) => {
      const u = o as unknown as { playDetail(id: string): Promise<string>; recordPlay(p: unknown, d: string): Promise<void> }
      const p = JSON.parse(state.storage.sql.exec<{ json: string }>('SELECT json FROM plays').toArray()[0].json) as PlayRecord
      const d = JSON.parse(await u.playDetail('pseudo-1')) as { roles: object[] }
      d.roles[0] = { name: '邪恶', evil: true, team: 'misc', icon: 'https://example.com/evil.png' }
      await u.recordPlay({ ...p, role: '邪恶', team: 'misc', icon: 'https://example.com/evil.png', perf: { ...p.perf, v: 16 } }, JSON.stringify(d))
    })
    expect((await call<PlayRecord[]>('/me/plays', { token: a.token })).body[0]).toMatchObject({ role: '政客', team: 'outsider', icon: 'https://example.com/p.png', evil: true, perf: { v: PERF_VERSION } })
    expect((await call<{ roles: object[] }>('/me/plays/pseudo-1', { token: a.token })).body.roles[0]).toEqual({ name: '政客', evil: true, team: 'outsider', icon: 'https://example.com/p.png' })
  })

  it('每日备份：总大小超过上限停了以后，第二天重新量，降下来就接着备份；没做完的第二天从后面接着做', async () => {
    await register()
    const month = new Date().toISOString().slice(0, 7)
    const daily = () => call<{ backedUp: number; blocked?: string; finished: boolean }>('/admin/daily', { token: 'test-admin', body: {} })
    await runInDurableObject(accounts(), async (_o, state) => {
      await state.storage.put('dailyProgress', { day: '2000-01-01', done: 3, total: 3 })
      await state.storage.put('backupUsage', { month, writes: 0, bytes: 100 * 1024 ** 3, blocked: '备份总大小 100.00 GB，超过上限' })
    })
    const r = (await daily()).body
    expect(r.blocked).toBeUndefined()
    expect(r.backedUp).toBeGreaterThan(0)
    // 昨天只做到一半：今天先做排在后面的
    const ids = await runInDurableObject(accounts(), async (_o, state) => state.storage.sql.exec<{ id: string }>('SELECT id FROM users').toArray().map((u) => u.id).sort())
    const mid = ids[Math.floor(ids.length / 2)]
    await runInDurableObject(accounts(), async (_o, state) => { await state.storage.put('dailyProgress', { day: '2000-01-01', done: 1, total: ids.length, last: mid }) })
    await daily()
    const prog = await runInDurableObject(accounts(), async (_o, state) => state.storage.get<{ start?: string; last?: string; done: number; failed?: number }>('dailyProgress'))
    const order = [...ids.filter((x) => x > mid), ...ids.filter((x) => x <= mid)]
    expect(prog).toMatchObject({ start: mid, last: order[prog!.done - 1], failed: 0 })
  })

  it('一次备份几个账号跟着人数走', () => {
    expect([1, 27, 240, 500, 5000].map(batchOf)).toEqual([10, 10, 12, 25, 40])
  })
})

