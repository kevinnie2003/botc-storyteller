// README 截图用的假数据：账号、战绩、好友。shots.mjs 和 site.mjs 共用。
// 拍图时没法真的登录，中转的账号接口由脚本拦下来喂这些；返回里照线上一样不带别人的账号编号。
export const EN = process.env.README_LANG === 'en'

export const NAMES = EN ? ['Alex', 'Sam', 'Ben', 'Dana', 'Leo', 'Jay', 'Mia', 'Tom'] : ['阿明', '小红', '老王', '大刘', '小周', '阿杰', '小雨', '老陈']
const day = 86400000

/** 登录的“我”：2号 小红 */
export const me = () => ({ id: 'readme-me', username: NAMES[1], createdAt: Date.now() - 200 * day, avatar: 'crystalball' })

/** 好友：一起玩过的人自动加上，其中一个正在别的房间里 */
export const friends = () => [
  { id: 'readme-f1', name: NAMES[0], avatar: 'laundry', since: Date.now() - 120 * day, room: { code: 'KTQP', role: 'player', at: Date.now() - 600000 } },
  { id: 'readme-f2', name: NAMES[5], avatar: 'raven', since: Date.now() - 90 * day },
  { id: 'readme-f3', name: NAMES[2], avatar: 'tophat', since: Date.now() - 30 * day },
]

/**
 * “查战绩”用的假战绩：这一局（2号，赢了）是第 50 局，前面 49 局造好。从新到旧排，和中转给的一样。
 * 这局刚好达成：局数升级到老玩家（50 局）、连胜升级到五连胜（前 4 局都赢）、火眼金睛又一次（投票处决了小恶魔）。
 * info：这一局的 gameID、剧本名、每个座位的角色（name、team、imageURL）
 */
export function statsPlays(info, user) {
  const now = Date.now()
  const chars = info.chars
  const others = EN ? ['Bad Moon Rising', 'Sects & Violets'] : ['黯月初升', '梦殒春宵']
  const names = NAMES.filter((_, i) => i !== 1)
  // 输赢：前 4 局赢，再往前是一局输，其余的连胜不超过 3
  const old = 'WWWWL' + 'WWLWLWWWLWLLWWLWWWLWLWWLLWWWLWLWWLWLWWWLLWLW'
  const evilOf = (c) => c.team === 'minion' || c.team === 'demon'
  const at = (k) => { const d = new Date(now - k * 3 * day); d.setHours(21, 30, 0, 0); return d.getTime() }
  const base = { roomCode: 'READ', nickname: user.username }
  const plays = [{
    ...base, gameId: info.gameID, playName: info.playName, seat: 1, playerCount: chars.length, role: chars[1].name, evil: false, win: true, winner: 'good',
    endedAt: at(0), detail: true, team: chars[1].team, icon: chars[1].imageURL, alive: true,
    perf: { nominations: 2, nominated: 0, votes: 3, votedOut: 3, votedDemon: 1, days: 3, nights: 3, minutes: 34 }, mvp: [],
    mates: names.slice(0, 4).map((name, i) => ({ id: `m${i}`, name, evil: evilOf(chars[i === 0 ? 0 : i + 1]) })),
  }]
  for (let k = 1; k < 50; k++) {
    const c = chars[(k * 5) % chars.length]
    const evil = evilOf(c)
    const win = old[k - 1] === 'W'
    const death = k % 5 === 1 ? 'night' : k % 5 === 3 ? 'executed' : k % 11 === 6 ? 'day' : undefined
    plays.push({
      ...base, gameId: `old-${k}`, playName: k % 5 === 2 ? others[0] : k % 7 === 4 ? others[1] : info.playName, seat: k % 8, playerCount: 7 + (k % 6),
      role: c.name, evil, win, winner: win === evil ? 'evil' : 'good', endedAt: at(k), detail: k < 12, team: c.team, icon: c.imageURL, alive: !death,
      perf: { nominations: k % 3, nominated: k % 4 === 0 ? 1 : 0, votes: 2 + (k % 3), votedOut: 1 + (k % 2), votedDemon: k % 7 === 3 ? 1 : 0, days: 3 + (k % 3), nights: 3 + (k % 3), minutes: 50 + ((k * 7) % 40), ...(death ? { death, deathDay: 2 } : {}) },
      mvp: [2, 9, 15, 23, 31].includes(k) ? [win ? 'win' : 'lose'] : [],
      // 同桌玩家评选 MVP 是后来才有的：只有最近 19 局有，当选了 4 次
      ...(k < 20 ? { peerMvp: [3, 7, 12, 16].includes(k), peerVotes: [3, 7, 12, 16].includes(k) ? 3 + (k % 2) : k % 3 } : {}),
      mates: names.flatMap((name, i) => ((k + i) % 3 !== 0 ? [{ id: `m${i}`, name, evil: (k + i) % 4 === 0 }] : [])),
    })
  }
  return plays
}

/**
 * 拦下中转的账号接口（/me…）喂假数据；站长接口一律 403（不拍站长后台）。
 * extra(path) 可以先接管某些路径，返回 undefined 时照这里的默认
 */
export async function fakeAccount(context, { user = me(), plays = [], chars = [], extra } = {}) {
  await context.route((url) => url.port === '8787' && url.pathname.startsWith('/me'), (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const reply = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) })
    const pick = extra?.(path, req)
    if (pick !== undefined) return reply(200, pick)
    if (path.startsWith('/me/owner')) return reply(403, { error: 'forbidden' })
    if (path === '/me/sync') return reply(200, { push: [], pull: [], remove: [], recapPush: [], recapPull: [] })
    if (req.method() !== 'GET' && path !== '/me/favorites') return reply(200, { ok: true })
    const body = path === '/me' ? user : path === '/me/plays' ? plays : path === '/me/hosted' ? [] : path === '/me/friends' ? friends()
      : path === '/me/friends/requests' ? [] : path === '/me/favorites' ? { ids: [] } : path === '/me/library' ? { ids: [] } : null
    return body ? reply(200, body) : reply(404, { error: 'not found' })
  })
}

/**
 * 剧本库、角色总表：本地中转的剧本库是空的，GET 转去线上剧本库取（只读）；POST（开过几局的计数、反馈、上传）一律拦掉，不往线上记
 */
export const LIBRARY = process.env.LIBRARY_URL || 'https://api.tridentbotc.com'
export async function liveLibrary(context) {
  await context.route((url) => url.port === '8787' && url.pathname.startsWith('/library'), async (route) => {
    const req = route.request()
    if (req.method() !== 'GET') return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"ok":true}' })
    const u = new URL(req.url())
    try {
      const r = await fetch(LIBRARY + u.pathname + u.search)
      const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': r.headers.get('content-type') || 'application/json' }
      return route.fulfill({ status: r.status, headers, body: Buffer.from(await r.arrayBuffer()) })
    } catch { return route.abort() }
  })
}
