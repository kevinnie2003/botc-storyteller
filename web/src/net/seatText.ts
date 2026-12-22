// 从 AI 写的“2号 占卜师”里认出几号。战绩的 MVP（playMetrics.ts）和复盘长图（ai/recapData.ts）都用
/** “2号 占卜师”“#2 Fortune Teller”“Seat 2” 里的座位号（从 1 开始），认不出是 0 */
export function seatInText(text: unknown): number {
  if (typeof text !== 'string') return 0
  const m = /(\d{1,2})\s*号/.exec(text) ?? /#\s*(\d{1,2})/.exec(text) ?? /\b(?:seat|player)\s*(\d{1,2})\b/i.exec(text) ?? /^\s*(\d{1,2})\b/.exec(text) // i18n-ignore
  return m ? Number(m[1]) : 0
}
