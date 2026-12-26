// 剧本库：目录、上传、查重、删除、导入、备份（npm test）
import { env, exports } from 'cloudflare:workers'
import { runInDurableObject } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { cleanScript, scriptKey, type LibraryEntry } from '../../web/src/game/scriptLibrary'
import { UPLOADS_PER_DAY } from '../src/library'

const BASE = 'https://relay.test'
let n = 0
async function call<T = Record<string, unknown>>(path: string, init: { method?: string; body?: unknown; token?: string; headers?: Record<string, string> } = {}) {
  const res = await exports.default.fetch(`${BASE}${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...init.headers },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await res.text()
  return { status: res.status, etag: res.headers.get('ETag') ?? '', cors: res.headers.get('Access-Control-Allow-Origin'), body: (text ? JSON.parse(text) : null) as T }
}

/** 一个登录好的账号 */
async function login() {
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  return accounts.googleLogin(`lib-${crypto.randomUUID()}`, '说书人')
}

const roles = (mark: string, count = 6) => Array.from({ length: count }, (_, i) => ({
  id: `${mark}${i}`, name: `${mark}角色${i}`, team: ['townsfolk', 'townsfolk', 'townsfolk', 'outsider', 'minion', 'demon'][i % 6], ability: `${mark}能力${i}`, firstNight: i, image: `https://x.test/${i}.png`,
}))
const uniq = () => `库${n++}`
const list = async () => (await call<{ list: LibraryEntry[] }>('/library')).body.list

describe('剧本库', () => {
  it('登录了才能上传；传上去大家都看得到、取得到', async () => {
    const mark = uniq(), me = await login()
    const body = { name: `${mark}剧本`, author: '某作者', items: [{ id: '_meta', name: '旧名字', logo: 'x', state: [{ stateName: '负伤', stateDescription: '受伤了' }] }, ...roles(mark)] }
    expect((await call('/me/library', { body })).status).toBe(401)
    const up = await call<{ id: string }>('/me/library', { token: me.token, body })
    expect(up.status).toBe(200)
    const entry = (await list()).find((e) => e.id === up.body.id)!
    expect(entry).toMatchObject({ name: `${mark}剧本`, author: '某作者', counts: [3, 1, 1, 1], demonIcons: ['https://x.test/5.png'], tags: [] })
    expect(entry.roles).toContain(`${mark}角色5`)
    // 谁传的不写在目录里
    expect(JSON.stringify(entry)).not.toContain(me.user.id)
    const got = await call<Record<string, unknown>[]>(`/library/${up.body.id}`)
    expect(got.cors).toBe('*')
    expect(got.body[0]).toEqual({ id: '_meta', name: `${mark}剧本`, author: '某作者', status: [{ name: '负伤', skill: '受伤了' }] })
    expect(got.body).toHaveLength(7)
  })

  it('直接嵌着的恶魔图标：目录里只记一个记号，单独取图；svg 不给', async () => {
    const mark = uniq(), me = await login()
    const put = async (name: string, image: string) => {
      const items = roles(name).map((r) => ({ ...r, image: r.team === 'demon' ? image : '' }))
      const { id } = (await call<{ id: string }>('/me/library', { token: me.token, body: { name, author: '', items } })).body
      return { id, icons: (await list()).find((e) => e.id === id)!.demonIcons, res: await exports.default.fetch(`${BASE}/library/${id}/icon/0`) }
    }
    const png = await put(mark, 'data:image/png;base64,iVBORw0KGgo=')
    expect(png.icons).toEqual(['@'])
    expect(png.res.headers.get('Content-Type')).toBe('image/png')
    expect([...new Uint8Array(await png.res.arrayBuffer())].slice(0, 4)).toEqual([0x89, 0x50, 0x4e, 0x47])
    expect((await exports.default.fetch(`${BASE}/library/${png.id}/icon/5`)).status).toBe(404)
    const svg = await put(`${mark}s`, 'data:image/svg+xml;base64,PHN2Zz4=')
    expect(svg.icons).toEqual([''])
    expect(svg.res.status).toBe(404)
  })

  it('上传时选分类、带 logo：分类只收让选的；图存着单独取，网址写在目录里；删掉时 logo 一起删', async () => {
    const mark = uniq(), me = await login()
    const put = async (i: number, more: Record<string, unknown>) => {
      const { id } = (await call<{ id: string }>('/me/library', { token: me.token, body: { name: `${mark}${i}`, author: '', items: roles(`${mark}-${i}-`), ...more } })).body
      return (await list()).find((e) => e.id === id)!
    }
    const logo = (id: string) => exports.default.fetch(`${BASE}/library/${id}/logo`)
    const a = await put(1, { tags: ['starter', 'fun'], logo: 'data:image/webp;base64,UklGRg==' })
    expect(a).toMatchObject({ tags: ['starter', 'fun'], uploaded: true, logo: '@' })
    expect((await logo(a.id)).headers.get('Content-Type')).toBe('image/webp')
    const b = await put(2, { tags: ['official'], logo: 'https://x.test/logo.png' })
    expect(b).toMatchObject({ tags: [], uploaded: true, logo: 'https://x.test/logo.png' })
    expect((await logo(b.id)).status).toBe(404)
    expect(await put(3, { logo: 'javascript:alert(1)' })).not.toHaveProperty('logo')
    expect(await put(4, { logo: 'data:image/svg+xml;base64,PHN2Zz4=' })).not.toHaveProperty('logo')
    await call(`/me/library/${a.id}`, { method: 'DELETE', token: me.token })
    expect((await logo(a.id)).status).toBe(404)
  })

  it('一模一样的不重复放；自己传同名同作者的是改版，换成新的', async () => {
    const mark = uniq(), a = await login(), b = await login()
    const first = await call<{ id: string }>('/me/library', { token: a.token, body: { name: mark, author: 'A', items: roles(mark) } })
    const same = await call<{ id: string; exists?: boolean }>('/me/library', { token: b.token, body: { name: '换个名字', author: 'B', items: roles(mark).reverse() } })
    expect(same.body).toEqual({ id: first.body.id, exists: true })
    const next = await call<{ id: string }>('/me/library', { token: a.token, body: { name: mark, author: 'A', items: roles(mark, 8) } })
    expect(next.body).toEqual({ id: first.body.id })
    expect((await list()).find((e) => e.id === first.body.id)!.roles).toHaveLength(8)
    // 别人传同名的是另一份
    const other = await call<{ id: string }>('/me/library', { token: b.token, body: { name: mark, author: 'A', items: roles(mark, 7) } })
    expect(other.body.id).not.toBe(first.body.id)
  })

  it('只能删自己传的；删账号时他传的也删掉', async () => {
    const mark = uniq(), a = await login(), b = await login()
    const { id } = (await call<{ id: string }>('/me/library', { token: a.token, body: { name: mark, author: '', items: roles(mark) } })).body
    expect((await call(`/me/library/${id}`, { method: 'DELETE', token: b.token })).status).toBe(404)
    expect((await call(`/library/${id}`)).status).toBe(200)
    expect((await call<{ ids: string[] }>('/me/library', { token: a.token })).body.ids).toEqual([id])
    expect((await call(`/me/library/${id}`, { method: 'DELETE', token: a.token })).status).toBe(200)
    expect((await call(`/library/${id}`)).status).toBe(404)
    const again = (await call<{ id: string }>('/me/library', { token: a.token, body: { name: mark, author: '', items: roles(mark) } })).body
    expect((await call('/me/delete', { method: 'POST', token: a.token })).status).toBe(200)
    expect((await call(`/library/${again.id}`)).status).toBe(404)
  })

  it('没名字、角色太少的不收；一天传太多拦住', async () => {
    const me = await login(), mark = uniq()
    expect((await call('/me/library', { token: me.token, body: { name: ' ', items: roles(mark) } })).status).toBe(400)
    expect((await call('/me/library', { token: me.token, body: { name: mark, items: roles(mark, 3) } })).status).toBe(400)
    expect((await call('/me/library', { token: me.token, body: { name: mark, items: '不是数组' } })).status).toBe(400)
    for (let i = 0; i < UPLOADS_PER_DAY; i++) expect((await call('/me/library', { token: me.token, body: { name: `${mark}${i}`, items: roles(`${mark}-${i}-`) } })).status).toBe(200)
    expect((await call<{ error: string }>('/me/library', { token: me.token, body: { name: `${mark}x`, items: roles(`${mark}x`) } })).body.error).toContain('明天')
  })

  it('有人用它玩完一局就记一次，开局时（旧网页发的）不记，库里没有的不记；备份里有，删掉时一起删', async () => {
    const mark = uniq(), me = await login(), items = roles(mark)
    const { id } = (await call<{ id: string }>('/me/library', { token: me.token, body: { name: mark, author: '', items } })).body
    const entry = async () => (await list()).find((e) => e.id === id)!
    const key = async (x: unknown[]) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(scriptKey(cleanScript(x, '', ''))))), (b) => b.toString(16).padStart(2, '0')).join('')
    expect(await entry()).not.toHaveProperty('plays')
    for (let i = 0; i < 2; i++) expect((await call('/library/played', { body: { key: await key(items), ended: true } })).status).toBe(200)
    expect((await call('/library/played', { body: { key: await key(items) } })).status).toBe(200)
    await call('/library/played', { body: { key: await key(roles(`${mark}别的`)), ended: true } })
    await call('/library/played', { body: { key: 'x', ended: true } })
    expect((await entry()).plays).toBe(2)
    // 改版以后次数还在
    await call('/me/library', { token: me.token, body: { name: mark, author: '', items: roles(mark, 8) } })
    expect((await entry()).plays).toBe(2)
    const lib = env.LIBRARY.get(env.LIBRARY.idFromName('global'))
    const gz = await lib.exportGz()
    await call(`/me/library/${id}`, { method: 'DELETE', token: me.token })
    const rows = () => runInDurableObject(lib, async (_o, state) => state.storage.sql.exec('SELECT n FROM plays WHERE id = ?', id).toArray())
    expect(await rows()).toEqual([])
    await lib.importGz(gz)
    expect(await rows()).toEqual([{ n: 2 }])
    await call(`/me/library/${id}`, { method: 'DELETE', token: me.token })
  })

  it('玩过、结束了的才能打分，一人一票可以改；目录里只有平均分和人数；删账号、删剧本时一起删', async () => {
    const mark = uniq(), me = await login(), other = await login(), items = roles(mark)
    const { id } = (await call<{ id: string }>('/me/library', { token: me.token, body: { name: mark, author: '', items } })).body
    const rate = (token: string | undefined, stars: unknown) => call<{ rating?: { avg: number; n: number }; error?: string; code?: string }>(`/me/library/${id}/rating`, { token, body: { stars } })
    const mine = async (token: string) => (await call<{ ids: string[]; played: string[]; ratings: Record<string, number> }>('/me/library', { token })).body
    expect((await rate(undefined, 5)).status).toBe(401)
    expect(await rate(me.token, 5)).toMatchObject({ status: 403, body: { code: 'not-played' } })
    // 存档传上来：没结束的不算，结束了的才算
    const save = (token: string, winner: string | null) => call(`/me/games/rate-${me.user.id}`, { method: 'PUT', token, body: { savedAt: Date.now(), data: JSON.stringify({ winner, playableCharacters: items }) } })
    await save(me.token, null)
    expect((await mine(me.token)).played).toEqual([])
    await save(me.token, 'good')
    expect(await mine(me.token)).toEqual({ ids: [id], played: [id], ratings: {} })
    for (const bad of [0, 6, 4.5, '5', null]) expect((await rate(me.token, bad)).status).toBe(400)
    expect((await rate(me.token, 5)).body).toEqual({ rating: { avg: 5, n: 1 } })
    expect((await rate(me.token, 4)).body).toEqual({ rating: { avg: 4, n: 1 } })
    // 管理接口补记：没有的账号不记
    const admin = (path: string, body: unknown) => call<{ added: number }>(path, { body, token: 'test-admin' })
    expect((await admin(`/admin/library/${id}/played`, { users: [me.user.id, other.user.id, 'nobody'] })).body.added).toBe(1)
    expect((await rate(other.token, 5)).body).toEqual({ rating: { avg: 4.5, n: 2 } })
    const entry = (await list()).find((e) => e.id === id)!
    expect(entry.rating).toEqual({ avg: 4.5, n: 2 })
    expect(JSON.stringify(entry)).not.toContain(other.user.id)
    // 按哈希找得到，乱写的没有
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(scriptKey(cleanScript(items, '', ''))))
    const key = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
    expect((await call(`/library/find/${key}`)).body).toEqual({ id })
    expect((await call('/library/find/xyz')).body).toEqual({ id: '' })
    // 删账号：他打的分没了，剧本还在
    expect((await call('/me/delete', { method: 'POST', token: other.token })).status).toBe(200)
    expect((await list()).find((e) => e.id === id)!.rating).toEqual({ avg: 4, n: 1 })
    await call(`/me/library/${id}`, { method: 'DELETE', token: me.token })
    const lib = env.LIBRARY.get(env.LIBRARY.idFromName('global'))
    const left = await runInDurableObject(lib, (_o, s) => ['ratings', 'played_by'].map((t) => s.storage.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t} WHERE id = ?`, id).one().n))
    expect(left).toEqual([0, 0])
  })

  it('目录没变过回 304', async () => {
    const first = await call('/library')
    expect((await call('/library', { headers: { 'If-None-Match': first.etag } })).status).toBe(304)
    const me = await login(), mark = uniq()
    await call('/me/library', { token: me.token, body: { name: mark, items: roles(mark) } })
    expect((await call('/library', { headers: { 'If-None-Match': first.etag } })).status).toBe(200)
  })

  it('管理接口导入一批，再导一次跳过；英文官方剧本只写 id 的也认；备份、恢复', async () => {
    const mark = uniq()
    const scripts = [{ name: mark, author: '甲', tags: ['prize', 'small'], items: roles(mark, 2) }, { name: `${mark} TB`, author: 'TPI', tags: ['x'], items: ['washerwoman', 'imp', 'poisoner', 'drunk', { id: 'fortune_teller' }] }]
    expect((await call('/admin/library', { body: { scripts } })).status).toBe(404)
    const r = await call<{ id: string; exists?: boolean }[]>('/admin/library', { token: 'test-admin', body: { scripts } })
    expect(r.body.map((x) => !!x.exists)).toEqual([false, false])
    const entries = await list()
    expect(entries.find((e) => e.id === r.body[0].id)).toMatchObject({ tags: ['prize', 'small'] })
    expect(entries.find((e) => e.id === r.body[1].id)).toMatchObject({ tags: [], counts: [2, 1, 1, 1] })
    expect((await call<{ exists?: boolean }[]>('/admin/library', { token: 'test-admin', body: { scripts } })).body.every((x) => x.exists)).toBe(true)
    // 再导一次换了特点的：更新；大家上传的不动
    const me = await login(), up = (await call<{ id: string }>('/me/library', { token: me.token, body: { name: `${mark} 上传`, author: '乙', items: roles(`${mark}u`), tags: ['fun'] } })).body
    const again = [{ ...scripts[0], tags: ['fun', 'prize'] }, { name: `${mark} 上传`, author: '乙', items: roles(`${mark}u`), tags: ['brawl'] }]
    expect((await call<{ exists?: boolean }[]>('/admin/library', { token: 'test-admin', body: { scripts: again } })).body.every((x) => x.exists)).toBe(true)
    const now = await list()
    expect(now.find((e) => e.id === r.body[0].id)).toMatchObject({ tags: ['prize', 'fun'] })
    expect(now.find((e) => e.id === up.id)).toMatchObject({ tags: ['fun'] })
    // 带编号的换掉那一份：编号不变，“最新”里的位置不变；大家上传的不换
    const was = now.find((e) => e.id === r.body[0].id)!
    const order = { ...scripts[0], items: (roles(mark, 2) as Record<string, unknown>[]).map((x, i) => ({ ...x, otherNight: i + 1 })), id: was.id }
    const put = await call<{ id: string; exists?: boolean }[]>('/admin/library', { token: 'test-admin', body: { scripts: [order, { name: '别的', author: '', items: roles(`${mark}别的`), id: up.id }] } })
    expect(put.body[0]).toEqual({ id: was.id })
    expect(put.body[1].id).not.toBe(up.id)
    expect((await list()).find((e) => e.id === was.id)!.at).toBe(was.at + 1)
    expect((await call<{ otherNight?: number }[]>(`/library/${was.id}`)).body.map((x) => x.otherNight).filter(Boolean)).toEqual([1, 2])
    await call(`/admin/library/${put.body[1].id}`, { method: 'DELETE', token: 'test-admin' })

    const lib = env.LIBRARY.get(env.LIBRARY.idFromName('global'))
    const gz = await lib.exportGz()
    expect((await call(`/admin/library/${r.body[0].id}`, { method: 'DELETE', token: 'test-admin' })).body).toEqual({ removed: true })
    const day = '2026-01-02'
    await env.BACKUP!.put(`${day}/library.json.gz`, gz)
    expect((await call('/admin/restore', { token: 'test-admin', body: { library: true, day } })).status).toBe(200)
    expect((await call<unknown[]>(`/library/${r.body[0].id}`)).body).toHaveLength(3)
    await runInDurableObject(lib, async (_o, state) => { expect(state.storage.sql.exec('SELECT COUNT(*) AS n FROM scripts').one().n).toBe(now.length) })
  })

  it('反馈：不用登录就能发，只有管理接口看得到，处理完删掉；能改署名', async () => {
    const mark = uniq(), me = await login(), admin = { Authorization: `Bearer ${(env as unknown as { ADMIN_TOKEN: string }).ADMIN_TOKEN}` }
    const { id } = (await call<{ id: string }>('/me/library', { token: me.token, body: { name: mark, author: '写错的', items: roles(mark) } })).body
    const send = (body: unknown, to = id) => call(`/library/${to}/feedback`, { body })
    expect((await send({ kind: 'credit', text: ' 作者是别人 ', contact: '微信 x' })).status).toBe(200)
    expect((await send({ kind: 'credit', text: '  ' })).status).toBe(400)
    expect((await send({ kind: '乱写', text: 'x' })).status).toBe(400)
    expect((await send({ kind: 'other', text: 'x' }, '没有')).status).toBe(400)
    expect((await call('/admin/feedback')).status).toBe(404)
    expect(JSON.stringify(await list())).not.toContain('微信 x')
    const all = (await call<{ n: number; id: string }[]>('/admin/feedback', { headers: admin })).body.filter((f) => f.id === id)
    expect(all).toMatchObject([{ name: mark, author: '写错的', kind: 'credit', text: '作者是别人', contact: '微信 x' }])
    expect((await call(`/admin/library/${id}`, { method: 'PATCH', headers: admin, body: { author: '真作者' } })).body).toEqual({ id })
    // 玩完了几局记错了也能改，只改次数时别的不动；0 就是没有
    const plays = async (n: unknown) => { await call(`/admin/library/${id}`, { method: 'PATCH', headers: admin, body: { plays: n } }); return (await list()).find((e) => e.id === id) }
    expect(await plays(3)).toMatchObject({ plays: 3, author: '真作者' })
    expect(await plays(-1)).toMatchObject({ plays: 3 })
    expect(await plays(0)).not.toHaveProperty('plays')
    expect((await list()).find((e) => e.id === id)).toMatchObject({ name: mark, author: '真作者', uploaded: true })
    expect((await call<Record<string, unknown>[]>(`/library/${id}`)).body[0]).toMatchObject({ id: '_meta', name: mark, author: '真作者' })
    expect((await call(`/admin/feedback/${all[0].n}`, { method: 'DELETE', headers: admin })).body).toEqual({ removed: true })
    expect((await call<{ id: string }[]>('/admin/feedback', { headers: admin })).body.some((f) => f.id === id)).toBe(false)
  })

  it('收藏跟着账号走：新的在前，取消就没了，各人的分开', async () => {
    const me = await login(), other = await login()
    const set = async (changes: unknown, token = me.token) => (await call<{ ids: string[] }>('/me/favorites', { token, body: { changes } })).body.ids
    expect((await call('/me/favorites')).status).toBe(401)
    expect(await set([['a', true], ['b', true]])).toEqual(['b', 'a'])
    expect(await set([['a', true], ['c', true], ['b', false], ['坏的'], 3, [5, true]])).toEqual(['c', 'a'])
    expect((await call<{ ids: string[] }>('/me/favorites', { token: me.token })).body.ids).toEqual(['c', 'a'])
    expect(await set('乱写', other.token)).toEqual([])
  })
})

describe('角色总表', () => {
  it('汇总库里的角色，嵌着的图单独取；库变了重新算', async () => {
    const mark = uniq(), me = await login()
    const items = roles(mark).map((r, i) => (i === 5 ? { ...r, image: 'data:image/png;base64,iVBORw0KGgo=' } : r))
    const { id } = (await call<{ id: string }>('/me/library', { token: me.token, body: { name: mark, author: '', items } })).body
    const got = await call<{ roles: { name: string; image?: string; uses: number }[] }>('/library/roles')
    expect(got.status).toBe(200)
    const demon = got.body.roles.find((r) => r.name === `${mark}角色5`)!
    expect(demon.image).toBe(`@${id}/6`)
    const res = await exports.default.fetch(`${BASE}/library/${id}/item/6`)
    expect(res.headers.get('Content-Type')).toBe('image/png')
    expect((await call('/library/roles', { headers: { 'If-None-Match': got.etag } })).status).toBe(304)
    // 只要常见的：只有一份剧本用过的原创角色不在里面
    const common = await call<{ roles: { name: string }[] }>('/library/roles?common=1')
    expect(common.status).toBe(200)
    expect(common.body.roles.some((r) => r.name === `${mark}角色5`)).toBe(false)
    expect(common.etag).not.toBe(got.etag)
    await call(`/me/library/${id}`, { method: 'DELETE', token: me.token })
    const after = await call<{ roles: { name: string }[] }>('/library/roles')
    expect(after.etag).not.toBe(got.etag)
    expect(after.body.roles.some((r) => r.name === `${mark}角色5`)).toBe(false)
  })
})
