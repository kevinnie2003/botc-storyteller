// AI 说书的回答里，要给玩家看的话单独一行，写成【给3号】……（prompts.ts 的 advisorSystem 里规定的）
/** 认出来给几号（从 0 开始）、写什么；普通的一行返回 null。外面的列表符号、加粗、整句的引号去掉 */
export function sayLine(line: string, players: number): { seat: number; text: string } | null {
  const m = /^[\s*•-]*(?:\d+[.、)]\s*)?\**【\s*给\s*(\d+)\s*号[^】]*】\**\s*[：:]?\s*(.+)$/.exec(line) // i18n-ignore 提示词里定的记号
  if (!m) return null
  const seat = +m[1] - 1
  let text = m[2].replace(/\*\*/g, '').trim()
  const quoted = /^[“"「](.*)[”"」]$/.exec(text)
  if (quoted && !/[“”"「」]/.test(quoted[1])) text = quoted[1].trim()
  return seat >= 0 && seat < players && text ? { seat, text } : null
}
