// 配版用的卡牌正反面、排牌的格子和淡入淡出
import { Children, isValidElement, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Character } from '../game/types'
import { CachedImage } from '../ui/CachedImage'
import { inkOf } from '../game/teams'
import { rounded } from '../ui/kit'

/** 牌变淡（没选中的牌） */
const layer = (dim: number): React.CSSProperties => ({ opacity: dim, transition: 'opacity .3s ease-in-out' })

/** 一张牌（2026-12-19 改版）：浅浅的阵营色底，一圈阵营色细框，不再是粗色边加白圈 */
function CardFrame({ color, children, dim = 1, selected }: { color: string; children: React.ReactNode; dim?: number; selected?: boolean }) {
  const ink = inkOf(color)
  // 选牌页（selected 有值）：没选的是素净的灰卡，选中的才有阵营色底、粗框和右上角的勾
  const off = selected === false
  return (
    <div style={{
      position: 'relative', width: 200, height: 300, flexShrink: 0, borderRadius: 22, overflow: 'hidden',
      background: off ? 'var(--paper)' : `color-mix(in srgb, ${ink} 20%, var(--paper))`,
      boxShadow: off ? 'inset 0 0 0 2px var(--line)' : `inset 0 0 0 ${selected ? 6 : 3}px ${ink}, 0 4px 14px rgba(0,0,0,0.12)`,
      transition: 'background .2s, box-shadow .2s',
      ...layer(dim),
    }}>
      {children}
      {selected ? (
        <div style={{ position: 'absolute', top: 14, right: 14, width: 44, height: 44, borderRadius: '50%', background: ink, color: 'var(--paper)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </div>
      ) : null}
    </div>
  )
}

export function CardFront({ character, cardColor, dim = 1, selected }: { character: Character; cardColor: string; dim?: number; selected?: boolean }) {
  const ink = inkOf(cardColor)
  const off = selected === false
  return (
    <CardFrame color={cardColor} dim={dim} selected={selected}>
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, width: '100%', height: '100%' }}>
        <div style={{ marginTop: 26, width: 136, height: 136, flexShrink: 0, borderRadius: '50%', background: 'var(--disc)', boxShadow: off ? 'none' : `inset 0 0 0 2px ${ink}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <CachedImage url={character.imageURL} size={124} />
        </div>
        <div style={{
          flex: 1, alignSelf: 'stretch', padding: '0 12px', display: 'flex', alignItems: 'center', justifyContent: 'center',
          minHeight: 0,
        }}>
          <div style={{ ...rounded(32, 800), color: off ? 'var(--muted)' : ink, textAlign: 'center' }}>{character.name}</div>
        </div>
      </div>
    </CardFrame>
  )
}

/** 星芒，(x, y) 是中心，r 是半径 */
const sparkle = (x: number, y: number, r: number) =>
  `M${x} ${y - r} Q${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y} Q${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r} Q${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y} Q${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r}Z`
const STARS: [number, number, number, number][] = [[34, 36, 6, 0.9], [58, 22, 3, 0.6], [150, 26, 3, 0.5], [28, 82, 3.5, 0.55], [150, 100, 2.6, 0.5], [84, 70, 2.4, 0.45]]
/** 房子上亮着的窗：x, y, 亮度 */
const WINDOWS: [number, number, number][] = [[20, 156, 0.9], [30, 162, 0.5], [100, 152, 0.9], [112, 152, 0.5], [104, 164, 0.55], [134, 162, 0.9], [144, 162, 0.5]]
/** 水里的倒影：整片小镇（越往下越短越淡）、钟楼、月亮各几道 */
const RIPPLES = [124, 100, 112, 76, 92, 56, 66, 34, 42, 22].map((w, i) => ({ x: 86, y: 186 + i * 7, w, o: 0.4 - i * 0.03, sw: 3 }))
  .concat([0, 1, 2, 3, 4, 5].map((i) => ({ x: 70, y: 189 + i * 7, w: 14 - (i % 2) * 4, o: 0.85 - i * 0.1, sw: 3.5 })))
  .concat([[208, 26], [215, 18], [222, 22], [229, 12]].map(([y, w], i) => ({ x: 110, y, w, o: 0.8 - i * 0.15, sw: 3 })))

/** 卡背：河边的小镇和钟楼，满月，水里有倒影（2026-12-21 用户从二十几种里挑的，以前是一弯月亮和几颗星，再以前是问号图）。挖空的地方（窗、钟面）用牌的底色 */
export function CardBack({ cardColor, dim = 1, stamp }: { cardColor: string; dim?: number; stamp?: string }) {
  const ink = inkOf(cardColor)
  const hole = `color-mix(in srgb, ${ink} 20%, var(--paper))`
  return (
    <CardFrame color={cardColor} dim={dim}>
      <svg viewBox="0 0 172 272" style={{ position: 'absolute', inset: 14, width: 172, height: 272, color: ink }} fill="currentColor">
        <rect x="1.5" y="1.5" width="169" height="269" rx="12" fill="none" stroke="currentColor" strokeWidth="2" opacity=".45" />
        <rect x="9" y="9" width="154" height="254" rx="7" fill="none" stroke="currentColor" strokeWidth="1" opacity=".3" />
        {/* 满月和光晕 */}
        <circle cx="110" cy="60" r="42" opacity=".07" /><circle cx="110" cy="60" r="33" opacity=".1" /><circle cx="110" cy="60" r="24" />
        {STARS.map(([x, y, r, o]) => <path key={`${x}-${y}`} d={sparkle(x, y, r)} opacity={o} />)}
        {/* 远处的屋顶淡一层 */}
        <path d="M10 176 V136 l10 -8 l10 8 v-6 l12 -10 l12 10 V176 Z M96 176 V128 l12 -10 l12 10 v4 l10 -8 l12 8 l10 -4 V176Z" opacity=".35" />
        {/* 钟楼：尖顶、小旗、钟面（指针快到午夜）、拱窗 */}
        <path d="M70 52 L83 90 H57 Z" /><rect x="69" y="42" width="2" height="12" /><path d="M70 40 l5 3 l-5 3 z" />
        <rect x="56" y="88" width="28" height="6" rx="1" /><rect x="58" y="94" width="24" height="82" />
        <circle cx="70" cy="114" r="9" fill={hole} /><circle cx="70" cy="114" r="9" fill="none" stroke="currentColor" strokeWidth="1.2" opacity=".5" />
        <path d="M70 114 V107.5 M70 114 L74.5 116.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        <path d="M65 150 v-8 a5 5 0 0 1 10 0 v8 z" fill={hole} opacity=".85" />
        {/* 近处的房子和烟囱 */}
        <path d="M10 176 V150 L26 136 L42 150 V176 Z M92 176 V146 L108 132 L124 146 V176 Z M124 176 V156 L140 142 L156 156 V176Z" /><rect x="114" y="134" width="5" height="10" />
        {WINDOWS.map(([x, y, o]) => <rect key={`${x}-${y}`} x={x} y={y} width="5" height="7" rx="1" fill={hole} opacity={o} />)}
        {/* 河岸和倒影 */}
        <path d="M12 177 H160" stroke="currentColor" strokeWidth="2" />
        {RIPPLES.map((r) => <line key={`${r.x}-${r.y}`} x1={r.x - r.w / 2} y1={r.y} x2={r.x + r.w / 2} y2={r.y} stroke="currentColor" strokeWidth={r.sw} strokeLinecap="round" opacity={r.o.toFixed(2)} />)}
      </svg>
      {stamp ? <TakenStamp text={stamp} /> : null}
    </CardFrame>
  )
}

/** 抽走了的牌：整张盖一层底色淡到三成左右，斜着盖一个章（2026-12-21 用户选的，以前只淡到 0.7，看不出来） */
function TakenStamp({ text }: { text: string }) {
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'color-mix(in srgb, var(--mainbg) 72%, transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ ...rounded(30, 900), color: 'var(--ink)', border: '4px solid var(--ink)', borderRadius: 14, padding: '6px 16px', transform: 'rotate(-12deg)' }}>{text}</div>
    </div>
  )
}

/** 牌的阵营色：四类角色各自的颜色，别的（旅行者、自制的类型）用 fallback */
export const cardColorOf = (team: string, fallback = 'var(--townsfolk)') =>
  ['demon', 'minion', 'outsider', 'townsfolk'].includes(team) ? `var(--${team})` : fallback

/** 出现时淡入、消失时淡出再卸载，返回要不要渲染、现在是不是显示 */
export function usePresence(open: boolean, ms: number) {
  const [mounted, setMounted] = useState(open)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (open) {
      setMounted(true)
      let r2 = 0
      const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setShown(true)) })
      return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2) }
    }
    setShown(false)
    const t = window.setTimeout(() => setMounted(false), ms)
    return () => window.clearTimeout(t)
  }, [open, ms])
  return { mounted: mounted || open, shown: open && shown }
}

/**
 * 排牌的格子：按宽度算一行几张，200×300 的牌整张缩放进格子（手机竖屏一行三四张，iPad 一行七八张）。
 * target：一张牌大约多宽，min：一行至少几张
 */
export function CardGrid({ target, min = 3, center, children, style, ...rest }: {
  target: number
  min?: number
  /** 最后一行不满时居中（和 HFlow center 一样） */
  center?: boolean
  children: React.ReactNode
  style?: React.CSSProperties
} & React.HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const cs = getComputedStyle(el)
    setWidth(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight))
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const gap = 10
  const cols = Math.max(min, Math.floor((width + gap) / (target + gap)))
  const cell = width > 0 ? (width - gap * (cols - 1)) / cols : 0
  return (
    <div
      {...rest}
      ref={ref}
      style={{
        ...(center
          ? { display: 'flex', flexWrap: 'wrap', justifyContent: 'center' }
          : { display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }),
        gap: `${gap + 4}px ${gap}px`, ...style,
      }}
    >
      {Children.toArray(children).map((child, i) => (
        <div key={isValidElement(child) && child.key !== null ? child.key : i} style={{ position: 'relative', height: cell * 1.5, width: center ? Math.floor(cell * 100) / 100 : undefined }}>
          <div style={{ position: 'absolute', left: 0, top: 0, width: 200, height: 300, transform: `scale(${cell / 200})`, transformOrigin: 'top left' }}>
            {child}
          </div>
        </div>
      ))}
    </div>
  )
}
