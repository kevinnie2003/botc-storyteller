// 账号的接口（都在中转上）：
//   POST /auth/google   {credential}                用 Google 账号登录（credential 是 Google 给的 ID token），第一次就新建账号
//   POST /auth/logout                               退出这台设备
//   GET  /me                                        我是谁
//   POST /me/username   {username}                  改用户名（登录也用新的）
//   POST /me/prefs      {hideStats}                 隐藏或显示自己的战绩（战绩照样记）
//   POST /me/delete                                 删除账号和全部数据
//   POST /me/sync       {games, recaps}             说书人同步存档：返回要上传、下载、删除的
//   GET/PUT/DELETE /me/games/<id>                   一局存档（PUT 的 body 是 {savedAt, data}，data 是存档 JSON 文本）
//   GET/PUT /me/recaps/<id>                         一份 AI 复盘（PUT 的 body 是复盘 JSON 文本）
//   GET  /me/plays                                  我的战绩
//   GET  /me/hosted                                 说书人战绩：同步上来的每一局的摘要
//   GET  /me/plays/<gameId>                         战绩里一局的复盘（精简过的 FinalInfo）
//   POST /me/hosted/<id>/hidden     {hidden}        说书人战绩里不计入（或恢复）这一局
//   POST /me/plays/<gameId>/achievements {list}     这局我新达成的成就（手机按现在的规则重算的），说书人结算页的成就统计用
//   GET  /plays/<gameId>/achievements               一局里各座位重算过的成就 {seats: {座位: [...]}}，不用登录（局的编号只有同桌的人知道）
// /me 开头的都要带请求头 Authorization: Bearer <登录口令>
import type { Env } from './index'
import { cleanNotes } from './accounts'
import { verifyGoogleToken } from './google'
import type { SyncRequest } from '../../web/src/net/protocol'

const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
const reply = (r: unknown) => (r && typeof r === 'object' && 'error' in r ? json(r, 400) : json(r))

/** 请求体最大多少（一局存档的 JSON 一般几百 KB） */
const MAX_BODY = 8_000_000

async function body<T>(request: Request): Promise<T | null> {
  const text = await request.text()
  if (text.length > MAX_BODY) return null
  try { return JSON.parse(text) as T } catch { return null }
}

const bearer = (request: Request) => (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
const validID = (id: string | undefined): id is string => !!id && id.length <= 80 && /^[\w.-]+$/.test(id)

/** GET /plays/<gameId>/achievements：说书人结算页取各座位重算过的成就 */
export async function handleEndNotes(env: Env, gameId: string): Promise<Response> {
  if (!gameId || gameId.length > 80) return json({ error: '格式不对' }, 400)
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  return json({ seats: await accounts.endNotes(gameId) })
}

export async function handleAccount(request: Request, env: Env, parts: string[]): Promise<Response> {
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  const method = request.method

  if (parts[0] === 'auth' && method === 'POST') {
    const b = (await body<Record<string, string>>(request)) ?? {}
    switch (parts[1]) {
      case 'google': {
        if (!env.GOOGLE_CLIENT_ID) return json({ error: '还没有设置 Google 登录' }, 500)
        let profile = null
        try { profile = await verifyGoogleToken(String(b.credential ?? ''), env.GOOGLE_CLIENT_ID, env.GOOGLE_TEST_JWKS) } catch { /* 取不到公钥 */ }
        if (!profile) return json({ error: 'Google 登录没有成功，请再试一次' }, 400)
        return json(await accounts.googleLogin(profile.sub, profile.name))
      }
      case 'logout': await accounts.logout(bearer(request)); return json({ ok: true })
    }
    return json({ error: 'not found' }, 404)
  }

  if (parts[0] !== 'me') return json({ error: 'not found' }, 404)
  const token = bearer(request)
  const user = await accounts.verify(token)
  if (!user) return json({ error: '请重新登录' }, 401)
  const data = env.USERDATA.get(env.USERDATA.idFromName(user.id))

  if (parts.length === 1 && method === 'GET') return json(user)
  if (parts[1] === 'username' && method === 'POST') {
    const b = (await body<Record<string, string>>(request)) ?? {}
    return reply(await accounts.changeUsername(token, b.username))
  }
  if (parts[1] === 'prefs' && method === 'POST') {
    const b = (await body<{ hideStats?: unknown }>(request)) ?? {}
    return reply(await accounts.setHideStats(token, b.hideStats === true))
  }
  if (parts[1] === 'delete' && method === 'POST') {
    const r = await accounts.deleteUser(token)
    if ('error' in r) return json(r, 400)
    await data.wipe()
    return json({ ok: true })
  }
  if (parts[1] === 'sync' && method === 'POST') {
    const b = await body<SyncRequest>(request)
    if (!b) return json({ error: '格式不对' }, 400)
    return json(await data.plan(b))
  }
  if (parts[1] === 'plays' && parts.length === 2 && method === 'GET') {
    const plays = await data.plays()
    // 同桌的人显示现在的用户名（改过名的显示新名字，删了账号的不显示）
    const names = await accounts.usernames(plays.flatMap((p) => (p.mates ?? []).map((m) => m.id)))
    return json(plays.map((p) => (p.mates ? { ...p, mates: p.mates.map((m) => ({ ...m, ...(names[m.id] ? { name: names[m.id] } : {}) })) } : p)))
  }
  if (parts[1] === 'hosted' && parts.length === 2 && method === 'GET') return json(await data.hosted())
  if (parts[1] === 'hosted' && parts.length === 4 && parts[3] === 'hidden' && method === 'POST') {
    const id = decodeURIComponent(parts[2])
    const b = await body<{ hidden: boolean }>(request)
    if (!b || typeof b.hidden !== 'boolean' || id.length > 80) return json({ error: '格式不对' }, 400)
    await data.setHostedHidden(id, b.hidden)
    return json({ ok: true })
  }
  if (parts[1] === 'plays' && parts.length === 4 && parts[3] === 'achievements' && method === 'POST') {
    const id = decodeURIComponent(parts[2])
    const b = await body<{ list?: unknown }>(request)
    if (!b || id.length > 80) return json({ error: '格式不对' }, 400)
    const seat = await data.playSeat(id)
    if (seat === null) return json({ error: '战绩里没有这一局' }, 404)
    // 隐藏了战绩：不给说书人看，存过的也删掉
    await accounts.setEndNotes(id, seat, user.id, user.hideStats ? null : cleanNotes(b.list))
    return json({ ok: true })
  }
  if (parts[1] === 'plays' && parts.length === 3 && method === 'GET') {
    const id = decodeURIComponent(parts[2])
    const d = id.length <= 80 ? await data.playDetail(id) : null
    return d !== null ? new Response(d, { headers }) : json({ error: '这一局没有存复盘' }, 404)
  }

  const id = parts[2]
  if (parts[1] === 'games' && validID(id)) {
    if (method === 'GET') {
      const g = await data.getGame(id)
      return g ? json(g) : json({ error: '没有这一局' }, 404)
    }
    if (method === 'PUT') {
      const b = await body<{ savedAt: number; data: string }>(request)
      if (!b || typeof b.savedAt !== 'number' || typeof b.data !== 'string') return json({ error: '格式不对' }, 400)
      return reply(await data.putGame(id, b.savedAt, b.data))
    }
    if (method === 'DELETE') { await data.deleteGame(id); return json({ ok: true }) }
  }
  if (parts[1] === 'recaps' && validID(id)) {
    if (method === 'GET') {
      const r = await data.getRecap(id)
      return r !== null ? new Response(r, { headers }) : json({ error: '没有这份复盘' }, 404)
    }
    if (method === 'PUT') {
      const text = await request.text()
      if (text.length > MAX_BODY) return json({ error: '复盘太大了' }, 400)
      return reply(await data.putRecap(id, text))
    }
  }
  return json({ error: 'not found' }, 404)
}
