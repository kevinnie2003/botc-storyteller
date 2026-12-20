// 年度总结和社区里分享的样子（game/community.ts 的 YearCard）互相换：分享出去的只有数，别人打开时照数再画同一张图
import type { YearCard } from '../game/community'
import { ACHIEVEMENTS } from './achievements'
import { yearTitle, type YearReview } from './yearReview'

/** 不带最佳同桌（别人的名字） */
export function toYearCard(r: YearReview): YearCard {
  const top = r.topRole
  return {
    year: r.year, title: r.title.id,
    n: {
      games: r.games, wins: r.wins, scripts: r.scripts, hours: r.hours, roles: r.roles, demon: r.demon, minion: r.minion,
      goodGames: r.good.games, goodWins: r.good.wins, evilGames: r.evil.games, evilWins: r.evil.wins,
      peerMvp: r.peerMvp, aiMvp: r.aiMvp, bestStreak: r.bestStreak, votedDemon: r.votedDemon, votedOut: r.votedOut,
      nominations: r.nominations, nominated: r.nominated, nomsTotal: r.nomsTotal, votes: r.votes,
      night: r.death.night, executed: r.death.executed, day: r.death.day, alive: r.death.alive,
      hostGames: r.host?.games ?? 0, hostLikes: r.host?.likes ?? 0, hostPlayers: r.host?.players ?? 0,
      unlocked: r.unlockedCount, rare: r.rare,
    },
    seats: r.seats.map((s) => (s.evil ? 1 : 0) + (s.win ? 2 : 0) + (s.star ? 4 : 0)).join(''),
    ...(top ? { top: { role: top.role, team: top.team ?? '', evil: top.evil, games: top.games, wins: top.wins, ...(top.icon?.startsWith('https://') ? { icon: top.icon } : {}) } } : {}),
    ...(r.longest ? { longest: r.longest } : {}),
    ...(r.biggest ? { biggest: r.biggest } : {}),
    ...(r.latest ? { latest: r.latest.hour * 60 + r.latest.minute } : {}),
    badges: r.unlocked.map((a) => ({ id: a.id, level: a.level })),
  }
}

export function fromYearCard(c: YearCard): YearReview {
  const n = c.n
  const r: Omit<YearReview, 'title'> = {
    year: c.year, games: n.games, wins: n.wins, scripts: n.scripts, hours: n.hours, roles: n.roles, demon: n.demon, minion: n.minion,
    good: { games: n.goodGames, wins: n.goodWins }, evil: { games: n.evilGames, wins: n.evilWins },
    peerMvp: n.peerMvp, aiMvp: n.aiMvp, bestStreak: n.bestStreak, votedDemon: n.votedDemon, votedOut: n.votedOut,
    nominations: n.nominations, nominated: n.nominated, nomsTotal: n.nomsTotal, votes: n.votes,
    death: { night: n.night, executed: n.executed, day: n.day, alive: n.alive },
    seats: [...c.seats].map(Number).map((x) => ({ evil: !!(x & 1), win: !!(x & 2), star: !!(x & 4) })),
    ...(c.top ? { topRole: { ...c.top, team: c.top.team || undefined } } : {}),
    longest: c.longest, biggest: c.biggest,
    latest: c.latest === undefined ? undefined : { hour: Math.floor(c.latest / 60), minute: c.latest % 60 },
    ...(n.hostGames ? { host: { games: n.hostGames, likes: n.hostLikes, players: n.hostPlayers } } : {}),
    unlocked: c.badges.map(({ id, level }) => {
      const badge = ACHIEVEMENTS.find((a) => a.id === id)?.badge
      return { id, level, levels: Array.isArray(badge) ? badge.length : 1, done: true, have: 0, need: 0 }
    }),
    unlockedCount: n.unlocked, rare: n.rare,
  }
  return { ...r, title: yearTitle(r, n.games, c.title) }
}
