// 年度总结（2026-12-18 用户要的）：从账号里的战绩、说书人存档摘要算出一年的数，再按数挑一个年度称号。
// 纯函数，测试在 yearReview.test.ts；页面在 YearReviewPage.tsx。时间按这台设备的本地时间
import { t } from '../i18n/core'
import type { HostedGame, PlayRecord } from '../net/protocol'
import { REVIEW_OPENS, REVIEW_YEAR } from './yearReviewTime'
import { achievements, isRare, type Achievement } from './achievements'
import { hostedStats, playStats, type MateTally, type RoleTally, type Tally } from './stats'

export { REVIEW_OPENS, REVIEW_YEAR }

/** 开发时能提前看（只在本机开发服务器上，localStorage 的 YearReviewPreview 设成 1） */
export function reviewOpen(now = Date.now()): boolean {
  if (now >= REVIEW_OPENS) return true
  try { return import.meta.env.DEV && localStorage.getItem('YearReviewPreview') === '1' } catch { return false }
}

/** 某一年（本地时间）里的毫秒范围 */
export function yearRange(year: number): [number, number] {
  return [new Date(year, 0, 1).getTime(), new Date(year + 1, 0, 1).getTime()]
}

export interface YearTitle {
  id: string
  name: string
  /** 称号下面的一行，写是按什么给的 */
  why: string
  /** 像角色能力那样写的一句话 */
  ability: string
}

export interface HostYear {
  games: number
  likes: number
  players: number
}

export interface YearReview {
  year: number
  games: number
  wins: number
  scripts: number
  /** 估计的小时数：记了时长的局按实际，没记的按平均算 */
  hours: number
  topRole?: RoleTally
  /** 玩过几个不同的角色 */
  roles: number
  demon: number
  minion: number
  good: Tally
  evil: Tally
  peerMvp: number
  aiMvp: number
  bestStreak: number
  votedDemon: number
  nominations: number
  nominated: number
  /** 倾向类称号用：举手的提名里处决了人几次、这些局一共几次提名（算举手的比例） */
  votedOut: number
  nomsTotal: number
  /** 这一年的每一局（从早到晚）：阵营、输赢、当选全场 MVP，画成小镇广场 */
  seats: { evil: boolean; win: boolean; star: boolean }[]
  /** 夜里死、被处决（含流放）、白天别的原因死、活到最后（只算记了表现的局） */
  death: { night: number; executed: number; day: number; alive: number }
  partner?: MateTally
  /** 最长的一局（分钟，按记了时长的局）、人最多的一局 */
  longest?: { minutes: number; name: string }
  biggest?: { players: number; name: string }
  /** 一共举手投票几次 */
  votes: number
  /** 结束得最晚的一局（凌晨算前一天的晚上）：几点几分 */
  latest?: { hour: number; minute: number }
  title: YearTitle
  host?: HostYear
  /** 这一年解锁的成就（第一次达成，或者升了级），稀有的、级别高的在前 */
  unlocked: Achievement[]
  /** 其中几个是稀有的 */
  rare: number
}

/** 这一年解锁的成就：年初以前算一遍、到年底算一遍，比较等级。和账号页的成就一样，说书人的也算 */
function unlockedIn(allPlays: PlayRecord[], allHosted: HostedGame[], from: number, to: number): Achievement[] {
  const upto = (end: number) => {
    const plays = allPlays.filter((p) => p.endedAt < end).sort((a, b) => b.endedAt - a.endedAt)
    const hosted = allHosted.filter((g) => !g.hidden && g.savedAt < end)
    return achievements(playStats(plays), hosted.length ? hostedStats(hosted) : null, plays)
  }
  const was = new Map(upto(from).map((a) => [a.id, a.level]))
  return upto(to).filter((a) => a.done && a.level > (was.get(a.id) ?? 0))
    .map((a, i) => ({ a, i, rare: isRare(a.id, a.level) }))
    .sort((x, y) => Number(y.rare) - Number(x.rare) || y.a.level - x.a.level || x.i - y.i)
    .map((x) => x.a)
}

/** 凌晨 0–5 点结束的算前一天的深夜，排在 23 点后面 */
const lateness = (d: Date) => ((d.getHours() + 18) % 24) * 60 + d.getMinutes()

export function yearReview(allPlays: PlayRecord[], allHosted: HostedGame[], year = REVIEW_YEAR): YearReview {
  const [from, to] = yearRange(year)
  const plays = allPlays.filter((p) => p.endedAt >= from && p.endedAt < to)
  const s = playStats(plays)
  const P = s.perf
  const hours = s.games ? Math.round(((P.timed ? P.minutes / P.timed : 0) * s.games) / 60) : 0
  let latest: Date | undefined
  let longest: YearReview['longest']
  let biggest: YearReview['biggest']
  let votes = 0
  for (const p of plays) {
    const d = new Date(p.endedAt)
    if (!latest || lateness(d) > lateness(latest)) latest = d
    const name = p.playName || t('无名剧本')
    const m = p.perf?.minutes ?? 0
    if (m > 0 && (!longest || m > longest.minutes)) longest = { minutes: m, name }
    if (p.playerCount > 0 && (!biggest || p.playerCount > biggest.players)) biggest = { players: p.playerCount, name }
    votes += p.perf?.votes ?? 0
  }
  const hosted = allHosted.filter((g) => !g.hidden && g.winner && g.savedAt >= from && g.savedAt < to)
  const unlocked = unlockedIn(allPlays, allHosted, from, to)
  const r: Omit<YearReview, 'title'> = {
    unlocked, rare: unlocked.filter((a) => isRare(a.id, a.level)).length,
    year, games: s.games, wins: s.wins, scripts: s.scripts, hours,
    topRole: s.roles[0], roles: s.roles.length,
    demon: s.byTeam.demon.games, minion: s.byTeam.minion.games, good: s.good, evil: s.evil,
    peerMvp: s.peerMvp.mvp, aiMvp: s.mvp.win + s.mvp.lose + s.mvp.mvp, bestStreak: s.bestStreak,
    votedDemon: P.votedDemon, nominations: P.nominations, nominated: P.nominated, death: P.death,
    votedOut: P.votedOut, nomsTotal: plays.reduce((n, p) => n + (p.perf?.nomsTotal ?? 0), 0),
    seats: [...plays].sort((a, b) => a.endedAt - b.endedAt).map((p) => ({ evil: p.evil, win: p.win, star: !!p.peerMvp })),
    partner: s.mates[0] && s.mates[0].games >= 2 ? s.mates[0] : undefined,
    longest, biggest, votes,
    latest: latest ? { hour: latest.getHours(), minute: latest.getMinutes() } : undefined,
    host: hosted.length ? {
      games: hosted.length, likes: hosted.reduce((n, g) => n + (g.up ?? 0), 0),
      players: hosted.reduce((n, g) => n + g.players, 0),
    } : undefined,
  }
  return { ...r, title: yearTitle(r, P.games) }
}

const rate = (x: Tally) => (x.games ? x.wins / x.games : 0)

/**
 * 年度称号：每个称号有门槛，过了门槛按超出多少打分，挑分最高的；都没过就按局数给一个普通的。
 * perfGames 是记了表现（提名、死法）的局数
 */
export function yearTitle(r: Omit<YearReview, 'title'>, perfGames: number): YearTitle {
  const g = Math.max(1, perfGames)
  const host = r.host?.games ?? 0
  const pct = (x: number) => `${Math.round(x * 100)}%`
  const list: (YearTitle & { score: number })[] = [
    { id: 'storyteller', name: t('钟楼之主'), why: t('带了 {n} 局', { n: host }), ability: t('你知道每个人的真实身份。每一局，由你决定谁会得知什么。'), score: host >= 10 && host >= r.games ? host / 10 + 1 : 0 },
    { id: 'mvp', name: t('全场焦点'), why: t('大家把全场 MVP 投给了你 {n} 次', { n: r.peerMvp }), ability: t('游戏结束时，大家会把票投给你。'), score: r.peerMvp >= 2 ? r.peerMvp / 2 : 0 },
    { id: 'hunter', name: t('恶魔克星'), why: t('亲手投出 {n} 个恶魔', { n: r.votedDemon }), ability: t('每个白天，当你举手时，恶魔可能会死亡。'), score: r.votedDemon >= 2 ? r.votedDemon / 2 : 0 },
    { id: 'shadow', name: t('月黑风高'), why: t('当邪恶赢了 {w} 局，胜率 {p}', { w: r.evil.wins, p: pct(rate(r.evil)) }), ability: t('如果你是邪恶阵营，善良阵营很难获胜。'), score: r.evil.games >= 3 && rate(r.evil) >= 0.6 ? rate(r.evil) / 0.6 + r.evil.games / 20 : 0 },
    { id: 'guardian', name: t('镇上的灯火'), why: t('当善良胜率 {p}', { p: pct(rate(r.good)) }), ability: t('如果你是善良阵营，恶魔很难获胜。'), score: r.good.games >= 5 && rate(r.good) >= 0.6 ? rate(r.good) / 0.6 + r.good.games / 30 : 0 },
    { id: 'demon', name: t('生来邪恶'), why: t('当了 {n} 次恶魔，说书人很懂你', { n: r.demon }), ability: t('发角色时，恶魔会找到你。'), score: r.demon >= 2 && r.demon / Math.max(1, r.games) >= 0.15 ? r.demon / 2 : 0 },
    { id: 'nominator', name: t('提名机关枪'), why: t('一年提名 {n} 次', { n: r.nominations }), ability: t('每个白天，你都会发起提名。'), score: perfGames >= 5 && r.nominations / g >= 1.2 ? r.nominations / g / 1.2 : 0 },
    { id: 'prey', name: t('恶魔的夜宵'), why: t('夜里被杀 {n} 次，恶魔都记住你了', { n: r.death.night }), ability: t('每个夜晚，恶魔会先想到你。'), score: perfGames >= 5 && r.death.night / g >= 0.55 ? r.death.night / g / 0.55 : 0 },
    { id: 'gallows', name: t('绞架熟面孔'), why: t('被处决 {n} 次', { n: r.death.executed }), ability: t('当你被提名时，大家都会举手。'), score: perfGames >= 5 && r.death.executed / g >= 0.3 ? r.death.executed / g / 0.3 : 0 },
    { id: 'survivor', name: t('钟楼钉子户'), why: t('{n} 局活到了最后', { n: r.death.alive }), ability: t('你很难死亡。'), score: perfGames >= 5 && r.death.alive / g >= 0.55 ? r.death.alive / g / 0.55 : 0 },
    { id: 'collector', name: t('剧本旅人'), why: t('走过 {n} 个剧本', { n: r.scripts }), ability: t('你可以坐进任何一个剧本。'), score: r.scripts >= 8 ? r.scripts / 8 : 0 },
    { id: 'regular', name: t('住在钟楼里'), why: t('一年玩了 {n} 局', { n: r.games }), ability: t('每个夜晚，你都在钟楼里。'), score: r.games >= 50 ? r.games / 50 : 0 },
    // 倾向类（2026-12-18 用户要的：按这一年的数据看倾向，不按碰上一次的事件）；门槛对着线上真实玩家定的
    { id: 'raiser', name: t('有手就举'), why: t('{p} 的提名你都举了手', { p: pct(r.votes / Math.max(1, r.nomsTotal)) }), ability: t('每次提名，你都会举手。'), score: perfGames >= 5 && r.nomsTotal >= 30 && r.votes / r.nomsTotal >= 0.3 ? r.votes / r.nomsTotal / 0.3 : 0 },
    { id: 'vane', name: t('风向标'), why: t('你举手的提名，{p} 处决了人', { p: pct(r.votedOut / Math.max(1, r.votes)) }), ability: t('你举手的地方，就有人被处决。'), score: perfGames >= 5 && r.votes >= 10 && r.votedOut / r.votes >= 0.7 ? r.votedOut / r.votes / 0.7 : 0 },
    { id: 'target', name: t('众矢之的'), why: t('被提名 {n} 次', { n: r.nominated }), ability: t('每个白天，都会有人提名你。'), score: perfGames >= 5 && r.nominated / g >= 1.5 ? r.nominated / g / 1.5 : 0 },
    { id: 'undaunted', name: t('屡败屡战'), why: t('输了 {n} 局，还在钟楼里', { n: r.games - r.wins }), ability: t('即使你的阵营输了，下一局你还会坐下。'), score: r.games >= 5 && (r.games - r.wins) / r.games >= 0.75 ? (r.games - r.wins) / r.games / 0.75 : 0 },
    { id: 'streak', name: t('停不下来'), why: t('最长连胜 {n} 局', { n: r.bestStreak }), ability: t('如果你上一局获胜，你这一局也会获胜。'), score: r.bestStreak >= 4 ? r.bestStreak / 4 : 0 },
  ]
  const best = list.filter((x) => x.score >= 1).sort((a, b) => b.score - a.score)[0]
  if (best) return { id: best.id, name: best.name, why: best.why, ability: best.ability }
  if (r.games + host === 0) return { id: 'none', name: t('明年见'), why: t('今年还没有记下对局'), ability: t('你今年还没有入座。明年，你会坐下。') }
  if (r.games < 5) return { id: 'newcomer', name: t('初来乍到'), why: t('今年来了 {n} 局', { n: r.games + host }), ability: t('首夜，你得知这个游戏有多好玩。') }
  return { id: 'villager', name: t('普通村民（真的吗？）'), why: t('一年玩了 {n} 局', { n: r.games }), ability: t('你声称自己只是个普通村民。') }
}
