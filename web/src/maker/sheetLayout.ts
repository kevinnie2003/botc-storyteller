// 剧本图的排法（ClassicSheet.tsx 用，单独放好测试）：哪几段并排，特殊规则放不放得进右上角的纸卷
import { MAKER_TEAMS, type DraftRole } from './draft'

/** 有特殊规则、放得进右上角纸卷时：标题挪到左边 */
export const RULES_LAYOUT = { title: { cx: 258, cy: 53, w: 372, h: 98 }, byline: 384, note: { x: 462, y: 9, w: 494, h: 96 } }

/**
 * 分成几行，每行一段或两段并排（botc-script-sheet 的 build_sections）：
 * 恶魔只有一个、紧跟着只有一个传奇或奇遇角色时并排；奇遇角色和传奇角色都在时放到最后一行并排（奇遇在左）
 */
export function sectionRows(roles: DraftRole[]): string[][] {
  const count = (team: string) => roles.filter((r) => r.team === team).length
  let rows = MAKER_TEAMS.filter((team) => count(team)).map((team) => [team as string])
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i][0], b = rows[i + 1][0]
    if (a === 'demon' && count(a) === 1 && (b === 'fabled' || b === 'loric') && count(b) === 1) { rows.splice(i, 2, [a, b]); break }
  }
  const single = (team: string) => rows.some((r) => r.length === 1 && r[0] === team)
  if (single('fabled') && single('loric')) rows = [...rows.filter((r) => !(r.length === 1 && (r[0] === 'fabled' || r[0] === 'loric'))), ['loric', 'fabled']]
  return rows
}

/** 特殊规则的字号：放得进右上角纸卷就返回字号，放不下返回 0（放到正文末尾） */
export function noteFontSize(rules: { name: string; text: string }[]): number {
  if (!rules.length) return 0
  const n = rules.reduce((sum, r) => sum + [...r.text].length + [...r.name].length + 2, 0)
  const { w, h } = RULES_LAYOUT.note
  const fs = Math.min(12.5, Math.sqrt(((w - 36) * (h - (rules.length === 1 ? 34 : 14))) / (1.5 * Math.max(n, 1))))
  return fs >= 8.4 ? Math.max(fs, 7.2) : 0
}

/** 整页的高，两侧夜晚条的位置 */
export const PAGE_H = 1384
export const STRIP = { y: 236, w: 54, h: 1030 }

/** 夜晚条上 n 个图标（带月亮、太阳）各画多大、隔多远 */
export function stripIcon(n: number): { size: number; gap: number } {
  const size = Math.max(16, Math.min(44, Math.floor((STRIP.h - 60) / Math.max(1, n)) - 7))
  return { size, gap: Math.min(7, size / 4) }
}

/** 两侧从哪个高度起排：两侧一样高，图标多的一侧在整页上下居中（钟楼剧本博物馆的排法），排不下就从最上面起 */
export function stripTop(counts: number[]): number {
  const tall = Math.max(...counts.map((c) => {
    const n = Math.max(1, c), { size, gap } = stripIcon(n)
    return 50 + n * size + (n - 1) * gap
  }))
  return STRIP.y + Math.max(0, Math.round(PAGE_H / 2 - tall / 2 - STRIP.y))
}
