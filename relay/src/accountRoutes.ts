// 账号的接口（都在中转上）：
//   POST /auth/google   {credential}                用 Google 账号登录（credential 是 Google 给的 ID token），第一次就新建账号
//   GET  /auth/email                                能不能用邮箱登录 {on}
//   POST /auth/email    {email, lang?}              发一封 6 位验证码 {id}（有没有账号都一样回答）
//   POST /auth/email/verify {id, code}              验证码对了就登录，第一次就新建账号
//   POST /auth/logout {endpoint?}                   退出这台设备（带上这台的推送地址一起摘掉）
//   POST /auth/logout-all                           退出所有设备（丢了手机时用）
// 登录口令 90 天没用过就失效（accounts.ts 的 SESSION_TTL）
//   GET  /me                                        我是谁
//   POST /me/username   {username}                  改用户名（登录也用新的）
//   POST /me/email      {email, lang?}              给这个账号绑定（或换）邮箱：发验证码 {id}
//   POST /me/email/verify {id, code}                验证码对了就绑定
//   POST /me/google     {credential}                给用邮箱登录的账号绑定 Google
//   POST /auth/apple    {credential, name?}         通过 Apple 登录（iOS App），第一次就新建账号；name 是 Apple 第一次给的名字
//   POST /me/apple      {credential}                给已有的账号绑定 Apple
//   POST /me/prefs      {hideStats?, privateStats?, avatar?}  隐藏或显示自己的战绩（战绩照样记）、给不给好友看、头像（null 是不用头像）
//   GET  /me/friends                                好友列表（在哪个房间也在里面）
//   POST /me/friends    {id}                        加好友（打开别人的好友链接），两边都加上
//   POST /me/friends/<id>/remove                    删好友，两边都删
//   GET  /me/friends/<id>/plays                     好友的战绩 {name, plays, hosted}（对方没公开的不给）
//   GET  /me/friends/<id>/plays/<gameId>            好友战绩里一局的复盘
//   POST /me/friends/<id>/invite                    邀请好友进我现在在的房间：推送到他账号上存着的设备 {sent: 推到了几台}
//   POST /me/push       {sub}                       存下这台设备的推送订阅（玩家页开了通知、登录着时），好友邀请时推给它
//   GET  /me/users/<id>                             好友链接打开时显示是谁 {name}
//   POST /me/delete                                 删除账号和全部数据（上传到剧本库的剧本也删）
//   GET/POST /me/library、DELETE /me/library/<id>    剧本库里我上传的（library.ts）
//   GET/POST /me/favorites {changes: [[编号, 是否收藏]]}  剧本库里收藏的 {ids}，新的在前
//   POST /me/sync       {games, recaps}             说书人同步存档：返回要上传、下载、删除的
//   GET/PUT/DELETE /me/games/<id>                   一局存档（PUT 的 body 是 {savedAt, data}，data 是存档 JSON 文本）
//   GET/PUT /me/recaps/<id>                         一份 AI 复盘（PUT 的 body 是复盘 JSON 文本）
//   GET  /me/room                                   我正开着的房间（说书人）{code, gameId, online}，没有是 null
//   POST /me/room/take  {gameId}                    换到这台设备接着带这个存档的房间：返回新口令，原来那台断开
//   GET  /me/plays                                  我的战绩
//   GET  /me/hosted                                 说书人战绩：同步上来的每一局的摘要
//   GET  /me/plays/<gameId>                         战绩里一局的复盘（精简过的 FinalInfo）
//   POST /me/hosted/<id>/hidden     {hidden}        说书人战绩里不计入（或恢复）这一局
//   GET  /plays/<gameId>/achievements?tz=<分钟>     一局里登录了的各座位按现在的规则新达成的成就 {seats: {座位: [...]}}，说书人结算页用，不用登录（局的编号只有同桌的人知道）；tz 是说书人设备的时差
// /me 开头的都要带请求头 Authorization: Bearer <登录口令>
import type { Env } from './index'
import { verifyGoogleToken } from './google'
import { verifyAppleToken } from './apple'
import type { AccountUser, AchievementNote, PlayRecord, PushSub, SyncRequest } from '../../web/src/net/protocol'
import { pushAllowed, sendPush } from './push'
import type { Accounts } from './accounts'
import { libraryOf } from './library'
import { communityOf, handleMyCommunity } from './community'
import { handleOwner } from './owner'
import { cleanEmail, emailOn, sendCode } from './email'
import { pushToUser } from './notify'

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
export async function handleEndNotes(env: Env, gameId: string, tzParam?: string | null): Promise<Response> {
  if (!gameId || gameId.length > 80) return json({ error: '格式不对' }, 400)
  // 说书人设备的时差（分钟，getTimezoneOffset 的值）：早鸟、夜猫子按那桌的本地时间算；没带就按 UTC
  const tzNum = Number(tzParam)
  const tz = tzParam && Number.isFinite(tzNum) && Math.abs(tzNum) <= 14 * 60 ? tzNum : null
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  // 加对照表以前记的战绩：第一次用时把所有账号的战绩扫一遍补进去（只补一次）
  if (!(await accounts.playUsersFilled())) {
    for (const u of await accounts.allUsers()) {
      const plays = await env.USERDATA.get(env.USERDATA.idFromName(u.id)).rawPlays()
      await accounts.addPlayUsers(plays.map((p) => ({ gameId: p.gameId, userId: u.id })))
    }
    await accounts.markPlayUsersFilled()
  }
  // 每个账号按他现在的全部战绩算这一局新达成的（改了算法以前的局也跟着变）
  const seats: Record<number, AchievementNote[]> = {}
  await Promise.all((await accounts.playUsers(gameId)).map(async (id) => {
    const r = await env.USERDATA.get(env.USERDATA.idFromName(id)).endNotes(gameId, tz)
    if (r) seats[r.seat] = r.notes
  }))
  return json({ seats })
}

/**
 * 读数据的请求（GET）验证过的口令记 30 秒，不用每次都问全站唯一的 Accounts（人多了它会排队）。
 * 改东西的请求照样每次问；退出、退出所有设备、删账号时清掉
 */
const verified = new Map<string, { user: AccountUser; until: number }>()
const VERIFY_CACHE_MS = 30_000
async function verifyFor(accounts: DurableObjectStub<Accounts>, token: string, cacheable: boolean): Promise<AccountUser | null> {
  const now = Date.now()
  const hit = verified.get(token)
  if (cacheable && hit && hit.until > now) return hit.user
  const user = await accounts.verify(token)
  if (user) verified.set(token, { user, until: now + VERIFY_CACHE_MS })
  else verified.delete(token)
  if (verified.size > 5000) verified.clear()
  return user
}
/** 不登录也能用的接口：带了口令就看看是谁 */
export async function viewerOf(request: Request, env: Env): Promise<AccountUser | null> {
  const token = bearer(request)
  return token ? verifyFor(env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')), token, true) : null
}
const forgetUser = (id: string) => { for (const [k, v] of verified) if (v.user.id === id) verified.delete(k) }

/** 同桌的人显示现在的用户名和头像（改过名的显示新名字，删了账号的不显示） */
async function withMateNames(accounts: DurableObjectStub<Accounts>, plays: PlayRecord[]): Promise<PlayRecord[]> {
  const people = await accounts.profiles(plays.flatMap((p) => (p.mates ?? []).map((m) => m.id)))
  return plays.map((p) => (p.mates ? { ...p, mates: p.mates.map((m) => ({ ...m, ...people[m.id] })) } : p))
}

/** 发一封验证码，返回编号（验证时带上） */
async function startCode(request: Request, env: Env, accounts: DurableObjectStub<Accounts>, b: Record<string, string>, userId?: string): Promise<Response> {
  if (!emailOn(env)) return json({ error: '还不能用邮箱登录' }, 503)
  const email = cleanEmail(b.email)
  if (!email) return json({ error: '邮箱格式不对' }, 400)
  const r = await accounts.newCode(email, request.headers.get('CF-Connecting-IP') ?? '', userId)
  if ('error' in r) return json(r, 429)
  const failed = await sendCode(env, email, r.code, userId ? 'bind' : 'login', b.lang === 'en')
  if (failed) { await accounts.dropCode(r.id); return json({ error: failed }, 502) }
  return json({ id: r.id })
}
const codeOf = (b: Record<string, string>): [string, string] => [String(b.id ?? '').slice(0, 80), String(b.code ?? '').replace(/\D/g, '').slice(0, 6)]

async function googleProfile(env: Env, credential: string) {
  try { return await verifyGoogleToken(credential, env.GOOGLE_CLIENT_ID ?? '', env.GOOGLE_TEST_JWKS) } catch { return null /* 取不到公钥 */ }
}

async function appleProfile(env: Env, credential: string) {
  try { return await verifyAppleToken(credential, env.APPLE_CLIENT_IDS ?? '', env.APPLE_TEST_JWKS) } catch { return null /* 取不到公钥 */ }
}

export async function handleAccount(request: Request, env: Env, parts: string[]): Promise<Response> {
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  const method = request.method

  if (parts[0] === 'auth' && parts[1] === 'email' && method === 'GET') return json({ on: emailOn(env) })
  if (parts[0] === 'auth' && method === 'POST') {
    const b = (await body<Record<string, string>>(request)) ?? {}
    switch (parts[1]) {
      case 'google': {
        if (!env.GOOGLE_CLIENT_ID) return json({ error: '还没有设置 Google 登录' }, 500)
        const profile = await googleProfile(env, String(b.credential ?? ''))
        if (!profile) return json({ error: 'Google 登录没有成功，请再试一次' }, 400)
        return json(await accounts.googleLogin(profile.sub, profile.name, cleanEmail(profile.email)))
      }
      case 'apple': {
        if (!env.APPLE_CLIENT_IDS) return json({ error: '还没有设置通过 Apple 登录' }, 500)
        const profile = await appleProfile(env, String(b.credential ?? ''))
        if (!profile) return json({ error: 'Apple 登录没有成功，请再试一次' }, 400)
        return json(await accounts.appleLogin(profile.sub, String(b.name ?? '').slice(0, 40), cleanEmail(profile.email)))
      }
      case 'email': {
        if (parts[2] === 'verify') return reply(await accounts.emailLogin(...codeOf(b)))
        return startCode(request, env, accounts, b)
      }
      case 'logout': {
        const hit = verified.get(bearer(request))
        if (hit) forgetUser(hit.user.id)
        await accounts.logout(bearer(request), typeof b.endpoint === 'string' ? b.endpoint : undefined)
        return json({ ok: true })
      }
      case 'logout-all': {
        const user = await accounts.verify(bearer(request))
        if (!user || !(await accounts.logoutAll(bearer(request)))) return json({ error: '请重新登录' }, 401)
        forgetUser(user.id)
        return json({ ok: true })
      }
    }
    return json({ error: 'not found' }, 404)
  }

  if (parts[0] !== 'me') return json({ error: 'not found' }, 404)
  const token = bearer(request)
  const user = await verifyFor(accounts, token, method === 'GET')
  if (!user) return json({ error: '请重新登录' }, 401)
  // 改东西（改名、隐藏战绩等）后，记着的用户信息作废
  if (method !== 'GET' && parts[1] !== 'community') forgetUser(user.id)
  const data = env.USERDATA.get(env.USERDATA.idFromName(user.id))

  if (parts.length === 1 && method === 'GET') return json(user)
  if (parts[1] === 'username' && method === 'POST') {
    const b = (await body<Record<string, string>>(request)) ?? {}
    return reply(await accounts.changeUsername(token, b.username))
  }
  if (parts[1] === 'email') {
    if (method !== 'POST') return json({ error: 'not found' }, 404)
    const b = (await body<Record<string, string>>(request)) ?? {}
    if (parts[2] === 'verify') return reply(await accounts.bindEmail(user.id, ...codeOf(b)))
    return startCode(request, env, accounts, b, user.id)
  }
  if (parts[1] === 'google' && method === 'POST') {
    const b = (await body<Record<string, string>>(request)) ?? {}
    const profile = await googleProfile(env, String(b.credential ?? ''))
    return profile ? reply(await accounts.bindGoogle(user.id, profile.sub)) : json({ error: 'Google 登录没有成功，请再试一次' }, 400)
  }
  if (parts[1] === 'apple' && method === 'POST') {
    const b = (await body<Record<string, string>>(request)) ?? {}
    const profile = await appleProfile(env, String(b.credential ?? ''))
    return profile ? reply(await accounts.bindApple(user.id, profile.sub)) : json({ error: 'Apple 登录没有成功，请再试一次' }, 400)
  }
  if (parts[1] === 'prefs' && method === 'POST') {
    const b = (await body<{ hideStats?: unknown; privateStats?: unknown; avatar?: unknown }>(request)) ?? {}
    const bool = (v: unknown) => (typeof v === 'boolean' ? v : undefined)
    const avatar = b.avatar === null ? null : typeof b.avatar === 'string' ? b.avatar : undefined
    return reply(await accounts.setPrefs(token, { hideStats: bool(b.hideStats), privateStats: bool(b.privateStats), avatar }))
  }
  if (parts[1] === 'push' && parts.length === 2 && method === 'POST') {
    const b = (await body<{ sub?: PushSub }>(request)) ?? {}
    const sub = b.sub
    if (!sub || typeof sub !== 'object' || !pushAllowed(sub)) return json({ error: '格式不对' }, 400)
    await accounts.savePush(user.id, { endpoint: sub.endpoint, keys: { p256dh: String(sub.keys?.p256dh ?? ''), auth: String(sub.keys?.auth ?? '') }, ...(sub.fcm ? { fcm: sub.fcm } : {}), ...(sub.lang === 'en' ? { lang: 'en' as const } : {}) })
    return json({ ok: true })
  }
  // 说书人换一台设备接着带房间
  if (parts[1] === 'room') {
    const code = await accounts.hostRoom(user.id)
    const room = code ? env.ROOM.get(env.ROOM.idFromName(code)) : null
    if (parts.length === 2 && method === 'GET') return json(room ? await room.hostedBy(user.id) : null)
    if (parts.length === 3 && parts[2] === 'take' && method === 'POST') {
      const b = (await body<{ gameId?: unknown }>(request)) ?? {}
      const taken = room && typeof b.gameId === 'string' && b.gameId ? await room.takeHost(user.id, b.gameId) : null
      return taken ? json(taken) : json({ error: '这个房间已经不在了' }, 404)
    }
    return json({ error: 'not found' }, 404)
  }
  if (parts[1] === 'users' && parts.length === 3 && method === 'GET') {
    const id = decodeURIComponent(parts[2])
    const name = id.length <= 80 ? await accounts.userName(id) : null
    return name ? json({ id, name }) : json({ error: '找不到这个账号' }, 404)
  }
  if (parts[1] === 'friends') {
    if (parts.length === 2 && method === 'GET') return json(await accounts.friends(user.id))
    if (parts.length === 2 && method === 'POST') {
      const b = (await body<{ id?: unknown }>(request)) ?? {}
      const id = typeof b.id === 'string' && b.id.length <= 80 ? b.id : ''
      return reply(id ? await accounts.addFriend(user.id, id) : { error: '格式不对' })
    }
    // 好友申请：别人在社区里点我的名字发的（POST /me/community/<帖子>/friend）
    if (parts[2] === 'requests') {
      if (parts.length === 3 && method === 'GET') return json(await accounts.friendRequests(user.id))
      const rid = parts[3] ?? ''
      if (parts.length !== 5 || method !== 'POST' || rid.length > 40 || (parts[4] !== 'accept' && parts[4] !== 'ignore')) return json({ error: 'not found' }, 404)
      const r = await accounts.answerFriendRequest(user.id, rid, parts[4] === 'accept')
      if (!('error' in r) && r.friend) await pushToUser(env, accounts, r.friend.id, { zh: `${user.username} 同意了你的好友申请`, en: `${user.username} accepted your friend request` }, '/me/', 'friend') // i18n-ignore
      return reply(r)
    }
    const fid = decodeURIComponent(parts[2] ?? '')
    if (!fid || fid.length > 80) return json({ error: '格式不对' }, 400)
    if (parts.length === 4 && parts[3] === 'invite' && method === 'POST') {
      const r = await accounts.invite(user.id, fid)
      if ('error' in r) return json(r, 400)
      // 点通知打开玩家页进这个房间；推送的字按他那台设备的语言
      const { VAPID_PUBLIC: pub, VAPID_PRIVATE_JWK: priv } = env
      const sent = await Promise.all(r.subs.map(async (sub) => {
        if (!pub || !priv) return false
        const title = sub.lang === 'en' ? `${r.name} invited you to room ${r.code}` : `${r.name} 邀请你进房间 ${r.code}` // i18n-ignore
        try {
          const gone = await sendPush(sub, { title, body: '', url: `?room=${r.code}`, tag: 'invite' }, pub, priv)
          if (gone) await accounts.dropPush(sub.endpoint)
          return !gone
        } catch { return false }
      }))
      return json({ sent: sent.filter(Boolean).length })
    }
    if (parts.length === 4 && parts[3] === 'remove' && method === 'POST') {
      await accounts.removeFriend(user.id, fid)
      return json({ ok: true })
    }
    if (parts[3] === 'plays' && method === 'GET') {
      const access = await accounts.friendAccess(user.id, fid)
      if ('error' in access) return json(access, 403)
      const theirs = env.USERDATA.get(env.USERDATA.idFromName(fid))
      if (parts.length === 5) {
        const gid = decodeURIComponent(parts[4])
        const d = gid.length <= 80 ? await theirs.playDetail(gid) : null
        return d !== null ? new Response(d, { headers }) : json({ error: '这一局没有存复盘' }, 404)
      }
      if (parts.length !== 4) return json({ error: 'not found' }, 404)
      const [plays, hosted] = await Promise.all([withMateNames(accounts, await theirs.plays()), theirs.hosted()])
      return json({ name: access.name, plays, hosted })
    }
    return json({ error: 'not found' }, 404)
  }
  if (parts[1] === 'delete' && method === 'POST') {
    forgetUser(user.id)
    const r = await accounts.deleteUser(token)
    if ('error' in r) return json(r, 400)
    await data.wipe()
    await libraryOf(env).removeUser(user.id)
    await communityOf(env).removeUser(user.id)
    return json({ ok: true })
  }
  if (parts[1] === 'favorites' && parts.length === 2) {
    if (method === 'GET') return json({ ids: await data.favorites() })
    if (method === 'POST') return json({ ids: await data.favorites((await body<{ changes?: unknown }>(request))?.changes) })
  }
  if (parts[1] === 'library') {
    const lib = libraryOf(env)
    if (parts.length === 2 && method === 'GET') return json({ ids: await lib.mine(user.id) })
    if (parts.length === 2 && method === 'POST') {
      const b = await body<{ name?: unknown; author?: unknown; items?: unknown; tag?: unknown; logo?: unknown }>(request)
      return b ? reply(await lib.add(b, user.id)) : json({ error: '格式不对' }, 400)
    }
    if (parts.length === 3 && method === 'DELETE') return (await lib.remove(parts[2].slice(0, 40), user.id)) ? json({ ok: true }) : json({ error: '剧本库里没有这个剧本了' }, 404)
    return json({ error: 'not found' }, 404)
  }
  if (parts[1] === 'community') return handleMyCommunity(request, env, parts, user)
  if (parts[1] === 'owner') return handleOwner(request, env, parts, user)
  if (parts[1] === 'sync' && method === 'POST') {
    const b = await body<SyncRequest>(request)
    if (!b) return json({ error: '格式不对' }, 400)
    return json(await data.plan(b))
  }
  if (parts[1] === 'plays' && parts.length === 2 && method === 'GET') return json(await withMateNames(accounts, await data.plays()))
  if (parts[1] === 'hosted' && parts.length === 2 && method === 'GET') return json(await data.hosted())
  if (parts[1] === 'hosted' && parts.length === 4 && parts[3] === 'hidden' && method === 'POST') {
    const id = decodeURIComponent(parts[2])
    const b = await body<{ hidden: boolean }>(request)
    if (!b || typeof b.hidden !== 'boolean' || id.length > 80) return json({ error: '格式不对' }, 400)
    await data.setHostedHidden(id, b.hidden)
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
