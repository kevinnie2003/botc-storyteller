// 账号页里的战绩：总览（胜率圈、连胜、最近十局）、阵营和角色类型、成就、我的表现（提名投票、怎么死的、MVP）、
// 常玩的角色、常一起玩的人、剧本、说书人战绩、对局列表（存了复盘的能点开）。统计在 stats.ts
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Crown, Eye, EyeOff, Star } from 'lucide-react'
import type { AchievementNote, HostedGame, PlayRecord } from '../net/protocol'
import { counted, fetchHosted, fetchPlays, setHideStats, setHostedHidden, useAccount } from '../net/account'
import { showAlert } from '../ui/Alert'
import { useBackLayer } from '../ui/backLayer'
import { CachedImage } from '../ui/CachedImage'
import { ShareStatsButton } from './ShareStats'
import { rounded, STChoice } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { LoadState } from '../ui/LoadState'
import { teamColor, inkOf as colorInk } from '../game/teams'
import { isEnglish, locale, t } from '../i18n'
import { hostedStats, playStats, TEAMS, winRate, type HostedStats, type MateTally, type PlayStats, type RoleTally, type Tally } from './stats'
import { AchievementDetail } from './AchievementDetail'
import { LazyAvatar } from './LazyAvatar'
import { badgeFace, rareRing, teamRank } from './badgeLook'
import { achievements, ACHIEVEMENTS, BADGES, gameAchievements, hostGameAchievements, isRare, toNotes, type Achievement, type BadgeInfo, type Category } from './achievements'
import { useCompact } from '../ui/compact'
import { BadgeGlyph } from './badgeIcons'

/** 带过的局点开看这一局的记录：和说书记录里的“复盘”是同一个页面，用到才下载 */
const ReviewView = lazy(() => import('../ai/ReviewView').then((m) => ({ default: m.ReviewView })))

const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`
const card: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 12, padding: 14, minWidth: 0,
  background: 'var(--paper)', borderRadius: 18, border: '1px solid var(--line)',
}
const heading: React.CSSProperties = { ...rounded(20, 900) }
const label: React.CSSProperties = { ...rounded(13, 700), color: dim(60) }
/** 文字用的阵营色：深色模式下恶魔的底色太暗，字用 demonInk */
const inkOf = (evil: boolean) => (evil ? 'var(--demonInk)' : 'var(--ink)')
const TEAM_NAMES: Record<string, string> = {
  townsfolk: '镇民', outsider: '外来者', minion: '爪牙', demon: '恶魔', traveler: '旅行者', // i18n-ignore 显示时再 t()
}

/** 战绩里点开的一局，带上全部战绩（算那一局达成的成就） */
export interface OpenPlay { play: PlayRecord; plays: PlayRecord[]; hosted: HostedGame[] }

/** 不想看战绩的人可以隐藏（记在账号上）：账号页只留一张“已隐藏”的卡片，结算页不显示这局的成就。战绩照样记，打开就能看 */
export function StatsView({ onOpen, onAchievements }: { onOpen: (o: OpenPlay) => void; onAchievements: (list: Achievement[]) => void }) {
  const hidden = useAccount((s) => !!s.user?.hideStats)
  return hidden ? <HiddenStats /> : <ShownStats onOpen={onOpen} onAchievements={onAchievements} />
}

function toggleHidden(hide: boolean, setBusy: (b: boolean) => void) {
  setBusy(true)
  setHideStats(hide)
    .catch((e: Error) => showAlert({ title: t('修改失败'), message: e.message, buttons: [{ label: t('好') }] }))
    .finally(() => setBusy(false))
}

const smallPill: React.CSSProperties = {
  ...rounded(13, 800), display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 11px', borderRadius: 999,
  border: `2px solid ${dim(35)}`, color: dim(65), flexShrink: 0,
}

function HiddenStats() {
  const [busy, setBusy] = useState(false)
  return (
    <Section title={t('我的战绩')}>
      <div style={{ ...card, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <EyeOff size={30} strokeWidth={2.2} style={{ flexShrink: 0, color: dim(55) }} />
        <div style={{ flex: 1, minWidth: 0, lineHeight: 1.4 }}>
          <div style={rounded(17, 900)}>{t('战绩已隐藏')}</div>
          <div style={{ ...rounded(13), color: dim(60) }}>{t('结算页也不显示成就。战绩照样记着，想看随时打开。')}</div>
        </div>
      </div>
      <div style={{ display: 'flex' }}>
        <STChoice selected={false} disabled={busy} onClick={() => toggleHidden(false, setBusy)}>
          <span style={{ ...rounded(16, 800), display: 'inline-flex', alignItems: 'center', gap: 6 }}><Eye size={18} strokeWidth={2.4} />{t('显示战绩')}</span>
        </STChoice>
      </div>
    </Section>
  )
}

function ShownStats({ onOpen, onAchievements }: { onOpen: (o: OpenPlay) => void; onAchievements: (list: Achievement[]) => void }) {
  const [busy, setBusy] = useState(false)
  const hide = (
    <button style={smallPill} disabled={busy} onClick={() => toggleHidden(true, setBusy)}>
      <EyeOff size={14} strokeWidth={2.4} />{t('隐藏')}
    </button>
  )
  const [plays, setPlays] = useState<PlayRecord[] | null>(null)
  const [hosted, setHosted] = useState<HostedGame[] | null>(null)
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let alive = true
    const load = () => {
      fetchPlays().then((p) => { if (alive) setPlays(p) }).catch((e: Error) => { if (alive) setError(e.message) })
      // 说书人战绩取不到就不显示，不报错
      fetchHosted().then((h) => { if (alive) setHosted(h) }).catch(() => { if (alive) setHosted([]) })
    }
    load()
    // 设了不计入战绩、恢复计入：重新读
    window.addEventListener('plays-changed', load)
    return () => { alive = false; window.removeEventListener('plays-changed', load) }
  }, [tries])
  const box = (body: React.ReactNode) => (
    <Section title={t('我的战绩')} action={hide}><div style={card}>{body}</div></Section>
  )
  if (!plays || !hosted) return box(<LoadState compact error={plays ? '' : error} onRetry={() => { setError(''); setTries((n) => n + 1) }} />)
  return (
    <StatsBody
      plays={plays} hosted={hosted} title={t('我的战绩')} onOpen={onOpen} onAchievements={onAchievements}
      action={(s, list) => <div style={{ display: 'flex', gap: 8 }}><ShareStatsButton s={s} list={list} style={smallPill} />{hide}</div>}
      empty={box(<div style={{ ...rounded(15), color: dim(60), lineHeight: 1.5 }}>{t('还没有战绩。登录后入座，游戏结束时会记下你的角色和输赢。')}</div>)}
    />
  )
}

/**
 * 战绩的各节：自己的（账号页）和好友的（好友页，friend）共用。
 * 好友的不列“常一起玩的人”、说书人的对局列表（能设不计入），对局也点不开
 */
export function StatsBody({ plays, hosted, title, action, empty, onOpen, onAchievements, friend = false }: {
  plays: PlayRecord[]
  hosted: HostedGame[]
  title: string
  action?: (s: PlayStats, list: Achievement[]) => React.ReactNode
  empty: React.ReactNode
  onOpen?: (o: OpenPlay) => void
  onAchievements: (list: Achievement[]) => void
  friend?: boolean
}) {
  // 说书人战绩不算设了不计入的局
  const mine = plays, ran = counted(hosted)
  const s = mine.length ? playStats(mine) : null
  const h = ran.length ? hostedStats(ran) : null
  const list = s || h?.finished ? achievements(s ?? playStats([]), h, mine) : []
  return (
    <>
      {s ? (
        <Section title={title} action={action?.(s, list)}>
          <Overview s={s} />
          <Sides s={s} />
        </Section>
      ) : empty}
      {list.length ? <Badges list={list} onAll={() => onAchievements(list)} /> : null}
      {s?.perf.games ? <Perf s={s} /> : null}
      {s ? <Roles roles={s.roles} /> : null}
      {!friend && s?.mates.length ? <Mates mates={s.mates} /> : null}
      {s && s.byScript.length > 1 ? <Scripts s={s} /> : null}
      {h ? <Hosted h={h} /> : null}
      {!friend && hosted.length ? <HostedGames list={hosted} /> : null}
      {plays.length ? <Games plays={plays} onOpen={onOpen ? (play) => onOpen({ play, plays: mine, hosted: ran }) : undefined} /> : null}
    </>
  )
}

export function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
      {action ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}><div style={heading}>{title}</div>{action}</div>
      ) : <div style={heading}>{title}</div>}
      {children}
    </div>
  )
}

/** 胜率圈 */
/** 胜率圈：善良赢的一段用镇民蓝、邪恶赢的一段用恶魔红，接着画 */
function Ring({ s, size = 104 }: { s: PlayStats; size?: number }) {
  const pct = winRate(s)
  const stroke = 17
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const parts = [{ n: s.good.wins, color: 'var(--townsfolk)' }, { n: s.evil.wins, color: 'var(--demon)' }]
  let at = 0
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)', display: 'block' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={dim(14)} strokeWidth={stroke} />
        {parts.map((p, i) => {
          const len = s.games ? (c * p.n) / s.games : 0
          const el = len ? <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={stroke} strokeDasharray={`${len} ${c}`} strokeDashoffset={-at} /> : null
          at += len
          return el
        })}
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', lineHeight: 1.05 }}>
        <span style={rounded(26, 900)}>{pct}%</span>
        <span style={label}>{t('胜率')}</span>
      </div>
    </div>
  )
}

function Overview({ s }: { s: PlayStats }) {
  const fact = (value: string, name: string) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...rounded(22, 900), lineHeight: 1.1 }}>{value}</div>
      <div style={label}>{name}</div>
    </div>
  )
  const streak = s.streak > 0 ? t('{n} 连胜', { n: s.streak }) : t('{n} 连败', { n: -s.streak })
  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <Ring s={s} />
        <div style={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 12px' }}>
          {fact(String(s.games), t('总场次'))}
          {fact(`${s.wins} / ${s.games - s.wins}`, t('胜 / 负'))}
          {fact(String(s.bestStreak), t('最长连胜'))}
          {fact(String(s.scripts), t('玩过的剧本'))}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={label}>{t('最近 {n} 局', { n: s.recent.length })}</span>
          <span style={{ flex: 1 }} />
          <span style={{ ...rounded(13, 800), color: dim(70) }}>{t('现在：{streak}', { streak })}</span>
        </div>
        <div style={{ display: 'flex', gap: 5 }}>
          {s.recent.map((win, i) => (
            <span key={i} style={{
              flex: '1 1 0', maxWidth: 30, height: 26, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', ...rounded(13, 900),
              background: win ? 'var(--ink)' : 'var(--panel2)', color: win ? 'var(--paper)' : dim(55), border: `2px solid ${win ? 'var(--ink)' : dim(30)}`,
            }}>{win ? t('胜') : t('负')}</span>
          ))}
        </div>
      </div>
    </div>
  )
}

/** 一条横条：底是浅灰，按比例填颜色 */
function Bar({ pct, color, height = 10 }: { pct: number; color: string; height?: number }) {
  return (
    <div style={{ height, borderRadius: height, background: dim(12), overflow: 'hidden' }}>
      <div style={{ width: `${pct}%`, height: '100%', borderRadius: height, background: color }} />
    </div>
  )
}

/** 善良、邪恶各自的胜率，下面是各角色类型玩了几局、活到最后的比例 */
function Sides({ s }: { s: PlayStats }) {
  const side = (name: string, tally: Tally, color: string) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ ...rounded(17, 900), color }}>{name}</span>
        <span style={label}>{t('{n} 局', { n: tally.games })}</span>
        <span style={{ flex: 1 }} />
        <span style={rounded(15, 800)}>{tally.games ? t('胜率 {pct}%', { pct: winRate(tally) }) : '—'}</span>
      </div>
      <Bar pct={winRate(tally)} color={color} />
    </div>
  )
  const teams = TEAMS.filter((k) => s.byTeam[k].games > 0)
  return (
    <div style={card}>
      {side(t('善良'), s.good, 'var(--townsfolk)')}
      {side(t('邪恶'), s.evil, 'var(--demonInk)')}
      {teams.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {teams.map((k) => (
            <span key={k} style={{ ...rounded(13, 800), padding: '4px 10px', borderRadius: 999, border: `2px solid ${teamColor(k)}`, color: k === 'demon' ? 'var(--demonInk)' : teamColor(k) }}>
              {t(TEAM_NAMES[k])} {t('{n} 局', { n: s.byTeam[k].games })}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** 角色图标：没记图标的（以前的战绩）用名字第一个字 */
function RoleIcon({ role, size }: { role: Pick<RoleTally, 'role' | 'icon' | 'team' | 'evil'>; size: number }) {
  if (role.icon) return <CachedImage url={role.icon} size={size} style={{ flexShrink: 0 }} />
  const ink = colorInk(role.team ? teamColor(role.team) : role.evil ? 'var(--demon)' : 'var(--townsfolk)')
  return (
    <span style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: `color-mix(in srgb, ${ink} 15%, var(--paper))`, color: ink, ...rounded(size * 0.42, 900),
    }}>{[...role.role][0] ?? '?'}</span>
  )
}

function Roles({ roles }: { roles: RoleTally[] }) {
  const [all, setAll] = useState(false)
  const shown = all ? roles : roles.slice(0, 6)
  return (
    <Section title={t('常玩的角色')}>
      <div style={card}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 10 }}>
          {shown.map((r) => (
            <div key={r.role} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, minWidth: 0, textAlign: 'center' }}>
              <RoleIcon role={r} size={52} />
              <span style={{ ...rounded(15, 900), color: inkOf(r.evil), maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.role}</span>
              <span style={label}>{t('{n} 局 · 赢 {w}', { n: r.games, w: r.wins })}</span>
            </div>
          ))}
        </div>
        {roles.length > 6 ? (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <STChoice selected={false} onClick={() => setAll(!all)}>
              <span style={rounded(15, 800)}>{all ? t('收起') : t('全部 {n} 个角色', { n: roles.length })}</span>
            </STChoice>
          </div>
        ) : null}
      </div>
    </Section>
  )
}

function Scripts({ s }: { s: PlayStats }) {
  return (
    <Section title={t('剧本##战绩')}>
      <div style={card}>
        {s.byScript.slice(0, 5).map((x) => (
          <div key={x.name} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
              <span style={{ ...rounded(16, 900), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.name}</span>
              <span style={{ ...rounded(13, 700), color: dim(65), flexShrink: 0 }}>{t('{n} 局 · 胜率 {pct}%', { n: x.games, pct: winRate(x) })}</span>
            </div>
            <Bar pct={winRate(x)} color="var(--ink)" height={8} />
          </div>
        ))}
      </div>
    </Section>
  )
}

function Games({ plays, onOpen }: { plays: PlayRecord[]; onOpen?: (p: PlayRecord) => void }) {
  const [all, setAll] = useState(false)
  const shown = all ? plays : plays.slice(0, 10)
  return (
    <Section title={t('对局')}>
      <div style={{ ...card, gap: 0, padding: '4px 14px' }}>
        {shown.map((p, i) => {
          const row = (
            <>
              <RoleIcon role={{ role: p.role || t('未知角色'), icon: p.icon, team: p.team, evil: p.evil }} size={40} />
              <div style={{ flex: 1, minWidth: 0, lineHeight: 1.3, textAlign: 'left' }}>
                <div style={{ ...rounded(16, 900), color: inkOf(p.evil), display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.role || t('未知角色')}</span>
                  {/* 同桌玩家评选的 MVP */}
                  {p.peerMvp ? <Crown size={15} strokeWidth={2.6} aria-label={t('玩家评选 MVP')} style={{ flexShrink: 0, color: 'var(--ink)' }} /> : null}
                </div>
                <div style={{ ...rounded(12, 600), color: dim(60), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {p.playName || t('无名剧本')} · {t('{n} 人', { n: p.playerCount })} · {new Date(p.endedAt).toLocaleDateString(locale, { month: 'numeric', day: 'numeric' })}
                </div>
              </div>
              <span style={{
                ...rounded(14, 900), minWidth: 34, padding: '3px 8px', borderRadius: 999, textAlign: 'center', flexShrink: 0,
                background: p.win ? 'var(--ink)' : 'var(--panel2)', color: p.win ? 'var(--paper)' : dim(60), border: `2px solid ${p.win ? 'var(--ink)' : dim(30)}`,
              }}>{p.win ? t('胜') : t('负')}</span>
              {/* 存了复盘的才能点开（以前记的没有），没有的留出同样的位置对齐 */}
              {onOpen ? <span style={{ width: 16, flexShrink: 0, display: 'flex', color: dim(45) }}>{p.detail ? <SFIcon name="chevron.right" size={16} weight="bold" /> : null}</span> : null}
            </>
          )
          const line: React.CSSProperties = {
            display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', width: '100%', color: 'var(--ink)',
            borderTop: i ? `1.5px solid ${dim(14)}` : 'none',
          }
          return p.detail && onOpen
            ? <button key={p.gameId} onClick={() => onOpen(p)} style={line}>{row}</button>
            : <div key={p.gameId} style={line}>{row}</div>
        })}
        {!all && plays.length > 10 ? (
          <button onClick={() => setAll(true)} style={{ ...rounded(15, 800), padding: '12px 0', borderTop: `1.5px solid ${dim(14)}`, color: 'var(--ink)' }}>
            {t('显示全部 {n} 局', { n: plays.length })}
          </button>
        ) : null}
      </div>
    </Section>
  )
}

/**
 * 说书人带过的局（同步上来的存档）：每局可以设成不计入说书人战绩，比如别人发来查问题的存档。
 * 默认收起，只写几局；展开后每行一个开关，点这一行看这一局的记录（和说书记录里的“复盘”一样，2026-12-20 用户要的）
 */
function HostedGames({ list }: { list: HostedGame[] }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState('')
  const [reviewing, setReviewing] = useState('')
  useBackLayer(!!reviewing, () => setReviewing(''))
  const [opening, setOpening] = useState('')
  // 存档在本机（IndexedDB）里才看得了；这台设备还没同步下来的先同步一次
  const view = async (g: HostedGame) => {
    setOpening(g.id)
    try {
      const { archiveLoad } = await import('../game/persistence')
      if (!await archiveLoad(g.id).catch(() => null)) {
        const { syncNow } = await import('../game/cloudSync')
        await syncNow().catch(() => {})
      }
      setReviewing(g.id)
    } finally {
      setOpening('')
    }
  }
  const toggle = async (g: HostedGame) => {
    setBusy(g.id)
    try {
      await setHostedHidden(g.id, !g.hidden)
      window.dispatchEvent(new Event('plays-changed'))
    } catch (e) {
      showAlert({ title: t('修改失败'), message: (e as Error).message, buttons: [{ label: t('好') }] })
    }
    setBusy('')
  }
  const hiddenCount = list.filter((g) => g.hidden).length
  return (
    <Section title={t('带过的局')}>
      <div style={{ ...card, gap: 0, padding: '4px 14px' }}>
        {open ? list.map((g, i) => (
          <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: i ? `1.5px solid ${dim(14)}` : 'none', opacity: g.hidden ? 0.55 : 1 }}>
            <button
              onClick={() => { void view(g) }} disabled={!!opening} aria-label={t('看“{name}”的记录', { name: g.playName || t('无名剧本') })}
              style={{ flex: 1, minWidth: 0, lineHeight: 1.3, display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', color: 'var(--ink)', opacity: opening === g.id ? 0.5 : 1 }}
            >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ ...rounded(15.5, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.playName || t('无名剧本')}</div>
              <div style={{ ...rounded(12, 600), color: dim(60) }}>
                {t('{n} 人', { n: g.players })} · {new Date(g.savedAt).toLocaleDateString(locale, { month: 'numeric', day: 'numeric' })}
                {g.winner ? ` · ${g.winner === 'good' ? t('善良胜') : t('邪恶胜')}` : ` · ${t('没结束')}`}
              </div>
            </div>
            <SFIcon name="chevron.right" size={14} weight="bold" color={dim(40)} />
            </button>
            <button disabled={busy === g.id} onClick={() => { void toggle(g) }} style={{ ...smallPill, opacity: busy === g.id ? 0.5 : 1 }}>
              {g.hidden ? t('恢复计入') : t('不计入')}
            </button>
          </div>
        )) : null}
        <button onClick={() => setOpen(!open)} style={{ ...rounded(15, 800), padding: '12px 0', borderTop: open ? `1.5px solid ${dim(14)}` : 'none', color: 'var(--ink)' }}>
          {open ? t('收起') : hiddenCount ? t('{n} 局，{h} 局不计入', { n: list.length, h: hiddenCount }) : t('{n} 局，点开看记录、设不计入', { n: list.length })}
        </button>
      </div>
      {reviewing ? <Suspense fallback={null}><ReviewView open onClose={() => setReviewing('')} gameID={reviewing} /></Suspense> : null}
    </Section>
  )
}

/** 一个数字加说明，sub 是下面一行小字 */
function Fact({ value, name, sub }: { value: string; name: string; sub?: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...rounded(22, 900), lineHeight: 1.1 }}>{value}</div>
      <div style={label}>{name}</div>
      {sub ? <div style={{ ...rounded(12, 600), color: dim(50) }}>{sub}</div> : null}
    </div>
  )
}
const one = (n: number) => (Math.round(n * 10) / 10).toLocaleString(locale)

/** 名字里有没有 11 个字母以上的英文单词 */
export const longWord = (name: string) => name.split(/[\s-]+/).some((w) => w.length >= 11 && /^[A-Za-z]+$/.test(w))

/** 这个成就现在显示哪一级（还没达成的显示第一级）；不分级的就是它自己 */
export const badgeOf = (a: Achievement): { now: BadgeInfo; tiers: readonly BadgeInfo[] } | null => {
  const b = BADGES[a.id]
  if (!b) return null
  const tiers = Array.isArray(b) ? b : [b]
  return { now: tiers[Math.max(0, Math.min(a.level, tiers.length) - 1)], tiers }
}

/**
 * 一个成就徽章：达成的实心，没达成的虚线框；能多次达成的右下角写次数；分级的名字下面有几个点表示到了第几级，
 * 后面写到下一级的进度。note 写在名字下面（结算页用，换掉进度）。点一下看详情（AchievementDetail）
 */
export function Badge({ a, note, count = true }: { a: Achievement; note?: string; count?: boolean }) {
  const [open, setOpen] = useState(false)
  const b = badgeOf(a)
  if (!b) return null
  const icon = b.now.icon
  const sub = note ?? (a.level < a.levels ? `${a.have}/${a.need}` : '')
  const rare = isRare(a.id, a.level)
  const ring = rareRing(a.id, a.level, a.done, 2.5, 2)
  return (
    <button onClick={() => setOpen(true)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, minWidth: 0, color: 'var(--ink)' }}>
      <span style={{
        position: 'relative', width: 48, height: 48, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        ...badgeFace(a.id, a.level, a.levels, a.done, 2.5),
      }}>
        {ring ? <span style={ring} /> : null}
        <BadgeGlyph name={icon} size={24} />
        {/* 稀有的左上角一颗星（还没达成的淡一点） */}
        {rare ? (
          <span aria-label={t('稀有')} style={{
            position: 'absolute', left: -6, top: -5, width: 20, height: 20, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'var(--fabled)', color: '#000', border: '2px solid var(--paper)', opacity: a.done ? 1 : 0.6,
          }}><Star size={11} strokeWidth={2.5} fill="currentColor" /></span>
        ) : null}
        {/* 能多次达成的写次数 */}
        {count && a.times && a.times > 1 ? (
          <span style={{
            position: 'absolute', right: -8, bottom: -5, minWidth: 22, padding: '1px 5px', borderRadius: 999,
            background: 'var(--paper)', color: 'var(--ink)', border: '1px solid var(--line)', ...rounded(11.5, 900), lineHeight: 1.2, textAlign: 'center',
          }}>×{a.times}</span>
        ) : null}
      </span>
      {/* 英文名里有长单词（Sharpshooter、Shapeshifter）时字小一点，不然在单词中间断开 */}
      <span style={{ ...rounded(longWord(b.now.name()) ? 10.5 : 12.5, 900), color: a.done ? 'var(--ink)' : dim(50), maxWidth: '100%', textAlign: 'center', lineHeight: 1.15, overflowWrap: 'break-word' }}>{b.now.name()}</span>
      {a.levels > 1 || sub ? (
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: -3, ...rounded(11, 700), color: dim(45) }}>
          {a.levels > 1 ? (
            <span style={{ display: 'flex', gap: 2 }} aria-label={`${a.level}/${a.levels}`}>
              {Array.from({ length: a.levels }, (_, i) => (
                <span key={i} style={{ width: 5, height: 5, borderRadius: '50%', background: i < a.level ? 'var(--ink)' : dim(25) }} />
              ))}
            </span>
          ) : null}
          {sub}
        </span>
      ) : null}
      {open ? <AchievementDetail a={a} now={b.now} tiers={b.tiers} onClose={() => setOpen(false)} /> : null}
    </button>
  )
}

const SHOWN_BADGES = 8
/** 成就按达成的在前（稀有的排最前，2026-12-12 用户要的）、没达成的按进度排 */
const rareFirst = (x: Achievement, y: Achievement) => Number(isRare(y.id, y.level)) - Number(isRare(x.id, x.level))
const sortBadges = (list: Achievement[]) => list
  .map((a, i) => ({ a, i }))
  .sort((x, y) => Number(y.a.done) - Number(x.a.done) || (x.a.done ? rareFirst(x.a, y.a) : y.a.have / y.a.need - x.a.have / x.a.need) || x.i - y.i)
  .map((x) => x.a)
  .filter((a) => BADGES[a.id])

/** 账号页里的成就：只放两行，点“全部成就”单独打开一页（成就太多了，放在账号页里一长串） */
function Badges({ list, onAll }: { list: Achievement[]; onAll: () => void }) {
  const sorted = sortBadges(list)
  const done = sorted.filter((a) => a.done).length
  return (
    <Section title={t('成就 {done}/{all}', { done, all: sorted.length })}>
      <div style={card}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '12px 4px' }}>
          {sorted.slice(0, SHOWN_BADGES).map((a) => <Badge key={a.id} a={a} />)}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <STChoice selected={false} onClick={onAll}>
            <span style={{ ...rounded(15, 800), display: 'flex', alignItems: 'center', gap: 4 }}>{t('全部 {n} 个成就', { n: sorted.length })}<SFIcon name="chevron.right" size={13} weight="bold" /></span>
          </STChoice>
        </div>
      </div>
    </Section>
  )
}

/** 成就分类的名字（成就一览文档里用的是 achievements.ts 的 CATEGORIES，不翻） */
const catTitle = (c: Category): string => ({
  games: t('局数和输赢'), roles: t('阵营和角色'), change: t('中途换角色、换阵营'), play: t('表现'),
  length: t('时长和场次'), mvp: 'MVP', mates: t('一起玩的人'), host: t('说书人'),
})[c]
const CAT_OF = new Map(ACHIEVEMENTS.map((d) => [d.id, d.cat]))

/** 阵营和角色这一类再按角色类型分页：-1 是和哪类角色都无关的（千面人、剧本通），0 到 4 是镇民、外来者、爪牙、恶魔、旅行者（badgeLook.ts 的 TEAM_IDS） */
const TEAM_PAGES: { rank: number; title: () => string; color?: string }[] = [
  { rank: -1, title: () => t('综合') },
  { rank: 0, title: () => t('镇民'), color: 'var(--townsfolk)' },
  { rank: 1, title: () => t('外来者'), color: 'var(--outsider)' },
  { rank: 2, title: () => t('爪牙'), color: 'var(--minionInk)' },
  { rank: 3, title: () => t('恶魔'), color: 'var(--demonInk)' },
  { rank: 4, title: () => t('旅行者'), color: 'var(--traveler)' },
]

/** 主网站“我的”和首页里的摘要：几局、胜率、全场 MVP、带过几局，和几枚最好的成就。点开是全部战绩、全部成就。inCard：外面已经是一张卡片，标题也在里面 */
export function StatsSummary({ onOpen, onAchievements, inCard = false }: { onOpen: () => void; onAchievements: (list: Achievement[]) => void; inCard?: boolean }) {
  const hidden = useAccount((s) => !!s.user?.hideStats)
  const [data, setData] = useState<{ plays: PlayRecord[]; hosted: HostedGame[] } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (hidden) return
    let alive = true
    Promise.all([fetchPlays(), fetchHosted().catch(() => [])])
      .then(([plays, hosted]) => { if (alive) setData({ plays, hosted: counted(hosted) }) })
      .catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [hidden])
  const more = (
    <button onClick={onOpen} style={{ ...rounded(14, 700), display: 'flex', alignItems: 'center', gap: 3, color: 'var(--muted)', padding: '4px 0 4px 10px' }}>
      {t('全部战绩')}<SFIcon name="chevron.right" size={13} weight="bold" />
    </button>
  )
  const box: React.CSSProperties = inCard ? { display: 'flex', flexDirection: 'column', minWidth: 0, paddingTop: 6 } : card
  const line = (text: string) => <div style={box}><div style={{ ...rounded(15), color: dim(60), lineHeight: 1.5 }}>{text}</div></div>
  if (hidden) return <Section title={t('我的战绩')} action={more}>{line(t('战绩已隐藏'))}</Section>
  if (error) return <Section title={t('我的战绩')}>{line(error)}</Section>
  if (!data) return <Section title={t('我的战绩')}>{line(t('正在读取…'))}</Section>
  const { plays, hosted } = data
  if (!plays.length && !hosted.length) return <Section title={t('我的战绩')}>{line(t('还没有战绩。登录后入座，游戏结束时会记下你的角色和输赢。'))}</Section>
  const s = playStats(plays)
  const h = hosted.length ? hostedStats(hosted) : null
  const list = achievements(s, h, plays)
  const done = sortBadges(list).filter((a) => a.done)
  const fact = (value: React.ReactNode, name: string) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...rounded(26, 900), lineHeight: 1.1 }}>{value}</div>
      <div style={label}>{name}</div>
    </div>
  )
  return (
    <Section title={t('我的战绩')} action={more}>
      <div style={{ ...box, gap: inCard ? 22 : 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          {plays.length ? <>
            {fact(s.games, t('总场次'))}
            {fact(`${winRate(s)}%`, t('胜率'))}
            {fact(s.peerMvp.mvp, t('全场 MVP'))}
          </> : null}
          {hosted.length ? fact(hosted.length, t('带过的局')) : null}
        </div>
        <button onClick={() => onAchievements(list)} style={{ display: 'flex', alignItems: 'center', gap: 9, color: 'var(--ink)', minWidth: 0 }}>
          {done.slice(0, isEnglish ? 4 : 5).map((a) => {
            const ring = rareRing(a.id, a.level, true, 2, 2)
            return (
              <span key={a.id} style={{ position: 'relative', width: 38, height: 38, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', ...badgeFace(a.id, a.level, a.levels, true, 2) }}>
                {ring ? <span style={ring} /> : null}
                <BadgeGlyph name={badgeOf(a)!.now.icon} size={19} />
              </span>
            )
          })}
          <span style={{ ...rounded(14, 700), color: 'var(--muted)', marginLeft: 'auto', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 3 }}>
            {t('成就 {done}/{all}', { done: done.length, all: list.filter((a) => BADGES[a.id]).length })}<SFIcon name="chevron.right" size={13} weight="bold" />
          </span>
        </button>
      </div>
    </Section>
  )
}

/**
 * 全部成就单独一页（从账号页打开，左上角返回）：按分类分页，阵营和角色再按角色类型分页，每页里达成的在前；
 * 两栏最前面都有“全部”，一页里按分类（角色类型）分段列出。下面可以只看达成的、没达成的、稀有的
 */
export function AchievementsPage({ list, onBack }: { list: Achievement[]; onBack: () => void }) {
  const compact = useCompact()
  const [filter, setFilter] = useState<'all' | 'done' | 'todo' | 'rare'>('all')
  const [cat, setCat] = useState<'all' | Category>('all')
  const [team, setTeam] = useState<'all' | number>('all')
  const scroller = useRef<HTMLDivElement>(null)
  const sorted = sortBadges(list)
  const done = sorted.filter((a) => a.done).length
  const cats = [...new Set(ACHIEVEMENTS.map((d) => d.cat))]
  const ofCat = (c: Category) => sorted.filter((a) => CAT_OF.get(a.id) === c)
  const ofTeam = (rank: number) => ofCat('roles').filter((a) => teamRank(a.id) === rank)
  const teams = TEAM_PAGES.filter((p) => ofTeam(p.rank).length)
  const keep = (a: Achievement) => filter === 'all' || (filter === 'done' ? a.done : filter === 'todo' ? !a.done : isRare(a.id, a.levels))
  // 这一页要列的段：选了某一类（某个角色类型）就只有一段、不写标题；选“全部”按分类分段，阵营和角色再按角色类型分段
  type Part = { key: string; title?: string; color?: string; all: Achievement[] }
  const teamParts = (prefix: boolean): Part[] => teams.map((p) => ({
    key: `roles${p.rank}`, title: prefix ? `${catTitle('roles')} · ${p.title()}` : p.title(), color: p.color, all: ofTeam(p.rank),
  }))
  const parts: Part[] = cat === 'all'
    ? cats.flatMap((c) => (c === 'roles' ? teamParts(true) : [{ key: c, title: catTitle(c), all: ofCat(c) }]))
    : cat === 'roles'
      ? team === 'all' ? teamParts(false) : [{ key: 'team', all: ofTeam(team) }]
      : [{ key: cat, all: ofCat(cat) }]
  const shownParts = parts.map((p) => ({ ...p, shown: p.all.filter(keep) })).filter((p) => p.shown.length)
  // 换一页回到最上面
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }) }, [cat, team, filter])
  const pill = (selected: boolean, onClick: () => void, label: string, count: string, color?: string) => (
    <button onClick={onClick} style={{
      ...rounded(14, 800), display: 'flex', alignItems: 'center', gap: 5, padding: '5px 12px', borderRadius: 999, border: '1px solid var(--line)', flexShrink: 0, whiteSpace: 'nowrap',
      background: selected ? 'var(--ink)' : 'var(--panel2)', color: selected ? 'var(--paper)' : 'var(--ink)',
    }}>
      {color ? <span style={{ width: 9, height: 9, borderRadius: '50%', background: color, flexShrink: 0 }} /> : null}
      {label}
      <span style={{ ...rounded(12, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{count}</span>
    </button>
  )
  const tally = (l: Achievement[]) => `${l.filter((a) => a.done).length}/${l.length}`
  const row = { display: 'flex', gap: 8, overflowX: 'auto', flexShrink: 0 } as const
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flexShrink: 0 }}>
        <button
          onClick={onBack}
          style={{ ...rounded(16, 900), display: 'flex', alignItems: 'center', gap: 4, height: 38, padding: '0 14px 0 10px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink)', flexShrink: 0 }}
        >
          <SFIcon name="chevron.left" size={16} weight="bold" />{t('返回')}
        </button>
        <div style={{ ...rounded(compact ? 20 : 26, 900), flex: 1, minWidth: 0 }}>{t('成就')}</div>
        <div style={{ ...rounded(15, 800), color: dim(60), flexShrink: 0 }}>{done}/{sorted.length}</div>
      </div>
      {/* 分类 */}
      <div className="scroll-hidden" style={row}>
        {pill(cat === 'all', () => setCat('all'), t('全部'), tally(sorted))}
        {cats.map((c) => <span key={c} style={{ display: 'contents' }}>{pill(cat === c, () => setCat(c), catTitle(c), tally(ofCat(c)))}</span>)}
      </div>
      {/* 阵营和角色：再按角色类型分 */}
      {cat === 'roles' ? (
        <div className="scroll-hidden" style={row}>
          {pill(team === 'all', () => setTeam('all'), t('全部'), tally(ofCat('roles')))}
          {teams.map((p) => <span key={p.rank} style={{ display: 'contents' }}>{pill(team === p.rank, () => setTeam(p.rank), p.title(), tally(ofTeam(p.rank)), p.color)}</span>)}
        </div>
      ) : null}
      <div className="scroll-hidden" style={{ ...row, gap: 6 }}>
        {(['all', 'done', 'todo', 'rare'] as const).map((k) => (
          <button key={k} onClick={() => setFilter(k)} style={{
            ...rounded(13, 800), padding: '3px 10px', borderRadius: 999, flexShrink: 0, whiteSpace: 'nowrap',
            border: `2px solid ${filter === k ? 'var(--ink)' : dim(30)}`, color: filter === k ? 'var(--ink)' : dim(60),
          }}>{{ all: t('全部'), done: t('已达成'), todo: t('没达成'), rare: t('稀有') }[k]}</button>
        ))}
      </div>
      <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 18, paddingBottom: 30 }}>
        {shownParts.length ? shownParts.map((p) => (
          <div key={p.key} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {p.title ? (
              <div style={{ ...rounded(16, 900), display: 'flex', alignItems: 'center', gap: 6 }}>
                {p.color ? <span style={{ width: 10, height: 10, borderRadius: '50%', background: p.color, flexShrink: 0 }} /> : null}
                {p.title}
                <span style={{ ...rounded(13, 700), color: dim(55) }}>{tally(p.all)}</span>
              </div>
            ) : null}
            <div style={card}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(76px, 1fr))', gap: '14px 4px' }}>
                {p.shown.map((a) => <Badge key={a.id} a={a} />)}
              </div>
            </div>
          </div>
        )) : <div style={{ ...rounded(15, 600), color: dim(55) }}>{t('这里还没有成就')}</div>}
        {/* game-icons.net 的图标是 CC BY 3.0，要署名 */}
        <div style={{ ...rounded(12, 600), color: dim(45), textAlign: 'center', lineHeight: 1.4 }}>{t('成就图标来自 game-icons.net（Lorc、Delapouite 等作者，CC BY 3.0）')}</div>
      </div>
    </>
  )
}

/** 我的表现：MVP（玩家投的为主，AI 评的在下面）、提名投票、怎么死的、每局多长（只算记了表现的局） */
function Perf({ s }: { s: PlayStats }) {
  const P = s.perf
  const per = (n: number) => t('每局 {n}', { n: one(n / P.games) })
  const mvps = s.mvp.win + s.mvp.lose + s.mvp.mvp
  const deaths = [
    { key: 'alive', name: t('活到最后'), n: P.death.alive, color: 'var(--townsfolk)' },
    { key: 'night', name: t('夜里死'), n: P.death.night, color: 'var(--traveler)' },
    { key: 'executed', name: t('被处决'), n: P.death.executed, color: 'var(--demonInk)' },
    { key: 'day', name: t('白天其他死因'), n: P.death.day, color: 'var(--outsider)' },
  ].filter((d) => d.n > 0)
  return (
    <Section title={t('我的表现')}>
      <div style={card}>
        {/* MVP：同桌玩家投的为主（当选次数、MVP 率、得票），下面是 AI 复盘评的 */}
        {s.peerMvp.games ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 14, background: 'var(--ink)', color: 'var(--paper)' }}>
            <Crown size={28} strokeWidth={2.4} />
            <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
              <div style={rounded(17, 900)}>{t('MVP {n} 次', { n: s.peerMvp.mvp })}</div>
              <div style={{ ...rounded(12, 700), opacity: 0.75 }}>{t('同桌玩家评选 {games} 局，共得 {votes} 票', { games: s.peerMvp.games, votes: s.peerMvp.votes })}</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', lineHeight: 1.1, flexShrink: 0 }}>
              <span style={rounded(24, 900)}>{Math.round((s.peerMvp.mvp * 100) / s.peerMvp.games)}%</span>
              <span style={{ ...rounded(12, 700), color: 'color-mix(in srgb, currentColor 75%, transparent)' }}>{t('MVP 率')}</span>
            </div>
          </div>
        ) : null}
        {mvps ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', borderRadius: 14, border: `2px solid ${dim(30)}` }}>
            <Star size={22} strokeWidth={2.4} style={{ color: dim(70) }} />
            <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
              <div style={rounded(15, 900)}>{t('AI 评的 MVP {n} 次', { n: mvps })}</div>
              <div style={{ ...rounded(12, 700), color: dim(60) }}>
                {[s.mvp.win ? t('胜方 {n}', { n: s.mvp.win }) : '', s.mvp.lose ? t('败方 {n}', { n: s.mvp.lose }) : '', s.mvp.mvp ? t('其他 {n}', { n: s.mvp.mvp }) : ''].filter(Boolean).join(' · ')}
              </div>
            </div>
          </div>
        ) : null}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 12px' }}>
          <Fact value={String(P.nominations)} name={t('提名##我的表现')} sub={per(P.nominations)} />
          <Fact value={String(P.nominated)} name={t('被提名')} sub={per(P.nominated)} />
          <Fact value={String(P.votes)} name={t('投票##我的表现')} sub={per(P.votes)} />
          <Fact value={String(P.votedOut)} name={t('投票处决了人')} sub={t('其中恶魔 {n} 次', { n: P.votedDemon })} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={label}>{t('结局')}</span>
          <div style={{ display: 'flex', height: 12, borderRadius: 12, overflow: 'hidden', gap: 2 }}>
            {deaths.map((d) => <div key={d.key} style={{ flex: d.n, background: d.color }} />)}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px' }}>
            {deaths.map((d) => (
              <span key={d.key} style={{ ...rounded(13, 800), display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: d.color }} />
                {d.name} {Math.round((d.n * 100) / P.games)}%
              </span>
            ))}
          </div>
        </div>
        <div style={{ ...rounded(13, 700), color: dim(60) }}>
          {t('平均每局 {d} 天', { d: one(P.days / P.games) })}{P.timed ? ` · ${t('平均 {m} 分钟', { m: Math.round(P.minutes / P.timed) })}` : ''}
          {P.games < s.games ? ` · ${t('按最近 {n} 局算', { n: P.games })}` : ''}
        </div>
      </div>
    </Section>
  )
}

/** 常一起玩的人：同桌也登录了账号的，同阵营、对立时各自的胜率 */
function Mates({ mates }: { mates: MateTally[] }) {
  const [all, setAll] = useState(false)
  const shown = all ? mates : mates.slice(0, 5)
  const part = (name: string, x: Tally) => (x.games ? t('{name} {n} 局赢 {w}', { name, n: x.games, w: x.wins }) : '')
  return (
    <Section title={t('常一起玩的人')}>
      <div style={{ ...card, gap: 0, padding: '4px 14px' }}>
        {shown.map((m, i) => (
          <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i ? `1.5px solid ${dim(14)}` : 'none' }}>
            <LazyAvatar avatar={m.avatar} name={m.name} size={38} />
            <div style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
              <div style={{ ...rounded(16, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</div>
              <div style={{ ...rounded(12, 600), color: dim(60) }}>{[part(t('同阵营'), m.same), part(t('对立'), m.against)].filter(Boolean).join(' · ')}</div>
            </div>
            <span style={{ ...rounded(14, 800), color: dim(70), flexShrink: 0 }}>{t('{n} 局', { n: m.games })}</span>
          </div>
        ))}
        {!all && mates.length > 5 ? (
          <button onClick={() => setAll(true)} style={{ ...rounded(15, 800), padding: '12px 0', borderTop: `1.5px solid ${dim(14)}`, color: 'var(--ink)' }}>
            {t('显示全部 {n} 人', { n: mates.length })}
          </button>
        ) : null}
      </div>
    </Section>
  )
}

/** 说书人战绩：同步上来的存档（带过的局） */
function Hosted({ h }: { h: HostedStats }) {
  const done = h.goodWins + h.evilWins
  return (
    <Section title={t('说书人战绩')}>
      <div style={card}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 12px' }}>
          <Fact value={String(h.finished)} name={t('带完的局')} sub={h.games > h.finished ? t('另有 {n} 局没结束', { n: h.games - h.finished }) : undefined} />
          <Fact value={h.totalMinutes ? t('{n} 小时', { n: one(h.totalMinutes / 60) }) : '—'} name={t('总时长')} />
          <Fact value={h.finished ? one(h.avgPlayers) : '—'} name={t('平均人数')} />
          <Fact value={h.avgMinutes ? t('{n} 分钟', { n: Math.round(h.avgMinutes) }) : '—'} name={t('平均每局')} sub={h.finished ? t('{d} 天', { d: one(h.avgDays) }) : undefined} />
        </div>
        {done ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', ...rounded(14, 900) }}>
              <span style={{ color: 'var(--townsfolk)' }}>{t('善良胜 {n}', { n: h.goodWins })}</span>
              <span style={{ flex: 1 }} />
              <span style={{ color: 'var(--demonInk)' }}>{t('邪恶胜 {n}', { n: h.evilWins })}</span>
            </div>
            <div style={{ display: 'flex', height: 12, borderRadius: 12, overflow: 'hidden', gap: 2 }}>
              {h.goodWins ? <div style={{ flex: h.goodWins, background: 'var(--townsfolk)' }} /> : null}
              {h.evilWins ? <div style={{ flex: h.evilWins, background: 'var(--demonInk)' }} /> : null}
            </div>
          </div>
        ) : null}
        {h.scripts.length ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {h.scripts.slice(0, 4).map((x) => (
              <span key={x.name} style={{ ...rounded(13, 800), padding: '4px 10px', borderRadius: 999, border: `2px solid ${dim(40)}` }}>{x.name} · {t('{n} 局', { n: x.games })}</span>
            ))}
          </div>
        ) : null}
      </div>
    </Section>
  )
}

/**
 * 结算页里这一局达成的成就。只在游戏结束后、这个座位登录了账号时显示（PlayerApp 的 EndView）。
 * 中转先广播结束、再记战绩，所以战绩里还没有这一局就过一会儿再读几次；AI 复盘好了（version 变了）再算一遍，MVP 那时才有
 */
export function EndAchievements({ gameId, version, onList }: { gameId: string; version: number; onList?: (list: AchievementNote[]) => void }) {
  const onListRef = useRef(onList)
  onListRef.current = onList
  const user = useAccount((s) => s.user)
  const [list, setList] = useState<ReturnType<typeof gameAchievements>>([])
  useEffect(() => {
    if (!user || user.hideStats || !gameId) return
    let alive = true, tries = 0, timer = 0
    const run = async () => {
      try {
        const [all, allHosted] = await Promise.all([fetchPlays(), fetchHosted().catch(() => [] as HostedGame[])])
        if (!alive) return
        const plays = all, hosted = counted(allHosted)
        if (!plays.some((p) => p.gameId === gameId)) {
          if (++tries < 6) timer = window.setTimeout(run, 1500)
          return
        }
        const got = gameAchievements(plays, hosted, gameId)
        setList(got)
        // 告诉说书人（他的结算页做成就统计）
        onListRef.current?.(toNotes(got))
      } catch { /* 读不到就不显示 */ }
    }
    // 中转广播完才记战绩（AI 复盘好了也是再记一遍），等一下再读
    timer = window.setTimeout(run, 1200)
    return () => { alive = false; window.clearTimeout(timer) }
  }, [user, gameId, version])
  // 隐藏了战绩就不显示（结算页上中途改了也马上收起来）
  if (user?.hideStats) return null
  return <GameAchievementGrid list={list} />
}

/**
 * 说书人结算页里说书人自己这局达成的成就（带局数、口碑这些）。登录了、没隐藏战绩才显示；
 * 这局在账号里设了不计入就不显示。game 是这局的摘要（net/playMetrics 的 hostedSummary），赞踩变了会换一个新的
 */
export function HostEndAchievements({ game }: { game: HostedGame }) {
  const user = useAccount((s) => s.user)
  const [list, setList] = useState<ReturnType<typeof gameAchievements>>([])
  useEffect(() => {
    if (!user || user.hideStats) return
    let alive = true
    fetchHosted().then((all) => {
      if (!alive) return
      setList(all.some((g) => g.id === game.id && g.hidden) ? [] : hostGameAchievements(counted(all), game))
    }).catch(() => { /* 读不到就不显示 */ })
    return () => { alive = false }
  }, [user, game])
  if (!user || user.hideStats) return null
  return <GameAchievementGrid list={list} title={t('说书人这局达成的成就')} />
}

/** “这局达成的成就”卡片（结算页、战绩里点开一局）。一个都没有就不显示 */
export function GameAchievementGrid({ list, title }: { list: ReturnType<typeof gameAchievements>; title?: string }) {
  // 稀有的排前面
  const shown = list.filter((a) => BADGES[a.id]).map((a, i) => ({ a, i })).sort((x, y) => Number(isRare(y.a.id, y.a.level)) - Number(isRare(x.a.id, x.a.level)) || x.i - y.i).map((x) => x.a)
  if (!shown.length) return null
  return (
    <div style={{ ...card, flexShrink: 0, animation: 'st-rise .4s cubic-bezier(.2,.8,.2,1)' }}>
      <div style={rounded(17, 900)}>{title ?? t('这局达成的成就')}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '12px 4px' }}>
        {shown.map((a) => <Badge key={a.id} a={a} count={false} note={a.change === 'up' ? t('升级') : a.change === 'again' ? t('第 {n} 次', { n: a.times ?? 1 }) : t('新达成')} />)}
      </div>
    </div>
  )
}
