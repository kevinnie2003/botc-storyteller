// 账号页里的战绩：总览（胜率圈、连胜、最近十局）、阵营和角色类型、成就、我的表现（提名投票、怎么死的、MVP）、
// 常玩的角色、常一起玩的人、剧本、说书人战绩、对局列表（存了复盘的能点开）。统计在 stats.ts
import { useEffect, useRef, useState } from 'react'
import { Activity, Armchair, ArrowLeftRight, Award, Axe, Baby, Backpack, BadgeCheck, Bell, Bomb, BookOpen, Brain, CalendarClock, CalendarDays, Castle, CloudLightning, Coffee, Crosshair, Crown, Dice3, Drama, Eye, EyeOff, Feather, Flame, FlaskConical, Footprints, Gavel, Gem, Ghost, Hand, Handshake, Heart, HeartCrack, HeartPulse, Hourglass, Key, Lamp, Layers, Library, LifeBuoy, Link2, Medal, Megaphone, Moon, MoonStar, PartyPopper, RefreshCw, Rocket, Scale, Shapes, Shield, Shirt, Skull, Sparkles, Spotlight, Sprout, Star, Sun, Sunrise, Sword, Swords, Target, Theater, ThumbsUp, Timer, Trophy, UserX, Users, VenetianMask, Vote, Wine, Zap } from 'lucide-react'
import type { AchievementNote, HostedGame, PlayRecord } from '../net/protocol'
import { fetchHosted, fetchPlays, setHideStats, useAccount } from '../net/account'
import { showAlert } from '../ui/Alert'
import { CachedImage } from '../ui/CachedImage'
import { ShareStatsButton } from './ShareStats'
import { rounded, STChoice } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { teamColor } from '../game/teams'
import { locale, t } from '../i18n'
import { achievements, gameAchievements, hostedStats, playStats, TEAMS, winRate, type Achievement, type HostedStats, type MateTally, type PlayStats, type RoleTally, type Tally } from './stats'

const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`
const card: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 12, padding: 14, minWidth: 0,
  background: 'var(--paper)', borderRadius: 18, border: '3px solid var(--ink)',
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
export function StatsView({ onOpen }: { onOpen: (o: OpenPlay) => void }) {
  const hidden = useAccount((s) => !!s.user?.hideStats)
  return hidden ? <HiddenStats /> : <ShownStats onOpen={onOpen} />
}

function toggleHidden(hide: boolean, setBusy: (b: boolean) => void) {
  setBusy(true)
  setHideStats(hide)
    .catch((e: Error) => showAlert({ title: t('没有改成'), message: e.message, buttons: [{ label: t('好') }] }))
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

function ShownStats({ onOpen }: { onOpen: (o: OpenPlay) => void }) {
  const [busy, setBusy] = useState(false)
  const hide = (
    <button style={smallPill} disabled={busy} onClick={() => toggleHidden(true, setBusy)}>
      <EyeOff size={14} strokeWidth={2.4} />{t('隐藏')}
    </button>
  )
  const [plays, setPlays] = useState<PlayRecord[] | null>(null)
  const [hosted, setHosted] = useState<HostedGame[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    fetchPlays().then((p) => { if (alive) setPlays(p) }).catch((e: Error) => { if (alive) setError(e.message) })
    // 说书人战绩取不到就不显示，不报错
    fetchHosted().then((h) => { if (alive) setHosted(h) }).catch(() => { if (alive) setHosted([]) })
    return () => { alive = false }
  }, [])
  const box = (body: React.ReactNode) => (
    <Section title={t('我的战绩')} action={hide}><div style={card}>{body}</div></Section>
  )
  if (error) return box(<div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div>)
  if (!plays || !hosted) return box(<div style={{ ...rounded(15), color: dim(55) }}>{t('正在读取…')}</div>)
  const s = plays.length ? playStats(plays) : null
  const h = hosted.length ? hostedStats(hosted) : null
  const list = s || h?.finished ? achievements(s ?? playStats([]), h, plays) : []
  return (
    <>
      {s ? (
        <Section title={t('我的战绩')} action={<div style={{ display: 'flex', gap: 8 }}><ShareStatsButton s={s} list={list} style={smallPill} />{hide}</div>}>
          <Overview s={s} />
          <Sides s={s} />
        </Section>
      ) : box(<div style={{ ...rounded(15), color: dim(60), lineHeight: 1.5 }}>{t('还没有战绩。登录后入座，游戏结束时会记下你的角色和输赢。')}</div>)}
      {list.length ? <Badges list={list} /> : null}
      {s?.perf.games ? <Perf s={s} /> : null}
      {s ? <Roles roles={s.roles} /> : null}
      {s?.mates.length ? <Mates mates={s.mates} /> : null}
      {s && s.byScript.length > 1 ? <Scripts s={s} /> : null}
      {h ? <Hosted h={h} /> : null}
      {s ? <Games plays={plays} onOpen={(play) => onOpen({ play, plays, hosted })} /> : null}
    </>
  )
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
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
function Ring({ pct, size = 104 }: { pct: number; size?: number }) {
  const stroke = 11
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={dim(14)} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ink)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${(c * pct) / 100} ${c}`} style={{ opacity: pct ? 1 : 0 }} />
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
        <Ring pct={winRate(s)} />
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
              background: win ? 'var(--ink)' : 'transparent', color: win ? 'var(--paper)' : dim(55), border: `2px solid ${win ? 'var(--ink)' : dim(30)}`,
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
      {side(t('邪恶'), s.evil, 'var(--minion)')}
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
  const color = role.team ? teamColor(role.team) : role.evil ? 'var(--minion)' : 'var(--townsfolk)'
  return (
    <span style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: color, color: 'var(--goodTextBg)', ...rounded(size * 0.42, 900),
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

function Games({ plays, onOpen }: { plays: PlayRecord[]; onOpen: (p: PlayRecord) => void }) {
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
                background: p.win ? 'var(--ink)' : 'transparent', color: p.win ? 'var(--paper)' : dim(60), border: `2px solid ${p.win ? 'var(--ink)' : dim(30)}`,
              }}>{p.win ? t('胜') : t('负')}</span>
              {/* 存了复盘的才能点开（以前记的没有），没有的留出同样的位置对齐 */}
              <span style={{ width: 16, flexShrink: 0, display: 'flex', color: dim(45) }}>{p.detail ? <SFIcon name="chevron.right" size={16} weight="bold" /> : null}</span>
            </>
          )
          const line: React.CSSProperties = {
            display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', width: '100%', color: 'var(--ink)',
            borderTop: i ? `1.5px solid ${dim(14)}` : 'none',
          }
          return p.detail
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

type BadgeInfo = { icon: typeof Star; name: () => string; desc: () => string }
const B = (icon: typeof Star, name: () => string, desc: () => string): BadgeInfo => ({ icon, name, desc })

/**
 * 成就的图标、名字、说明（按 stats.ts 的 achievements 的 id）。分级的写成数组，一级一级和 stats.ts 的 TIERS 对上：
 * 到了哪一级就显示那一级的图标和名字
 */
export const BADGES: Record<string, BadgeInfo | BadgeInfo[]> = {
  games: [
    B(Footprints, () => t('初次登场'), () => t('玩完第一局')),
    B(CalendarDays, () => t('常客'), () => t('玩满 10 局')),
    B(Medal, () => t('老玩家'), () => t('玩满 50 局')),
    B(Gem, () => t('老戏骨'), () => t('玩满 100 局')),
  ],
  wins: [
    B(Trophy, () => t('首胜'), () => t('赢下第一局')),
    B(Award, () => t('常胜将军'), () => t('赢满 25 局')),
  ],
  streak: [
    B(Flame, () => t('三连胜'), () => t('连赢 3 局')),
    B(Zap, () => t('五连胜'), () => t('连赢 5 局')),
    B(Rocket, () => t('十连胜'), () => t('连赢 10 局')),
  ],
  goodWin10: B(Shield, () => t('正义之师'), () => t('在善良阵营赢 10 局')),
  evilWin10: B(Moon, () => t('黑暗势力'), () => t('在邪恶阵营赢 10 局')),
  demonWin: [
    B(Skull, () => t('恶魔得胜'), () => t('当恶魔赢一局')),
    B(Swords, () => t('恶魔领主'), () => t('当恶魔赢 5 局')),
  ],
  minionWin: B(FlaskConical, () => t('爪牙得胜'), () => t('当爪牙赢一局')),
  outsiderWin: B(Ghost, () => t('外来者得胜'), () => t('当外来者赢一局')),
  traveler: B(Backpack, () => t('过客'), () => t('当一次旅行者')),
  drunk: B(Wine, () => t('醉生梦死'), () => t('当一次酒鬼')),
  lunatic: B(Brain, () => t('自封恶魔'), () => t('当一次疯子')),
  marionette: B(Hand, () => t('身不由己'), () => t('当一次提线木偶')),
  allTeams: B(Shapes, () => t('百变'), () => t('镇民、外来者、爪牙、恶魔都当过')),
  roles20: B(Drama, () => t('千面人'), () => t('当过 20 个不同的角色')),
  mainRole: B(Heart, () => t('本命角色'), () => t('同一个角色玩 10 次')),
  scripts: [
    B(BookOpen, () => t('剧本通'), () => t('玩过 3 个剧本')),
    B(Library, () => t('剧本收藏家'), () => t('玩过 10 个剧本')),
  ],
  reborn: B(RefreshCw, () => t('改头换面'), () => t('游戏中途换了角色')),
  thrice: B(Layers, () => t('三生三世'), () => t('一局里换了两次以上角色')),
  crowned: B(Axe, () => t('黄袍加身'), () => t('游戏中途变成了恶魔')),
  heir: B(Baby, () => t('后继有人'), () => t('当恶魔时恶魔换成了别人，邪恶最后还是赢了')),
  redeemed: B(Sun, () => t('弃暗投明'), () => t('游戏中途变成了善良')),
  fallen: B(CloudLightning, () => t('误入歧途'), () => t('游戏中途变成了邪恶')),
  turncoat: B(ArrowLeftRight, () => t('反戈一击'), () => t('游戏中途换了阵营，还赢了')),
  demonHunter: [
    B(Eye, () => t('猎魔人'), () => t('投票处决了恶魔')),
    B(Crosshair, () => t('火眼金睛'), () => t('投票处决恶魔 5 次')),
  ],
  betrayal: B(HeartCrack, () => t('大义灭亲'), () => t('自己是邪恶，却投票处决了恶魔')),
  ghostVote: B(Vote, () => t('亡灵之票'), () => t('死了以后用死人票投出了恶魔')),
  keyVote: B(Key, () => t('关键一票'), () => t('你这一票刚好够处决')),
  selfVote: B(UserX, () => t('自投罗网'), () => t('投票处决了自己')),
  friendlyFire: B(Bomb, () => t('误伤友军'), () => t('自己是善良，投票处决了善良的人')),
  nominator: B(Megaphone, () => t('积极分子'), () => t('一共发起 30 次提名')),
  target: B(Target, () => t('众矢之的'), () => t('一局里被提名 3 次以上')),
  dodge: B(LifeBuoy, () => t('死里逃生'), () => t('一局里被提名过，还活到了最后')),
  firstBlood: B(Gavel, () => t('第一刀'), () => t('第一天就被处决')),
  goldenCicada: B(Shirt, () => t('金蝉脱壳'), () => t('当恶魔被处决了，邪恶还是赢了')),
  invisible: B(EyeOff, () => t('隐身大师'), () => t('当恶魔赢，整局没被提名过')),
  disguise: B(VenetianMask, () => t('完美伪装'), () => t('当爪牙赢，整局没被提名过')),
  revive: B(Sprout, () => t('起死回生'), () => t('死了又被救活')),
  martyr: B(Sunrise, () => t('虽死犹荣'), () => t('自己死了但阵营赢了，5 次')),
  survivor: B(HeartPulse, () => t('幸存者'), () => t('活到最后 10 次')),
  finalThree: B(Dice3, () => t('最后三人'), () => t('活到只剩 3 人的决战，并且赢了')),
  quickWin: B(Timer, () => t('速战速决'), () => t('两天之内赢下一局')),
  longGame: B(Hourglass, () => t('持久战'), () => t('玩一局打到第 6 天的')),
  bigTable: B(Armchair, () => t('座无虚席'), () => t('玩一局 15 人以上的')),
  hours: [
    B(Lamp, () => t('守夜人'), () => t('累计玩满 10 小时')),
    B(Coffee, () => t('通宵达旦'), () => t('累计玩满 24 小时')),
    B(Bell, () => t('钟楼常驻'), () => t('累计玩满 100 小时')),
  ],
  marathonDay: B(CalendarClock, () => t('连轴转'), () => t('一天里玩 5 局')),
  nightOwl: B(MoonStar, () => t('夜猫子'), () => t('一局在凌晨 0 点到 5 点之间结束')),
  mvp: [
    B(Star, () => 'MVP', () => t('被 AI 复盘评为 MVP')),
    B(Sparkles, () => t('MVP 常客'), () => t('被 AI 复盘评为 MVP 5 次')),
  ],
  loseMvp: B(BadgeCheck, () => t('虽败犹荣'), () => t('输了但被评为败方 MVP')),
  peerMvp: [
    B(ThumbsUp, () => t('众望所归'), () => t('被同桌玩家投票评为本局 MVP')),
    B(PartyPopper, () => t('人气之星'), () => t('被同桌玩家评为 MVP 5 次')),
    B(Spotlight, () => t('万众瞩目'), () => t('被同桌玩家评为 MVP 20 次')),
  ],
  mates10: B(Users, () => t('广交朋友'), () => t('和 10 个不同的人一起玩过（要对方也登录）')),
  partner: B(Handshake, () => t('老搭档'), () => t('和同一个人一起玩 10 局')),
  nemesis: B(Sword, () => t('宿敌'), () => t('和同一个人对立 10 局')),
  evilPact: B(Link2, () => t('黑暗同盟'), () => t('和同一个人一起当邪恶赢 3 局')),
  host: [
    B(Feather, () => t('说书人'), () => t('带完一局')),
    B(Crown, () => t('资深说书人'), () => t('带完 10 局')),
    B(Castle, () => t('传奇说书人'), () => t('带完 50 局')),
  ],
  hostBig: B(Theater, () => t('大场面'), () => t('带一局 15 人以上的')),
  hostClose: B(Activity, () => t('势均力敌'), () => t('带的一局打到只剩 3 人才分胜负')),
  hostBalance: B(Scale, () => t('平衡大师'), () => t('带的局里善良、邪恶各赢 5 局')),
}

/** 这个成就现在显示哪一级（还没达成的显示第一级）；不分级的就是它自己 */
const badgeOf = (a: Achievement): { now: BadgeInfo; tiers: BadgeInfo[] } | null => {
  const b = BADGES[a.id]
  if (!b) return null
  const tiers = Array.isArray(b) ? b : [b]
  return { now: tiers[Math.max(0, Math.min(a.level, tiers.length) - 1)], tiers }
}

/** 点开的说明：分级的列出每一级（达成的打勾），再写进度或次数 */
function showBadge(a: Achievement) {
  const b = badgeOf(a)
  if (!b) return
  const lines = b.tiers.length > 1
    ? b.tiers.map((x, i) => `${i < a.level ? '✓' : '○'} ${t('{name}：{desc}', { name: x.name(), desc: x.desc() })}`)
    : [b.now.desc()]
  if (a.level < a.levels) lines.push(t('进度：{have}/{need}', { have: a.have, need: a.need }))
  else lines.push(a.times && a.times > 1 ? t('已达成 {n} 次', { n: a.times }) : t('已达成'))
  showAlert({ title: b.now.name(), message: lines.join('\n'), buttons: [{ label: t('好') }] })
}

/**
 * 一个成就徽章：达成的实心，没达成的虚线框；能多次达成的右下角写次数；分级的名字下面有几个点表示到了第几级，
 * 后面写到下一级的进度。note 写在名字下面（结算页用，换掉进度）。点一下看说明
 */
export function Badge({ a, note, count = true }: { a: Achievement; note?: string; count?: boolean }) {
  const b = badgeOf(a)
  if (!b) return null
  const Icon = b.now.icon
  const sub = note ?? (a.level < a.levels ? `${a.have}/${a.need}` : '')
  return (
    <button onClick={() => showBadge(a)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, minWidth: 0, color: 'var(--ink)' }}>
      <span style={{
        position: 'relative', width: 48, height: 48, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: a.done ? 'var(--ink)' : 'transparent', color: a.done ? 'var(--paper)' : dim(35),
        border: a.done ? '2.5px solid var(--ink)' : `2.5px dashed ${dim(30)}`,
      }}>
        <Icon size={24} strokeWidth={2.2} />
        {/* 能多次达成的写次数 */}
        {count && a.times && a.times > 1 ? (
          <span style={{
            position: 'absolute', right: -8, bottom: -5, minWidth: 22, padding: '1px 5px', borderRadius: 999,
            background: 'var(--paper)', color: 'var(--ink)', border: '2px solid var(--ink)', ...rounded(11.5, 900), lineHeight: 1.2, textAlign: 'center',
          }}>×{a.times}</span>
        ) : null}
      </span>
      <span style={{ ...rounded(12.5, 900), color: a.done ? 'var(--ink)' : dim(50), maxWidth: '100%', textAlign: 'center', lineHeight: 1.15, overflowWrap: 'break-word' }}>{b.now.name()}</span>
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
    </button>
  )
}

const SHOWN_BADGES = 12

/** 成就：达成的实心，没达成的虚线框加进度；达成的排前面，没达成的按进度；先显示三行，点一下看说明 */
function Badges({ list }: { list: Achievement[] }) {
  const [all, setAll] = useState(false)
  const sorted = list
    .map((a, i) => ({ a, i }))
    .sort((x, y) => Number(y.a.done) - Number(x.a.done) || (x.a.done ? 0 : y.a.have / y.a.need - x.a.have / x.a.need) || x.i - y.i)
    .map((x) => x.a)
    .filter((a) => BADGES[a.id])
  const done = sorted.filter((a) => a.done).length
  const shown = all ? sorted : sorted.slice(0, SHOWN_BADGES)
  return (
    <Section title={t('成就 {done}/{all}', { done, all: sorted.length })}>
      <div style={card}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '12px 4px' }}>
          {shown.map((a) => <Badge key={a.id} a={a} />)}
        </div>
        {sorted.length > SHOWN_BADGES ? (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <STChoice selected={false} onClick={() => setAll(!all)}>
              <span style={rounded(15, 800)}>{all ? t('收起') : t('全部 {n} 个成就', { n: sorted.length })}</span>
            </STChoice>
          </div>
        ) : null}
      </div>
    </Section>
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
    { key: 'executed', name: t('被处决'), n: P.death.executed, color: 'var(--minion)' },
    { key: 'day', name: t('白天别的原因'), n: P.death.day, color: 'var(--outsider)' },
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
              <span style={{ ...rounded(12, 700), opacity: 0.75 }}>{t('MVP 率')}</span>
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
            <span style={{
              width: 38, height: 38, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              border: '2.5px solid var(--ink)', ...rounded(17, 900),
            }}>{[...m.name][0]?.toUpperCase() ?? '?'}</span>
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
              <span style={{ color: 'var(--minionInk)' }}>{t('邪恶胜 {n}', { n: h.evilWins })}</span>
            </div>
            <div style={{ display: 'flex', height: 12, borderRadius: 12, overflow: 'hidden', gap: 2 }}>
              {h.goodWins ? <div style={{ flex: h.goodWins, background: 'var(--townsfolk)' }} /> : null}
              {h.evilWins ? <div style={{ flex: h.evilWins, background: 'var(--minion)' }} /> : null}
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
        const [plays, hosted] = await Promise.all([fetchPlays(), fetchHosted().catch(() => [] as HostedGame[])])
        if (!alive) return
        if (!plays.some((p) => p.gameId === gameId)) {
          if (++tries < 6) timer = window.setTimeout(run, 1500)
          return
        }
        const got = gameAchievements(plays, hosted, gameId)
        setList(got)
        // 告诉说书人（他的结算页做成就统计）
        onListRef.current?.(got.filter((a) => BADGES[a.id]).map((a) => ({ id: a.id, level: a.level, change: a.change, ...(a.times ? { times: a.times } : {}) })))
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

/** “这局达成的成就”卡片（结算页、战绩里点开一局）。一个都没有就不显示 */
export function GameAchievementGrid({ list }: { list: ReturnType<typeof gameAchievements> }) {
  const shown = list.filter((a) => BADGES[a.id])
  if (!shown.length) return null
  return (
    <div style={{ ...card, flexShrink: 0, animation: 'st-rise .4s cubic-bezier(.2,.8,.2,1)' }}>
      <div style={rounded(17, 900)}>{t('这局达成的成就')}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '12px 4px' }}>
        {shown.map((a) => <Badge key={a.id} a={a} count={false} note={a.change === 'up' ? t('升级') : a.change === 'again' ? t('第 {n} 次', { n: a.times ?? 1 }) : t('新达成')} />)}
      </div>
    </div>
  )
}
