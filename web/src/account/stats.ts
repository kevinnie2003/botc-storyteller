// 玩家战绩的统计（纯函数，测试在 stats.test.ts）
import { t } from '../i18n'
import type { PlayRecord } from '../net/protocol'

export interface Tally { games: number; wins: number }
export interface RoleTally extends Tally { role: string; evil: boolean }

export interface PlayStats extends Tally {
  good: Tally
  evil: Tally
  /** 玩过的角色，玩得多的在前，一样多按赢的多 */
  roles: RoleTally[]
  /** 玩过几个不同的剧本 */
  scripts: number
}

export const winRate = (t: Tally) => (t.games ? Math.round((t.wins * 100) / t.games) : 0)

export function playStats(plays: PlayRecord[]): PlayStats {
  const add = (t: Tally, win: boolean) => { t.games += 1; if (win) t.wins += 1 }
  const s: PlayStats = { games: 0, wins: 0, good: { games: 0, wins: 0 }, evil: { games: 0, wins: 0 }, roles: [], scripts: 0 }
  const roles = new Map<string, RoleTally>()
  const scripts = new Set<string>()
  for (const p of plays) {
    add(s, p.win)
    add(p.evil ? s.evil : s.good, p.win)
    if (p.playName) scripts.add(p.playName)
    const name = p.role || t('未知角色')
    const r = roles.get(name) ?? { role: name, evil: p.evil, games: 0, wins: 0 }
    add(r, p.win)
    roles.set(name, r)
  }
  s.roles = [...roles.values()].sort((a, b) => b.games - a.games || b.wins - a.wins)
  s.scripts = scripts.size
  return s
}
