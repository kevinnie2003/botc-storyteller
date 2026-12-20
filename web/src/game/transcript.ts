// 白天公聊的录音转出来的文字（online/recorder.ts 录、中转 transcribe.ts 转）。
// 单独存在这一局的存档里（transcript），不进 allLogs：战绩、时间线、旁观都不受影响，复盘时交给 AI 当参考。

export interface TranscriptLine {
  /** 这一段开始录的时刻（毫秒） */
  at: number
  /** 第几天（phaseLabel 给的中文阶段名，比如“第2天”，是数据不翻译） */
  phase: string
  text: string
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

/** 新转好的一段放进去，按时间排好（几段同时在传，回来的先后不一定） */
export function addLine(lines: TranscriptLine[], line: TranscriptLine): TranscriptLine[] {
  const next = [...lines, line]
  next.sort((a, b) => a.at - b.at)
  return next
}

/** 给 AI 复盘用的文字：按天分开，每段写几点几分，太长从前面截掉 */
export function transcriptForAI(lines: TranscriptLine[] | undefined, max = 12000): string {
  if (!lines?.length) return ''
  const out: string[] = []
  let phase = ''
  for (const l of lines) {
    if (l.phase !== phase) { phase = l.phase; out.push(`—— ${phase} ——`) }
    const d = new Date(l.at)
    out.push(`[${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}] ${l.text}`)
  }
  const text = out.join('\n')
  return text.length > max ? text.slice(text.length - max) : text
}
