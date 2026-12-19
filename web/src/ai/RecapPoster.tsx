// AI 复盘的一图流：结构化的复盘内容画成一张 900 宽的长图，可以保存和分享
// 导出的图片永远是浅色，不跟深色模式：海报根节点上把颜色变量都定死成浅色的值
import { iconDataURL } from '../ui/iconData'
import { createRoot } from 'react-dom/client'
import { snapshotBlob } from '../ui/snapshot'
import type { GameSaveData } from '../game/types'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { t } from '../i18n'

export interface RecapTurningPoint { when: string; text: string }
export interface RecapKeyInfo { player: string; info: string; effect: string; inferred: boolean }

export interface RecapData {
  winner: string
  headline: string
  turningPoints: RecapTurningPoint[]
  evil: string
  good: string
  /** 旧版只有一个本局最佳 */
  mvpPlayer: string
  mvpReason: string
  mvpWinPlayer: string
  mvpWinReason: string
  mvpLosePlayer: string
  mvpLoseReason: string
  keyInfo: RecapKeyInfo[]
}

const s = (v: unknown) => (typeof v === 'string' ? v : '')
const obj = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)

export function emptyRecap(): RecapData {
  return {
    winner: '', headline: '', turningPoints: [], evil: '', good: '', mvpPlayer: '', mvpReason: '',
    mvpWinPlayer: '', mvpWinReason: '', mvpLosePlayer: '', mvpLoseReason: '', keyInfo: [],
  }
}

/** 读存好的复盘：旧版没有 keyInfo 等字段，缺的按空值读 */
export function normalizeRecap(v: unknown): RecapData | null {
  const o = obj(v)
  if (!o) return null
  const r = emptyRecap()
  for (const k of Object.keys(r) as (keyof RecapData)[]) {
    if (k === 'turningPoints' || k === 'keyInfo') continue
    ;(r as unknown as Record<string, string>)[k] = s(o[k])
  }
  r.turningPoints = Array.isArray(o.turningPoints)
    ? o.turningPoints.map(obj).filter((x): x is Record<string, unknown> => x !== null).map((x) => ({ when: s(x.when), text: s(x.text) }))
    : []
  r.keyInfo = Array.isArray(o.keyInfo)
    ? o.keyInfo.map(obj).filter((x): x is Record<string, unknown> => x !== null)
      .map((x) => ({ player: s(x.player), info: s(x.info), effect: s(x.effect), inferred: x.inferred === true }))
    : []
  return r
}

/** 模型返回的 JSON → 复盘内容 */
export function recapFrom(object: Record<string, unknown>): RecapData {
  const r = emptyRecap()
  r.winner = s(object.winner)
  r.headline = s(object.headline)
  r.turningPoints = (Array.isArray(object.turning_points) ? object.turning_points : []).flatMap((item) => {
    const d = obj(item)
    if (!d || typeof d.text !== 'string') return []
    return [{ when: s(d.when), text: d.text }]
  })
  r.evil = s(object.evil)
  r.good = s(object.good)
  const mvp = obj(object.mvp)
  if (mvp) { r.mvpPlayer = s(mvp.player); r.mvpReason = s(mvp.reason) }
  const win = obj(object.mvp_win)
  if (win) { r.mvpWinPlayer = s(win.player); r.mvpWinReason = s(win.reason) }
  const lose = obj(object.mvp_lose)
  if (lose) { r.mvpLosePlayer = s(lose.player); r.mvpLoseReason = s(lose.reason) }
  r.keyInfo = (Array.isArray(object.key_info) ? object.key_info : []).flatMap((item) => {
    const d = obj(item)
    if (!d || typeof d.info !== 'string') return []
    const inferred = typeof d.inferred === 'boolean'
      ? d.inferred
      : typeof d.inferred === 'string' ? (d.inferred === 'true' || d.inferred.includes('推') || /infer/i.test(d.inferred)) : true // i18n-ignore 认模型写的“推测”
    return [{ player: s(d.player), info: d.info, effect: s(d.effect), inferred }]
  })
  return r
}

// MARK: 海报

/** 浅色的颜色变量，和 theme.css 的 :root 一样 */
export const lightVars = {
  '--mainbg': '#efe8e6', '--paper': '#fbf7f6', '--panel2': '#e7dddb', '--line': '#ddd1ce', '--muted': '#7f6f6d',
  '--accent': '#2a1f21', '--accentInk': '#fbf7f6', '--ink': '#2a1f21', '--disc': '#f4eeec',
  '--inkTownsfolk': '#1f63b5', '--inkOutsider': '#1d7887', '--inkMinion': '#b8401f', '--inkDemon': '#9a1c37', '--inkTraveler': '#6a2fa0', '--inkFabled': '#b0701a',
  '--goodTextBg': '#f6f1e2', '--evilTextBg': '#f6f1e2',
  '--townsfolk': '#0e7fcf', '--outsider': '#3988a0', '--minion': '#8f1701', '--demon': '#2b0303', '--traveler': '#670eab',
  '--fabled': '#ffa648', '--warningRed': '#94100c', '--minionInk': '#8f1701', '--demonInk': '#2b0303', colorScheme: 'light',
} as React.CSSProperties

const posterTeamColor = (team: string) => {
  switch (team) {
    case 'townsfolk': return '#0e7fcf'
    case 'outsider': return '#3988a0'
    case 'minion': return '#8f1701'
    case 'demon': return '#2b0303'
    case 'traveler': return '#670eab'
    default: return '#ffa648'
  }
}

const GOOD = '#fbf7f6'
// 2026-12-19 改版：胜方、转折的天数、善良方邪恶方都是浅浅的阵营色底配阵营色字，不再是整块饱和色
const TOWN_INK = '#1f63b5'
const DEMON_INK = '#9a1c37'
const tint = (ink: string) => `color-mix(in srgb, ${ink} 14%, ${GOOD})`
const FABLED = '#ffa648'
const black = (a: number) => `rgba(0,0,0,${a})`

/** 画在海报上的图标：只用已经下载成 data URL 的，下载不到就画问号 */
function PosterIcon({ src }: { src: string | null }) {
  if (src) return <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
  return (
    <div style={{ width: '100%', height: '100%', color: black(0.3), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <SFIcon name="questionmark.circle" size={58} />
    </div>
  )
}

function Block({ title, fill = GOOD, ink = '#2a1f21', children }: { title: string; fill?: string; ink?: string; children: React.ReactNode }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 10, padding: 20, flex: 1, minWidth: 0,
      background: fill, borderRadius: 20,     }}>
      <div style={{ ...rounded(22, 900), color: ink }}>{title}</div>
      {children}
    </div>
  )
}

function MvpCard({ title, player, reason, star }: { title: string; player: string; reason: string; star: string }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 6, padding: 20, flex: 1, minWidth: 0,
      background: GOOD, borderRadius: 20,     }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <SFIcon name="star.fill" size={24} color={star} />
        <span style={{ ...rounded(18, 900), color: black(0.6) }}>{title}</span>
      </div>
      <div style={rounded(24, 900)}>{player}</div>
      <div style={{ ...rounded(17), color: black(0.7) }}>{reason}</div>
    </div>
  )
}

/** .lineLimit(1).minimumScaleFactor(0.7)：名字太长就缩小，最多缩到 0.7 倍 */
function nameSize(name: string, columns: number): number {
  const width = (900 - 64 - 32 - 8 * (columns - 1)) / columns
  const len = Array.from(name).length || 1
  return Math.max(14 * 0.7, Math.min(14, width / len))
}

const text = (size: number, weight: number | string = 400): React.CSSProperties => ({ ...rounded(size, weight), whiteSpace: 'pre-wrap', wordBreak: 'break-word' })

/**
 * 复盘里的胜利方是善良吗（null 是没定）。提示词要模型填“善良/邪恶/未知”，说书人判定的也存成中文；
 * 英文界面时模型可能写成 Good / Evil，两种都认
 */
export function recapWinnerIsGood(winner: string): boolean | null {
  if (winner.includes('善') || /good/i.test(winner)) return true // i18n-ignore 认存下的中文值
  if (winner.includes('邪') || winner.includes('恶') || /evil/i.test(winner)) return false // i18n-ignore 认存下的中文值
  return null
}

/** 关键转折的时间是不是夜里（“第2夜”或 "Night 2"） */
const isNightLabel = (when: string) => when.includes('夜') || /night/i.test(when) // i18n-ignore 认模型写的中文时间

/** names：联机时各座位的昵称（结束游戏那一刻坐着的人），画在角色名下面；不开房间的局没有 */
export function RecapPoster({ game, recap, icons, names }: { game: GameSaveData; recap: RecapData; icons: Record<string, string | null>; names?: string[] }) {
  const winnerIsGood = recapWinnerIsGood(recap.winner)
  const dayCount = game.allLogs.filter((l) => l.type === 10).length
  const seats = game.playersAssignedCharacters
  const columns = Math.min(Math.max(seats.length, 1), 8)
  return (
    <div style={{
      ...lightVars, width: 900, padding: 32, background: '#efe8e6', color: '#2a1f21',
      display: 'flex', flexDirection: 'column', gap: 18, boxSizing: 'border-box', fontFamily: 'var(--font-rounded)',
    }}>
      {/* 标题 */}
      <div style={{ display: 'flex', alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 0 }}>
          <div style={text(44, 900)}>{game.playName === '' ? t('无名剧本') : game.playName}</div>
          <div style={{ ...text(18, 600), color: black(0.6) }}>{t('{players} 人局 · {days} 天 · 存活 {alive} 人', { players: seats.length, days: dayCount, alive: game.aliveCount })}</div>
        </div>
        <div style={{
          ...rounded(24, 900), padding: '12px 20px', borderRadius: 999, whiteSpace: 'nowrap', flexShrink: 0,
          color: winnerIsGood === null ? '#2a1f21' : winnerIsGood ? TOWN_INK : DEMON_INK,
          background: tint(winnerIsGood === null ? '#2a1f21' : winnerIsGood ? TOWN_INK : DEMON_INK),
        }}>{winnerIsGood === null ? t('胜负未定') : winnerIsGood ? t('善良获胜') : t('邪恶获胜')}</div>
      </div>

      {/* 一句话 */}
      <div style={{ ...text(26, 800), lineHeight: '37px' }}>{recap.headline}</div>

      {/* 座位 */}
      <div style={{
        display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, columnGap: 8, rowGap: 12,
        padding: 16, background: GOOD, borderRadius: 20,       }}>
        {seats.map((c, i) => {
          const alive = i < game.playersIsAlive.length ? game.playersIsAlive[i] : true
          return (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, minWidth: 0 }}>
              <div style={{
                position: 'relative', width: 58, height: 58, opacity: alive ? 1 : 0.45,
              }}>
                <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: GOOD }} />
                <div style={{ position: 'absolute', inset: 0 }}><PosterIcon src={icons[c.imageURL] ?? null} /></div>
                <div style={{ position: 'absolute', inset: -2, borderRadius: '50%', border: `4px solid ${posterTeamColor(c.team)}` }} />
                <div style={{
                  position: 'absolute', left: -6, top: -6, width: 24, height: 24, borderRadius: '50%', background: '#2a1f21',
                  color: GOOD, ...rounded(14, 900), display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>{i + 1}</div>
              </div>
              <div style={{
                ...rounded(nameSize(c.name, columns), 700), color: posterTeamColor(c.team),
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%',
              }}>{c.name}</div>
              {names?.[i] ? (
                <div style={{ ...rounded(12, 700), color: black(0.55), marginTop: -3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>{names[i]}</div>
              ) : null}
              {!alive ? <div style={{ ...rounded(11, 700), color: black(0.5) }}>{t('已死亡')}</div> : null}
            </div>
          )
        })}
      </div>

      {/* 关键转折 */}
      {recap.turningPoints.length > 0 ? (
        <Block title={t('关键转折')}>
          {recap.turningPoints.map((p, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <span style={{
                ...rounded(16, 900), padding: '4px 10px', borderRadius: 999, whiteSpace: 'nowrap', flexShrink: 0,
                color: isNightLabel(p.when) ? '#2a1f21' : TOWN_INK, background: tint(isNightLabel(p.when) ? '#2a1f21' : TOWN_INK),
              }}>{p.when}</span>
              <div style={{ ...text(18), flex: 1, minWidth: 0 }}>{p.text}</div>
            </div>
          ))}
        </Block>
      ) : null}

      {/* 关键信息 */}
      {recap.keyInfo.length > 0 ? (
        <Block title={t('关键信息')}>
          {recap.keyInfo.map((item, i) => (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={text(18, 900)}>{item.player}</span>
                {item.inferred ? (
                  <span style={{
                    ...rounded(13, 700), color: black(0.55), padding: '2px 8px', borderRadius: 999,
                    border: `1.5px solid ${black(0.4)}`, whiteSpace: 'nowrap',
                  }}>{t('推测')}</span>
                ) : null}
              </div>
              <div style={text(18)}>{item.info}</div>
              {item.effect !== '' ? <div style={{ ...text(17, 600), color: TOWN_INK }}>{`→ ${item.effect}`}</div> : null}
            </div>
          ))}
        </Block>
      ) : null}

      {/* 双方：赢的一方在左边，和下面的胜方 MVP 对齐（2026-12-19 用户要的）；胜负未定时善良在左 */}
      <div style={{ display: 'flex', flexDirection: winnerIsGood === false ? 'row-reverse' : 'row', alignItems: 'stretch', gap: 14 }}>
        <Block title={t('善良方')} fill={tint(TOWN_INK)} ink={TOWN_INK}>
          <div style={text(17)}>{recap.good}</div>
        </Block>
        <Block title={t('邪恶方')} fill={tint(DEMON_INK)} ink={DEMON_INK}>
          <div style={text(17)}>{recap.evil}</div>
        </Block>
      </div>

      {/* MVP：新版分胜方和败方，旧版只有一个本局最佳 */}
      {recap.mvpWinPlayer !== '' || recap.mvpLosePlayer !== '' ? (
        <div style={{ display: 'flex', alignItems: 'stretch', gap: 14 }}>
          {recap.mvpWinPlayer !== '' ? (
            <MvpCard title={winnerIsGood === null ? t('善良方 MVP') : t('胜方 MVP')} player={recap.mvpWinPlayer} reason={recap.mvpWinReason} star={FABLED} />
          ) : null}
          {recap.mvpLosePlayer !== '' ? (
            <MvpCard title={winnerIsGood === null ? t('邪恶方 MVP') : t('败方 MVP')} player={recap.mvpLosePlayer} reason={recap.mvpLoseReason} star={black(0.35)} />
          ) : null}
        </div>
      ) : recap.mvpPlayer !== '' ? (
        <MvpCard title={t('本局最佳')} player={recap.mvpPlayer} reason={recap.mvpReason} star={FABLED} />
      ) : null}

      <div style={{ ...rounded(14, 600), color: black(0.4), textAlign: 'center' }}>{t('说书人魔典 · AI 复盘')}</div>
    </div>
  )
}

// MARK: 下载图标、画图

/** 下载过的图标（data URL），null 表示下载失败（多半是图标站不允许跨域） */
const iconCache = new Map<string, string | null>()

export function cachedIcons(urls: string[]): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (const u of urls) out[u] = iconCache.get(u) ?? null
  return out
}

export const iconIsCached = (url: string) => typeof iconCache.get(url) === 'string'

/** 把图标下载成 data URL，最多等 timeoutMs。先直接跨域取，取不到再试 <img crossOrigin> 画到画布上 */
export async function fetchIcons(urls: string[], timeoutMs = 8000): Promise<void> {
  const todo = urls.filter((u) => !iconIsCached(u))
  if (todo.length === 0) return
  const all = Promise.all(todo.map(async (u) => {
    const data = await iconDataURL(u, timeoutMs) ?? await imageAsDataURL(u)
    iconCache.set(u, data)
  }))
  await Promise.race([all, new Promise((r) => setTimeout(r, timeoutMs))])
}

function imageAsDataURL(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.referrerPolicy = 'no-referrer'
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth
        canvas.height = img.naturalHeight
        canvas.getContext('2d')?.drawImage(img, 0, 0)
        resolve(canvas.toDataURL('image/png'))
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = url
  })
}

/** 把海报画成 PNG（2 倍） */
export async function renderRecapPoster(game: GameSaveData, recap: RecapData, names?: string[]): Promise<Blob | null> {
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;pointer-events:none;'
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    const urls = [...new Set(game.playersAssignedCharacters.map((c) => c.imageURL).filter((u) => u !== ''))]
    // 不用 flushSync：玩家页是在 useEffect 里调用的，那时 React 不让同步渲染，会画出空白。渲染完等节点出来再截
    root.render(<RecapPoster game={game} recap={recap} icons={cachedIcons(urls)} names={names} />)
    for (let i = 0; i < 100 && !host.firstElementChild; i++) await new Promise((r) => setTimeout(r, 20))
    const node = host.firstElementChild as HTMLElement | null
    if (!node) return null
    await Promise.all([...node.querySelectorAll('img')].map((img) => img.decode().catch(() => {})))
    if (document.fonts?.ready) await document.fonts.ready
    return await snapshotBlob(node, { pixelRatio: 2, width: 900, backgroundColor: '#efe8e6', skipFonts: true, cacheBust: false })
  } catch {
    return null
  } finally {
    root.unmount()
    host.remove()
  }
}
