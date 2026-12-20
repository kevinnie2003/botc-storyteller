// 社区帖子的格式和整理规则，网页和中转（relay/src/community.ts）共用，不引用界面
/** 组局、分享对局、分享剧本、讨论、分享年度总结（到了能打开年度总结的时候才给选） */
export const POST_KINDS = ['meet', 'game', 'script', 'talk', 'year'] as const
export type PostKind = (typeof POST_KINDS)[number]

export const MAX_TITLE = 40
export const MAX_TEXT = 2000
export const MAX_PLACE = 60
export const MAX_CONTACT = 60
export const MAX_COMMENT = 500
export const MAX_REPORT = 200
export const REPORT_KINDS = ['spam', 'abuse', 'privacy', 'other'] as const

/** 组局：哪天几点（时刻和那里的时差，照那里的钟显示）、在哪、还差几个人 */
export interface MeetInfo { when: number; tz: number; place: string; need: number }
/** 分享的一局：只有座位号，不带昵称、记录和私信 */
export interface GameCard {
  playName: string
  winner: 'good' | 'evil'
  days: number
  seats: { role: string; team: string; evil: boolean; alive: boolean }[]
}
/** 年度总结里的数（和 account/yearReview.ts 的 YearReview 同名） */
export const YEAR_NUMBERS = [
  'games', 'wins', 'scripts', 'hours', 'roles', 'demon', 'minion', 'goodGames', 'goodWins', 'evilGames', 'evilWins', 'peerMvp', 'aiMvp', 'bestStreak', 'votedDemon', 'votedOut',
  'nominations', 'nominated', 'nomsTotal', 'votes', 'night', 'executed', 'day', 'alive', 'hostGames', 'hostLikes', 'hostPlayers', 'unlocked', 'rare',
] as const
/** 图上最多画几枚成就徽章（五枚一排），分享时也只带这几枚 */
export const YEAR_BADGES = 10
/** 分享的年度总结：只有数，网页照着再画一遍；不带最佳同桌（别人的名字）。转换在 account/yearCard.ts */
export interface YearCard {
  year: number
  /** 年度称号的编号 */
  title: string
  n: Record<(typeof YEAR_NUMBERS)[number], number>
  /** 每一局一个数字，从早到晚：1 是邪恶，2 是赢，4 是全场 MVP，加起来 */
  seats: string
  top?: { role: string; team: string; evil: boolean; games: number; wins: number; icon?: string }
  longest?: { minutes: number; name: string }
  biggest?: { players: number; name: string }
  /** 最晚的一局几点散场，从零点起的分钟 */
  latest?: number
  badges: { id: string; level: number }[]
}
export interface PostDraft {
  kind: PostKind
  title: string
  text: string
  meet?: MeetInfo
  game?: GameCard
  year?: YearCard
  /** 剧本库里的剧本 */
  script?: { id: string; name: string }
  /** 组局的联系方式：只给报了名的人看 */
  contact?: string
}

/** 社区里的身份：站长（做这个工具的人，能设、撤管理员）、管理员；普通人不写 */
export const COMMUNITY_ROLES = ['owner', 'admin'] as const
export type CommunityRole = (typeof COMMUNITY_ROLES)[number]
export interface PostAuthor { name: string; avatar?: string; role?: CommunityRole }
/** 列表里的一条；正文太长只给开头。不带账号编号（有编号就能加好友、看到在哪个房间） */
export interface PostSummary extends Omit<PostDraft, 'contact'> {
  id: string
  at: number
  author: PostAuthor
  comments: number
  /** 组局报了几个人 */
  joined: number
  /** 管理员置顶了 */
  pinned?: true
  /** 举报的人多先藏起来了（只有发帖的人和管理员看得到） */
  hidden?: true
}
export interface PostComment {
  n: number
  text: string
  at: number
  author: PostAuthor
  mine?: true
  /** 发帖的人自己回的 */
  op?: true
  /** 楼中楼：收在哪一条回复下面（那条可能已经删了）。只有两层，回复楼里的人也放在这一层 */
  root?: number
  /** 回的是楼里的谁（直接回那一层的不写） */
  to?: string
  /** 举报的人多先藏起来了（只有写的人和管理员看得到） */
  hidden?: true
}
export interface PostDetail extends PostSummary {
  thread: PostComment[]
  mine?: true
  /** 我报名了 */
  in?: true
  /** 我是社区管理员（站长也算） */
  admin?: true
  /** 我是站长 */
  owner?: true
  /** 发帖的人和报了名的人才有 */
  contact?: string
  people?: PostAuthor[]
}

/** 去掉控制字符、两头的空白，连着的空行最多留一行 */
export const cleanText = (v: unknown, max: number): string =>
  // eslint-disable-next-line no-control-regex
  (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max).trim() : '')
/** 一行的 */
export const cleanLine = (v: unknown, max: number): string => cleanText(typeof v === 'string' ? v.replace(/\s+/g, ' ') : v, max)

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})
const int = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null)
const DAY = 24 * 60 * 60 * 1000
const CARD_TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveler']

/** 整理分享的年度总结：只留认得的数和编号 */
export function cleanYear(raw: unknown): YearCard | null {
  const r = obj(raw), n = obj(r.n)
  const year = int(r.year, 2026, 2100)
  const word = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : '')
  if (year === null || !word(r.title)) return null
  const nums = Object.fromEntries(YEAR_NUMBERS.map((k) => [k, int(n[k], 0, 99_999) ?? 0])) as YearCard['n']
  if (!nums.games && !nums.hostGames) return null
  const top = obj(r.top), longest = obj(r.longest), biggest = obj(r.biggest)
  const latest = int(r.latest, 0, 24 * 60 - 1)
  const role = cleanLine(top.role, 24)
  return {
    year, title: word(r.title), n: nums,
    seats: typeof r.seats === 'string' ? r.seats.replace(/[^0-7]/g, '').slice(0, 1000) : '',
    ...(role ? { top: {
      role, team: CARD_TEAMS.find((x) => x === top.team) ?? '', evil: top.evil === true, games: int(top.games, 0, 9999) ?? 0, wins: int(top.wins, 0, 9999) ?? 0,
      ...(typeof top.icon === 'string' && /^https:\/\/[\w.~:/?#@!$&()*+,;=%-]{1,400}$/.test(top.icon) ? { icon: top.icon } : {}),
    } } : {}),
    ...(int(longest.minutes, 1, 9999) ? { longest: { minutes: longest.minutes as number, name: cleanLine(longest.name, 40) } } : {}),
    ...(int(biggest.players, 1, 99) ? { biggest: { players: biggest.players as number, name: cleanLine(biggest.name, 40) } } : {}),
    ...(latest === null ? {} : { latest }),
    badges: (Array.isArray(r.badges) ? r.badges : []).slice(0, YEAR_BADGES).map(obj).flatMap((b) => (word(b.id) && int(b.level, 1, 9) ? [{ id: word(b.id), level: b.level as number }] : [])),
  }
}

/** 整理要发的帖子，不对的返回给用户看的原因 */
export function cleanPost(raw: unknown, now: number): PostDraft | { error: string } {
  const r = obj(raw)
  const kind = POST_KINDS.find((k) => k === r.kind)
  if (!kind) return { error: '格式不对' } // i18n-ignore 中转返回，网页翻译
  const title = cleanLine(r.title, MAX_TITLE), text = cleanText(r.text, MAX_TEXT)
  if (!title) return { error: '请写标题' } // i18n-ignore 中转返回，网页翻译
  const s = obj(r.script)
  const script = typeof s.id === 'string' && /^[\w-]{1,40}$/.test(s.id) && cleanLine(s.name, 40) ? { id: s.id, name: cleanLine(s.name, 40) } : undefined
  const post: PostDraft = { kind, title, text, ...(script ? { script } : {}) }
  if (kind === 'script' && !script) return { error: '请选一个剧本' } // i18n-ignore 中转返回，网页翻译
  if (kind === 'meet') {
    const m = obj(r.meet)
    const when = int(m.when, 0, Number.MAX_SAFE_INTEGER), tz = int(m.tz, -14 * 60, 14 * 60), need = int(m.need, 1, 30), place = cleanLine(m.place, MAX_PLACE)
    if (when === null || tz === null) return { error: '请选时间' } // i18n-ignore 中转返回，网页翻译
    if (when < now) return { error: '这个时间已经过了' } // i18n-ignore 中转返回，网页翻译
    if (when > now + 180 * DAY) return { error: '时间太远了，半年以内才行' } // i18n-ignore 中转返回，网页翻译
    if (!place) return { error: '请写地点' } // i18n-ignore 中转返回，网页翻译
    if (need === null) return { error: '请写还差几个人' } // i18n-ignore 中转返回，网页翻译
    post.meet = { when, tz, place, need }
    const contact = cleanLine(r.contact, MAX_CONTACT)
    if (contact) post.contact = contact
  }
  if (kind === 'game') {
    const g = obj(r.game)
    const seats = (Array.isArray(g.seats) ? g.seats : []).slice(0, 30).map((v) => {
      const x = obj(v)
      return { role: cleanLine(x.role, 24), team: CARD_TEAMS.find((t) => t === x.team) ?? '', evil: x.evil === true, alive: x.alive === true }
    })
    if (!seats.length || (g.winner !== 'good' && g.winner !== 'evil')) return { error: '请选一局' } // i18n-ignore 中转返回，网页翻译
    post.game = { playName: cleanLine(g.playName, 40), winner: g.winner, days: int(g.days, 0, 99) ?? 0, seats }
  }
  if (kind === 'year') {
    const year = cleanYear(r.year)
    if (!year) return { error: '没有年度总结' } // i18n-ignore 中转返回，网页翻译
    post.year = year
  }
  return post
}

/** 删除、封禁时写的原因最多几个字 */
export const MAX_REASON = 100
/** 最多置顶几个帖子 */
export const MAX_PINS = 5
/** 管理员能做的：ok 审核通过，remove 删掉，ban 删掉并且不让这个人再发言，unban 解封，pin / unpin 置顶；
 *  站长还能 promote 把帖子、回复的作者设成管理员，demote 撤掉（按管理员的 key） */
export const MOD_ACTIONS = ['ok', 'remove', 'ban', 'unban', 'pin', 'unpin', 'promote', 'demote'] as const
export type ModAction = (typeof MOD_ACTIONS)[number]

/** 管理员的“待处理”（GET /me/community/admin）。一律不带账号编号 */
export interface ModView {
  /** 被举报的帖子和回复；target 是帖子编号，回复是“编号#第几条” */
  reported: { target: string; post: string; title: string; text: string; author: PostAuthor; hidden: boolean; reports: { kind: string; text: string; at: number }[] }[]
  /** 封了的人；key 是解封用的编号 */
  bans: { key: string; author: PostAuthor; at: number; reason: string }[]
  /** 站长和管理员；key 是撤销用的编号 */
  admins: { key: string; author: PostAuthor; at: number }[]
  /** 我是站长 */
  owner?: true
  /** 最近的管理记录 */
  log: { at: number; admin: string; action: ModAction; author: string; title: string; text: string; reason: string }[]
}
