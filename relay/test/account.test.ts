// 账号、说书人存档同步、玩家战绩：在本机模拟的 Workers 里调接口、连房间（npm test）
import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { AuthResult, ClientMessage, PlayRecord, ServerMessage, SyncPlan } from '../../web/src/net/protocol'
import { planSync } from '../../web/src/net/accountSync'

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

async function register(username = uniq(), password = 'secret123') {
  const r = await call<AuthResult>('/auth/register', { body: { username, password } })
  expect(r.status).toBe(200)
  return { username, password, ...r.body }
}

describe('注册和登录', () => {
  it('注册拿到登录口令和恢复码，用口令能查到自己', async () => {
    const a = await register()
    expect(a.token).toBeTruthy()
    expect(a.recoveryCode).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/)
    const me = await call<{ username: string }>('/me', { token: a.token })
    expect(me.body.username).toBe(a.username)
  })

  it('用户名不分大小写，不能重复', async () => {
    const name = uniq('Alice')
    await register(name)
    const r = await call<{ error: string }>('/auth/register', { body: { username: name.toLowerCase(), password: 'secret123' } })
    expect(r.status).toBe(400)
    expect(r.body.error).toContain('已经有人用了')
  })

  it('用户名和密码的规则', async () => {
    expect((await call<{ error: string }>('/auth/register', { body: { username: 'a', password: 'secret123' } })).body.error).toContain('2 到 20')
    expect((await call<{ error: string }>('/auth/register', { body: { username: uniq(), password: '123' } })).body.error).toContain('至少 6 位')
    expect((await call<{ error: string }>('/auth/register', { body: { username: '有 空格', password: 'secret123' } })).body.error).toContain('只能用')
  })

  it('密码对才能登录；连续输错多次会锁住', async () => {
    const a = await register()
    expect((await call('/auth/login', { body: { username: a.username, password: 'wrong!!' } })).status).toBe(400)
    const ok = await call<AuthResult>('/auth/login', { body: { username: a.username, password: a.password } })
    expect(ok.status).toBe(200)
    expect(ok.body.recoveryCode).toBeUndefined()
    for (let i = 0; i < 8; i++) await call('/auth/login', { body: { username: a.username, password: 'wrong!!' } })
    const locked = await call<{ error: string }>('/auth/login', { body: { username: a.username, password: a.password } })
    expect(locked.body.error).toContain('10 分钟')
  })

  it('退出后口令就不能用了', async () => {
    const a = await register()
    await call('/auth/logout', { method: 'POST', token: a.token })
    expect((await call('/me', { token: a.token })).status).toBe(401)
  })

  it('没带口令或者口令不对，/me 都不给看', async () => {
    expect((await call('/me')).status).toBe(401)
    expect((await call('/me/plays', { token: 'nope' })).status).toBe(401)
  })

  it('用恢复码重设密码：换新的恢复码，旧口令失效', async () => {
    const a = await register()
    const bad = await call('/auth/reset', { body: { username: a.username, recoveryCode: 'AAAA-AAAA-AAAA-AAAA', password: 'newpass1' } })
    expect(bad.status).toBe(400)
    const r = await call<AuthResult>('/auth/reset', { body: { username: a.username, recoveryCode: a.recoveryCode!.toLowerCase(), password: 'newpass1' } })
    expect(r.status).toBe(200)
    expect(r.body.recoveryCode).not.toBe(a.recoveryCode)
    expect((await call('/me', { token: a.token })).status).toBe(401)
    expect((await call('/auth/login', { body: { username: a.username, password: 'newpass1' } })).status).toBe(200)
    // 旧的恢复码用过就不能再用
    expect((await call('/auth/reset', { body: { username: a.username, recoveryCode: a.recoveryCode, password: 'again123' } })).status).toBe(400)
  })

  it('改密码要原来的密码，其他设备要重新登录', async () => {
    const a = await register()
    const other = (await call<AuthResult>('/auth/login', { body: { username: a.username, password: a.password } })).body.token
    expect((await call('/me/password', { token: a.token, body: { oldPassword: 'wrong!!', password: 'newpass1' } })).status).toBe(400)
    const r = await call<AuthResult>('/me/password', { token: a.token, body: { oldPassword: a.password, password: 'newpass1' } })
    expect(r.status).toBe(200)
    expect((await call('/me', { token: other })).status).toBe(401)
    expect((await call('/me', { token: r.body.token })).status).toBe(200)
  })

  it('改用户名：之后用新名字登录，旧名字可以被别人注册；不能改成别人的', async () => {
    const a = await register()
    const b = await register()
    const next = uniq('新名字')
    expect((await call<{ error: string }>('/me/username', { token: a.token, body: { username: b.username } })).body.error).toContain('已经有人用了')
    expect((await call<{ error: string }>('/me/username', { token: a.token, body: { username: 'x' } })).body.error).toContain('2 到 20')
    const r = await call<{ username: string }>('/me/username', { token: a.token, body: { username: next } })
    expect(r.status).toBe(200)
    expect(r.body.username).toBe(next)
    expect((await call<{ username: string }>('/me', { token: a.token })).body.username).toBe(next)
    expect((await call('/auth/login', { body: { username: next, password: a.password } })).status).toBe(200)
    expect((await call('/auth/login', { body: { username: a.username, password: a.password } })).status).toBe(400)
    expect((await call('/auth/register', { body: { username: a.username, password: 'secret123' } })).status).toBe(200)
    // 只改大小写可以
    expect((await call('/me/username', { token: b.token, body: { username: b.username.toUpperCase() } })).status).toBe(200)
  })

  it('删除账号要密码，删完数据和登录都没了', async () => {
    const a = await register()
    await call(`/me/games/g1`, { method: 'PUT', token: a.token, body: { savedAt: 1, data: '{"gameID":"g1"}' } })
    expect((await call('/me/delete', { token: a.token, body: { password: 'wrong!!' } })).status).toBe(400)
    expect((await call('/me/delete', { token: a.token, body: { password: a.password } })).status).toBe(200)
    expect((await call('/me', { token: a.token })).status).toBe(401)
    expect((await call('/auth/login', { body: { username: a.username, password: a.password } })).status).toBe(400)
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
    const data = JSON.stringify({ gameID: 'x1', playName: '暗流涌动', allLogs: Array.from({ length: 200 }, (_, i) => ({ i, text: '一大段记录'.repeat(5) })) })
    expect((await call('/me/games/x1', { method: 'PUT', token: a.token, body: { savedAt: 100, data } })).status).toBe(200)
    const got = await call<{ savedAt: number; data: string }>('/me/games/x1', { token: a.token })
    expect(got.body.savedAt).toBe(100)
    expect(got.body.data).toBe(data)
    expect((await call('/me/games/x1', { token: b.token })).status).toBe(404)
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
  async waitFor<T extends ServerMessage['type']>(type: T, pred: (m: Extract<ServerMessage, { type: T }>) => boolean = () => true) {
    for (let i = 0; i < 300; i++) {
      const hit = this.log.slice().reverse().find((m) => m.type === type && pred(m as Extract<ServerMessage, { type: T }>))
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
      game: { gameID: 'game-42', playName: '暗流涌动' },
      roles: [{ name: '酒鬼', evil: false }, { name: '洗衣妇', evil: false }, { name: '小恶魔', evil: true }],
    }
    const up = () => exports.default.fetch(`${BASE}/rooms/${code}/final`, { method: 'POST', headers: { Authorization: `Bearer ${hostToken}` }, body: JSON.stringify(final) })
    expect((await up()).status).toBe(200)
    expect((await up()).status).toBe(200)

    const a = (await call<PlayRecord[]>('/me/plays', { token: alice.token })).body
    expect(a).toHaveLength(1)
    expect(a[0]).toMatchObject({ gameId: 'game-42', playName: '暗流涌动', seat: 0, role: '酒鬼', evil: false, win: false, winner: 'evil', nickname: '玩家1', playerCount: 3 })
    const b = (await call<PlayRecord[]>('/me/plays', { token: bob.token })).body
    expect(b[0]).toMatchObject({ seat: 2, role: '小恶魔', evil: true, win: true })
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
