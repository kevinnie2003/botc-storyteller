// 弹出页：手机上是全屏的一页（MobilePage），iPad 这类大屏上是屏幕中间的一张面板，点外面关掉。
// 两边是同一份内容，标题栏一样（标题、右边的按钮、✕）
import { createPortal } from 'react-dom'
import { MobileHeader, MobilePage } from '../mobile/MobilePage'
import { useCompact } from './compact'

/** 关掉面板后这一小会儿的点击都不算：不然点外面关掉时，同一下（或手快的第二下）会点到下面的座位 */
export function swallowTaps(ms = 350) {
  const stop = (e: Event) => { e.stopPropagation(); e.preventDefault() }
  const kinds = ['pointerdown', 'pointerup', 'click'] as const
  // 等这一下点完再挡
  window.setTimeout(() => {
    for (const k of kinds) window.addEventListener(k, stop, true)
    window.setTimeout(() => { for (const k of kinds) window.removeEventListener(k, stop, true) }, ms)
  })
}

export function Page({ title, onClose, onBackdrop, zIndex, right, children, scroll = true, bodyStyle, width = 760, height }: {
  title: React.ReactNode
  onClose: () => void
  /** 大屏上点外面关掉时用这个（比如写了字的记事本给一个撤销），不传就是 onClose */
  onBackdrop?: () => void
  zIndex: number
  /** 标题栏右边、✕ 左边的按钮 */
  right?: React.ReactNode
  children: React.ReactNode
  /** 内容自己管滚动时传 false */
  scroll?: boolean
  bodyStyle?: React.CSSProperties
  /** 大屏上面板多宽 */
  width?: number
  /** 大屏上面板多高，默认上下各留一些 */
  height?: string
}) {
  const compact = useCompact()
  if (compact) {
    return <MobilePage title={title} onClose={onClose} zIndex={zIndex} right={right} scroll={scroll} bodyStyle={bodyStyle}>{children}</MobilePage>
  }
  const closeOutside = () => { swallowTaps(); (onBackdrop ?? onClose)() }
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink)', animation: 'st-fade .25s ease-out' }}>
      <div onClick={closeOutside} style={{ position: 'absolute', inset: 0, background: 'var(--sheetdim)' }} />
      <div
        data-mobile-page
        className="st-raised"
        style={{
          position: 'relative', width: `min(${width}px, calc(100% - 48px))`, height: height ?? 'calc(100% - 96px)', maxHeight: 'calc(100% - 48px)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--mainbg)', borderRadius: 24,
          boxShadow: '0 18px 60px rgba(0,0,0,.28)', animation: 'st-rise .25s cubic-bezier(.2,.8,.2,1)',
        }}
      >
        <MobileHeader title={title} onClose={onClose} right={right} />
        <div className={scroll ? 'scroll-hidden' : undefined} style={{ flex: 1, minHeight: 0, overflowY: scroll ? 'auto' : 'hidden', overflowX: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', flexDirection: 'column', flex: scroll ? '1 0 auto' : '1 1 0', minHeight: scroll ? undefined : 0, paddingBottom: scroll ? 16 : 0, ...bodyStyle }}>
            {children}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
