// 玩家战绩的统计（纯函数，测试在 stats.test.ts）。plays 是从新到旧排的（中转按结束时间倒序给）
import { t } from '../i18n/core'
import type { HostedGame, PlayRecord } from '../net/protocol'

export interface Tally { games: number; wins: number }
export interface RoleTally extends Tally { role: string; evil: boolean; team?: string; icon?: string }
export interface ScriptTally extends Tally { name: string }

/** 战绩里分开统计的角色类型 */
export const TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveler'] as const

export interface PlayStats extends Tally {
  good: Tally
  evil: Tally
  /** 玩过的角色，玩得多的在前，一样多按赢的多 */
  roles: RoleTally[]
  /** 玩过几个不同的剧本 */
  scripts: number
  /** 各剧本，玩得多的在前 */
  byScript: ScriptTally[]
  /** 各角色类型（只算记了类型的局） */
  byTeam: Record<(typeof TEAMS)[number], Tally>
  /** 最近几局的输赢，从旧到新（最右边是最近一局） */
  recent: boolean[]
  /** 现在连着赢（正数）或连着输（负数）几局 */
  streak: number
  /** 最长连胜 */
  bestStreak: number
  /** 游戏结束时还活着的局数，和记了死活的局数（以前记的没有） */
  survived: Tally
  /** 个人表现的合计（只算记了表现的局） */
  perf: PerfTotals
  /** AI 复盘里当 MVP 的次数 */
  mvp: { win: number; lose: number; mvp: number }
  /** 同桌玩家评选：评选过几局（公布了的）、当选全场 MVP 几次、一共得了几票 */
  peerMvp: { games: number; mvp: number; votes: number }
  /** 常一起玩的人（同桌也登录了账号的），一起玩得多的在前 */
  mates: MateTally[]
}

export interface PerfTotals {
  games: number
  nominations: number
  nominated: number
  votes: number
  votedOut: number
  votedDemon: number
  /** 怎么死的：夜里、被处决、白天别的原因、活到最后 */
  death: { night: number; executed: number; day: number; alive: number }
  /** 总天数、记了时长的局数和总分钟 */
  days: number
  timed: number
  minutes: number
}

export interface MateTally {
  id: string
  name: string
  avatar?: string
  games: number
  /** 同阵营时我的输赢、对立时我的输赢 */
  same: Tally
  against: Tally
  /** 一起当邪恶赢了几局 */
  evilWins: number
}

export const winRate = (t: Tally) => (t.games ? Math.round((t.wins * 100) / t.games) : 0)

const RECENT = 10

export function playStats(plays: PlayRecord[]): PlayStats {
  const add = (t: Tally, win: boolean) => { t.games += 1; if (win) t.wins += 1 }
  const tally = (): Tally => ({ games: 0, wins: 0 })
  const s: PlayStats = {
    games: 0, wins: 0, good: tally(), evil: tally(), roles: [], scripts: 0, byScript: [],
    byTeam: { townsfolk: tally(), outsider: tally(), minion: tally(), demon: tally(), traveler: tally() },
    recent: [], streak: 0, bestStreak: 0, survived: tally(),
    perf: { games: 0, nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, death: { night: 0, executed: 0, day: 0, alive: 0 }, days: 0, timed: 0, minutes: 0 },
    mvp: { win: 0, lose: 0, mvp: 0 }, peerMvp: { games: 0, mvp: 0, votes: 0 }, mates: [],
  }
  const mates = new Map<string, MateTally>()
  const roles = new Map<string, RoleTally>()
  const scripts = new Map<string, ScriptTally>()
  for (const p of plays) {
    add(s, p.win)
    add(p.evil ? s.evil : s.good, p.win)
    const scriptName = p.playName || t('无名剧本')
    const sc = scripts.get(scriptName) ?? { name: scriptName, games: 0, wins: 0 }
    add(sc, p.win)
    scripts.set(scriptName, sc)
    const name = p.role || t('未知角色')
    // 从新到旧：第一次见到的就是最近一局的图标和类型
    const r = roles.get(name) ?? { role: name, evil: p.evil, team: p.team, icon: p.icon, games: 0, wins: 0 }
    r.team ??= p.team
    r.icon ??= p.icon
    add(r, p.win)
    roles.set(name, r)
    const team = p.team as (typeof TEAMS)[number] | undefined
    if (team && team in s.byTeam) add(s.byTeam[team], p.win)
    if (typeof p.alive === 'boolean') add(s.survived, p.alive)
    const f = p.perf
    if (f) {
      const P = s.perf
      P.games += 1
      P.nominations += f.nominations; P.nominated += f.nominated; P.votes += f.votes; P.votedOut += f.votedOut; P.votedDemon += f.votedDemon
      // 被流放算在被处决里（都是投票死的）
      P.death[f.death === 'exiled' ? 'executed' : f.death ?? 'alive'] += 1
      P.days += f.days
      if (f.minutes) { P.timed += 1; P.minutes += f.minutes }
    }
    for (const k of p.mvp ?? []) s.mvp[k] += 1
    // 没人投票就公布了的局不算，不然大家都成了“没当选”（以前记下的也不算）
    if (p.peerMvp !== undefined && p.peerVoters !== 0) s.peerMvp.games += 1
    if (p.peerMvp) s.peerMvp.mvp += 1
    s.peerMvp.votes += p.peerVotes ?? 0
    for (const m of p.mates ?? []) {
      // 删了账号的（查不到名字）不显示
      if (!m.name) continue
      const x = mates.get(m.id) ?? { id: m.id, name: m.name, ...(m.avatar ? { avatar: m.avatar } : {}), games: 0, same: tally(), against: tally(), evilWins: 0 }
      x.games += 1
      add(m.evil === p.evil ? x.same : x.against, p.win)
      if (m.evil && p.evil && p.win) x.evilWins += 1
      mates.set(m.id, x)
    }
  }
  s.mates = [...mates.values()].sort((a, b) => b.games - a.games || b.same.wins + b.against.wins - a.same.wins - a.against.wins)
  s.roles = [...roles.values()].sort((a, b) => b.games - a.games || b.wins - a.wins)
  s.byScript = [...scripts.values()].sort((a, b) => b.games - a.games || b.wins - a.wins)
  s.scripts = plays.reduce((set, p) => (p.playName ? set.add(p.playName) : set), new Set<string>()).size
  s.recent = plays.slice(0, RECENT).map((p) => p.win).reverse()
  // 连胜连败：从最近一局往回数
  for (const p of plays) {
    if (s.streak === 0) s.streak = p.win ? 1 : -1
    else if (p.win === s.streak > 0) s.streak += p.win ? 1 : -1
    else break
  }
  let run = 0
  for (const p of plays) { run = p.win ? run + 1 : 0; s.bestStreak = Math.max(s.bestStreak, run) }
  return s
}

export interface HostedStats {
  /** 带过的局（同步上来的）、其中结束了的 */
  games: number
  finished: number
  /** 结束了的局里善良、邪恶各赢几局 */
  goodWins: number
  evilWins: number
  /** 结束了的局的平均人数、平均天数；记了时长的平均分钟和总分钟 */
  avgPlayers: number
  avgDays: number
  avgMinutes: number
  totalMinutes: number
  /** 带得多的剧本在前 */
  scripts: { name: string; games: number }[]
  /** 带过的最多人的一局、15 人以上的局数（结束了的） */
  maxPlayers: number
  bigGames: number
  /** 打到只剩 3 人以内才分胜负的局数 */
  closeGames: number
  /** 玩家给的赞、踩一共几个；收到 5 个以上赞、没有踩的局数；赞和踩都有 2 个以上的局数 */
  likes: number
  dislikes: number
  praised: number
  mixed: number
  /** 挂了传奇角色“失败的上帝”的局数 */
  fiasco: number
  /** 没有无神论者，说书人被处决、邪恶赢了的局数 */
  innocentGod: number
  /** 结束了的局里最长的几天、打到第 6 天以上的局数 */
  maxDays: number
  longGames: number
  /** 全桌都点了赞（至少 5 人、没有踩）的局数；打了 3 小时以上的局数 */
  allLikes: number
  epicGames: number
  /** 至少两个平安夜的局数；至少 5 个人中途换过角色的局数 */
  calmGames: number
  swapGames: number
  /** 有一晚死了至少 4 个人的局数 */
  bloodGames: number
}

export function hostedStats(list: HostedGame[]): HostedStats {
  const done = list.filter((g) => g.winner)
  const timed = done.filter((g) => g.minutes)
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
  const scripts = new Map<string, number>()
  for (const g of done) { const n = g.playName || t('无名剧本'); scripts.set(n, (scripts.get(n) ?? 0) + 1) }
  return {
    games: list.length, finished: done.length,
    goodWins: done.filter((g) => g.winner === 'good').length, evilWins: done.filter((g) => g.winner === 'evil').length,
    avgPlayers: avg(done.map((g) => g.players)), avgDays: avg(done.map((g) => g.days)),
    avgMinutes: avg(timed.map((g) => g.minutes ?? 0)), totalMinutes: timed.reduce((a, g) => a + (g.minutes ?? 0), 0),
    scripts: [...scripts].map(([name, games]) => ({ name, games })).sort((a, b) => b.games - a.games),
    maxPlayers: Math.max(0, ...done.map((g) => g.players)),
    bigGames: done.filter((g) => g.players >= BIG_TABLE).length,
    closeGames: done.filter((g) => g.aliveEnd !== undefined && g.aliveEnd <= FINAL).length,
    likes: list.reduce((n, g) => n + (g.up ?? 0), 0), dislikes: list.reduce((n, g) => n + (g.down ?? 0), 0),
    praised: list.filter((g) => (g.up ?? 0) >= 5 && !g.down).length,
    mixed: list.filter((g) => (g.up ?? 0) >= 2 && (g.down ?? 0) >= 2).length,
    fiasco: list.filter((g) => g.fiasco).length,
    innocentGod: list.filter((g) => g.innocentGod).length,
    maxDays: Math.max(0, ...done.map((g) => g.days)), longGames: done.filter((g) => g.days >= LONG).length,
    allLikes: list.filter((g) => g.players >= 5 && (g.up ?? 0) >= g.players && !g.down).length,
    epicGames: done.filter((g) => (g.minutes ?? 0) >= EPIC_MINUTES).length,
    calmGames: done.filter((g) => (g.calmNights ?? 0) >= 2).length, swapGames: done.filter((g) => (g.swapped ?? 0) >= 5).length,
    bloodGames: done.filter((g) => (g.bloodiest ?? 0) >= 4).length,
  }
}

/** 多少人算大局（成就“座无虚席”“大场面”） */
export const BIG_TABLE = 15
/** 只剩几个人算决战（成就“最后三人”“势均力敌”） */
export const FINAL = 3
/** 打到第几天算持久战（成就“持久战”“漫漫长夜”） */
export const LONG = 6
/** 一局打了多少分钟算史诗之战（成就“史诗之战”“熬鹰”） */
export const EPIC_MINUTES = 180
