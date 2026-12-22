// 只给 AI 看（提示词是中文），不翻译，所以中文行都标了 i18n-ignore
// 给 AI（复盘、说书人顾问）看的整局记录文字。界面上的整局记录不用它，用的是记录里的结构化字段。
// 和记录自带的 logText 比，这里多做了几件事：
// - 说书人（座位号 21）写成“说书人”，包括无神论者这类局里说书人被提名
// - 投票写出每个投票的人和票数（logText 里投票是空的）
// - 白天黑夜带编号：第1夜、第1天、第2夜……
// - 白天被提名、票数最多的那个人死了，标成“被处决”；被提名的是旅行者就标“被流放”
import type { GameLogEntry } from '../game/types'
import { clockOf, privateNote, type TranscriptLine } from '../game/transcript'
import { groupLines } from '../game/groupChat'
import type { GroupInfo } from '../net/protocol'
import { deathKinds, isExile, STORYTELLER_SEAT, voteText } from '../game/deaths'

/** 记录里的一个人：座位号加角色名，说书人写“说书人” */
function who(num: number | undefined, character: string | undefined): string {
  if (num === undefined || num >= STORYTELLER_SEAT) return '说书人' // i18n-ignore
  return `${num}号${character ? ` ${character}` : ''}` // i18n-ignore
}

/** 一行文字和它的时刻；head 是“第1天”这样的分段行 */
interface AILogLine { text: string; at: number; head?: string }

/** 把整局记录转成一行一行的文字 */
export const aiLogLines = (logs: GameLogEntry[]): string[] => aiLogEntries(logs).map((l) => l.text)

function aiLogEntries(logs: GameLogEntry[]): AILogLine[] {
  const kinds = deathKinds(logs)
  const out: AILogLine[] = []
  let night = 0
  let day = 0
  for (const [i, e] of logs.entries()) {
    // 提名是投完票才记的，时刻用选好被提名者的时候
    const add = (text: string, head?: string) => { out.push({ text, at: (e.type === 4 && e.at) || e.timestamp, ...(head ? { head } : {}) }) }
    const n = e.playerNumbers ?? []
    const c = e.playerCharacters ?? []
    switch (e.type) {
      case 9:
        night = 1
        add('—— 第1夜 ——', '第1夜') // i18n-ignore
        break
      case 10:
        day += 1
        add(`—— 第${day}天 ——`, `第${day}天`) // i18n-ignore
        break
      case 11:
        night += 1
        add(`—— 第${night}夜 ——`, `第${night}夜`) // i18n-ignore
        break
      case 2: {
        const head = e.messager < 0 ? `${e.characterName} 被唤醒了` : `${e.messager}号 ${e.characterName} 被唤醒了` // i18n-ignore
        add(e.message ? `${head}：${e.message}` : head)
        break
      }
      case 3:
        add(`${who(e.messager, e.messager >= STORYTELLER_SEAT ? '' : e.characterName)}：${e.message}`)
        break
      case 4: {
        const traveler = isExile(e)
        add(`${who(n[0] ?? e.messager, c[0] ?? e.characterName)} ${traveler ? '要流放' : '提名了'} ${who(n[1] ?? STORYTELLER_SEAT, c[1])}`) // i18n-ignore
        break
      }
      case 5: {
        // 过半要几票：免得模型自己算错（以前的存档没记活着几个，就不写）
        const exile = logs[i - 1]?.type === 4 && isExile(logs[i - 1])
        const base = exile ? e.players : e.alive
        add(voteText(e) + (base ? `，${exile ? '流放' : '处决'}要 ${Math.ceil(base / 2)} 票` : '')) // i18n-ignore
        break
      }
      case 6:
        add(`${who(e.messager, e.characterName)} ${kinds.get(e.id) ?? '死亡'}`) // i18n-ignore
        break
      default: {
        // 其他（发角色、标签、伪装、开局……）沿用记录自带的文字，去掉分隔线；说书人编号换成“说书人”
        const text = e.logText.split('\n').filter((l) => !l.startsWith('====') && !l.startsWith('----')).join(' ').trim()
        if (text) add(text.replace(/(^|\s)21号玩家/g, '$1说书人')) // i18n-ignore
      }
    }
  }
  return out
}

/**
 * 整局记录、录音和群聊按时间排成一条线，给 AI 复盘认谁在说话用：提名后面跟着的就是提名的人和被提名的人在说。
 * 录音按中转的时钟记，说书人手机的钟可能差一点，所以只在它自己那一天里找位置，不会跑到夜里去
 */
export function aiTimeline(logs: GameLogEntry[], transcript: readonly TranscriptLine[], groups: readonly GroupInfo[] = []): string {
  const ok = (at: number) => at > 1e12
  const blocks: { head: string; lines: AILogLine[] }[] = [{ head: '', lines: [] }]
  // 太长的只留最后 600 行，但每一夜、每一天的分段都留着，录音、群聊才放得对地方
  const all = aiLogEntries(logs), skip = all.length - 600
  for (const [i, l] of all.entries()) {
    if (l.head) blocks.push({ head: l.head, lines: [] })
    else if (i >= skip) blocks[blocks.length - 1].lines.push(l)
  }
  // 提名的时刻比它的记录早：同一天里按时刻排（以前的存档有没记时刻的，就照原来的顺序）
  for (const b of blocks) if (b.lines.every((l) => ok(l.at))) b.lines.sort((x, y) => x.at - y.at)
  const extra = [
    ...transcript.map((t) => ({ phase: t.phase, at: t.at, text: `录音${privateNote(t)}：${t.text}` })), // i18n-ignore
    ...groupLines(groups, logs).map((m) => ({ phase: m.phase, at: m.at, text: `群聊（${m.seats.map((s) => `${s + 1}号`).join('、')}）${m.from < 0 ? '说书人' : `${m.from + 1}号`}：${m.text}` })), // i18n-ignore
  ]
  for (const t of extra.sort((x, y) => x.at - y.at)) {
    let b = blocks.find((x) => x.head === t.phase)
    if (!b) { b = { head: t.phase, lines: [] }; blocks.push(b) }
    const line = { text: t.text, at: t.at }
    const i = b.lines.findIndex((l) => ok(l.at) && l.at > t.at)
    b.lines.splice(i < 0 ? b.lines.length : i, 0, line)
  }
  return blocks.flatMap((b) => [
    ...(b.head ? [`—— ${b.head} ——`] : []),
    ...b.lines.map((l) => (ok(l.at) ? `[${clockOf(l.at)}] ${l.text}` : l.text)),
  ]).join('\n')
}

/** 只留最近的一段（不超过 max 字），从整行开始，开头补上是第几天第几夜 */
export function recentLines(text: string, max: number): string {
  if (text.length <= max) return text
  const from = text.indexOf('\n', text.length - max) + 1
  const rest = text.slice(from), head = text.slice(0, from).match(/^—— .+ ——$/gm)?.at(-1)
  return ['（更早的省略了）', ...(head && !rest.startsWith('—— ') ? [head] : []), rest].join('\n') // i18n-ignore 给 AI
}
