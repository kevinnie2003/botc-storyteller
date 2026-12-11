// “我的表现 / 全场表现”：一张卡片，上面切换。
// 我的表现：这个座位按第几夜、第几天摆开的时间线（选了谁、提名、被提名、投票、换角色、被放的标记、怎么死的），上面是提名投票的数和这局发生了的事；
// 全场表现：本局之最，下面一张表，每人一行（按阵营分组）、每个阶段一格，点一行在下面看这个人的时间线。
// 时间线由 net/timeline.ts 从整局记录算；数和“发生了的事”用 net/playMetrics.ts 的 seatPerf（和中转记战绩的算法一样），战绩里点开一局时“我的”用存下的。
// 以前的战绩没有存整局记录的，“我的”只写数
import { Fragment, useMemo, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { seatPerf } from '../net/playMetrics'
import { gameTimeline, lastDeath, timelineOf, type DeathHow, type Phase, type SeatEvent } from '../net/timeline'
import type { FinalInfo, SeatPerf, SeatRole } from '../net/protocol'
import { isEvilTeam, teamColor, teamIdColor } from '../game/teams'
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
function fateText(how: DeathHow | undefined, n: number): string {
  if (how === 'executed') return n ? t('第 {n} 天被处决', { n }) : t('被处决')
  if (how === 'exiled') return n ? t('第 {n} 天被流放', { n }) : t('被流放')
  if (how === 'night') return n ? t('第 {n} 夜死亡', { n }) : t('夜里死')
  if (how === 'day') return n ? t('第 {n} 天死亡', { n }) : t('白天别的原因')
  return t('活到了最后')
}

/** 全场表格里的短写法 */
function shortFateText(how: DeathHow | undefined, n: number): string {
  if (how === 'executed') return n ? t('第 {n} 天被处决##短', { n }) : t('被处决')
  if (how === 'exiled') return n ? t('第 {n} 天被流放##短', { n }) : t('被流放')
  if (how === 'night') return n ? t('第 {n} 夜死', { n }) : t('夜里死')
  if (how === 'day') return n ? t('第 {n} 天死', { n }) : t('白天死')
  return t('存活')
}

/** 有时间线时按时间线认怎么死的（被救活过的按最后一次），没有就用 seatPerf 记的 */
function deathOf(p: SeatPerf, tl: Phase[] | null, seat: number): { how?: DeathHow; n: number } {
  if (tl) {
    const d = lastDeath(tl, seat)
    return d ? { how: d.how, n: d.phase.n } : { n: 0 }
  }
  return { how: p.death, n: p.deathDay ?? 0 }
}

/** 这个人这局发生了的事（没发生的不写），短写法。死人票、投出队友太常见（善良赢的局人人都有），不写 */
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

const length = (p: SeatPerf) => `${t('这局 {d} 天 {n} 夜', { d: p.days, n: p.nights })}${p.minutes ? ` · ${t('{n} 分钟', { n: p.minutes })}` : ''}`

function Chips({ tags }: { tags: string[] }) {
  if (!tags.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {tags.map((x) => (
        <span key={x} style={{ ...rounded(11.5, 800), padding: '1px 7px', borderRadius: 999, border: `1.5px solid ${x === 'MVP' ? 'var(--ink)' : dim(30)}`, ...(x === 'MVP' ? { background: 'var(--ink)', color: 'var(--paper)' } : {}) }}>{x}</span>
      ))}
    </div>
  )
}

/** 时间线里提到的座位：“6号”加上他（结束时）的角色，阵营色 */
type Who = (n: number) => { name: string; team: string }
function Ref({ n, who }: { n: number; who: Who }) {
  const r = who(n)
  return (
    <span style={{ whiteSpace: 'nowrap' }}>
      <span style={{ fontWeight: 900 }}>{t('{n}号', { n })}</span>
      {r.name ? <span style={{ color: r.team ? inkOf(r.team) : dim(60) }}> {r.name}</span> : null}
    </span>
  )
}

/** “，8 票”：没投票就处决了的（提名贞洁者当场处决）不写票数 */
const votesText = (votes: number, out: string) => (votes === 0 && out === 'executed' ? '' : t('，{n} 票', { n: votes }))

/** 一个阶段里一个座位的事，一件一行；投票合成一行 */
function phaseLines(evs: SeatEvent[], who: Who, seat: number): React.ReactNode[] {
  const out: React.ReactNode[] = []
  const outcome = (o: string, mine: boolean) => o === 'executed' ? <b style={{ color: 'var(--demonInk)' }}>{mine ? t('，被处决') : t('，处决')}</b>
    : o === 'exiled' ? <b style={{ color: 'var(--demonInk)' }}>{mine ? t('，被流放') : t('，流放')}</b> : null
  const self = (e: SeatEvent) => e.k === 'nominate' && e.target === seat + 1
  const nominatedMe = evs.some((e) => (e.k === 'nominated' || self(e)) && 'out' in e && e.out !== 'none')
  for (const e of evs) {
    if (e.k === 'role') out.push(<>{e.enter ? t('作为旅行者入场') : t('变成了')} <b style={{ color: e.team !== undefined ? teamIdColor(e.team) : undefined }}>{e.card}</b></>)
    else if (e.k === 'turned') out.push(<b>{e.side === 'evil' ? t('转为邪恶') : t('转为善良')}</b>)
    else if (e.k === 'mark') out.push(<>{t('被加上“{tag}”', { tag: e.tag })}<span style={{ color: dim(55) }}>{t('（{from}）', { from: e.from })}</span></>)
    else if (e.k === 'pick') out.push(<>{t('选了')} {e.seats.map((n, k) => <Fragment key={k}>{k ? t('、') : ''}<Ref n={n} who={who} /></Fragment>)}{e.seats.length && e.roles.length ? t('、') : ''}{e.roles.join(t('、'))}</>)
    else if (e.k === 'nominate' && self(e)) out.push(<>{t('提名了自己')}{votesText(e.votes, e.out)}{outcome(e.out, true)}</>)
    else if (e.k === 'nominate') out.push(<>{e.exile ? t('要流放##时间线') : t('提名##时间线')} <Ref n={e.target} who={who} />{votesText(e.votes, e.out)}{outcome(e.out, false)}</>)
    else if (e.k === 'nominated') out.push(<>{e.exile ? t('被##流放') : t('被')} <Ref n={e.by} who={who} />{(e.exile ? t('要求流放') : t('提名##被')) ? ` ${e.exile ? t('要求流放') : t('提名##被')}` : ''}{votesText(e.votes, e.out)}{outcome(e.out, true)}</>)
    else if (e.k === 'revived') out.push(<b>{t('被救活了')}</b>)
    else if (e.k === 'info') out.push(<><span style={{ color: dim(55) }}>{t('收到')}</span> <span style={{ fontWeight: 600 }}>{e.text}</span></>)
    else if (e.k === 'said') out.push(<><span style={{ color: dim(55) }}>{e.ask ? t('申请发动能力') : t('私信')}</span> <span style={{ fontWeight: 600 }}>{e.text}</span></>)
    else if (e.k === 'answer') out.push(<><span style={{ color: dim(55) }}>{t('回答')}</span> <span style={{ fontWeight: 600 }}>{e.text}</span></>)
    else if (e.k === 'death' && (e.how === 'night' || e.how === 'day' || !nominatedMe)) out.push(<b style={{ color: 'var(--demonInk)' }}>{t('死亡')}</b>)
  }
  const votes = evs.filter((e): e is Extract<SeatEvent, { k: 'vote' }> => e.k === 'vote')
  if (votes.length) {
    out.push(<>{t('投票给')} {votes.map((v, k) => <Fragment key={k}>{k ? t('、') : ''}<Ref n={v.target} who={who} />{v.out !== 'none' ? <span style={{ color: 'var(--demonInk)' }}>{v.out === 'exiled' ? t('（被流放）') : t('（被处决）')}</span> : null}</Fragment>)}
      {votes.some((v) => v.dead) ? <span style={{ color: dim(55) }}>{t('（死人票）')}</span> : null}</>)
  }
  return out
}

/** 一个座位的时间线：只列有事的阶段 */
function SeatStory({ tl, seat, who }: { tl: Phase[]; seat: number; who: Who }) {
  const rows = tl.map((ph) => ({ ph, lines: phaseLines(ph.seats[seat] ?? [], who, seat) })).filter((r) => r.lines.length)
  if (!rows.length) return <div style={{ ...rounded(13, 700), color: dim(55) }}>{t('这局没有提名、投票，也没有别的事')}</div>
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', columnGap: 10, rowGap: 6 }}>
      {rows.map(({ ph, lines }) => (
        <Fragment key={`${ph.night}${ph.n}`}>
          <span style={{ ...rounded(12.5, 800), color: ph.night ? dim(50) : dim(75), whiteSpace: 'nowrap', paddingTop: 1 }}>{ph.night ? t('第 {n} 夜', { n: ph.n }) : t('第 {n} 天', { n: ph.n })}</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingLeft: 10, borderLeft: `2px solid ${dim(ph.night ? 15 : 30)}`, ...rounded(13.5, 700), lineHeight: 1.4 }}>
            {lines.map((l, k) => <div key={k}>{l}</div>)}
          </div>
        </Fragment>
      ))}
    </div>
  )
}

/** 座位（从 1 开始）结束时的角色和角色类型 */
function whoOf(final: FinalInfo | null | undefined): Who {
  const cards = (final?.game as { playersAssignedCharacters?: { name?: string; team?: string }[] } | null)?.playersAssignedCharacters ?? []
  return (n) => ({ name: final?.roles?.[n - 1]?.name ?? cards[n - 1]?.name ?? '', team: final?.roles?.[n - 1]?.team ?? cards[n - 1]?.team ?? '' })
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

function Mine({ perf: p, role, final, seat }: { perf: SeatPerf; role?: SeatRole; final?: FinalInfo | null; seat: number }) {
  const tl = useMemo(() => (final?.game && seat >= 0 ? gameTimeline(final.game) : null), [final, seat])
  const d = deathOf(p, tl, seat)
  const alive = !d.how
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        {role?.icon ? <CachedImage url={role.icon} size={40} /> : null}
        <div style={{ ...rounded(16, 900), flex: 1, minWidth: 0, color: role?.team ? inkOf(role.team) : dim(60), lineHeight: 1.25 }}>
          {p.startRole ? <span style={{ color: dim(55) }}>{p.startRole} → </span> : null}
          {role?.name ? `${role.name} · ${role.evil ? t('邪恶') : t('善良')}` : ''}
        </div>
        <span style={{
          ...rounded(14, 900), flexShrink: 0, padding: '4px 10px', borderRadius: 999,
          background: alive ? 'var(--ink)' : 'transparent', color: alive ? 'var(--paper)' : 'var(--ink)', border: '2px solid var(--ink)',
        }}>{fateText(d.how, d.n)}</span>
      </div>
      {tl ? (
        <>
          <div style={{ ...rounded(12.5, 800), color: dim(60) }}>{t('提名 {a} · 被提名 {b} · 投票 {c}', { a: p.nominations, b: p.nominated, c: p.votes })}</div>
          <Chips tags={highlights(p, false)} />
          <SeatStory tl={tl} seat={seat} who={whoOf(final)} />
        </>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Fact value={p.nominations} name={t('提名##我的表现')} />
            <Fact value={p.nominated} name={t('被提名')} />
            <Fact value={p.votes} name={t('投票##我的表现')} />
            <Fact value={p.votedOut} name={t('投票处决了人')} sub={p.votedDemon ? t('其中恶魔 {n} 次', { n: p.votedDemon }) : undefined} />
          </div>
          <Chips tags={highlights(p, false)} />
        </>
      )}
      <div style={{ ...rounded(13, 700), color: dim(60) }}>{length(p)}</div>
    </>
  )
}

/** 投了一票：实心点，死人票是空心点 */
function VoteDot({ dead, size = 5 }: { dead?: boolean; size?: number }) {
  return <span style={{ width: size, height: size, borderRadius: size, flexShrink: 0, boxSizing: 'border-box', background: dead ? 'var(--paper)' : dim(60), border: `1.3px solid ${dim(60)}` }} />
}

/** 生命线上的记号之间留一圈纸色，把线断开 */
const ring = '0 0 0 2px var(--paper)'
/** 处决、流放：亮红，和普通死亡的黑点、邪恶阵营的深红线分得开（深浅模式都看得清） */
const EXEC_RED = '#e5372c'

/** 提名了谁：带座位号的小圆标；他被处决、流放了是红底；要流放的是虚线框 */
function NomPill({ target, out, exile }: { target: number; out: string; exile: boolean }) {
  const hit = out !== 'none'
  return (
    <span style={{
      ...rounded(10.5, 900), letterSpacing: 0, minWidth: 18, height: 18, padding: '0 4px', borderRadius: 9, boxSizing: 'border-box',
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1, boxShadow: ring,
      background: hit ? EXEC_RED : 'var(--paper)', color: hit ? 'var(--paper)' : 'var(--ink)',
      border: `1.8px ${exile ? 'dashed' : 'solid'} ${hit ? EXEC_RED : 'var(--ink)'}`,
    }}>{target}</span>
  )
}

/** 死了：圆点，处决、流放是红的 */
function DeathDot({ how, size = 12 }: { how: DeathHow; size?: number }) {
  return <span style={{ width: size, height: size, borderRadius: size, flexShrink: 0, boxShadow: ring, background: how === 'executed' || how === 'exiled' ? EXEC_RED : 'var(--ink)' }} />
}

/** 换了角色：新角色类型颜色的菱形 */
function Diamond({ color, size = 9 }: { color: string; size?: number }) {
  return <span style={{ width: size, height: size, flexShrink: 0, transform: 'rotate(45deg)', borderRadius: 2, boxShadow: ring, background: color, margin: '0 2px' }} />
}

/** 这件事之后是哪边：转阵营、换成另一边的角色 */
const sideAfter = (e: SeatEvent, side: 'good' | 'evil') => (e.k === 'turned' ? e.side : e.k === 'role' && e.side ? e.side : side)

const sideColor = (side: 'good' | 'evil') => (side === 'evil' ? 'var(--minionInk)' : 'var(--townsfolk)')

/** 一段生命线：活着是阵营色的粗线，死了是淡虚线 */
function Track({ alive, side, from, to }: { alive: boolean; side: 'good' | 'evil'; from: string; to: string }) {
  return alive
    ? <span style={{ position: 'absolute', left: from, right: to, top: '50%', height: 3, marginTop: -1.5, background: sideColor(side) }} />
    : <span style={{ position: 'absolute', left: from, right: to, top: '50%', height: 0, marginTop: -0.75, borderTop: `1.5px dashed ${dim(28)}` }} />
}

/** 全场表里一格：这个人这个阶段的生命线和线上的记号（提名、死亡、换角色），投票是线下的小点 */
/** 点开一个人时，他和这一格的人的关系：夜里选了、白天提名了、投票给了，各一种底色 */
type Rel = 'pick' | 'nominate' | 'vote'
const REL_COLOR: Record<Rel, string> = { pick: 'var(--fabled)', nominate: '#2e9e5b', vote: '#d9488f' }
const relBg = (r: Rel) => `color-mix(in srgb, ${REL_COLOR[r]} 32%, transparent)`
/** 同一格几种关系都有时（提名了又投了票）按这个顺序挑一种 */
const REL_ORDER: Rel[] = ['nominate', 'pick', 'vote']

function Lane({ evs, alive, side, night, last, absent, entering, rel }: {
  evs: SeatEvent[]; alive: boolean; side: 'good' | 'evil'; night: boolean; last: boolean
  /** 还没入场（旅行者）：这格空着；entering：这一格入场，线从中间开始 */
  absent?: boolean; entering?: boolean
  /** 点开的那个人这个阶段对这一行的人做了什么 */
  rel?: Rel
}) {
  if (absent) return <td style={{ padding: 0, height: 40, background: night ? dim(4) : undefined }} />
  const death = evs.find((e): e is Extract<SeatEvent, { k: 'death' }> => e.k === 'death')
  const revived = evs.some((e) => e.k === 'revived')
  const after = { alive: death ? false : revived ? true : alive, side: evs.reduce((s, e) => sideAfter(e, s), side) }
  const votes = evs.filter((e): e is Extract<SeatEvent, { k: 'vote' }> => e.k === 'vote')
  const marks: React.ReactNode[] = []
  for (const e of evs) {
    if (e.k === 'nominate') marks.push(<NomPill target={e.target} out={e.out} exile={e.exile} />)
    else if (e.k === 'role' && e.enter) marks.push(<span style={{ width: 9, height: 9, borderRadius: 9, flexShrink: 0, background: sideColor(evs.reduce((s, x) => sideAfter(x, s), side)), boxShadow: ring }} />)
    else if (e.k === 'role') marks.push(<Diamond color={e.team !== undefined ? teamIdColor(e.team) : 'var(--ink)'} />)
    else if (e.k === 'turned' && !evs.some((x) => x.k === 'role')) marks.push(<Diamond color={sideColor(e.side)} />)
    else if (e.k === 'revived') marks.push(<span style={{ width: 11, height: 11, borderRadius: 11, boxSizing: 'border-box', border: `2.5px solid ${sideColor(after.side)}`, background: 'var(--paper)', boxShadow: ring }} />)
  }
  if (death) marks.push(<DeathDot how={death.how} />)
  return (
    <td style={{ position: 'relative', padding: 0, height: 40, background: rel ? relBg(rel) : night ? dim(4) : undefined }}>
      {entering ? null : <Track alive={alive} side={side} from="0" to="50%" />}
      <Track alive={after.alive} side={after.side} from="50%" to={last ? '6px' : '0'} />
      {marks.length ? (
        <span style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3, padding: '0 3px' }}>
          {marks.map((m, k) => <Fragment key={k}>{m}</Fragment>)}
        </span>
      ) : null}
      {votes.length ? (
        <span style={{ position: 'absolute', left: 0, right: 0, bottom: 4, display: 'flex', justifyContent: 'center', gap: 2 }}>
          {votes.map((v, k) => <VoteDot key={k} dead={v.dead} />)}
        </span>
      ) : null}
    </td>
  )
}

/** 表下面的图例：画出记号，旁边写是什么 */
function Legend() {
  const item = (mark: React.ReactNode, text: string) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>{mark}<span>{text}</span></span>
  )
  const line = (alive: boolean) => <span style={{ width: 16, height: 0, borderTop: alive ? '3px solid var(--townsfolk)' : `1.5px dashed ${dim(35)}` }} />
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 12, rowGap: 6, ...rounded(11.5, 700), color: dim(60) }}>
      {item(<NomPill target={5} out="none" exile={false} />, t('提名 5号'))}
      {item(<NomPill target={5} out="executed" exile={false} />, t('提名的人被处决'))}
      {item(<DeathDot how="night" size={10} />, t('死亡'))}
      {item(<DeathDot how="executed" size={10} />, t('被处决'))}
      {item(<Diamond color="var(--traveler)" size={8} />, t('换角色'))}
      {item(<span style={{ width: 9, height: 9, borderRadius: 9, background: 'var(--townsfolk)' }} />, t('旅行者入场'))}
      {item(<span style={{ display: 'inline-flex', gap: 2 }}><VoteDot /><VoteDot dead /></span>, t('投票、死人票'))}
      {item(<span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>{line(true)}{line(false)}</span>, t('活着、死后'))}
    </div>
  )
}

/**
 * 全场表现：一张表：每人一行（按阵营分两组，赢的一边写“获胜”），每个阶段一格；
 * 点一行在表下面看这个人的时间线。still：存图用（不能滑、不能点），表格挤进宽度里
 */
export function EveryoneTable({ final, me, names, still }: { final: FinalInfo; me: number; names?: string[]; still?: boolean }) {
  const cards = (final.game as { playersAssignedCharacters?: { name?: string; team?: string }[] } | null)?.playersAssignedCharacters ?? []
  const seats = Math.max(cards.length, final.roles?.length ?? 0)
  const perfs = useMemo(() => Array.from({ length: seats }, (_, i) => seatPerf(final.game, i, final.roles)), [final, seats])
  const timeline = useMemo(() => timelineOf(final.game), [final])
  const tl = timeline.phases
  const [open, setOpen] = useState<number>(me)
  if (!seats) return null
  const who = (i: number) => {
    const nick = names?.[i]?.trim()
    return nick ? t('{n}号 {name}', { n: i + 1, name: nick }) : t('{n}号', { n: i + 1 })
  }
  const deaths = perfs.map((p, i) => deathOf(p, tl, i))
  const evilOf = (i: number) => final.roles?.[i]?.evil ?? isEvilTeam(cards[i]?.team ?? '')
  const mvps = new Set(final.mvp?.winners ?? [])
  const refOf = whoOf(final)

  /** 每个人每个阶段开始时活没活着、是哪边：开局按开局的牌和阵营标记，之后跟着换阵营、换角色变 */
  const lanes = (i: number) => {
    let side: 'good' | 'evil' = timeline.start[i] ?? (evilOf(i) ? 'evil' : 'good')
    let alive = true
    return tl.map((ph) => {
      const at = { alive, side }
      for (const e of ph.seats[i] ?? []) {
        if (e.k === 'death') alive = false
        if (e.k === 'revived') alive = true
        side = sideAfter(e, side)
      }
      return at
    })
  }
  const cols = tl.length + 1
  // 点开的那个人和谁有关：夜里选了谁，白天提名了谁、投给了谁（“座位下标:第几个阶段” → 关系，一格几种都有时按 REL_ORDER 挑）
  const rel = new Map<string, Rel>(), relRows = new Map<number, Rel>()
  const better = (a: Rel | undefined, b: Rel) => (a && REL_ORDER.indexOf(a) <= REL_ORDER.indexOf(b) ? a : b)
  if (!still && open >= 0) {
    tl.forEach((ph, k) => {
      for (const e of ph.seats[open] ?? []) {
        const kind: Rel | null = e.k === 'pick' || e.k === 'nominate' || e.k === 'vote' ? e.k : null
        if (!kind) continue
        const to = e.k === 'pick' ? e.seats : e.k === 'nominate' || e.k === 'vote' ? [e.target] : []
        for (const n of to) {
          if (n < 1 || n > seats || n - 1 === open) continue
          rel.set(`${n - 1}:${k}`, better(rel.get(`${n - 1}:${k}`), kind))
          relRows.set(n - 1, better(relRows.get(n - 1), kind))
        }
      }
    })
  }
  const relKinds = REL_ORDER.filter((r) => [...rel.values()].includes(r))

  const row = (i: number) => {
    const role = final.roles?.[i]
    const roleName = role?.name ?? cards[i]?.name ?? ''
    const team = role?.team ?? cards[i]?.team ?? ''
    const nick = names?.[i]?.trim()
    const on = !still && open === i
    return (
      <tr key={i} onClick={still ? undefined : () => setOpen(open === i ? -1 : i)} style={{ cursor: still ? undefined : 'pointer', background: on ? dim(9) : 'transparent' }}>
        <td style={{ padding: '0 8px 0 2px', position: still ? undefined : 'sticky', left: 0, background: 'var(--paper)', zIndex: 2, maxWidth: 100, boxShadow: on ? `inset 0 0 0 999px ${dim(9)}` : undefined }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span style={{
              ...rounded(11, 900), letterSpacing: 0, width: 20, height: 20, borderRadius: 10, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              background: i === me ? 'var(--ink)' : relRows.has(i) ? relBg(relRows.get(i)!) : 'transparent', color: i === me ? 'var(--paper)' : 'var(--ink)', border: `1.8px solid ${i === me ? 'var(--ink)' : relRows.has(i) ? REL_COLOR[relRows.get(i)!] : dim(25)}`,
            }}>{i + 1}</span>
            <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.15 }}>
              <span style={{ ...rounded(12.5, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: !nick && team ? inkOf(team) : undefined }}>
                {nick || roleName}
              </span>
              {nick && roleName ? <span style={{ ...rounded(11, 800), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: team ? inkOf(team) : dim(60) }}>{roleName}</span> : null}
            </span>
          </div>
        </td>
        {(() => {
          const at = lanes(i), from = timeline.enter[i] ?? 0
          return tl.map((ph, k) => <Lane key={k} evs={ph.seats[i] ?? []} alive={at[k].alive} side={at[k].side} night={ph.night} last={k === tl.length - 1} absent={k < from} entering={from > 0 && k === from} rel={rel.get(`${i}:${k}`)} />)
        })()}
      </tr>
    )
  }

  const group = (evil: boolean) => {
    const ids = Array.from({ length: seats }, (_, i) => i).filter((i) => evilOf(i) === evil)
    if (!ids.length) return null
    const won = final.winner === (evil ? 'evil' : 'good')
    return (
      <Fragment key={String(evil)}>
        <tr>
          <td colSpan={cols} style={{ padding: '10px 2px 2px' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, position: still ? undefined : 'sticky', left: 2 }}>
              <span style={{ ...rounded(13, 900), color: inkOf(evil ? 'demon' : 'townsfolk') }}>{evil ? t('邪恶阵营') : t('善良阵营')}</span>
              <span style={{ ...rounded(12, 700), color: dim(55) }}>{t('{n} 人', { n: ids.length })}</span>
              {won ? <span style={{ ...rounded(11.5, 900), padding: '1px 8px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)' }}>{t('获胜')}</span> : null}
            </span>
          </td>
        </tr>
        {ids.map(row)}
      </Fragment>
    )
  }

  const openRole = open >= 0 ? refOf(open + 1) : null
  return (
    <>
      <div style={{ overflowX: still ? 'visible' : 'auto', margin: '0 -4px', padding: '0 4px', WebkitOverflowScrolling: 'touch' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: still ? undefined : 100 + tl.reduce((w, ph) => w + (ph.night ? 26 : 40), 0) }}>
          <thead>
            <tr>
              <th style={{ position: still ? undefined : 'sticky', left: 0, background: 'var(--paper)', zIndex: 1 }} />
              {tl.map((ph, k) => (
                <th key={k} style={{ ...rounded(11, 900), letterSpacing: 0, color: ph.night ? dim(45) : dim(75), padding: '4px 0', whiteSpace: 'nowrap', minWidth: still ? 0 : ph.night ? 26 : 40, background: ph.night ? dim(4) : undefined, borderRadius: '8px 8px 0 0' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>{ph.night ? <Moon size={10} strokeWidth={3} /> : <Sun size={11} strokeWidth={3} />}{ph.n}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {final.winner === 'evil' ? <>{group(true)}{group(false)}</> : <>{group(false)}{group(true)}</>}
          </tbody>
        </table>
      </div>
      <Legend />
      {relKinds.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4, ...rounded(12, 800), color: dim(60) }}>
          <span>{t('{n}号', { n: open + 1 })}</span>
          {relKinds.map((r) => (
            <span key={r} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 14, height: 10, borderRadius: 3, background: relBg(r), flexShrink: 0 }} />
              {r === 'pick' ? t('夜里选了') : r === 'nominate' ? t('提名了##图例') : t('投票给')}
            </span>
          ))}
        </div>
      ) : null}
      {!still && open >= 0 && open < seats ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 10px 12px', borderRadius: 12, background: dim(6) }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
            <span style={{ ...rounded(14, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{who(open)}</span>
            {openRole?.name ? <span style={{ ...rounded(13, 800), color: openRole.team ? inkOf(openRole.team) : dim(60), whiteSpace: 'nowrap' }}>{perfs[open].startRole ? `${perfs[open].startRole} → ` : ''}{openRole.name}</span> : null}
            <span style={{ ...rounded(12, 800), color: dim(60), marginLeft: 'auto', whiteSpace: 'nowrap' }}>{shortFateText(deaths[open].how, deaths[open].n)}</span>
          </div>
          <Chips tags={highlights(perfs[open], mvps.has(open))} />
          <SeatStory tl={tl} seat={open} who={refOf} />
        </div>
      ) : !still ? <div style={{ ...rounded(12.5, 700), color: dim(55) }}>{t('点一行，看这个人每一天做了什么')}</div> : null}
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
      {shown === 'mine' && mine ? <Mine perf={mine} role={role} final={final} seat={seat} /> : final ? <EveryoneTable final={final} me={seat} names={names} /> : null}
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
