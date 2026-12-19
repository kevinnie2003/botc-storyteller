// 发给旁观的人的魔典、夜晚顺序、记录：记录越打越长，整份发会超过中转一条 64000 字的上限、整条发不出去
// （2026-12-18 一局 12 人的冰与火之歌第三夜以后旁观就不更新了）。所以记录只发和上次不一样的那一截，还是太长就分几条。
// 纯函数，测试见 live.test.ts
import type { ClientMessage, GrimoireInfo, LiveLog, LiveStory } from './protocol'
import { encodeForRelay } from './relay'

/** 一条里记录最多放这么多字，给魔典和夜晚顺序留出地方 */
const MAX_LOG_CHARS = 30_000
/** 中转存的时候一条记录的文字也只留这么长（relay 的 cleanStory） */
const MAX_TEXT = 600

export type LiveFrame = Extract<ClientMessage, { type: 'grimoireLive' }>

/** sent：中转已经有的记录（上一次返回的 logs）。返回要依次发的消息，和发完以后中转有的记录 */
export function liveFrames(grimoire: GrimoireInfo, story: LiveStory, sent: string[]): { frames: LiveFrame[]; logs: string[] } {
  const short = story.logs.map((l): LiveLog => ({ ...l, message: (l.message ?? '').slice(0, MAX_TEXT), logText: (l.logText ?? '').slice(0, MAX_TEXT) }))
  const logs = short.map((l) => encodeForRelay(l))
  let from = 0
  while (from < logs.length && logs[from] === sent[from]) from++
  const frames: LiveFrame[] = []
  let at = from
  do {
    let end = at
    for (let size = 0; end < logs.length && (end === at || size + logs[end].length <= MAX_LOG_CHARS); end++) size += logs[end].length + 1
    frames.push({ type: 'grimoireLive', grimoire, story: { ...story, logs: short.slice(at, end) }, logsFrom: at, ...(end < logs.length ? { more: true as const } : {}) })
    at = end
  } while (at < logs.length)
  return { frames, logs }
}
