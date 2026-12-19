// 配版几页共用的样式。手机和 iPad 是同一种排法（上面牌、底下操作条），iPad 上牌大一些、边距宽一些
import { useCompact } from '../ui/compact'
import { rounded } from '../ui/kit'

/** 操作条上的按钮，primary 是实心的那个 */
export const barButton = (primary = false): React.CSSProperties => ({
  ...rounded(17, 800), flex: '1 1 0', minWidth: 0, height: 48, borderRadius: 14,
  background: primary ? 'var(--accent)' : 'var(--panel2)', color: primary ? 'var(--accentInk)' : 'var(--ink)', whiteSpace: 'nowrap',
})

/** 能滚的内容区 */
export const phoneScroll: React.CSSProperties = {
  flex: '1 1 0', minHeight: 0, overflowY: 'auto', overflowX: 'hidden',
  display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 12px 24px',
}

/** 小字说明 */
export const phoneHint: React.CSSProperties = { ...rounded(14, 600), lineHeight: 1.4, color: 'color-mix(in srgb, var(--ink) 65%, transparent)' }

/** 一张牌大约多宽：small 是手机上的，iPad 上放大一些 */
export function useCardWidth(small: number) {
  return useCompact() ? small : Math.round(small * 1.4)
}

/** 内容区的边距：iPad 上宽一些 */
export function usePagePad() {
  return useCompact() ? '14px 12px 24px' : '22px 36px 32px'
}
