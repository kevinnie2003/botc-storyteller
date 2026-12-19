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

/** 四角的小星星，(x, y) 是中心，r 是半径 */
const sparkle = (x: number, y: number, r: number) =>
  `M${x} ${y - r} Q${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y} Q${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r} Q${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y} Q${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r}Z`
const STARS: [number, number, number][] = [[46, 62, 9], [128, 78, 6], [140, 186, 8], [38, 170, 5], [100, 214, 5], [64, 112, 4]]

/** 卡背：阵营色的细框里一弯月亮和几颗星（2026-12-19 自己画的，不再用问号图） */
export function CardBack({ cardColor, dim = 1 }: { cardColor: string; dim?: number }) {
  const ink = inkOf(cardColor)
  return (
    <CardFrame color={cardColor} dim={dim}>
      <svg viewBox="0 0 172 272" style={{ position: 'absolute', inset: 14, width: 172, height: 272, color: ink }} fill="currentColor">
        <rect x="1.5" y="1.5" width="169" height="269" rx="12" fill="none" stroke="currentColor" strokeWidth="2" opacity=".45" />
        <rect x="9" y="9" width="154" height="254" rx="7" fill="none" stroke="currentColor" strokeWidth="1" opacity=".3" />
        {/* 月亮：大圆减去偏右上的圆 */}
        <path d="M86 92a44 44 0 1 0 38 66a36 36 0 1 1 -38 -66z" transform="translate(-6 0)" />
        {STARS.map(([x, y, r]) => <path key={`${x}-${y}`} d={sparkle(x, y, r)} opacity={r > 6 ? 0.9 : 0.6} />)}
        <circle cx="70" cy="248" r="2.4" opacity=".5" /><circle cx="86" cy="248" r="2.4" opacity=".5" /><circle cx="102" cy="248" r="2.4" opacity=".5" />
      </svg>
    </CardFrame>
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
