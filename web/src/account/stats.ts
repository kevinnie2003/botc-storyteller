// 玩家战绩的统计（纯函数，测试在 stats.test.ts）。plays 是从新到旧排的（中转按结束时间倒序给）
import { t } from '../i18n'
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
  games: number
  /** 同阵营时我的输赢、对立时我的输赢 */
  same: Tally
  against: Tally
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
    mvp: { win: 0, lose: 0, mvp: 0 }, mates: [],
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
      P.death[f.death ?? 'alive'] += 1
      P.days += f.days
      if (f.minutes) { P.timed += 1; P.minutes += f.minutes }
    }
    for (const k of p.mvp ?? []) s.mvp[k] += 1
    for (const m of p.mates ?? []) {
      // 删了账号的（查不到名字）不显示
      if (!m.name) continue
      const x = mates.get(m.id) ?? { id: m.id, name: m.name, games: 0, same: tally(), against: tally() }
      x.games += 1
      add(m.evil === p.evil ? x.same : x.against, p.win)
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
  }
}

/** 多少人算大局（成就“座无虚席”“大场面”） */
export const BIG_TABLE = 15

export interface Achievement {
  id: string
  /** 能多次达成的（比如大义灭亲）达成了几次；只能达成一次的没有 */
  times?: number
  /** 达成了没有；没达成的显示进度 */
  done: boolean
  have: number
  need: number
}

/**
 * 成就：每次打开时按战绩现算，不另外存。名字、说明、图标在 StatsView 里（要翻译）。
 * 按类别排：局数、输赢、阵营和角色、表现、MVP、一起玩的人、说书人。plays 从新到旧
 */
export function achievements(s: PlayStats, h: HostedStats | null, plays: PlayRecord[] = []): Achievement[] {
  const a = (id: string, have: number, need: number): Achievement => ({ id, have: Math.min(have, need), need, done: have >= need })
  /** 能多次达成的：做到一次算一次，进度就是有没有做到过（n 是次数）；进度另算的（比如最多几人）传 have */
  const many = (id: string, n: number, need = 1, have = n): Achievement => ({ ...a(id, have, need), ...(n >= 1 && have >= need ? { times: n } : {}) })
  const count = (f: (p: PlayRecord) => boolean) => plays.filter(f).length
  const teamWin = (k: (typeof TEAMS)[number]) => s.byTeam[k].wins
  const allTeams = (['townsfolk', 'outsider', 'minion', 'demon'] as const).filter((k) => s.byTeam[k].games > 0).length
  const mvps = s.mvp.win + s.mvp.lose + s.mvp.mvp
  const perf = (f: (x: NonNullable<PlayRecord['perf']>, p: PlayRecord) => boolean) => count((p) => !!p.perf && f(p.perf, p))
  const maxOf = (xs: number[]) => Math.max(0, ...xs)
  const LONG = 6
  return [
    // 局数
    a('first', s.games, 1),
    a('games10', s.games, 10),
    a('games50', s.games, 50),
    a('games100', s.games, 100),
    // 输赢
    a('firstWin', s.wins, 1),
    a('wins25', s.wins, 25),
    a('streak3', s.bestStreak, 3),
    a('streak5', s.bestStreak, 5),
    a('streak10', s.bestStreak, 10),
    a('goodWin10', s.good.wins, 10),
    a('evilWin10', s.evil.wins, 10),
    // 阵营和角色
    many('demonWin', teamWin('demon')),
    a('demonWin5', teamWin('demon'), 5),
    many('minionWin', teamWin('minion')),
    many('outsiderWin', teamWin('outsider')),
    many('traveler', s.byTeam.traveler.games),
    a('allTeams', allTeams, 4),
    a('roles20', s.roles.length, 20),
    a('scripts3', s.scripts, 3),
    a('scripts10', s.scripts, 10),
    // 表现
    many('demonHunter', s.perf.votedDemon),
    a('demonHunter5', s.perf.votedDemon, 5),
    many('betrayal', perf((f, p) => p.evil && f.votedDemon > 0)),
    a('nominator', s.perf.nominations, 30),
    many('dodge', perf((f) => f.nominated > 0 && !f.death)),
    many('firstBlood', perf((f) => f.death === 'executed' && f.deathDay === 1)),
    a('martyr', perf((f, p) => !!f.death && p.win), 5),
    a('survivor', s.perf.death.alive, 10),
    many('quickWin', perf((f, p) => p.win && f.days > 0 && f.days <= 2)),
    many('longGame', perf((f) => f.days >= LONG), LONG, maxOf(plays.map((p) => p.perf?.days ?? 0))),
    many('bigTable', count((p) => p.playerCount >= BIG_TABLE), BIG_TABLE, maxOf(plays.map((p) => p.playerCount))),
    many('nightOwl', count((p) => p.endedAt > 0 && new Date(p.endedAt).getHours() < 5)),
    // MVP
    many('mvp', mvps),
    a('mvp5', mvps, 5),
    many('loseMvp', s.mvp.lose),
    // 一起玩的人
    a('mates10', s.mates.length, 10),
    a('partner', maxOf(s.mates.map((m) => m.games)), 10),
    // 说书人
    a('host1', h?.finished ?? 0, 1),
    a('host10', h?.finished ?? 0, 10),
    a('host50', h?.finished ?? 0, 50),
    many('hostBig', h?.bigGames ?? 0, BIG_TABLE, h?.maxPlayers ?? 0),
    a('hostBalance', Math.min(h?.goodWins ?? 0, h?.evilWins ?? 0), 5),
  ]
}

/** 这一局达成的成就：去掉这局算一遍、加上这局算一遍，新达成的和次数多了的（again 是以前达成过、这局又一次）。只在游戏结束后的结算页用 */
export function gameAchievements(plays: PlayRecord[], hosted: HostedGame[], gameId: string): (Achievement & { again: boolean })[] {
  if (!plays.some((p) => p.gameId === gameId)) return []
  const others = plays.filter((p) => p.gameId !== gameId)
  const h = hosted.length ? hostedStats(hosted) : null
  const before = new Map(achievements(playStats(others), h, others).map((a) => [a.id, a]))
  return achievements(playStats(plays), h, plays).flatMap((a): (Achievement & { again: boolean })[] => {
    const b = before.get(a.id)
    if (!a.done) return []
    if (!b?.done) return [{ ...a, again: false }]
    return (a.times ?? 0) > (b.times ?? 0) ? [{ ...a, again: true }] : []
  })
}
