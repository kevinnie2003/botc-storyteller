// README 截图用的假数据：账号、战绩、好友、社区帖子。shots.mjs 和 site.mjs 共用。
// 拍图时没法真的登录，中转的账号、社区接口由脚本拦下来喂这些；返回里照线上一样不带别人的账号编号。
export const EN = process.env.README_LANG === 'en'

export const NAMES = EN ? ['Alex', 'Sam', 'Ben', 'Dana', 'Leo', 'Jay', 'Mia', 'Tom'] : ['阿明', '小红', '老王', '大刘', '小周', '阿杰', '小雨', '老陈']
/** 社区的站长 */
export const OWNER = EN ? 'Ducky' : '小鸭鸭'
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

// ——— 社区 ———
// 像我们那桌真的会发的：周五晚上组局、分享一局暗流涌动、推荐剧本、问规则。站长置顶了一条新人帖
const owner = { name: OWNER, avatar: 'clock', role: 'owner' }
const admin = (name, avatar) => ({ name, avatar, role: 'admin' })
const who = (i, avatar) => ({ name: NAMES[i], avatar })
/** 下一个周五 19:30（本机时间） */
const friday = () => { const d = new Date(); d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7 || 7)); d.setHours(19, 30, 0, 0); return d.getTime() }
const ago = (min) => Date.now() - min * 60000

const Z = EN ? {
  meet: ['Friday night: two games of Trouble Brewing', 'Same place as usual, we start at 7:30. First game is Trouble Brewing for the new folks, the second one we pick together. Bring snacks!', 'Board game cafe by the south gate, room 2', 'Group chat "Friday BotC"'],
  game: ['Poisoned three nights in a row as the Fortune Teller', 'Got "no" every night and trusted it. The Poisoner was sitting right next to me the whole time.'],
  script: ['Try 血染阿瓦隆 if your group plays Avalon', 'Played it last week with 12 people. Merlin, Morgana, Mordred, all the Avalon names, so it clicked right away.'],
  talk: ['Does the Recluse show up as the Demon to the Fortune Teller?', 'Last night the Fortune Teller picked the Recluse and the Storyteller said yes. Is that allowed?'],
  pin: ['New here? Start with this', 'Read the beginner rules first, then try the player demo room. Meetups go in the Meetups tab, and please don\'t post phone numbers in public.'],
  comments: [
    [1, 'I\'m in! Can I bring a friend who has never played?'],
    ['op', 'Sure, I\'ll go over the rules before we start', 1],
    [2, 'I get off work at 9, is that too late?', 0, 'admin'],
    ['op', 'No problem, join us for the second game', 3],
    [5, 'Signed up. Could we do Bad Moon Rising for the second one?'],
  ],
} : {
  meet: ['周五晚上开两局暗流涌动', '老地方，7 点半开始。第一局给新人玩暗流涌动，第二局大家一起挑。自带零食～', '南门桌游吧 2 号包间', '微信群“周五血染”'],
  game: ['当占卜师被毒了三晚', '每晚都是“没有”，我还信了。投毒者从头到尾就坐在我旁边。'],
  script: ['玩过阿瓦隆的推荐《血染阿瓦隆》', '上周 12 个人玩的，梅林、莫甘娜、莫德雷德都是阿瓦隆里的名字，大家一看就懂。'],
  talk: ['隐士被占卜师查到算不算恶魔？', '昨晚占卜师查了隐士，说书人给的是“有”，这样可以吗？'],
  pin: ['新人先看这里', '先看新手规则，再去玩家演示房间走一遍。组局发在“组局”里，公开的帖子里别留手机号。'],
  comments: [
    [1, '我来！能带个没玩过的朋友吗？'],
    ['op', '可以，开局前我先讲一遍规则', 1],
    [2, '我 9 点下班，晚点到行吗', 0, 'admin'],
    ['op', '没问题，第二局一起', 3],
    [5, '报名了，第二局想玩黯月初升'],
  ],
}

/** 分享的那一局：暗流涌动 8 人，邪恶赢了（2号 占卜师被毒） */
function gameCard(chars) {
  const alive = [false, false, true, true, true, true, false, true]
  return {
    playName: EN ? 'Trouble Brewing' : '暗流涌动', winner: 'evil', days: 4,
    seats: chars.slice(0, 8).map((c, i) => ({ role: c.name, team: c.team, evil: c.team === 'minion' || c.team === 'demon', alive: alive[i] })),
  }
}

/** 社区的帖子：列表（PostSummary）和组局帖子的详情（PostDetail） */
export function communityPosts(chars) {
  const meetDetail = (() => {
    const [title, text, place, contact] = Z.meet
    const thread = Z.comments.map(([i, text, root, role], k) => ({
      n: k + 1, text, at: ago(300 - k * 40),
      author: i === 'op' ? owner : role === 'admin' ? admin(NAMES[i], 'mug') : who(i, ['crystalball', 'tophat', 'raven'][k % 3]),
      ...(i === 'op' ? { op: true } : {}), ...(i === 1 ? { mine: true } : {}), ...(root ? { root } : {}),
    }))
    return {
      id: 'meet1', kind: 'meet', title, text, at: ago(360), author: owner, comments: thread.length, joined: 6,
      meet: { when: friday(), tz: -new Date().getTimezoneOffset(), place, need: 8 },
      thread, in: true, contact,
      people: [who(1, 'crystalball'), admin(NAMES[2], 'mug'), who(5, 'raven'), who(0, 'laundry'), who(6, 'rose'), who(7, 'book')],
    }
  })()
  const { thread, in: _in, contact: _c, people: _p, ...meet } = meetDetail
  const list = [
    { id: 'pin1', kind: 'talk', title: Z.pin[0], text: Z.pin[1], at: ago(60 * 24 * 9), author: owner, comments: 12, joined: 0, pinned: true },
    meet,
    { id: 'game1', kind: 'game', title: Z.game[0], text: Z.game[1], at: ago(60 * 26), author: who(1, 'crystalball'), comments: 7, joined: 0, game: gameCard(chars) },
    { id: 'script1', kind: 'script', title: Z.script[0], text: Z.script[1], at: ago(60 * 30), author: who(7, 'book'), comments: 3, joined: 0, script: { id: '1k4r2x0k6g2a', name: '血染阿瓦隆' } },
    { id: 'talk1', kind: 'talk', title: Z.talk[0], text: Z.talk[1], at: ago(60 * 50), author: admin(NAMES[2], 'mug'), comments: 9, joined: 0 },
  ]
  return { list, details: { meet1: meetDetail } }
}

/**
 * 拦下中转的账号接口（/me…）和社区（/community…）喂假数据；站长接口一律 403（不拍站长后台）。
 * extra(path) 可以先接管某些路径，返回 undefined 时照这里的默认
 */
export async function fakeAccount(context, { user = me(), plays = [], chars = [], extra } = {}) {
  const { list, details } = communityPosts(chars)
  await context.route((url) => url.port === '8787' && (url.pathname.startsWith('/me') || url.pathname.startsWith('/community')), (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const kind = new URL(req.url()).searchParams.get('kind')
    const reply = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) })
    const pick = extra?.(path, req)
    if (pick !== undefined) return reply(200, pick)
    if (path.startsWith('/me/owner')) return reply(403, { error: 'forbidden' })
    if (path === '/community') return reply(200, { list: kind ? list.filter((p) => p.kind === kind) : list, more: false })
    if (path.startsWith('/community/')) { const d = details[path.split('/')[2]]; return d ? reply(200, d) : reply(200, { ...list.find((p) => p.id === path.split('/')[2]), thread: [] }) }
    if (path === '/me/sync') return reply(200, { push: [], pull: [], remove: [], recapPush: [], recapPull: [] })
    if (req.method() !== 'GET' && path !== '/me/favorites') return reply(200, { ok: true })
    const body = path === '/me' ? user : path === '/me/plays' ? plays : path === '/me/hosted' ? [] : path === '/me/friends' ? friends()
      : path === '/me/friends/requests' ? [] : path === '/me/favorites' ? { ids: [] } : path === '/me/library' ? { ids: [] } : path === '/me/community' ? { list: [], more: false } : null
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
