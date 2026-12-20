// 社区：发帖、回复、组局报名、举报和管理、不泄露账号编号（npm test）
import { env, exports } from 'cloudflare:workers'
import { runInDurableObject } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import type { PostDetail, PostSummary } from '../../web/src/game/community'
import { POSTS_PER_DAY } from '../src/community'

async function call<T = { error?: string; id: string }>(path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  const res = await exports.default.fetch(`https://relay.test${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  return { status: res.status, text: '', body: await res.json() as T }
}
const login = (name = '小明') => env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')).googleLogin(`c-${crypto.randomUUID()}`, name)
const HOUR = 3600_000
const talk = (title = '聊聊') => ({ kind: 'talk', title, text: '正文' })
const meet = (over: object = {}) => ({ kind: 'meet', title: '周六开局', text: '', contact: 'wx-abc', meet: { when: Date.now() + 48 * HOUR, tz: 480, place: '图书馆', need: 2, ...over } })
const post = async (token: string, body: object) => (await call('/me/community', { token, body })).body.id
const get = (id: string, token?: string) => call<PostDetail>(`/community/${id}`, { token })
const list = async (q = '') => (await call<{ list: PostSummary[]; more: boolean }>(`/community${q}`)).body
const admin = (action: string, target: string) => call('/admin/community', { token: 'test-admin', body: { action, target } })

describe('社区', () => {
  it('登录了才能发；谁都能看，看不到账号编号', async () => {
    const me = await login('阿青'), other = await login()
    expect((await call('/me/community', { body: talk() })).status).toBe(401)
    const id = await post(me.token, { ...talk('  第一\n帖 '), text: 'a\n\n\n\nb\u202e' })
    expect((await call(`/me/community/${id}/comments`, { token: other.token, body: { text: '沙发' } })).status).toBe(200)
    const seen = (await get(id)).body
    expect(seen).toMatchObject({ title: '第一 帖', text: 'a\n\nb', author: { name: '阿青' }, comments: 1, thread: [{ text: '沙发', author: { name: '小明' } }] })
    expect(seen.mine).toBeUndefined()
    expect((await get(id, me.token)).body.mine).toBe(true)
    const all = JSON.stringify([seen, await list(), (await get(id, other.token)).body])
    expect(all).not.toContain(me.user.id)
    expect(all).not.toContain(other.user.id)
    expect((await list('?kind=talk')).list.some((p) => p.id === id)).toBe(true)
    expect((await list('?kind=game')).list.some((p) => p.id === id)).toBe(false)
  })

  it('格式不对的不收', async () => {
    const { token } = await login()
    const bad = [{}, { kind: 'x', title: 'a' }, talk(''), { kind: 'script', title: 'a' }, { kind: 'script', title: 'a', script: { id: '../x', name: 'a' } }, { kind: 'game', title: 'a', game: { winner: 'good', seats: [] } },
      meet({ when: Date.now() - HOUR }), meet({ when: Date.now() + 400 * 24 * HOUR }), meet({ place: ' ' }), meet({ need: 0 }), meet({ when: 'x' })]
    for (const body of bad) expect((await call('/me/community', { token, body })).status).toBe(400)
  })

  it('分享对局：只留座位、角色和输赢，别的（昵称、记录）丢掉', async () => {
    const { token } = await login()
    const seat = { role: '小恶魔', team: 'demon', evil: true, alive: false, name: '小红' }
    const id = await post(token, { kind: 'game', title: '好局', text: '', game: { playName: '暗流涌动', winner: 'good', days: 3, seats: [seat], names: ['小红'], allLogs: ['x'] } })
    const { game } = (await get(id)).body
    expect(game).toEqual({ playName: '暗流涌动', winner: 'good', days: 3, seats: [{ role: '小恶魔', team: 'demon', evil: true, alive: false }] })
  })

  it('分享年度总结：只留数，不留别的', async () => {
    const { token } = await login()
    const id = await post(token, { kind: 'year', title: '我的 2026', text: '', year: { year: 2026, title: 'shadow', n: { games: 20, wins: 12, x: 1 }, seats: '0123', badges: [{ id: 'games', level: 2 }], partner: { name: '小红' } } })
    const { body } = await get(id)
    expect(body.year).toMatchObject({ year: 2026, title: 'shadow', n: { games: 20, wins: 12, hostGames: 0 }, seats: '0123' })
    expect(JSON.stringify(body)).not.toContain('小红')
    expect((await list('?kind=year')).list.map((p) => p.id)).toContain(id)
  })

  it('组局：报名了才看得到联系方式，满了报不上，能取消', async () => {
    const host = await login('主持'), a = await login('甲甲'), b = await login('乙乙'), c = await login('丙丙')
    const id = await post(host.token, meet())
    expect((await get(id, a.token)).body.contact).toBeUndefined()
    expect(JSON.stringify(await list('?kind=meet'))).not.toContain('wx-abc')
    const join = (token: string, on = true) => call(`/me/community/${id}/join`, { token, body: { on } })
    expect((await join(host.token)).status).toBe(400)
    await join(a.token)
    await join(a.token)
    expect((await get(id, a.token)).body).toMatchObject({ in: true, joined: 1, contact: 'wx-abc', people: [{ name: '甲甲' }] })
    expect((await get(id, c.token)).body.people).toBeUndefined()
    await join(b.token)
    expect((await join(c.token)).body.error).toBe('人已经满了')
    await join(a.token, false)
    expect((await get(id, a.token)).body.contact).toBeUndefined()
    expect((await join(c.token)).status).toBe(200)
  })

  it('组局按时间排，开始很久的不列；过一周清掉联系方式和名单', async () => {
    const host = await login(), a = await login()
    const late = await post(host.token, meet({ when: Date.now() + 72 * HOUR })), soon = await post(host.token, meet({ when: Date.now() + 2 * HOUR }))
    await call(`/me/community/${soon}/join`, { token: a.token, body: { on: true } })
    const ids = (await list('?kind=meet')).list.map((p) => p.id)
    expect(ids.indexOf(soon)).toBeLessThan(ids.indexOf(late))
    const db = env.COMMUNITY.get(env.COMMUNITY.idFromName('global'))
    expect((await db.list('meet', 0, Date.now() + 10 * HOUR)).list.map((p) => p.id)).not.toContain(soon)
    await db.tidy(Date.now() + 8 * 24 * HOUR)
    const after = (await get(soon, host.token)).body
    expect(after.contact).toBeUndefined()
    expect(after.joined).toBe(0)
  })

  it('只能删自己的；发帖的人能删自己帖子下面的回复', async () => {
    const me = await login(), other = await login(), third = await login()
    const id = await post(me.token, talk())
    const say = async (token: string) => (await call<{ n: number }>(`/me/community/${id}/comments`, { token, body: { text: 'x' } })).body.n
    const n = await say(other.token), m = await say(other.token)
    expect((await call(`/me/community/${id}/comments/${n}`, { method: 'DELETE', token: third.token })).status).toBe(400)
    expect((await call(`/me/community/${id}/comments/${n}`, { method: 'DELETE', token: other.token })).status).toBe(200)
    expect((await call(`/me/community/${id}/comments/${m}`, { method: 'DELETE', token: me.token })).status).toBe(200)
    expect((await call(`/me/community/${id}`, { method: 'DELETE', token: other.token })).status).toBe(400)
    expect((await call(`/me/community/${id}`, { method: 'DELETE', token: me.token })).status).toBe(200)
    expect((await get(id)).status).toBe(404)
  })

  it('楼中楼：都收在最外面那一条下面，写明回的是谁；外面那条删了，里面的还在', async () => {
    const me = await login('楼主'), a = await login('甲甲'), b = await login('乙乙')
    const id = await post(me.token, talk()), elsewhere = await post(me.token, talk())
    const say = (token: string, re?: unknown, at = id) => call<{ n: number; error?: string }>(`/me/community/${at}/comments`, { token, body: { text: 'x', re } })
    const root = (await say(a.token)).body.n, inner = (await say(b.token, root)).body.n, deep = (await say(me.token, inner)).body.n
    const thread = (await get(id)).body.thread
    expect(thread.map((c) => [c.n, c.root, c.to])).toEqual([[root, undefined, undefined], [inner, root, undefined], [deep, root, '乙乙']])
    expect(JSON.stringify(thread)).not.toContain(b.user.id)
    expect((await say(a.token, root, elsewhere)).body.error).toBe('这条回复已经不在了')
    expect((await say(a.token, 'x')).status).toBe(400)
    await call(`/me/community/${id}/comments/${root}`, { method: 'DELETE', token: a.token })
    expect((await get(id)).body.thread.map((c) => [c.n, c.root])).toEqual([[inner, root], [deep, root]])
    expect((await say(b.token, deep)).status).toBe(200)
  })

  it('有人回复：发帖的人和被回复的人都推送，自己不推；是同一个人只推一条', async () => {
    const me = await login(), a = await login(), b = await login()
    const id = await post(me.token, talk())
    const db = env.COMMUNITY.get(env.COMMUNITY.idFromName('global'))
    const t = Date.now()
    const first = await db.comment(id, a.user.id, 'x', 0, t) as { n: number }
    expect(first).toMatchObject({ notify: me.user.id })
    const later = t + 10 * 60_000
    expect(await db.comment(id, b.user.id, 'x', first.n, later)).toMatchObject({ notify: me.user.id, answered: a.user.id })
    const own = await db.comment(id, me.user.id, 'x', first.n, later + 10 * 60_000) as { n: number; notify?: string; answered?: string }
    expect([own.notify, own.answered]).toEqual([undefined, a.user.id])
    const back = await db.comment(id, a.user.id, 'x', own.n, later + 20 * 60_000)
    expect(back).toMatchObject({ answered: me.user.id })
    expect('notify' in back).toBe(false)
  })

  it('3 个人举报先藏起来，管理员说没问题再放出来；封了的不能再发', async () => {
    const me = await login()
    const id = await post(me.token, talk('被举报'))
    const report = async () => call(`/me/community/${id}/report`, { token: (await login()).token, body: { kind: 'spam', text: '' } })
    await report()
    await report()
    expect((await get(id)).status).toBe(200)
    await report()
    expect((await get(id)).status).toBe(404)
    expect((await get(id, me.token)).status).toBe(200)
    expect((await list()).list.some((p) => p.id === id)).toBe(false)
    expect((await call('/admin/community')).status).not.toBe(200)
    expect((await call<{ target: string; hidden: boolean; reports: unknown[] }[]>('/admin/community', { token: 'test-admin' })).body.find((r) => r.target === id)).toMatchObject({ hidden: true, title: '被举报' })
    await admin('ok', id)
    for (let i = 0; i < 3; i++) await report()
    expect((await get(id)).status).toBe(200)
    await admin('ban', id)
    expect((await get(id)).status).toBe(404)
    expect((await call('/me/community', { token: me.token, body: talk() })).body.error).toBe('你的账号不能在社区发言了')
    await admin('unban', me.user.id)
    expect((await call('/me/community', { token: me.token, body: talk() })).status).toBe(200)
  })

  it('发得太多、太快会拦住；翻页不重不漏', async () => {
    const me = await login(), db = env.COMMUNITY.get(env.COMMUNITY.idFromName('global'))
    const id = await post(me.token, talk())
    for (let i = 0; i < 6; i++) await call(`/me/community/${id}/comments`, { token: me.token, body: { text: `${i}` } })
    expect((await call(`/me/community/${id}/comments`, { token: me.token, body: { text: 'x' } })).body.error).toBe('发得太频繁了，请过一分钟再试')
    for (let i = 1; i < POSTS_PER_DAY; i++) expect((await call('/me/community', { token: me.token, body: talk() })).status).toBe(200)
    expect((await call('/me/community', { token: me.token, body: talk() })).status).toBe(400)
    await runInDurableObject(db, (_, state) => { for (let i = 0; i < 45; i++) state.storage.sql.exec("INSERT INTO posts (id, user_id, kind, title, text, data, at) VALUES (?, 'x', 'script', 't', '', '{}', ?)", `page${i}`, 1000 + i) })
    const got: string[] = []
    let before = 0
    for (;;) { const p = await list(`?kind=script&before=${before}`); got.push(...p.list.map((x) => x.id)); before = p.list.at(-1)!.at; if (!p.more) break }
    expect(new Set(got).size).toBe(45)
    expect(got.length).toBe(45)
  })

  it('删账号时帖子和回复一起删', async () => {
    const me = await login(), other = await login()
    const mine = await post(me.token, talk()), theirs = await post(other.token, talk())
    await call(`/me/community/${theirs}/comments`, { token: me.token, body: { text: '我的回复' } })
    await call('/me/delete', { token: me.token, body: {} })
    expect((await get(mine)).status).toBe(404)
    expect((await get(theirs)).body.thread).toEqual([])
  })
})
