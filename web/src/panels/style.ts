// 右栏面板的描边小工具

type Edge = 'top' | 'bottom' | 'leading' | 'trailing'

/** 画在框里面的细线，不占地方，用内阴影 */
export function edgeBorder(...specs: [number, Edge[]][]): string {
  const parts: string[] = []
  for (const [, edges] of specs) {
    const w = 1
    for (const e of edges) {
      if (e === 'top') parts.push(`inset 0 ${w}px 0 0 var(--line)`)
      if (e === 'bottom') parts.push(`inset 0 -${w}px 0 0 var(--line)`)
      if (e === 'leading') parts.push(`inset ${w}px 0 0 0 var(--line)`)
      if (e === 'trailing') parts.push(`inset -${w}px 0 0 0 var(--line)`)
    }
  }
  return parts.join(', ')
}

/** Circle().stroke(lineWidth: w)：描边骑在边线上，一半在里一半在外 */
export const circleStroke = (w: number, color = 'var(--ink)') =>
  color === 'var(--ink)' ? 'inset 0 0 0 1.5px var(--muted)' : `inset 0 0 0 ${w / 2}px ${color}, 0 0 0 ${w / 2}px ${color}`
