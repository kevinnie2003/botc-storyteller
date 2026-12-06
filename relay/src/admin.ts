// 管理接口：修正记错了的战绩（比如沿用房间时大家换了位置，战绩记到了别人的座位上）。
// 要带请求头 Authorization: Bearer <ADMIN_TOKEN>（`wrangler secret put ADMIN_TOKEN`，本地放 .dev.vars）；没设就当没有这些接口。
//   GET    /admin/plays?name=<剧本名>&id=<gameId>   找出这一局记在了哪些账号上：手机上的座位、昵称、记的角色
//   POST   /admin/plays/<gameId>/reseat {map}        按实际座位重算：map 是 { 手机上的座位: 实际座位 }（都从 0 开始）
//   DELETE /admin/plays/<gameId>                     从所有账号里删掉这一局的战绩和复盘
// 重算时角色、输赢、死活、个人表现、AI 复盘的 MVP、同桌按实际座位重新算；昵称、玩家评选 MVP 跟着人走不变；
// 复盘里的座位昵称、评选票数也换到实际座位上（map 里没写的座位清空）；“看过魔典”按座位发的，对不上就去掉
import type { Env } from './index'
import type { FinalInfo, PlayRecord } from '../../web/src/net/protocol'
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

/** 一局按实际座位重算后的战绩和复盘 */
export function reseatPlay(play: PlayRecord, final: FinalInfo, map: Record<number, number>, seatOf: Map<string, number>): { play: PlayRecord; final: FinalInfo } {
  const seat = map[play.seat] ?? play.seat
  const role = final.roles?.[seat]
  const icon = typeof role?.icon === 'string' && /^https?:\/\//.test(role.icon) && role.icon.length <= 500 ? role.icon : undefined
  const alive = (final.game as { playersIsAlive?: unknown } | null)?.playersIsAlive
  const { team: _t, icon: _i, alive: _a, sawGrimoire: _g, ...rest } = play
  const perf = seatPerf(final.game, seat, final.roles)
  if (!perf.minutes && play.perf?.minutes) perf.minutes = play.perf.minutes
  const next: PlayRecord = {
    ...rest, seat,
    role: String(role?.name ?? '').slice(0, 30), evil: !!role?.evil, win: !!final.results?.[seat],
    ...(typeof role?.team === 'string' && role.team ? { team: role.team.slice(0, 20) } : {}),
    ...(icon ? { icon } : {}),
    ...(Array.isArray(alive) && typeof alive[seat] === 'boolean' ? { alive: alive[seat] as boolean } : {}),
    perf, mvp: mvpOf(final.recap, seat),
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
  if (parts[1] !== 'plays') return json({ error: 'not found' }, 404)
  const method = request.method

  if (parts.length === 2 && method === 'GET') {
    const name = url.searchParams.get('name') ?? ''
    const id = url.searchParams.get('id') ?? ''
    if (!name && !id) return json({ error: '要 name 或 id' }, 400)
    const found = await findPlays(env, (p) => (id ? p.gameId === id : p.playName === name))
    return json(found.map(({ userId, username, play: p }) => ({
      userId, username, gameId: p.gameId, roomCode: p.roomCode, endedAt: p.endedAt, playerCount: p.playerCount,
      seat: p.seat, nickname: p.nickname, role: p.role, evil: p.evil, win: p.win, hidden: !!p.hidden,
    })))
  }

  let gameId = ''
  try { gameId = decodeURIComponent(parts[2] ?? '') } catch { /* 下面报错 */ }
  if (!gameId || parts.length > 4) return json({ error: 'not found' }, 404)
  const found = await findPlays(env, (p) => p.gameId === gameId)
  if (!found.length) return json({ error: '没有账号记了这一局' }, 404)

  if (parts.length === 3 && method === 'DELETE') {
    for (const f of found) await env.USERDATA.get(env.USERDATA.idFromName(f.userId)).deletePlay(gameId)
    return json({ deleted: found.map((f) => f.username) })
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
