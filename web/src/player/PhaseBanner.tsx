// 入夜、天亮的提示：说书人切换白天黑夜时，玩家手机上弹一张卡片。
// 入夜写今天谁被处决（流放）、谁死了；天亮写昨晚谁死了，没人死是平安夜，第一个白天先写“说书人吊死在钟楼上”。
// 死亡跟着死活一起只在白天同步（夜里死的人天亮才知道），内容按房间里现在的死亡算，卡片开着时说书人再点死人也会跟着变。
// 点“知道了”或者看到 10 秒后关掉；点卡片外面不关（容易误触，没看清就没了）。看过哪个阶段存在 localStorage 的 RoomPhaseSeen，刷新页面不会再弹；进了别的房间不弹
import { useEffect, useState } from 'react'
import { Moon, Sunrise } from 'lucide-react'
import { usePlayer } from '../net/player'
import type { PublicDeath, RoomInfo } from '../net/protocol'
import { phaseOrder, phaseText } from '../game/phase'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

const SEEN_KEY = 'RoomPhaseSeen'
const AUTO_CLOSE_MS = 10_000
// 房间信息还没到时用的空列表：选择器每次返回新的 [] 会让 React 无限重渲染
const NO_DEATHS: PublicDeath[] = []
const NO_SEATS: RoomInfo['seats'] = []

function readSeen(): string {
  try { return localStorage.getItem(SEEN_KEY) ?? '' } catch { return '' }
}
function writeSeen(v: string) {
  try { localStorage.setItem(SEEN_KEY, v) } catch { /* 存不了就算了 */ }
}

/** 玩家列表、提示卡片里写的死因 */
export function deathCauseText(d: PublicDeath | undefined): string {
  return d?.cause === 'executed' ? t('被处决') : d?.cause === 'exiled' ? t('被流放') : t('死亡')
}

export const CLOSE_PHASE_BANNER = 'trident-close-phase-banner'

export function PhaseBanner() {
  const code = usePlayer((s) => s.code)
  const phase = usePlayer((s) => s.room?.phase ?? '')
  const ended = usePlayer((s) => !!s.room?.ended)
  const [shown, setShown] = useState('')

  useEffect(() => {
    if (!code || !phase) return
    const key = `${code}|${phase}`
    const prev = readSeen()
    if (prev === key) return
    writeSeen(key)
    // 同一个房间里换了阶段才弹（刚进房间、换了房间不弹）
    if (prev.startsWith(`${code}|`) && phaseOrder(phase) && !ended) setShown(phase)
  }, [code, phase, ended])

  // 演示房间的教程替玩家关掉（“帮我做”、往下走时）
  useEffect(() => {
    const close = () => setShown('')
    window.addEventListener(CLOSE_PHASE_BANNER, close)
    return () => window.removeEventListener(CLOSE_PHASE_BANNER, close)
  }, [])

  // 换到下一个阶段、游戏结束了就收起
  const open = !!shown && shown === phase && !ended
  useEffect(() => {
    if (!open) return
    let timer = 0
    const start = () => {
      if (document.visibilityState !== 'visible' || timer) return
      timer = window.setTimeout(() => setShown(''), AUTO_CLOSE_MS)
    }
    start()
    document.addEventListener('visibilitychange', start)
    return () => { document.removeEventListener('visibilitychange', start); window.clearTimeout(timer) }
  }, [open])

  if (!open) return null
  return <Banner phase={shown} onClose={() => setShown('')} />
}

function Banner({ phase, onClose }: { phase: string; onClose: () => void }) {
  const deaths = usePlayer((s) => s.room?.deaths ?? NO_DEATHS)
  const seats = usePlayer((s) => s.room?.seats ?? NO_SEATS)
  const at = phaseOrder(phase)
  if (!at) return null
  const night = at.night
  // 入夜：刚过去的白天（第 n-1 天）死的；天亮：昨晚（第 n 夜）死的
  const list = deaths.filter((d) => (night ? d.night === false && d.n === at.n - 1 : d.night === true && d.n === at.n))
  const lines: string[] = []
  if (!night && at.n === 1) lines.push(t('说书人吊死在钟楼上'))
  if (night && at.n > 1 && !list.some((d) => d.cause !== 'died')) lines.push(t('今天没有人被处决'))
  if (!night && at.n > 1 && !list.length) lines.push(t('昨晚是平安夜'))
  const Icon = night ? Moon : Sunrise

  return (
    <div
      data-tour="phase-banner"
      style={{
        position: 'fixed', inset: 0, zIndex: 60, background: 'var(--sheetdim)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 20, animation: 'st-fade .2s ease-out',
      }}
    >
      <div role="dialog" aria-label={night ? t('入夜了') : t('天亮了')} style={{
        width: 330, maxWidth: '100%', maxHeight: '100%', overflowY: 'auto', background: 'var(--paper)', color: 'var(--ink)', borderRadius: 24,
        border: '1px solid var(--line)', boxShadow: '0 12px 36px rgba(0,0,0,0.28)', animation: 'st-pop .25s ease-out',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: '22px 18px 18px',
      }} className="scroll-hidden st-raised">
        <span style={{
          width: 72, height: 72, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'var(--ink)', color: 'var(--paper)', flexShrink: 0,
        }}><Icon size={38} strokeWidth={2.2} /></span>
        <div style={{ textAlign: 'center', lineHeight: 1.2 }}>
          <div style={rounded(30, 900)}>{night ? t('入夜了') : t('天亮了')}</div>
          <div style={{ ...rounded(14, 800), opacity: 0.6, marginTop: 2 }}>{phaseText(phase)}</div>
        </div>
        {lines.map((l) => (
          <div key={l} style={{ ...rounded(18, 800), textAlign: 'center', lineHeight: 1.35 }}>{l}</div>
        ))}
        {list.length ? (
          <div style={{ alignSelf: 'stretch', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ ...rounded(13, 800), opacity: 0.6 }}>{night ? t('今天') : t('昨晚')}</div>
            {list.map((d) => (
              <div key={d.seat} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', borderRadius: 14, border: '1px solid var(--line)' }}>
                <span style={{
                  width: 34, height: 34, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: 'var(--ink)', color: 'var(--paper)', ...rounded(17, 900),
                }}>{d.seat + 1}</span>
                <span style={{ ...rounded(17, 800), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {/* 座位号在左边圆圈里，这里只写昵称 */}
                  {seats[d.seat]?.name ?? ''}
                </span>
                <span style={{
                  ...rounded(14, 900), flexShrink: 0, padding: '3px 10px', borderRadius: 999,
                  background: d.cause === 'died' ? 'transparent' : 'var(--ink)', color: d.cause === 'died' ? 'var(--ink)' : 'var(--paper)',
                  border: '1px solid var(--line)',
                }}>{deathCauseText(d)}</span>
              </div>
            ))}
          </div>
        ) : null}
        <button onClick={onClose} style={{
          ...rounded(17, 800), alignSelf: 'stretch', padding: '11px 0', borderRadius: 14, background: 'var(--ink)', color: 'var(--paper)', marginTop: 2,
        }}>{t('知道了')}</button>
      </div>
    </div>
  )
}
