// 现在是第几天、第几夜：数记录里的“白天”“夜晚”
import type { GameLogEntry } from './types'
import { t } from '../i18n'

/**
 * 阶段名，中文。这是数据：发给中转和玩家手机（玩家页拿它和“配版”比较），不要翻译。
 * 界面上显示用 phaseText
 */
export function phaseLabel(gameState: number, allLogs: GameLogEntry[]): string {
  if (gameState === 0) return '配版' // i18n-ignore 数据
  if (gameState === 1) return '第一夜' // i18n-ignore 数据
  if (gameState === 2) return `第${Math.max(1, allLogs.filter((l) => l.type === 10).length)}天` // i18n-ignore 数据
  return `第${allLogs.filter((l) => l.type === 11).length + 1}夜` // i18n-ignore 数据
}

/** 把 phaseLabel 给的中文阶段名换成界面语言（玩家页显示中转发来的阶段名也能用） */
export function phaseText(label: string): string {
  if (label === '配版') return t('配版') // i18n-ignore 左边比较的是数据
  // 第一夜也写成“第1夜”，和“第1天”“第2夜”一样用数字（2026-12-12 用户要的）
  if (label === '第一夜') return t('第{n}夜', { n: 1 }) // i18n-ignore 同上
  const m = /^第(\d+)([天夜])$/.exec(label) // i18n-ignore 同上
  if (!m) return label
  return m[2] === '天' ? t('第{n}天', { n: m[1] }) : t('第{n}夜', { n: m[1] }) // i18n-ignore 同上
}

/** 小镇顶上写的阶段：结束了写哪边赢，不再写停在第几天（2026-12-22） */
export function townPhase(s: { gameState: number; allLogs: GameLogEntry[]; gameWinner: string }): string {
  if (s.gameWinner) return s.gameWinner === 'evil' ? t('已结束 · 邪恶胜利') : t('已结束 · 善良胜利')
  return phaseText(phaseLabel(s.gameState, s.allLogs))
}

/** 阶段名（phaseLabel 给的）是第几夜还是第几天；配版、认不出的是 null */
export function phaseOrder(label: string): { night: boolean; n: number } | null {
  if (label === '第一夜') return { night: true, n: 1 } // i18n-ignore 比较的是数据
  const m = /^第(\d+)([天夜])$/.exec(label) // i18n-ignore 同上
  return m ? { night: m[2] === '夜', n: Number(m[1]) } : null // i18n-ignore 同上
}
