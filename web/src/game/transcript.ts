// 白天录音转出来的文字：说书人录的公聊和私聊（online/recorder.ts 录、中转 transcribe.ts 或 GPT 转），玩家用自己手机录的私聊（player/talkRecorder.ts 录、online/talkSync.ts 转）。
// 单独存在这一局的存档里（transcript），不进 allLogs：战绩、时间线都不受影响，复盘时交给 AI 当参考。公聊的发给旁观的人看，私聊的游戏中谁都看不到（说书人除外）。

export interface TranscriptLine {
  /** 这一段开始录的时刻（毫秒） */
  at: number
  /** 第几天（phaseLabel 给的中文阶段名，比如“第2天”，是数据不翻译） */
  phase: string
  text: string
  /** 私聊：哪个座位（从 0 开始，-1 是说书人）的手机录的、他的昵称、他选的和谁聊（也是 -1 是说书人；没选就没有）。没有 private 就是说书人录的公聊 */
  private?: { seat: number; name: string; with?: number[] }
}

/**
 * Whisper 遇到安静、噪音时会编出视频结尾那种话（训练数据里的字幕），中文最常见的是这些。
 * 整句命中就扔掉
 */
const JUNK = [
  /点赞/, /订阅/, /打赏/, /转发/, /关注.*(频道|账号)/, /明镜与点点/, /字幕(由|制作|製作|提供|志愿|組|组)/, /中文字幕/, /字幕\s*by/i, // i18n-ignore 比较的是转出来的文字
  /(谢谢|感谢|多谢)(大家|各位)?(的)?(观看|收看|收听|聆听)/, /下(期|集|次)(再见|见)/, /Amara/i, /优优独播/, /YoYo/i, // i18n-ignore 比较的是转出来的文字
  /thank(s| you) for watching/i, /please subscribe/i, /^(嗯|啊|呃|哦|喔)+$/, // i18n-ignore 比较的是转出来的文字
]

/** 一段转出来的文字整理一下：扔掉编出来的句子，同一句连着重复三遍以上的只留一遍。什么都不剩就是空字符串 */
export function cleanTranscript(raw: string): string {
  const parts = raw.replace(/\s+/g, ' ').split(/(?<=[。！？!?；;])\s*|\s{2,}/).map((p) => p.trim()).filter(Boolean)
  const kept: string[] = []
  for (const p of parts) {
    const core = p.replace(/[\s,，。.！!？?；;、…~～]+/g, '')
    if (!core || JUNK.some((r) => r.test(core))) continue
    const last = kept.length ? kept[kept.length - 1].replace(/[\s,，。.！!？?；;、…~～]+/g, '') : ''
    if (core === last) continue
    kept.push(p)
  }
  // 一句话里同一个短语原样重复好几遍（“我是好人我是好人我是好人……”）：压成一遍
  return kept.join(' ').replace(/(.{2,12}?)\1{3,}/g, '$1').trim()
}

/** 两段文字有多像（0 到 1）：按相邻两个字算，标点和空格不算 */
export function similarity(a: string, b: string): number {
  const grams = (x: string) => {
    const c = x.replace(/[\s,，。.！!？?；;、…~～]+/g, '')
    const m = new Map<string, number>()
    for (let i = 0; i < c.length - 1; i++) { const g = c.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1) }
    return m
  }
  const ga = grams(a), gb = grams(b)
  let both = 0, total = 0
  for (const [g, n] of ga) { both += Math.min(n, gb.get(g) ?? 0); total += n }
  for (const n of gb.values()) total += n
  return total ? (2 * both) / total : 0
}

/**
 * 新转好的一段放进去，按时间排好（几段同时在传，回来的先后不一定）。
 * 私聊两个人都开着录，同一段话会转两次：别的座位录的、时间差不到一分钟、文字很像的，只留字多的那段，
 * 两个人都算在一起聊的人里
 */
export function addLine(lines: TranscriptLine[], line: TranscriptLine): TranscriptLine[] {
  if (line.private) {
    const twin = lines.find((l) => l.private && l.private.seat !== line.private!.seat && Math.abs(l.at - line.at) < 60_000 && similarity(l.text, line.text) >= 0.5)
    if (twin) {
      const [kept, other] = twin.text.length >= line.text.length ? [twin, line] : [line, twin]
      const together = new Set([...(kept.private!.with ?? []), other.private!.seat, ...(other.private!.with ?? [])])
      together.delete(kept.private!.seat)
      line = { ...kept, private: { ...kept.private!, with: [...together].sort((a, b) => a - b) } }
      lines = lines.filter((l) => l !== twin)
    }
  }
  const next = [...lines, line]
  next.sort((a, b) => a.at - b.at)
  return next
}

/**
 * 这句话是不是真在录音里说过（AI 复盘引用原话时核对，编出来的不显示）：在前后两段（约一分钟）里找，
 * 相邻两个字对上七成就算，因为 AI 会改掉听错的字。英文按相邻两个词比（按字母比，什么话都对得上）
 */
export function wasSaid(quote: string, lines: readonly TranscriptLine[]): boolean {
  const pairs = (x: string) => {
    const words = x.toLowerCase().replace(/[\u0027\u2019]/g, '').match(/[\p{Script=Latin}\p{N}]+|\p{L}/gu) ?? []
    return words.slice(1).map((w, i) => `${words[i]} ${w}`)
  }
  const q = pairs(quote)
  if (q.length < 2 || quote.replace(/[\s\p{P}~]+/gu, '').length < 4) return false
  return lines.some((l, i) => {
    const text = new Set(pairs(`${l.text} ${lines[i + 1]?.text ?? ''}`))
    return q.filter((g) => text.has(g)).length / q.length >= 0.7
  })
}

const whoZh = (seat: number) => (seat < 0 ? '说书人' : `${seat + 1}号`) // i18n-ignore 给 AI 的提示词

/** 给 AI 看时私聊前面写的：是几号的手机录的、和谁聊。公聊是空的 */
export const privateNote = (l: TranscriptLine): string =>
  (l.private ? `（私聊，${whoZh(l.private.seat)}${l.private.name}的手机录的${l.private.with?.length ? `，和${l.private.with.map(whoZh).join('、')}聊` : ''}）` : '') // i18n-ignore 给 AI 的提示词

/** 几点几分 */
export const clockOf = (at: number): string => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/**
 * 整局公聊太长、AI 放不下时，切成每段不超过 size 字的几段（按句切，不切开一句），每段开头都写着是第几天，
 * 让 AI 一段一段先总结（ai/recapTalk.ts）。一句本身就超过 size 的单独成一段
 */
export function transcriptChunks(lines: TranscriptLine[] | undefined, size: number): string[] {
  if (!lines?.length) return []
  const chunks: string[] = []
  let cur: string[] = [], len = 0, phase = ''
  for (const l of lines) {
    const line = `[${clockOf(l.at)}]${privateNote(l)} ${l.text}`
    const head = l.phase !== phase || !cur.length ? `—— ${l.phase} ——` : ''
    const add = (head ? head.length + 1 : 0) + line.length + 1
    if (cur.length && len + add > size) {
      chunks.push(cur.join('\n')); cur = []; len = 0
      cur.push(`—— ${l.phase} ——`); len += l.phase.length + 7
    } else if (head) { cur.push(head); len += head.length + 1 }
    phase = l.phase
    cur.push(line); len += line.length + 1
  }
  if (cur.length) chunks.push(cur.join('\n'))
  return chunks
}
