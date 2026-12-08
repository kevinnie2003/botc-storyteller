// “我的表现 / 全场表现”：一张卡片，上面切换。
// 我的表现：一个座位这一局的表现（提名、投票、怎么死的、换没换角色）；全场表现：每个座位一行，比提名、被提名、投票，最多的加粗。
// 都用 net/playMetrics.ts 的 seatPerf 算（和中转记战绩的算法一样）：玩家结算页从收到的复盘里现算，战绩里点开一局时“我的”用存下的
import { useMemo, useState } from 'react'
import { seatPerf } from '../net/playMetrics'
import type { FinalInfo, SeatPerf, SeatRole } from '../net/protocol'
import { isEvilTeam, teamColor } from '../game/teams'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

/** 文字用的阵营色：爪牙、恶魔在深色模式下换成亮一点的（--minionInk、--demonInk） */
const inkOf = (team: string) => (team === 'minion' ? 'var(--minionInk)' : team === 'demon' ? 'var(--demonInk)' : teamColor(team))
const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`
const card: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 12, padding: 14, minWidth: 0, flexShrink: 0,
  background: 'var(--paper)', borderRadius: 18, border: '3px solid var(--ink)',
}

/** 结局：活到最后、第几天被处决、第几夜死 */
function fate(p: SeatPerf): string {
  const n = p.deathDay ?? 0
  if (p.death === 'executed') return n ? t('第 {n} 天被处决', { n }) : t('被处决')
  if (p.death === 'exiled') return n ? t('第 {n} 天被流放', { n }) : t('被流放')
  if (p.death === 'night') return n ? t('第 {n} 夜死亡', { n }) : t('夜里死')
  if (p.death === 'day') return n ? t('第 {n} 天死亡', { n }) : t('白天别的原因')
  return t('活到了最后')
}

/** 全场表格里的短写法 */
function shortFate(p: SeatPerf): string {
  const n = p.deathDay ?? 0
  if (p.death === 'executed') return n ? t('第 {n} 天被处决##短', { n }) : t('被处决')
  if (p.death === 'exiled') return n ? t('第 {n} 天被流放##短', { n }) : t('被流放')
  if (p.death === 'night') return n ? t('第 {n} 夜死', { n }) : t('夜里死')
  if (p.death === 'day') return n ? t('第 {n} 天死', { n }) : t('白天死')
  return t('存活')
}

/** 发生了才写的几件事 */
function extras(p: SeatPerf): string[] {
  return [
    p.revived ? t('被救活 {n} 次', { n: p.revived }) : '',
    p.roleChanges ? t('换过 {n} 次角色', { n: p.roleChanges }) : '',
    p.becameDemon ? t('变成了恶魔') : '',
    p.passedDemon ? t('把恶魔传给了别人') : '',
    p.turned === 'evil' ? t('中途转为邪恶') : p.turned === 'good' ? t('中途转为善良') : '',
    p.deadVotes ? t('用死人票投了 {n} 次', { n: p.deadVotes }) : '',
    p.keyVote ? t('关键一票 {n} 次', { n: p.keyVote }) : '',
    p.votedTeammate ? t('投出了队友 {n} 次', { n: p.votedTeammate }) : '',
    p.selfVote ? t('投了处决自己的票') : '',
  ].filter(Boolean)
}

const length = (p: SeatPerf) => `${t('这局 {d} 天 {n} 夜', { d: p.days, n: p.nights })}${p.minutes ? ` · ${t('{n} 分钟', { n: p.minutes })}` : ''}`

function Fact({ value, name, sub }: { value: number; name: string; sub?: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...rounded(22, 900), lineHeight: 1.1 }}>{value}</div>
      <div style={{ ...rounded(13, 700), color: dim(60) }}>{name}</div>
      {sub ? <div style={{ ...rounded(12, 600), color: dim(50) }}>{sub}</div> : null}
    </div>
  )
}

function Mine({ perf: p, role }: { perf: SeatPerf; role?: SeatRole }) {
  const more = extras(p)
  const alive = !p.death
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        {role?.icon ? <CachedImage url={role.icon} size={40} /> : null}
        <div style={{ ...rounded(16, 900), flex: 1, minWidth: 0, color: role?.team ? inkOf(role.team) : dim(60), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {role?.name ? `${role.name} · ${role.evil ? t('邪恶') : t('善良')}` : ''}
        </div>
        <span style={{
          ...rounded(14, 900), flexShrink: 0, padding: '4px 10px', borderRadius: 999,
          background: alive ? 'var(--ink)' : 'transparent', color: alive ? 'var(--paper)' : 'var(--ink)', border: '2px solid var(--ink)',
        }}>{fate(p)}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Fact value={p.nominations} name={t('提名##我的表现')} />
        <Fact value={p.nominated} name={t('被提名')} />
        <Fact value={p.votes} name={t('投票##我的表现')} />
        <Fact value={p.votedOut} name={t('投票处决了人')} sub={p.votedDemon ? t('其中恶魔 {n} 次', { n: p.votedDemon }) : undefined} />
      </div>
      {more.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {more.map((x) => <span key={x} style={{ ...rounded(13, 800), padding: '3px 10px', borderRadius: 999, border: `2px solid ${dim(35)}` }}>{x}</span>)}
        </div>
      ) : null}
      <div style={{ ...rounded(13, 700), color: dim(60) }}>{length(p)}</div>
    </>
  )
}

const cols = 'minmax(0, 1fr) 38px 38px 38px 88px'

/** 全场表现：每个座位一行；提名、被提名、投票最多的加粗反白 */
export function EveryoneTable({ final, me, names }: { final: FinalInfo; me: number; names?: string[] }) {
  const cards = (final.game as { playersAssignedCharacters?: { name?: string; team?: string }[] } | null)?.playersAssignedCharacters ?? []
  const seats = Math.max(cards.length, final.roles?.length ?? 0)
  const perfs = useMemo(() => Array.from({ length: seats }, (_, i) => seatPerf(final.game, i, final.roles)), [final, seats])
  if (!seats) return null
  const max = (k: 'nominations' | 'nominated' | 'votes') => Math.max(0, ...perfs.map((p) => p[k]))
  const top = { nominations: max('nominations'), nominated: max('nominated'), votes: max('votes') }
  const num = (v: number, best: number) => (
    <span style={{ display: 'flex', justifyContent: 'center' }}>
      <span style={{
        ...rounded(15, v === best && best > 0 ? 900 : 700), minWidth: 24, textAlign: 'center', borderRadius: 8, padding: '1px 4px',
        background: v === best && best > 0 ? 'var(--ink)' : 'transparent', color: v === best && best > 0 ? 'var(--paper)' : 'var(--ink)',
      }}>{v}</span>
    </span>
  )
  const head: React.CSSProperties = { ...rounded(11, 800), color: dim(55), textAlign: 'center', lineHeight: 1.15, whiteSpace: 'nowrap' }
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'grid', gridTemplateColumns: cols, alignItems: 'end', gap: 4, paddingBottom: 6 }}>
          <span />
          <span style={head}>{t('提名##全场表现')}</span>
          <span style={head}>{t('被提名##全场表现')}</span>
          <span style={head}>{t('投票##全场表现')}</span>
          <span />
        </div>
        {perfs.map((p, i) => {
          const role = final.roles?.[i]
          const roleName = role?.name ?? cards[i]?.name ?? ''
          const team = role?.team ?? cards[i]?.team ?? ''
          const nick = names?.[i]?.trim()
          return (
            <div key={i} style={{
              display: 'grid', gridTemplateColumns: cols, alignItems: 'center', gap: 4, padding: '6px 6px', margin: '0 -6px', borderRadius: 10,
              borderTop: i ? `1.5px solid ${dim(12)}` : 'none', background: i === me ? dim(9) : 'transparent',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span style={{ ...rounded(15, 900), width: 20, textAlign: 'center', flexShrink: 0 }}>{i + 1}</span>
                <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.2 }}>
                  <span style={{ ...rounded(14, 900), color: !nick && team ? inkOf(team) : 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {nick || roleName}{i === me ? ` · ${t('我')}` : ''}
                  </span>
                  {nick && roleName ? <span style={{ ...rounded(12, 800), color: team ? inkOf(team) : dim(60), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{roleName}</span> : null}
                </span>
              </div>
              {num(p.nominations, top.nominations)}
              {num(p.nominated, top.nominated)}
              {num(p.votes, top.votes)}
              <span style={{ ...rounded(12, 800), textAlign: 'right', color: p.death ? dim(60) : 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shortFate(p)}</span>
            </div>
          )
        })}
      </div>
      {perfs[0] ? <div style={{ ...rounded(13, 700), color: dim(60) }}>{length(perfs[0])}</div> : null}
    </>
  )
}

function Tab({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{
      ...rounded(15, 900), padding: '5px 12px', borderRadius: 999, border: '2.5px solid var(--ink)',
      background: on ? 'var(--ink)' : 'transparent', color: on ? 'var(--paper)' : 'var(--ink)',
    }}>{label}</button>
  )
}

/**
 * mine：我这个座位的表现（没有就只有全场）；final：这局的复盘（没有就只有我的）。
 * seat：我的座位（全场表格里那一行标出来）；names：玩家昵称（结算页有，战绩里没有，就只写角色）
 */
export function PerfCard({ mine, role, final, seat, names }: {
  mine?: SeatPerf | null
  role?: SeatRole
  final?: FinalInfo | null
  seat: number
  names?: string[]
}) {
  const [tab, setTab] = useState<'mine' | 'all'>('mine')
  const hasAll = !!final?.game
  if (!mine && !hasAll) return null
  const shown = !mine ? 'all' : !hasAll ? 'mine' : tab
  return (
    <div style={{ ...card, animation: 'st-rise .4s cubic-bezier(.2,.8,.2,1)' }}>
      {mine && hasAll ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <Tab on={shown === 'mine'} label={t('我的表现')} onClick={() => setTab('mine')} />
          <Tab on={shown === 'all'} label={t('全场表现')} onClick={() => setTab('all')} />
        </div>
      ) : (
        <div style={rounded(18, 900)}>{shown === 'mine' ? t('我的表现') : t('全场表现')}</div>
      )}
      {shown === 'mine' && mine ? <Mine perf={mine} role={role} /> : final ? <EveryoneTable final={final} me={seat} names={names} /> : null}
    </div>
  )
}

/** 玩家结算页：从收到的复盘里算我的表现 */
export function PerfFromFinal({ final, seat, names }: { final: FinalInfo; seat: number; names?: string[] }) {
  const perf = useMemo(() => seatPerf(final.game, seat, final.roles), [final, seat])
  // 旧版的复盘没有 roles：用这个座位拿的牌
  const card = (final.game as { playersAssignedCharacters?: { name?: string; team?: string; imageURL?: string }[] } | null)?.playersAssignedCharacters?.[seat]
  const role = final.roles?.[seat] ?? (card?.name ? { name: card.name, team: card.team, icon: card.imageURL, evil: isEvilTeam(card.team ?? '') } : undefined)
  return <PerfCard mine={perf} role={role} final={final} seat={seat} names={names} />
}
