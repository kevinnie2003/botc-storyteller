// 说书人结算页“存图分享”画的结算图：哪一方赢、玩家评选的 MVP、全场表现、这局达成的成就。
// 和战绩分享图一样用 html-to-image 画，900 宽、永远浅色；角色图标先下载成 data URL（下载不到就不放图标）
import { createRoot } from 'react-dom/client'
import { ThumbsDown, ThumbsUp } from 'lucide-react'
import type { AchievementNote, FinalInfo, MvpInfo } from '../net/protocol'
import { snapshotBlob } from '../ui/snapshot'
import { rounded } from '../ui/kit'
import { cachedIcons, fetchIcons, lightVars } from '../ai/RecapPoster'
import { EveryoneTable } from './PerfCard'
import { tallyAchievements, TallyLine } from '../account/EndStats'
import { isEnglish, locale, t } from '../i18n'
import { clockText, lengthText } from './gameTime'

const W = 900
const BG = '#efe8e6'
const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`
const card: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 16, padding: 22, minWidth: 0, boxSizing: 'border-box',
  background: 'var(--paper)', borderRadius: 24, }
const SITE = 'kevinnie2003.github.io/botc-storyteller'

export interface EndPosterData {
  playName: string
  winner: 'good' | 'evil'
  final: FinalInfo
  names: string[]
  mvp?: MvpInfo
  achievements?: (AchievementNote[] | null)[]
  /** 玩家给说书人的赞、踩 */
  rating?: { up: number; down: number }
  /** 开始游戏、结束游戏的时刻（毫秒，以前的存档可能没有） */
  startedAt?: number
  endedAt?: number
}

const seatName = (i: number, names: string[]) => (names[i]?.trim() ? t('{n}号 {name}', { n: i + 1, name: names[i].trim() }) : t('{n}号', { n: i + 1 }))

function EndPoster({ d, icons }: { d: EndPosterData; icons: Record<string, string | null> }) {
  const evil = d.winner === 'evil'
  const players = d.final.roles?.length ?? 0
  const winners = d.mvp?.winners ?? []
  const counts = d.mvp?.counts ?? []
  // 没当选但有票的，票多的在前（和结算页一样写在下面一行）
  const others = counts.map((c, i) => ({ c, i })).filter(({ c, i }) => c > 0 && !winners.includes(i)).sort((a, b) => b.c - a.c || a.i - b.i)
  const rows = tallyAchievements(d.achievements ?? [])
  // 日期写这局结束的那天（以前的存档找不到就写今天），后面跟几点到几点、玩了多久
  const date = new Date(d.endedAt || Date.now()).toLocaleDateString(locale, { year: 'numeric', month: isEnglish ? 'short' : 'long', day: 'numeric' })
  const span = d.startedAt && d.endedAt && d.endedAt > d.startedAt ? `${clockText(d.startedAt)}–${clockText(d.endedAt)} · ${lengthText(d.endedAt - d.startedAt)}` : ''
  return (
    <div style={{ ...lightVars, width: W, padding: 36, background: BG, color: '#2a1f21', display: 'flex', flexDirection: 'column', gap: 22, boxSizing: 'border-box', fontFamily: 'var(--font-rounded)' }}>
      {/* 剧本、日期、哪一方赢 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <div style={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
          <div style={{ ...rounded(44, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.playName || t('结算')}</div>
          <div style={{ ...rounded(18, 700), color: dim(60) }}>{[t('{date} · {n} 人', { date, n: players }), span].filter(Boolean).join(' · ')}</div>
        </div>
        <div style={{ ...rounded(28, 900), padding: '12px 24px', borderRadius: 999, flexShrink: 0, color: evil ? 'var(--inkDemon)' : 'var(--inkTownsfolk)', background: `color-mix(in srgb, ${evil ? 'var(--inkDemon)' : 'var(--inkTownsfolk)'} 15%, #fbf7f6)` }}>
          {evil ? t('邪恶阵营胜利') : t('善良阵营胜利')}
        </div>
      </div>

      {/* 玩家评选的 MVP（公布了才画） */}
      {winners.length ? (
        <div style={{ ...card, background: '#2a1f21', color: '#fbf7f6', gap: 12 }}>
          <div style={{ ...rounded(20, 800), opacity: 0.75 }}>{t('本局 MVP')}</div>
          {winners.map((i) => {
            const role = d.final.roles?.[i]
            const src = role?.icon ? icons[role.icon] : null
            return (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                {src ? <img src={src} alt="" style={{ width: 84, height: 84, objectFit: 'contain', display: 'block', flexShrink: 0 }} /> : null}
                <div style={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
                  <div style={{ ...rounded(40, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{seatName(i, d.names)}</div>
                  <div style={{ ...rounded(20, 700), opacity: 0.75 }}>
                    {[role?.name, t('{n} 票', { n: counts[i] ?? 0 }), winners.length > 1 ? t('并列') : ''].filter(Boolean).join(' · ')}
                  </div>
                </div>
              </div>
            )
          })}
          {others.length ? (
            <div style={{ ...rounded(20, 700), opacity: 0.75, lineHeight: 1.5 }}>
              {others.map(({ c, i }) => t('{seat} {n} 票', { seat: seatName(i, d.names), n: c })).join(isEnglish ? ', ' : '，')}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 玩家给说书人的评价 */}
      {d.rating && d.rating.up + d.rating.down > 0 ? (
        <div style={{ ...card, flexDirection: 'row', alignItems: 'center', gap: 24 }}>
          <span style={{ ...rounded(24, 900), flex: 1 }}>{t('玩家给说书人的评价')}</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}><ThumbsUp size={34} strokeWidth={2.4} /><span style={rounded(36, 900)}>{d.rating.up}</span></span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 10, color: dim(55) }}><ThumbsDown size={34} strokeWidth={2.4} /><span style={rounded(36, 900)}>{d.rating.down}</span></span>
        </div>
      ) : null}

      {/* 全场表现：结算页那张表，放大一点 */}
      {d.final.game ? (
        <div style={card}>
          <span style={rounded(24, 900)}>{t('全场表现')}</span>
          <div style={{ zoom: 1.4 }}>
            <EveryoneTable final={d.final} me={-1} names={d.names} still />
          </div>
        </div>
      ) : null}

      {rows.length ? (
        <div style={card}>
          <span style={rounded(24, 900)}>{t('这局达成的成就')}</span>
          {rows.map((r) => <TallyLine key={`${r.a.id}:${r.a.level}`} row={r} names={d.names} big />)}
        </div>
      ) : null}

      <div style={{ ...rounded(17, 700), color: 'rgba(0,0,0,0.45)', textAlign: 'center' }}>{t('说书人魔典 · {site}', { site: SITE })}</div>
    </div>
  )
}

/** 画成 PNG（2 倍）。MVP 的角色图标最多等几秒下载 */
export async function renderEndPoster(d: EndPosterData): Promise<Blob | null> {
  const urls = [...new Set((d.mvp?.winners ?? []).map((i) => d.final.roles?.[i]?.icon).filter((u): u is string => !!u))]
  await fetchIcons(urls, 6000)
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${W}px;pointer-events:none;`
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    root.render(<EndPoster d={d} icons={cachedIcons(urls)} />)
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
