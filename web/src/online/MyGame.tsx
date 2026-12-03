// “我的这局”：一个座位这一局的表现（提名、投票、怎么死的、换没换角色）。
// 玩家结算页从复盘里现算（net/playMetrics.ts 的 seatPerf，和中转记战绩的算法一样），战绩里点开一局时用存下的
import { useMemo } from 'react'
import { seatPerf } from '../net/playMetrics'
import type { FinalInfo, SeatPerf, SeatRole } from '../net/protocol'
import { teamColor } from '../game/teams'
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

/** 结局那一行：活到最后、第几天被处决、第几夜死 */
function fate(p: SeatPerf): string {
  const n = p.deathDay ?? 0
  if (p.death === 'executed') return n ? t('第 {n} 天被处决', { n }) : t('被处决')
  if (p.death === 'night') return n ? t('第 {n} 夜死亡', { n }) : t('夜里死')
  if (p.death === 'day') return n ? t('第 {n} 天死亡', { n }) : t('白天别的原因')
  return t('活到了最后')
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

function Fact({ value, name, sub }: { value: number; name: string; sub?: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...rounded(22, 900), lineHeight: 1.1 }}>{value}</div>
      <div style={{ ...rounded(13, 700), color: dim(60) }}>{name}</div>
      {sub ? <div style={{ ...rounded(12, 600), color: dim(50) }}>{sub}</div> : null}
    </div>
  )
}

export function MyGame({ perf: p, role }: { perf: SeatPerf; role?: SeatRole }) {
  const more = extras(p)
  const alive = !p.death
  return (
    <div style={{ ...card, animation: 'st-rise .4s cubic-bezier(.2,.8,.2,1)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        {role?.icon ? <CachedImage url={role.icon} size={40} /> : null}
        <div style={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
          <div style={rounded(18, 900)}>{t('我的这局')}</div>
          {role?.name ? (
            <div style={{ ...rounded(13, 800), color: role.team ? inkOf(role.team) : dim(60), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {role.name} · {role.evil ? t('邪恶') : t('善良')}
            </div>
          ) : null}
        </div>
        <span style={{
          ...rounded(14, 900), flexShrink: 0, padding: '4px 10px', borderRadius: 999,
          background: alive ? 'var(--ink)' : 'transparent', color: alive ? 'var(--paper)' : 'var(--ink)', border: '2px solid var(--ink)',
        }}>{fate(p)}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Fact value={p.nominations} name={t('发起提名')} />
        <Fact value={p.nominated} name={t('被提名')} />
        <Fact value={p.votes} name={t('举手投票')} />
        <Fact value={p.votedOut} name={t('投票处决了人')} sub={p.votedDemon ? t('其中恶魔 {n} 次', { n: p.votedDemon }) : undefined} />
      </div>
      {more.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {more.map((x) => <span key={x} style={{ ...rounded(13, 800), padding: '3px 10px', borderRadius: 999, border: `2px solid ${dim(35)}` }}>{x}</span>)}
        </div>
      ) : null}
      <div style={{ ...rounded(13, 700), color: dim(60) }}>
        {t('这局 {d} 天 {n} 夜', { d: p.days, n: p.nights })}{p.minutes ? ` · ${t('{n} 分钟', { n: p.minutes })}` : ''}
      </div>
    </div>
  )
}

/** 玩家结算页：从收到的复盘里算这个座位的表现 */
export function MyGameFromFinal({ final, seat }: { final: FinalInfo; seat: number }) {
  const perf = useMemo(() => seatPerf(final.game, seat, final.roles), [final, seat])
  return <MyGame perf={perf} role={final.roles?.[seat]} />
}
