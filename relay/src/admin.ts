// 管理接口：修正记错了的战绩（比如沿用房间时大家换了位置，战绩记到了别人的座位上）。
// 要带请求头 Authorization: Bearer <ADMIN_TOKEN>（`wrangler secret put ADMIN_TOKEN`，本地放 .dev.vars）；没设就当没有这些接口。
//   GET    /admin/plays?name=<剧本名>&id=<gameId>   找出这一局记在了哪些账号上：手机上的座位、昵称、记的角色
//   POST   /admin/games/<gameId>?uid=<账号编号> {存档}  换掉这个账号里的一局存档（修坏了的），保存时间记成现在
//                      {save, recap}               连 AI 复盘一起放进去（把只在玩家战绩里的局归到说书人名下时用）
//   GET    /admin/games/<gameId>/versions?uid=<账号编号>   这一局被换掉之前的旧版本（每局最多 3 份、留 7 天）；/versions/<n> 拿整份，再用上面的 POST 写回去
//   POST   /admin/plays/<gameId>/reseat {map}        按实际座位重算：map 是 { 手机上的座位: 实际座位 }（都从 0 开始）
//   DELETE /admin/plays/<gameId>                     从所有账号里删掉这一局的战绩和复盘
//   GET    /admin/plays/<gameId>/detail?user=<id>    看某个账号里存的这一局复盘（座位昵称、角色、输赢），核对用
//   GET    /admin/stats                              用户数、最近 7 天新用户和登录过的人、记了几局
//   POST   /admin/daily                              马上跑一次定时任务（清口令、重算、备份一批用户），返回做了什么
//   GET    /admin/backups                            R2 里有哪些天的备份
//   POST   /admin/restore {user, day}                把一个账号的数据换成那天备份里的（会覆盖现在的，先确认）
//                      {library: true, day}        剧本库换成那天备份里的
//   POST   /admin/library {scripts}                  往剧本库导入一批（library.ts，tools/library/import.mjs 用）
//   DELETE /admin/library/<id>                       从剧本库删掉一份
//   PATCH  /admin/library/<id> {name?, author?, tags?, plays?}  改剧本名、署名、特点、玩完了几局
//   POST   /admin/library/<id>/played {users}        补记这几个账号玩过这份剧本（能给它打分）
//   GET    /admin/owners                             站长的账号编号和名字；POST {id, on} 设、撤站长（community.ts），设的时候和所有人互相加好友
//   GET    /admin/feedback                           大家对剧本库的反馈；DELETE /admin/feedback/<n> 删掉处理完的（tools/library/feedback.mjs）
//   POST   /admin/plays/<gameId>/move {users, to}    把这几个账号的这一局（战绩和复盘）换成编号 to（同一个编号记了两局时分开）
//   POST   /admin/plays/<gameId>/icons {icons}       换角色图标：icons 是 { 角色名: 网址或嵌着的小图 }，战绩和存下的复盘都换（剧本里嵌了大图时）
//   POST   /admin/plays/<gameId>/rebuild {from, seats}  按 from 账号里存的复盘，给 seats（{ 账号: 座位 }）里的账号重新记这一局
//                                                    （他们自己的那条被别的局盖掉了时用；已经有这一局的账号不动）
//   POST   /admin/plays/<gameId>/names {names}       补上结束前就离开座位的人的昵称：names 是 { 座位（从 0 开始）: 昵称 }，
//                                                    只填空着的；同桌名单按现在记了这一局的账号重算（rebuild 补了人以后用）
//   POST   /admin/plays/<gameId>/logs {logs}         换掉整局记录、按它重算每个人的表现：logs 是说书人存档里改好的整份 allLogs（漏记了一次提名时用）
//   GET    /admin/users                              所有账号的编号和名字（对昵称用）
//   DELETE /admin/users/<账号编号>                    删掉一个没人用的账号和它的存档（重复注册、登录不了的旧账号）；
//                                                    站长、记了战绩的不删。改不回来，先问用户
//   GET    /admin/hosting?uid=<账号编号>              这个账号正在说书的房间：是哪一局、结束了没有、谁坐哪、谁中途离开了
//   POST   /admin/hosting/<gameId>/final?uid=<账号编号> {FinalInfo}  替说书人补上结束（结束的结果没送到中转时），和说书人点结束一样；已经结束了的不收
// 重算时角色、输赢、死活、个人表现、AI 复盘的 MVP、同桌按实际座位重新算；昵称、玩家评选 MVP 跟着人走不变；
// 复盘里的座位昵称、评选票数也换到实际座位上（map 里没写的座位清空）；“看过魔典”按座位发的，对不上就去掉
import type { Env } from './index'
import { removeAccount } from './accountRoutes'
import { backupDays, runDaily } from './daily'
import { communityOf } from './community'
import { libraryOf } from './library'
import type { FinalInfo, PlayRecord } from '../../web/src/net/protocol'
import { playIcon, slimFinal } from '../../web/src/net/playDetail'
import { mvpOf, seatPerf } from '../../web/src/net/playMetrics'

const headers = { 'Content-Type': 'application/json' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })

/** 口令一个字一个字比完，不提前返回 */
function same(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

interface Found { userId: string; username: string; play: PlayRecord }

/** 所有账号里这一局的战绩（按 gameId，或者剧本名） */
async function findPlays(env: Env, match: (p: PlayRecord) => boolean): Promise<Found[]> {
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  const users = await accounts.allUsers()
  const out: Found[] = []
  for (const u of users) {
    const plays = await env.USERDATA.get(env.USERDATA.idFromName(u.id)).rawPlays()
    for (const play of plays) if (match(play)) out.push({ userId: u.id, username: u.name, play })
  }
  return out
}

/** 一局记在了哪些账号上：查对照表（play_users），表里没有的（以前的）才扫全部账号 */
export async function findPlaysOf(env: Env, gameId: string): Promise<Found[]> {
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  const ids = await accounts.playUsersAll(gameId)
  if (!ids.length) return findPlays(env, (p) => p.gameId === gameId)
  const names = await accounts.usernames(ids)
  const out: Found[] = []
  for (const id of ids) {
    const play = (await env.USERDATA.get(env.USERDATA.idFromName(id)).rawPlays()).find((p) => p.gameId === gameId)
    if (play) out.push({ userId: id, username: names[id] ?? id, play })
  }
  return out
}

/** 按座位从复盘里算的那些项：角色、阵营、输赢、死活、个人表现、AI 复盘的 MVP */
function seatFields(final: FinalInfo, seat: number, oldMinutes?: number) {
  const role = final.roles?.[seat]
  const icon = playIcon(role?.icon)
  const alive = (final.game as { playersIsAlive?: unknown } | null)?.playersIsAlive
  const perf = seatPerf(final.game, seat, final.roles)
  if (!perf.minutes && oldMinutes) perf.minutes = oldMinutes
  return {
    seat, role: String(role?.name ?? '').slice(0, 30), evil: !!role?.evil, win: !!final.results?.[seat],
    ...(typeof role?.team === 'string' && role.team ? { team: role.team.slice(0, 20) } : {}),
    ...(icon ? { icon } : {}),
    ...(Array.isArray(alive) && typeof alive[seat] === 'boolean' ? { alive: alive[seat] as boolean } : {}),
    perf, mvp: mvpOf(final.recap, seat),
  }
}

/** 一局按实际座位重算后的战绩和复盘 */
export function reseatPlay(play: PlayRecord, final: FinalInfo, map: Record<number, number>, seatOf: Map<string, number>): { play: PlayRecord; final: FinalInfo } {
  const seat = map[play.seat] ?? play.seat
  const { team: _t, icon: _i, alive: _a, sawGrimoire: _g, ...rest } = play
  const next: PlayRecord = {
    ...rest, ...seatFields(final, seat, play.perf?.minutes),
    mates: (play.mates ?? []).map((m) => ({ id: m.id, evil: !!final.roles?.[seatOf.get(m.id) ?? -1]?.evil })),
  }
  // 复盘里按座位排的昵称、评选票数：从手机上的座位换到实际座位
  const n = final.results?.length ?? 0
  const move = <T>(list: T[] | undefined, empty: T): T[] | undefined => {
    if (!Array.isArray(list)) return list
    const out = Array.from({ length: Math.max(n, list.length) }, () => empty)
    for (const [from, to] of Object.entries(map)) if (list[Number(from)] !== undefined && to < out.length) out[to] = list[Number(from)]
    return out
  }
  const mvp = final.mvp ? {
    counts: move(final.mvp.counts, 0) ?? [],
    winners: final.mvp.winners.flatMap((w) => (map[w] !== undefined ? [map[w]] : [])),
  } : undefined
  return { play: next, final: { ...final, names: move(final.names, ''), ...(mvp ? { mvp } : {}) } }
}

export async function handleAdmin(request: Request, env: Env, parts: string[], url: URL): Promise<Response> {
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!env.ADMIN_TOKEN || !same(token, env.ADMIN_TOKEN)) return json({ error: 'not found' }, 404)
  const method = request.method
  if (parts[1] === 'games' && (method === 'GET' || method === 'POST')) return adminGames(env, parts, url, method === 'POST' ? request : null)
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  if (parts[1] === 'stats' && method === 'GET') return json({ ...(await accounts.stats()), daily: await accounts.getMeta('dailyProgress') ?? null, backup: !!env.BACKUP, backupUsage: await accounts.getMeta('backupUsage') ?? null })
  if (parts[1] === 'users' && parts.length === 2 && method === 'GET') return json((await accounts.allUsers()).map((u) => ({ id: u.id, name: u.name })))
  if (parts[1] === 'users' && parts.length === 3 && method === 'DELETE') {
    const id = decodeURIComponent(parts[2])
    const name = await accounts.userName(id)
    if (!name) return json({ error: '找不到这个账号' }, 404)
    if (await communityOf(env).isOwner(id)) return json({ error: '站长的账号不能删' }, 400)
    const plays = (await env.USERDATA.get(env.USERDATA.idFromName(id)).rawPlays()).length
    if (plays) return json({ error: `这个账号记了 ${plays} 局战绩，不能删` }, 400)
    await removeAccount(env, id)
    return json({ removed: id, name })
  }
  if (parts[1] === 'daily' && method === 'POST') return json(await runDaily(env))
  if (parts[1] === 'hosting') {
    const uid = url.searchParams.get('uid') ?? ''
    const code = uid ? await accounts.hostRoom(uid) : null
    const room = code ? env.ROOM.get(env.ROOM.idFromName(code)) : null
    if (parts.length === 2 && method === 'GET') return json(room ? await room.hostingInfo(uid) : null)
    if (parts.length === 4 && parts[3] === 'final' && method === 'POST') {
      const res = room ? await room.finalFor(uid, decodeURIComponent(parts[2]), await request.text()) : { error: '没有这个房间' }
      return res === 'ok' ? json({ ok: true, code }) : json(res, 400)
    }
    return json({ error: 'not found' }, 404)
  }
  if (parts[1] === 'backups' && method === 'GET') return env.BACKUP ? json(await backupDays(env.BACKUP)) : json({ error: '没有绑定 R2（BACKUP）' }, 400)
  if (parts[1] === 'restore' && method === 'POST') {
    if (!env.BACKUP) return json({ error: '没有绑定 R2（BACKUP）' }, 400)
    const b = (await request.json().catch(() => null)) as { user?: string; day?: string; library?: boolean } | null
    if (b?.library && /^\d{4}-\d{2}-\d{2}$/.test(b.day ?? '')) {
      const lib = await env.BACKUP.get(`${b.day}/library.json.gz`)
      if (!lib) return json({ error: '那天没有剧本库的备份' }, 404)
      await libraryOf(env).importGz(await lib.arrayBuffer())
      return json({ restored: 'library', day: b.day })
    }
    if (!b?.user || !/^\d{4}-\d{2}-\d{2}$/.test(b.day ?? '')) return json({ error: '要 user 和 day（YYYY-MM-DD）' }, 400)
    const obj = await env.BACKUP.get(`${b.day}/users/${b.user}.json.gz`)
    if (!obj) return json({ error: '那天没有这个账号的备份' }, 404)
    await env.USERDATA.get(env.USERDATA.idFromName(b.user)).importGz(await obj.arrayBuffer())
    return json({ restored: b.user, day: b.day })
  }
  if (parts[1] === 'library') {
    const lib = libraryOf(env)
    if (parts.length === 3 && method === 'DELETE') return json({ removed: await lib.remove(parts[2]) })
    if (parts.length === 3 && method === 'PATCH') return json(await lib.edit(parts[2], (await request.json().catch(() => ({}))) as Record<string, unknown>))
    if (parts.length === 4 && parts[3] === 'played' && method === 'POST') {
      const users = ((await request.json().catch(() => null)) as { users?: unknown } | null)?.users
      const there = await accounts.existing(Array.isArray(users) ? users.filter((u): u is string => typeof u === 'string').slice(0, 200) : [])
      return json({ added: await lib.playedBy(parts[2], there) })
    }
    if (parts.length === 2 && method === 'POST') {
      const b = (await request.json().catch(() => null)) as { scripts?: { name?: unknown; author?: unknown; tags?: unknown; items?: unknown; logo?: unknown; id?: unknown }[] } | null
      const out = []
      for (const s of (b?.scripts ?? []).slice(0, 50)) out.push(await lib.add(s, null))
      return json(out)
    }
    return json({ error: 'not found' }, 404)
  }
  if (parts[1] === 'owners' && parts.length === 2) {
    const db = communityOf(env)
    let ids: string[]
    if (method === 'POST') {
      const b = (await request.json().catch(() => null)) as { id?: unknown; on?: unknown } | null
      const id = typeof b?.id === 'string' && b.id.length <= 80 ? b.id : ''
      if (!id || !(await accounts.userName(id))) return json({ error: '找不到这个账号' }, 400)
      ids = await db.setOwner(id, b?.on !== false)
      // 站长自动和所有人是好友（看得到每个人的战绩、在哪个房间），之后新注册的也加上
      await accounts.setAutoFriend(id, b?.on !== false)
    } else if (method === 'GET') ids = await db.owners()
    else return json({ error: 'not found' }, 404)
    const people = await accounts.profiles(ids)
    return json(ids.map((id) => ({ id, name: people[id]?.name ?? '' })))
  }
  if (parts[1] === 'feedback') {
    if (parts.length === 2 && method === 'GET') return json(await libraryOf(env).feedback())
    if (parts.length === 3 && method === 'DELETE') return json({ removed: await libraryOf(env).removeFeedback(Number(parts[2])) })
    return json({ error: 'not found' }, 404)
  }
  if (parts[1] !== 'plays') return json({ error: 'not found' }, 404)

  if (parts.length === 2 && method === 'GET') {
    const name = url.searchParams.get('name') ?? ''
    const id = url.searchParams.get('id') ?? ''
    // ?all=1：所有账号记过的局，一局一行，新的在前（找要查的局用）
    if (url.searchParams.get('all') === '1') {
      const games = new Map<string, { gameId: string; playName: string; roomCode: string; endedAt: number; playerCount: number; users: string[] }>()
      for (const { username, play: p } of await findPlays(env, () => true)) {
        const g = games.get(p.gameId) ?? { gameId: p.gameId, playName: p.playName, roomCode: p.roomCode, endedAt: p.endedAt, playerCount: p.playerCount, users: [] }
        g.users.push(username)
        games.set(p.gameId, g)
      }
      return json([...games.values()].sort((a, b) => b.endedAt - a.endedAt))
    }
    if (!name && !id) return json({ error: '要 name、id 或 all=1' }, 400)
    const found = await findPlays(env, (p) => (id ? p.gameId === id : p.playName === name))
    return json(found.map(({ userId, username, play: p }) => ({
      userId, username, gameId: p.gameId, roomCode: p.roomCode, endedAt: p.endedAt, playerCount: p.playerCount,
      seat: p.seat, nickname: p.nickname, role: p.role, evil: p.evil, win: p.win,
    })))
  }

  let gameId = ''
  try { gameId = decodeURIComponent(parts[2] ?? '') } catch { /* 下面报错 */ }
  if (!gameId || parts.length > 4) return json({ error: 'not found' }, 404)
  const found = await findPlaysOf(env, gameId)
  if (!found.length) return json({ error: '没有账号记了这一局' }, 404)

  if (parts.length === 3 && method === 'DELETE') {
    for (const f of found) await env.USERDATA.get(env.USERDATA.idFromName(f.userId)).deletePlay(gameId)
    return json({ deleted: found.map((f) => f.username) })
  }

  if (parts[3] === 'detail' && method === 'GET') {
    const f = found.find((x) => x.userId === url.searchParams.get('user')) ?? found[0]
    const raw = await env.USERDATA.get(env.USERDATA.idFromName(f.userId)).playDetail(gameId)
    if (!raw) return json({ error: '这个账号没存复盘' }, 404)
    // ?raw=1：整份精简复盘（全部记录、AI 复盘），查一局哪里算错了用
    if (url.searchParams.get('raw') === '1') return new Response(raw, { headers: { 'Content-Type': 'application/json' } })
    const d = JSON.parse(raw) as FinalInfo
    const g = (d.game ?? {}) as { allLogs?: unknown[]; playersAssignedCharacters?: { name?: string }[]; playersIsAlive?: boolean[] }
    return json({
      user: f.username, winner: d.winner, names: d.names, mvp: d.mvp, results: d.results,
      roles: (d.roles ?? []).map((r) => `${r.name}${r.evil ? '（邪恶）' : ''}`),
      cards: (g.playersAssignedCharacters ?? []).map((c) => c?.name ?? ''), alive: g.playersIsAlive, logs: g.allLogs?.length ?? 0,
    })
  }

  if (parts[3] === 'icons' && method === 'POST') {
    const b = (await request.json().catch(() => null)) as { icons?: Record<string, unknown> } | null
    const icons = new Map<string, string>()
    for (const [name, v] of Object.entries(b?.icons ?? {})) {
      const icon = playIcon(v)
      if (!icon) return json({ error: `${name} 的图标不对（要网址，或者 1 万字以内的嵌图）` }, 400)
      icons.set(name, icon)
    }
    if (!icons.size) return json({ error: '要 icons' }, 400)
    const out: { username: string; role: string; before: number; after: number }[] = []
    for (const f of found) {
      const data = env.USERDATA.get(env.USERDATA.idFromName(f.userId))
      const raw = await data.playDetail(gameId)
      if (!raw) continue
      const final = JSON.parse(raw) as FinalInfo
      const game = (final.game ?? {}) as { playersAssignedCharacters?: { name?: string; imageURL?: string }[] }
      const next = JSON.stringify({
        ...final,
        roles: final.roles?.map((r) => (icons.has(r.name) ? { ...r, icon: icons.get(r.name) } : r)),
        game: { ...game, playersAssignedCharacters: game.playersAssignedCharacters?.map((c) => (icons.has(c.name ?? '') ? { ...c, imageURL: icons.get(c.name ?? '') } : c)) },
      })
      const icon = icons.get(f.play.role)
      await data.replacePlay({ ...f.play, ...(icon ? { icon } : {}) }, next)
      out.push({ username: f.username, role: f.play.role, before: raw.length, after: next.length })
    }
    return json({ changed: out })
  }

  if (parts[3] === 'move' && method === 'POST') {
    const b = (await request.json().catch(() => null)) as { users?: string[]; to?: string } | null
    const to = String(b?.to ?? '')
    if (!to || to.length > 80 || to === gameId) return json({ error: '新编号不对' }, 400)
    const users = new Set(b?.users ?? [])
    const moved: string[] = []
    for (const f of found) {
      if (!users.has(f.userId)) continue
      if (!(await env.USERDATA.get(env.USERDATA.idFromName(f.userId)).movePlay(gameId, to))) return json({ error: `${f.username} 已经有编号 ${to} 的局了` }, 400)
      moved.push(f.username)
      await env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')).addPlayUsers([{ gameId: to, userId: f.userId }])
    }
    return json({ moved })
  }

  if (parts[3] === 'rebuild' && method === 'POST') {
    const b = (await request.json().catch(() => null)) as { from?: string; seats?: Record<string, number> } | null
    const src = found.find((x) => x.userId === b?.from)
    if (!src) return json({ error: 'from 账号没有这一局' }, 400)
    const raw = await env.USERDATA.get(env.USERDATA.idFromName(src.userId)).playDetail(gameId)
    if (!raw) return json({ error: 'from 账号没存复盘' }, 400)
    const final = JSON.parse(raw) as FinalInfo
    const n = final.results?.length ?? 0
    const targets = Object.entries(b?.seats ?? {})
    const has = new Set(found.map((x) => x.userId))
    for (const [id, seat] of targets) {
      if (has.has(id)) return json({ error: `账号 ${id} 已经有这一局了，先 move 走` }, 400)
      if (!Number.isInteger(seat) || seat < 0 || seat >= n) return json({ error: `座位不对：${seat}` }, 400)
    }
    // 这一局里所有登录了的人和他们的座位（同桌名单用）
    const seatOf = new Map<string, number>([...found.map((x) => [x.userId, x.play.seat] as const), ...targets])
    const users = new Map((await env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')).allUsers()).map((u) => [u.id, u.name]))
    const out: { username: string; seat: number; role: string; nickname: string }[] = []
    for (const [id, seat] of targets) {
      if (!users.has(id)) return json({ error: `没有账号 ${id}` }, 400)
      const t = src.play
      const mvp = final.mvp
      const rec: PlayRecord = {
        gameId, roomCode: t.roomCode, playName: t.playName, playerCount: t.playerCount, winner: t.winner, endedAt: t.endedAt,
        nickname: String(final.names?.[seat] ?? ''),
        ...seatFields(final, seat),
        ...(mvp ? { peerMvp: mvp.winners.includes(seat), peerVoters: mvp.counts.reduce((a, c) => a + c, 0) } : {}),
        ...(mvp?.counts[seat] ? { peerVotes: mvp.counts[seat] } : {}),
        mates: [...seatOf].flatMap(([o, s]) => (o !== id ? [{ id: o, evil: !!final.roles?.[s]?.evil }] : [])),
      }
      await env.USERDATA.get(env.USERDATA.idFromName(id)).recordPlay(rec, raw)
      await env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')).addPlayUsers([{ gameId, userId: id }])
      out.push({ username: users.get(id) ?? id, seat, role: rec.role, nickname: rec.nickname })
    }
    return json({ rebuilt: out })
  }

  if (parts[3] === 'names' && method === 'POST') {
    const b = (await request.json().catch(() => null)) as { names?: Record<string, unknown> } | null
    const n = found[0].play.playerCount
    const add = new Map<number, string>()
    for (const [k, v] of Object.entries(b?.names ?? {})) {
      const seat = Number(k)
      const name = typeof v === 'string' ? v.trim().slice(0, 20) : ''
      if (!Number.isInteger(seat) || seat < 0 || seat >= n || !name) return json({ error: `座位 ${k} 不对，要昵称` }, 400)
      add.set(seat, name)
    }
    if (!add.size) return json({ error: '要 names' }, 400)
    const out: { username: string; seat: number; nickname: string; names: string[] }[] = []
    for (const f of found) {
      const data = env.USERDATA.get(env.USERDATA.idFromName(f.userId))
      const raw = await data.playDetail(gameId)
      if (!raw) return json({ error: `${f.username} 的账号里没有这一局的复盘` }, 400)
      const final = JSON.parse(raw) as FinalInfo
      const names = Array.from({ length: n }, (_, i) => final.names?.[i] || add.get(i) || '')
      const play: PlayRecord = {
        ...f.play, nickname: f.play.nickname || names[f.play.seat],
        mates: found.flatMap((o) => (o.userId !== f.userId ? [{ id: o.userId, evil: !!final.roles?.[o.play.seat]?.evil }] : [])),
      }
      await data.replacePlay(play, JSON.stringify({ ...final, names }))
      out.push({ username: f.username, seat: play.seat, nickname: play.nickname, names })
    }
    return json({ changed: out })
  }

  // 补上漏记的记录（2026-12-23，当场处决的那次提名没记下来）：{ logs: 说书人存档里改好的整份 allLogs }
  // 只能补，不能少：原来有的每一条都要还在。每个账号存的复盘换成它，各人的表现重算；改生产数据，先问用户
  if (parts[3] === 'logs' && method === 'POST') {
    const b = (await request.json().catch(() => null)) as { logs?: unknown } | null
    const logs = Array.isArray(b?.logs) ? b.logs as { id?: unknown; type?: unknown }[] : []
    if (!logs.length || !logs.every((l) => l && typeof l === 'object' && typeof l.type === 'number' && typeof l.id === 'string')) return json({ error: '要 logs，整份记录' }, 400)
    const ids = new Set(logs.map((l) => l.id))
    // 先全部算好、都没问题了才写，不会改了一半停下
    const fixed: { f: Found; play: PlayRecord; final: FinalInfo; added: number }[] = []
    for (const f of found) {
      const raw = await env.USERDATA.get(env.USERDATA.idFromName(f.userId)).playDetail(gameId)
      if (!raw) return json({ error: `${f.username} 的账号里没有这一局的复盘` }, 400)
      const old = JSON.parse(raw) as FinalInfo
      const game = (old.game ?? {}) as { allLogs?: { id?: unknown }[] }
      const had = game.allLogs ?? []
      if (had.some((l) => !ids.has(l.id))) return json({ error: `${f.username} 的复盘里有这份记录没有的内容，不是同一局的整份记录` }, 400)
      const final = slimFinal({ ...old, game: { ...game, allLogs: logs } })
      fixed.push({ f, play: { ...f.play, ...seatFields(final, f.play.seat, f.play.perf?.minutes) }, final, added: logs.length - had.length })
    }
    for (const x of fixed) await env.USERDATA.get(env.USERDATA.idFromName(x.f.userId)).replacePlay(x.play, JSON.stringify(x.final))
    return json({ changed: fixed.map(({ f, play, added }) => ({ username: f.username, seat: play.seat, added, nominations: play.perf?.nominations, nominated: play.perf?.nominated })) })
  }

  // 改某几个座位的真实身份（结束时认错了的，比如拿着镇民牌的双生花，2026-12-13）：{ roles: { "<座位，从 0 开始>": { name, team, icon?, evil? } } }
  // 每个账号存的复盘都改，坐在这几个座位的人按新身份重算战绩；改生产数据，先问用户
  if (parts[3] === 'roles' && method === 'POST') {
    const b = (await request.json().catch(() => null)) as { roles?: Record<string, { name?: unknown; team?: unknown; icon?: unknown; evil?: unknown }> } | null
    const n = found[0].play.playerCount
    const fix = new Map<number, { name: string; team: string; icon?: string; evil?: boolean }>()
    for (const [k, v] of Object.entries(b?.roles ?? {})) {
      const seat = Number(k)
      const name = String(v?.name ?? '').trim().slice(0, 30)
      const team = String(v?.team ?? '').trim().slice(0, 20)
      if (!Number.isInteger(seat) || seat < 0 || seat >= n || !name || !team) return json({ error: `座位 ${k} 不对，要 name 和 team` }, 400)
      const icon = v?.icon === undefined ? undefined : playIcon(v.icon)
      if (v?.icon !== undefined && !icon) return json({ error: `座位 ${k} 的图标不对` }, 400)
      fix.set(seat, { name, team, ...(icon ? { icon } : {}), ...(typeof v?.evil === 'boolean' ? { evil: v.evil } : {}) })
    }
    if (!fix.size) return json({ error: '要 roles' }, 400)
    const out: { username: string; seat: number; role: string }[] = []
    for (const f of found) {
      const data = env.USERDATA.get(env.USERDATA.idFromName(f.userId))
      const raw = await data.playDetail(gameId)
      if (!raw) return json({ error: `${f.username} 的账号里没有这一局的复盘` }, 400)
      const final = JSON.parse(raw) as FinalInfo
      final.roles = final.roles?.map((r, i) => {
        const x = fix.get(i)
        return x ? { ...r, name: x.name, team: x.team, ...(x.icon ? { icon: x.icon } : {}), ...(x.evil !== undefined ? { evil: x.evil } : {}) } : r
      })
      const play = fix.has(f.play.seat) ? { ...f.play, ...seatFields(final, f.play.seat, f.play.perf?.minutes) } : f.play
      await data.replacePlay(play, JSON.stringify(final))
      out.push({ username: f.username, seat: play.seat, role: play.role })
    }
    return json({ changed: out })
  }

  if (parts[3] === 'reseat' && method === 'POST') {
    type Body = { map?: Record<string, number> }
    let body: Body | null = null
    try { body = (await request.json()) as Body } catch { /* 下面报错 */ }
    const n = found[0].play.playerCount
    const map: Record<number, number> = {}
    for (const [k, v] of Object.entries(body?.map ?? {})) {
      const from = Number(k)
      if (!Number.isInteger(from) || !Number.isInteger(v) || from < 0 || v < 0 || from >= n || v >= n) return json({ error: `座位不对：${k} → ${v}` }, 400)
      map[from] = v
    }
    if (new Set(Object.values(map)).size !== Object.values(map).length) return json({ error: '两个人换到了同一个座位' }, 400)
    // 每个账号的实际座位（同桌的阵营按它算）
    const seatOf = new Map(found.map((f) => [f.userId, map[f.play.seat] ?? f.play.seat]))
    const out: { username: string; from: number; to: number; role: string }[] = []
    for (const f of found) {
      const data = env.USERDATA.get(env.USERDATA.idFromName(f.userId))
      const detail = await data.playDetail(gameId)
      if (!detail) return json({ error: `${f.username} 的账号里没有这一局的复盘，算不了` }, 400)
      const fixed = reseatPlay(f.play, JSON.parse(detail) as FinalInfo, map, seatOf)
      await data.replacePlay(fixed.play, JSON.stringify(fixed.final))
      out.push({ username: f.username, from: f.play.seat, to: fixed.play.seat, role: fixed.play.role })
    }
    return json({ fixed: out })
  }
  return json({ error: 'not found' }, 404)
}

/**
 * 说书人同步上来的存档（不开房间的局也有，记录带时间）：
 * GET /admin/games?user=名字 列出这个账号的存档摘要；GET /admin/games/<编号>?user=名字 拿整份存档和 AI 复盘。只读；同名的账号用 uid=<账号编号>
 * POST /admin/games/<编号>?uid=<账号编号> {整份存档} 换掉这一局的存档（修坏了的），保存时间记成现在；改生产数据，先问用户
 */
async function adminGames(env: Env, parts: string[], url: URL, post: Request | null): Promise<Response> {
  const name = url.searchParams.get('user') ?? ''
  // 同名的账号不止一个时用 uid（账号编号）
  const uid = url.searchParams.get('uid') ?? ''
  const users = await env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')).allUsers()
  const user = uid ? users.find((u) => u.id === uid) : users.find((u) => u.name === name)
  if (!user) return json({ error: '没有这个账号' }, 404)
  const data = env.USERDATA.get(env.USERDATA.idFromName(user.id))
  if (parts.length === 2 && !post) return json(await data.hosted())
  let id = ''
  try { id = decodeURIComponent(parts[2] ?? '') } catch { /* 下面报错 */ }
  // 换掉这个账号里的一局（修坏了的存档）：body 是整份存档，保存时间记成现在，设备同步时拿到这份
  if (post) {
    if (!id || parts.length !== 3) return json({ error: '要写局的编号' }, 400)
    // body 是整份存档；也可以写 {save, recap}，连 AI 复盘一起放进去（把别人战绩里的局归到说书人名下时用）
    const raw = await post.json().catch(() => null) as { gameID?: unknown; save?: { gameID?: unknown }; recap?: unknown } | null
    const save = raw && typeof raw === 'object' && raw.save && typeof raw.save === 'object' ? raw.save : raw
    if (!save || typeof save !== 'object' || save.gameID !== id) return json({ error: '存档的 gameID 和编号对不上' }, 400)
    const recap = raw && raw !== save && raw.recap && typeof raw.recap === 'object' ? raw.recap : null
    const res = await data.putGame(id, Date.now(), JSON.stringify(save), true)
    if ('error' in res) return json(res, 400)
    if (recap) {
      const r = await data.putRecap(id, JSON.stringify(recap))
      if ('error' in r) return json(r, 400)
    }
    return json({ ok: true, ...(recap ? { recap: true } : {}) })
  }
  // 这一局被换掉之前的旧版本：/versions 列出来，/versions/<n> 拿整份（找回后用上面的 POST 写回去）
  if (id && parts[3] === 'versions') {
    if (parts.length === 4) return json(await data.gameVersions(id))
    const v = parts.length === 5 ? await data.gameVersion(id, Number(parts[4])) : null
    if (!v) return json({ error: '没有这个版本' }, 404)
    return new Response(`{"savedAt":${v.savedAt},"save":${v.data}}`, { headers: { 'Content-Type': 'application/json' } })
  }
  const game = id && parts.length === 3 ? await data.getGame(id) : null
  if (!game) return json({ error: '没有这一局' }, 404)
  const recap = await data.getRecap(id)
  return new Response(`{"savedAt":${game.savedAt},"save":${game.data},"recap":${recap ?? 'null'}}`, { headers: { 'Content-Type': 'application/json' } })
}
