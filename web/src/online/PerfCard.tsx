// “我的表现 / 全场表现”：一张卡片，上面切换。
// 我的表现：一个座位这一局的表现（提名、投票、怎么死的、换没换角色）；全场表现：本局之最，按阵营分组每人一行，写角色变化、结局和这局发生了的事。
// 都用 net/playMetrics.ts 的 seatPerf 算（和中转记战绩的算法一样）：玩家结算页从收到的复盘里现算，战绩里点开一局时“我的”用存下的
import { Fragment, useMemo, useState } from 'react'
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

/** 全场表格里每个人这局发生了的事（没发生的不写），短写法。死人票、投出队友太常见（善良赢的局人人都有），不写 */
function highlights(p: SeatPerf, mvp: boolean): string[] {
  return [
    mvp ? 'MVP' : '',
    p.calledDemon ? t('提名的恶魔被处决') : '',
    p.votedDemon ? (p.votedDemon > 1 ? t('投出恶魔 {n} 次', { n: p.votedDemon }) : t('投出恶魔')) : '',
    p.keyVote ? t('关键一票') : '',
    p.selfVote ? t('投了自己') : '',
    p.blockSaved ? t('上台没死') : '',
    p.revived ? t('被救活') : '',
    p.becameDemon ? t('变成恶魔') : '',
    p.passedDemon ? t('传位') : '',
    p.turned === 'evil' ? t('转为邪恶') : p.turned === 'good' ? t('转为善良') : '',
    p.slayerShot ? t('一枪命中') : '',
  ].filter(Boolean)
}

/** 死得早晚：第 n 夜在第 n 天前面；活到最后的最晚 */
const deathOrder = (p: SeatPerf) => (!p.death ? Infinity : (p.deathDay ?? 0) * 2 - (p.death === 'night' ? 1 : 0))

/**
 * 全场表现：最上面几条“本局之最”，下面按阵营分两组（赢的一边写“获胜”），每人一行：
 * 名字、角色（中途换过写“开局的 → 现在的”）、结局，下面一行是提名、投票的数和这局发生了的事
 */
export function EveryoneTable({ final, me, names }: { final: FinalInfo; me: number; names?: string[] }) {
  const cards = (final.game as { playersAssignedCharacters?: { name?: string; team?: string }[] } | null)?.playersAssignedCharacters ?? []
  const seats = Math.max(cards.length, final.roles?.length ?? 0)
  const perfs = useMemo(() => Array.from({ length: seats }, (_, i) => seatPerf(final.game, i, final.roles)), [final, seats])
  if (!seats) return null
  const who = (i: number) => {
    const nick = names?.[i]?.trim()
    return nick ? t('{n}号 {name}', { n: i + 1, name: nick }) : t('{n}号', { n: i + 1 })
  }
  const evilOf = (i: number) => final.roles?.[i]?.evil ?? isEvilTeam(cards[i]?.team ?? '')
  const mvps = new Set(final.mvp?.winners ?? [])

  // 本局之最：最多的那个人（并列的最多写两个）
  const best: { label: string; text: string }[] = []
  const most = (label: string, val: (p: SeatPerf) => number, min: number, unit: (n: number) => string) => {
    const top = Math.max(0, ...perfs.map(val))
    if (top < min) return
    const ids = perfs.flatMap((p, i) => (val(p) === top ? [i] : []))
    if (ids.length > 2) return
    best.push({ label, text: `${ids.map(who).join('、')} · ${unit(top)}` })
  }
  const caught = perfs.flatMap((p, i) => (p.calledDemon ? [i] : []))
  if (caught.length && caught.length <= 2) best.push({ label: t('揪出恶魔'), text: caught.map(who).join('、') })
  most(t('提名最多'), (p) => p.nominations, 2, (n) => t('{n} 次', { n }))
  most(t('投票最多'), (p) => p.votes, 2, (n) => t('{n} 次', { n }))
  most(t('被提名最多'), (p) => p.nominated, 2, (n) => t('{n} 次', { n }))
  const firstAt = Math.min(...perfs.map(deathOrder))
  const firsts = perfs.flatMap((p, i) => (deathOrder(p) === firstAt ? [i] : []))
  if (firstAt !== Infinity && firsts.length === 1) best.push({ label: t('第一个死'), text: `${who(firsts[0])} · ${shortFate(perfs[firsts[0]])}` })

  const row = (i: number) => {
    const p = perfs[i]
    const role = final.roles?.[i]
    const roleName = role?.name ?? cards[i]?.name ?? ''
    const team = role?.team ?? cards[i]?.team ?? ''
    const nick = names?.[i]?.trim()
    const tags = highlights(p, mvps.has(i))
    return (
      <div key={i} style={{
        display: 'flex', flexDirection: 'column', gap: 4, padding: '7px 6px', margin: '0 -6px', borderRadius: 10,
        borderTop: `1.5px solid ${dim(12)}`, background: i === me ? dim(9) : 'transparent',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span style={{ ...rounded(15, 900), width: 20, textAlign: 'center', flexShrink: 0 }}>{i + 1}</span>
          <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1, lineHeight: 1.2 }}>
            <span style={{ ...rounded(14, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {nick || roleName}{i === me ? ` · ${t('我')}` : ''}
            </span>
            {nick && roleName ? (
              <span style={{ ...rounded(12, 800), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {p.startRole ? <span style={{ color: dim(55) }}>{p.startRole} → </span> : null}
                <span style={{ color: team ? inkOf(team) : dim(60) }}>{roleName}</span>
              </span>
            ) : null}
          </span>
          <span style={{ ...rounded(12, 800), flexShrink: 0, color: p.death ? dim(60) : 'var(--ink)', whiteSpace: 'nowrap' }}>{shortFate(p)}</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, paddingLeft: 28 }}>
          <span style={{ ...rounded(11.5, 700), color: dim(55), marginRight: 2 }}>
            {t('提名 {a} · 被提名 {b} · 投票 {c}', { a: p.nominations, b: p.nominated, c: p.votes })}
          </span>
          {tags.map((x) => (
            <span key={x} style={{ ...rounded(11.5, 800), padding: '1px 7px', borderRadius: 999, border: `1.5px solid ${x === 'MVP' ? 'var(--ink)' : dim(30)}`, ...(x === 'MVP' ? { background: 'var(--ink)', color: 'var(--paper)' } : {}) }}>{x}</span>
          ))}
        </div>
      </div>
    )
  }

  const group = (evil: boolean) => {
    const ids = Array.from({ length: seats }, (_, i) => i).filter((i) => evilOf(i) === evil)
    if (!ids.length) return null
    const won = final.winner === (evil ? 'evil' : 'good')
    return (
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingBottom: 4 }}>
          <span style={{ ...rounded(13, 900), color: inkOf(evil ? 'demon' : 'townsfolk') }}>{evil ? t('邪恶阵营') : t('善良阵营')}</span>
          <span style={{ ...rounded(12, 700), color: dim(55) }}>{t('{n} 人', { n: ids.length })}</span>
          {won ? <span style={{ ...rounded(11.5, 900), padding: '1px 8px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)' }}>{t('获胜')}</span> : null}
        </div>
        {ids.map(row)}
      </div>
    )
  }

  return (
    <>
      {best.length ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', columnGap: 10, rowGap: 3, padding: '8px 10px', borderRadius: 12, background: dim(7) }}>
          {best.slice(0, 4).map((b) => (
            <Fragment key={b.label}>
              <span style={{ ...rounded(12.5, 800), color: dim(60), whiteSpace: 'nowrap' }}>{b.label}</span>
              <span style={{ ...rounded(12.5, 900), minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.text}</span>
            </Fragment>
          ))}
        </div>
      ) : null}
      {final.winner === 'evil' ? <>{group(true)}{group(false)}</> : <>{group(false)}{group(true)}</>}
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
