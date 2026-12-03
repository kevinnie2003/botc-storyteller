// 只给 AI 看（提示词是中文），不翻译，所以中文行都标了 i18n-ignore
// 给 AI（复盘、说书人顾问）看的整局记录文字。界面上的整局记录不用它，用的是记录里的结构化字段。
// 和记录自带的 logText 比，这里多做了几件事：
// - 说书人（座位号 21）写成“说书人”，包括无神论者这类局里说书人被提名
// - 投票写出每个投票的人和票数（logText 里投票是空的）
// - 白天黑夜带编号：第1夜、第1天、第2夜……
// - 白天被提名、票数最多的那个人死了，标成“被处决”；被提名的是旅行者就标“被流放”
import type { GameLogEntry } from '../game/types'
import { deathKinds, isExile, STORYTELLER_SEAT, voteText } from '../game/deaths'

/** 记录里的一个人：座位号加角色名，说书人写“说书人” */
function who(num: number | undefined, character: string | undefined): string {
  if (num === undefined || num >= STORYTELLER_SEAT) return '说书人' // i18n-ignore
  return `${num}号${character ? ` ${character}` : ''}` // i18n-ignore
}

/** 把整局记录转成一行一行的文字 */
export function aiLogLines(logs: GameLogEntry[]): string[] {
  const kinds = deathKinds(logs)
  const lines: string[] = []
  let night = 0
  let day = 0
  for (const e of logs) {
    const n = e.playerNumbers ?? []
    const c = e.playerCharacters ?? []
    switch (e.type) {
      case 9:
        night = 1
        lines.push('—— 第1夜 ——') // i18n-ignore
        break
      case 10:
        day += 1
        lines.push(`—— 第${day}天 ——`) // i18n-ignore
        break
      case 11:
        night += 1
        lines.push(`—— 第${night}夜 ——`) // i18n-ignore
        break
      case 2: {
        const head = e.messager < 0 ? `${e.characterName} 被唤醒了` : `${e.messager}号 ${e.characterName} 被唤醒了` // i18n-ignore
        lines.push(e.message ? `${head}：${e.message}` : head)
        break
      }
      case 3:
        lines.push(`${who(e.messager, e.messager >= STORYTELLER_SEAT ? '' : e.characterName)}：${e.message}`)
        break
      case 4: {
        const traveler = isExile(e)
        lines.push(`${who(n[0] ?? e.messager, c[0] ?? e.characterName)} ${traveler ? '要流放' : '提名了'} ${who(n[1] ?? STORYTELLER_SEAT, c[1])}`) // i18n-ignore
        break
      }
      case 5:
        lines.push(voteText(e))
        break
      case 6:
        lines.push(`${who(e.messager, e.characterName)} ${kinds.get(e.id) ?? '死亡'}`) // i18n-ignore
        break
      default: {
        // 其他（发角色、标签、伪装、开局……）沿用记录自带的文字，去掉分隔线；说书人编号换成“说书人”
        const text = e.logText.split('\n').filter((l) => !l.startsWith('====') && !l.startsWith('----')).join(' ').trim()
        if (text) lines.push(text.replace(/(^|\s)21号玩家/g, '$1说书人')) // i18n-ignore
      }
    }
  }
  return lines
}
