// 配版用的卡牌正反面和几个共用的小东西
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

const cardBackURL = `${import.meta.env.BASE_URL}card_back.png`

/** 卡背：问号图当遮罩，涂成阵营色 */
export function CardBack({ cardColor, dim = 1 }: { cardColor: string; dim?: number }) {
  return (
    <CardFrame color={cardColor} dim={dim}>
      <div style={{
        position: 'absolute', inset: 14, background: inkOf(cardColor),
        WebkitMaskImage: `url(${cardBackURL})`, maskImage: `url(${cardBackURL})`,
        WebkitMaskSize: 'contain', maskSize: 'contain',
        WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center', maskPosition: 'center',
      }} />
    </CardFrame>
  )
}

/** 阵营色，配版页里重复角色、抽卡页都这样取 */
export const cardColorOf = (team: string, fallback = 'var(--townsfolk)') =>
  team === 'demon' ? 'var(--demon)' : team === 'minion' ? 'var(--minion)' : team === 'outsider' ? 'var(--outsider)'
    : team === 'townsfolk' ? 'var(--townsfolk)' : fallback

/**
 * 一行排满换行，间距默认 8。
 * center：每一行各自居中（horizontalAlignment: .center）。
 * 默认（.leading）时，HFlow 的宽度只包住最宽的那一行，放在居中的 VStack 里整块居中、行内靠左。
 * CSS 的换行 flex 做不到“包住内容”，所以量一下子元素的宽度自己算
 */
export function HFlow({ center, children, style, ...rest }: {
  center?: boolean
  children: React.ReactNode
  style?: React.CSSProperties
} & React.HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null)
  const [hugWidth, setHugWidth] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (center) return
    const el = ref.current
    const parent = el?.parentElement
    if (!el || !parent) return
    const measure = () => {
      const cs = getComputedStyle(el)
      const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)
      const avail = parent.clientWidth - parseFloat(getComputedStyle(parent).paddingLeft) - parseFloat(getComputedStyle(parent).paddingRight) - padX
      let row = 0
      let widest = 0
      for (const c of Array.from(el.children) as HTMLElement[]) {
        const w = c.offsetWidth
        const next = row === 0 ? w : row + 8 + w
        if (next > avail && row > 0) { widest = Math.max(widest, row); row = w } else row = next
      }
      widest = Math.max(widest, row)
      setHugWidth(widest > 0 ? Math.ceil(widest + padX) : null)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(parent)
    const mo = new MutationObserver(measure)
    mo.observe(el, { childList: true })
    return () => { ro.disconnect(); mo.disconnect() }
  }, [center])
  return (
    <div
      {...rest}
      ref={ref}
      style={{
        display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: center ? 'flex-start' : 'center',
        justifyContent: center ? 'center' : 'flex-start',
        width: center || hugWidth === null ? '100%' : hugWidth, maxWidth: '100%', alignSelf: 'center',
        marginLeft: 'auto', marginRight: 'auto',
        ...style,
      }}
    >
      {children}
    </div>
  )
}

/**
 * 配版页的方角描边按钮：mainbg 底、圆角 10。
 * CSS 的 border 占地方，所以内边距减掉半条线，外框大小不变
 */
export const boxButton = (size: number, padH: number, padV: number, line: number): React.CSSProperties => ({
  ...rounded(size, 700), color: 'var(--ink)', padding: `${padV - line / 2}px ${padH - line / 2}px`, background: 'var(--mainbg)',
  border: line ? '1px solid var(--line)' : 'none', borderRadius: 10, whiteSpace: 'nowrap', flexShrink: 0,
})

/** SF Symbol plus.circle.fill：实心圆，中间的加号是镂空的 */
export function PlusCircleFill({ size, color = 'var(--ink)' }: { size: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ display: 'block' }}>
      <defs>
        <mask id="st-plus-hole">
          <rect width="100" height="100" fill="#fff" />
          <path d="M50 27 V73 M27 50 H73" stroke="#000" strokeWidth="8.5" strokeLinecap="round" />
        </mask>
      </defs>
      <circle cx="50" cy="50" r="50" fill={color} mask="url(#st-plus-hole)" />
    </svg>
  )
}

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
 * 手机上的牌格子：按宽度算一行几张（竖屏 3、4 张，横屏更多），200×300 的牌整张缩小放进格子。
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
