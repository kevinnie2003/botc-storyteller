// 战绩分享图：账号页“分享战绩图”画的一张 900 宽的卡片（胜率、输赢、阵营、MVP、常玩的角色、成就），可以保存或发到群里。
// 和 AI 复盘长图一样用 html-to-image 画，永远是浅色；角色图标先下载成 data URL（下载不到写名字第一个字）
import { createRoot } from 'react-dom/client'
import type { AccountUser } from '../net/protocol'
import { snapshotBlob } from '../ui/snapshot'
import { rounded } from '../ui/kit'
import { inkOf, teamColor } from '../game/teams'
import { cachedIcons, fetchIcons, lightVars } from '../ai/RecapPoster'
import { isEnglish, locale, t } from '../i18n'
import { winRate, type PlayStats, type RoleTally, type Tally } from './stats'
import { BADGES, isRare, type Achievement } from './achievements'
import { Star } from 'lucide-react'
import { badgeOf, longWord } from './StatsView'
import { badgeFace, rareRing } from './badgeLook'
import { BadgeGlyph } from './badgeIcons'
import { Avatar } from './avatars'

const W = 900
const BG = '#efe8e6'
const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`
const card: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 16, padding: 22, minWidth: 0, boxSizing: 'border-box',
  background: 'var(--paper)', borderRadius: 24, }
const label: React.CSSProperties = { ...rounded(17, 700), color: dim(60) }
const SITE = 'kevinnie2003.github.io/botc-storyteller'
/** 右上角画这个页面自己的彩色图标（说书人页是说书人魔典的，玩家页是说书人联机的），一看就知道出自哪里 */
const appIcon = () => `${import.meta.env.BASE_URL}${location.pathname.includes('/online') ? 'online/' : ''}icon-192.png`

/** 分享图上放的成就：达成了的，稀有的、级别高的、次数多的在前，最多 8 个 */
function topBadges(list: Achievement[]): Achievement[] {
  return list
    .filter((a) => a.done && BADGES[a.id])
    .map((a, i) => ({ a, i }))
    .sort((x, y) => Number(isRare(y.a.id, y.a.level)) - Number(isRare(x.a.id, x.a.level)) || y.a.level / y.a.levels - x.a.level / x.a.levels || y.a.levels - x.a.levels || (y.a.times ?? 0) - (x.a.times ?? 0) || x.i - y.i)
    .slice(0, 8)
    .map((x) => x.a)
}

/** 胜率圈：善良赢的一段用镇民蓝、邪恶赢的一段用恶魔红，接着画 */
function Ring({ s, size = 180 }: { s: PlayStats; size?: number }) {
  const pct = winRate(s)
  const stroke = 26
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const parts = [{ n: s.good.wins, color: 'var(--townsfolk)' }, { n: s.evil.wins, color: 'var(--demon)' }]
  let at = 0
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)', display: 'block' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={"rgba(0,0,0,0.14)"} strokeWidth={stroke} />
        {parts.map((p, i) => {
          const len = s.games ? (c * p.n) / s.games : 0
          const el = len ? <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={stroke} strokeDasharray={`${len} ${c}`} strokeDashoffset={-at} /> : null
          at += len
          return el
        })}
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', lineHeight: 1.05 }}>
        <span style={rounded(46, 900)}>{pct}%</span>
        <span style={label}>{t('胜率')}</span>
      </div>
    </div>
  )
}

function RoleIcon({ r, icons }: { r: RoleTally; icons: Record<string, string | null> }) {
  const src = r.icon ? icons[r.icon] : null
  if (src) return <img src={src} alt="" style={{ width: 92, height: 92, objectFit: 'contain', display: 'block' }} />
  const color = inkOf(r.team ? teamColor(r.team) : r.evil ? 'var(--minion)' : 'var(--townsfolk)')
  return (
    <span style={{ width: 80, height: 80, margin: 6, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: `color-mix(in srgb, ${color} 15%, #fbf7f6)`, color, ...rounded(36, 900) }}>
      {[...r.role][0] ?? '?'}
    </span>
  )
}

/**
 * 分享图上的徽章：和账号页的一样，只是画大一点。不用 zoom 放大账号页那个，html-to-image 画 zoom 里的外圈会歪、变细
 */
function PosterBadge({ a }: { a: Achievement }) {
  const b = badgeOf(a)
  if (!b) return null
  const icon = b.now.icon
  const ring = rareRing(a.id, a.level, a.done, 3.5, 3)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, minWidth: 0 }}>
      <span style={{
        position: 'relative', width: 70, height: 70, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box',
        ...badgeFace(a.id, a.level, a.levels, a.done, 3.5),
      }}>
        {ring ? <span style={ring} /> : null}
        <BadgeGlyph name={icon} size={35} />
        {ring ? (
          <span style={{
            position: 'absolute', left: -9, top: -8, width: 29, height: 29, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box',
            background: 'var(--fabled)', color: '#2a1f21', border: '3px solid var(--paper)',
          }}><Star size={16} strokeWidth={2.5} fill="currentColor" /></span>
        ) : null}
      </span>
      <span style={{ ...rounded(longWord(b.now.name()) ? 15 : 18, 900), maxWidth: '100%', textAlign: 'center', lineHeight: 1.15, overflowWrap: 'break-word' }}>{b.now.name()}</span>
      {a.levels > 1 ? (
        <span style={{ display: 'flex', gap: 3, marginTop: -3 }}>
          {Array.from({ length: a.levels }, (_, i) => (
            <span key={i} style={{ width: 7, height: 7, borderRadius: '50%', background: i < a.level ? 'var(--ink)' : dim(25) }} />
          ))}
        </span>
      ) : null}
    </div>
  )
}

export function StatsPoster({ user, s, badges, icons }: { user: AccountUser; s: PlayStats; badges: Achievement[]; icons: Record<string, string | null> }) {
  const fact = (value: string, name: string) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...rounded(40, 900), lineHeight: 1.1 }}>{value}</div>
      <div style={label}>{name}</div>
    </div>
  )
  const side = (name: string, tally: Tally, color: string) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
        <span style={{ ...rounded(24, 900), color }}>{name}</span>
        <span style={label}>{t('{n} 局', { n: tally.games })}</span>
        <span style={{ flex: 1 }} />
        <span style={rounded(21, 800)}>{tally.games ? t('胜率 {pct}%', { pct: winRate(tally) }) : '—'}</span>
      </div>
      <div style={{ height: 14, borderRadius: 14, background: 'rgba(0,0,0,0.12)', overflow: 'hidden' }}>
        <div style={{ width: `${winRate(tally)}%`, height: '100%', borderRadius: 14, background: color }} />
      </div>
    </div>
  )
  const peer = s.peerMvp
  const aiMvps = s.mvp.win + s.mvp.lose + s.mvp.mvp
  const roles = s.roles.slice(0, 5)
  const date = new Date().toLocaleDateString(locale, { year: 'numeric', month: isEnglish ? 'short' : 'long', day: 'numeric' })
  return (
    <div style={{ ...lightVars, width: W, padding: 36, background: BG, color: '#2a1f21', display: 'flex', flexDirection: 'column', gap: 22, boxSizing: 'border-box', fontFamily: 'var(--font-rounded)' }}>
      {/* 谁的战绩 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        {/* 挑了头像画头像，没挑是名字第一个字 */}
        {user.avatar ? <Avatar avatar={user.avatar} name={user.username} size={96} /> : (
          <span style={{ width: 96, height: 96, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#2a1f21', color: '#fbf7f6', ...rounded(46, 900) }}>
            {[...user.username][0]?.toUpperCase() ?? '?'}
          </span>
        )}
        <div style={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
          <div style={{ ...rounded(44, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.username}</div>
          <div style={label}>{t('我的战绩 · {date}', { date })}</div>
        </div>
        {icons[appIcon()] ? <img src={icons[appIcon()] ?? ''} alt="" style={{ width: 84, height: 84, borderRadius: 20, flexShrink: 0, display: 'block' }} /> : null}
      </div>

      {/* 总览 */}
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 30 }}>
          <Ring s={s} />
          <div style={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '18px 20px' }}>
            {fact(String(s.games), t('总场次'))}
            {fact(`${s.wins} / ${s.games - s.wins}`, t('胜 / 负'))}
            {fact(String(s.bestStreak), t('最长连胜'))}
            {fact(String(s.scripts), t('玩过的剧本'))}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={label}>{t('最近 {n} 局', { n: s.recent.length })}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            {s.recent.map((win, i) => (
              <span key={i} style={{
                flex: '1 1 0', maxWidth: 74, height: 44, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', ...rounded(21, 900), boxSizing: 'border-box',
                background: win ? '#2a1f21' : 'transparent', color: win ? '#fbf7f6' : 'rgba(0,0,0,0.55)', border: `3px solid ${win ? '#2a1f21' : 'rgba(0,0,0,0.3)'}`,
              }}>{win ? t('胜') : t('负')}</span>
            ))}
          </div>
        </div>
      </div>

      {/* 阵营和 MVP */}
      <div style={{ display: 'flex', gap: 22, alignItems: 'stretch' }}>
        <div style={{ ...card, flex: 1, justifyContent: 'center', gap: 22 }}>
          {side(t('善良'), s.good, 'var(--townsfolk)')}
          {side(t('邪恶'), s.evil, 'var(--minion)')}
        </div>
        {peer.games || aiMvps ? (
          <div style={{ ...card, flex: 1, background: '#2a1f21', color: '#fbf7f6', justifyContent: 'center', gap: 10 }}>
            {peer.games ? (
              <>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
                  <span style={rounded(52, 900)}>{Math.round((peer.mvp * 100) / peer.games)}%</span>
                  <span style={{ ...rounded(20, 800), color: 'color-mix(in srgb, currentColor 75%, transparent)' }}>{t('MVP 率')}</span>
                </div>
                <div style={rounded(24, 900)}>{t('MVP {n} 次', { n: peer.mvp })}</div>
                <div style={{ ...rounded(16, 700), opacity: 0.7 }}>{t('同桌玩家评选 {games} 局，共得 {votes} 票', { games: peer.games, votes: peer.votes })}</div>
              </>
            ) : null}
            {aiMvps ? <div style={{ ...rounded(peer.games ? 16 : 26, peer.games ? 700 : 900), opacity: peer.games ? 0.7 : 1 }}>{t('AI 评的 MVP {n} 次', { n: aiMvps })}</div> : null}
          </div>
        ) : null}
      </div>

      {/* 常玩的角色 */}
      {roles.length ? (
        <div style={card}>
          <span style={{ ...rounded(24, 900) }}>{t('常玩的角色')}</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 10 }}>
            {roles.map((r) => (
              <div key={r.role} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, minWidth: 0, textAlign: 'center' }}>
                <RoleIcon r={r} icons={icons} />
                <span style={{ ...rounded(21, 900), color: r.evil ? 'var(--demonInk)' : '#2a1f21', maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.role}</span>
                <span style={label}>{t('{n} 局 · 赢 {w}', { n: r.games, w: r.wins })}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* 成就 */}
      {badges.length ? (
        <div style={card}>
          <span style={{ ...rounded(24, 900) }}>{t('成就')}</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, minmax(0, 1fr))', gap: '14px 6px' }}>
            {badges.map((a) => <PosterBadge key={a.id} a={a} />)}
          </div>
        </div>
      ) : null}

      <div style={{ ...rounded(17, 700), color: 'rgba(0,0,0,0.45)', textAlign: 'center' }}>{t('说书人魔典 · {site}', { site: SITE })}</div>
    </div>
  )
}

/** 画成 PNG（2 倍）。角色图标最多等几秒下载，下载不到的写名字第一个字 */
export async function renderStatsPoster(user: AccountUser, s: PlayStats, list: Achievement[]): Promise<Blob | null> {
  const urls = [...new Set([...s.roles.slice(0, 5).map((r) => r.icon), appIcon()].filter((u): u is string => !!u))]
  await fetchIcons(urls, 6000)
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${W}px;pointer-events:none;`
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    root.render(<StatsPoster user={user} s={s} badges={topBadges(list)} icons={cachedIcons(urls)} />)
    for (let i = 0; i < 100 && !host.firstElementChild; i++) await new Promise((r) => setTimeout(r, 20))
    const node = host.firstElementChild as HTMLElement | null
    if (!node) return null
    await Promise.all([...node.querySelectorAll('img')].map((img) => img.decode().catch(() => {})))
    if (document.fonts?.ready) await document.fonts.ready
    return await snapshotBlob(node, { pixelRatio: 2, width: W, backgroundColor: BG, skipFonts: true, cacheBust: false })
  } catch {
    return null
  } finally {
    root.unmount()
    host.remove()
  }
}
