// 说书人结算页的成就统计：登录了的玩家手机上算好这局新达成的成就发过来（中转的 achievements），
// 这里按成就合起来，写有几个人达成、是谁；稀有的标出来、排前面。说书人结算页和结算分享图都用
import type { AchievementNote } from '../net/protocol'
import type { Achievement } from './stats'
import { BADGES } from './StatsView'
import { rounded } from '../ui/kit'
import { isEnglish, t } from '../i18n'

const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`

/**
 * 稀有成就：分级的到了最高一级（两级以上的），加上这些难得的。按经验挑的，不是按真实达成率算的。
 * 座无虚席、夜猫子、连轴转这种一桌人一起达成的不算稀有
 */
const RARE = new Set([
  'thrice', 'heir', 'turncoat', 'betrayal', 'ghostVote', 'goldenCicada', 'invisible', 'disguise', 'finalThree', 'revive', 'selfVote',
  'roles20', 'mainRole', 'allTeams', 'evilPact', 'nemesis', 'partner',
])

export interface TallyRow {
  /** 成就当成徽章画（只用 id、level、levels） */
  a: Achievement
  /** 达成的座位（从 0 开始）和各自怎么达成的 */
  seats: number[]
  changes: AchievementNote['change'][]
  rare: boolean
}

/** 按成就（同一级算一个）合起来：稀有的在前，人多的在前 */
export function tallyAchievements(lists: (AchievementNote[] | null)[]): TallyRow[] {
  const rows = new Map<string, TallyRow>()
  lists.forEach((list, seat) => {
    for (const n of list ?? []) {
      const b = BADGES[n.id]
      if (!b) continue
      const levels = Array.isArray(b) ? b.length : 1
      const level = Math.max(1, Math.min(n.level, levels))
      const key = `${n.id}:${level}`
      let row = rows.get(key)
      if (!row) {
        row = {
          a: { id: n.id, level, levels, done: true, have: 0, need: 0 },
          seats: [], changes: [], rare: RARE.has(n.id) || (levels >= 2 && level === levels),
        }
        rows.set(key, row)
      }
      row.seats.push(seat)
      row.changes.push(n.change)
    }
  })
  return [...rows.values()].sort((x, y) => Number(y.rare) - Number(x.rare) || y.seats.length - x.seats.length || x.seats[0] - y.seats[0])
}

const seatName = (i: number, names: string[]) => (names[i]?.trim() ? t('{n}号 {name}', { n: i + 1, name: names[i].trim() }) : t('{n}号', { n: i + 1 }))

/** 稀有的小标签 */
export function RareTag({ size = 11 }: { size?: number }) {
  return (
    <span style={{ ...rounded(size, 900), padding: '1px 7px', borderRadius: 999, background: 'var(--fabled)', color: '#000', flexShrink: 0, whiteSpace: 'nowrap' }}>
      {t('稀有')}
    </span>
  )
}

/** 一行：徽章、名字（稀有的标出来）、谁达成的 */
export function TallyLine({ row, names, big = false }: { row: TallyRow; names: string[]; big?: boolean }) {
  const b = BADGES[row.a.id]
  const info = Array.isArray(b) ? b[row.a.level - 1] : b
  if (!info) return null
  const who = row.seats.map((s) => seatName(s, names)).join(isEnglish ? ', ' : '、')
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: big ? 16 : 12, minWidth: 0 }}>
      {/* 只画徽章的圆（名字写在右边，不重复） */}
      <span style={{
        width: big ? 68 : 44, height: big ? 68 : 44, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'var(--ink)', color: 'var(--paper)',
      }}>
        <info.icon size={big ? 34 : 22} strokeWidth={2.2} />
      </span>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, lineHeight: 1.3 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span style={{ ...rounded(big ? 22 : 15, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{info.name()}</span>
          {row.rare ? <RareTag size={big ? 15 : 11} /> : null}
        </div>
        <span style={{ ...rounded(big ? 16 : 12.5, 700), color: dim(55) }}>{info.desc()}</span>
        <span style={{ ...rounded(big ? 18 : 13, 800) }}>{who}</span>
      </div>
      <span style={{ ...rounded(big ? 20 : 14, 900), flexShrink: 0, color: dim(60) }}>{t('{n} 人', { n: row.seats.length })}</span>
    </div>
  )
}

/** 说书人结算页的成就统计卡片 */
export function AchievementStats({ lists, names }: { lists: (AchievementNote[] | null)[]; names: string[] }) {
  const reported = lists.filter((l) => l !== null).length
  const taken = names.filter((n, i) => n || lists[i] !== null).length
  if (!reported) return null
  const rows = tallyAchievements(lists)
  const rare = rows.filter((r) => r.rare).length
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 12, padding: 14, minWidth: 0, flexShrink: 0,
      background: 'var(--paper)', borderRadius: 18, border: '3px solid var(--ink)', animation: 'st-rise .4s cubic-bezier(.2,.8,.2,1)',
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <div style={{ ...rounded(18, 900), flex: 1, minWidth: 0 }}>{t('这局达成的成就')}</div>
        {rows.length ? <div style={{ ...rounded(13, 800), color: dim(60), flexShrink: 0 }}>{rare ? t('{n} 个，{rare} 个稀有', { n: rows.length, rare }) : t('{n} 个', { n: rows.length })}</div> : null}
      </div>
      {rows.length ? rows.map((r) => <TallyLine key={`${r.a.id}:${r.a.level}`} row={r} names={names} />) : (
        <div style={{ ...rounded(14, 700), color: dim(55) }}>{t('这局没有人达成新成就')}</div>
      )}
      <div style={{ ...rounded(12, 700), color: dim(50) }}>{t('只统计登录了账号的玩家（{n}/{total} 人）', { n: reported, total: Math.max(taken, reported) })}</div>
    </div>
  )
}
