import { describe, expect, it } from 'vitest'
import { addLine, cleanTranscript, transcriptForAI } from './transcript'

describe('公聊转写整理', () => {
  it('扔掉 Whisper 编出来的视频结尾话', () => {
    expect(cleanTranscript('请不吝点赞 订阅 转发 打赏支持明镜与点点栏目')).toBe('')
    expect(cleanTranscript('字幕由Amara.org社区提供')).toBe('')
    expect(cleanTranscript('谢谢大家观看。')).toBe('')
    expect(cleanTranscript('我觉得3号是恶魔。谢谢观看！')).toBe('我觉得3号是恶魔。')
    expect(cleanTranscript('嗯嗯嗯')).toBe('')
  })
  it('同一句连着重复的只留一遍，正常的话不动', () => {
    expect(cleanTranscript('我是好人。我是好人。我是好人。你信我。')).toBe('我是好人。 你信我。')
    expect(cleanTranscript('我提名五号我提名五号我提名五号我提名五号')).toBe('我提名五号')
    expect(cleanTranscript('  5号昨天说他是厨师，得到了1  ')).toBe('5号昨天说他是厨师，得到了1')
  })
  it('按时间排、给 AI 的文字按天分开', () => {
    let lines = addLine([], { at: new Date(2026, 0, 20, 21, 5).getTime(), phase: '第2天', text: '后说的' })
    lines = addLine(lines, { at: new Date(2026, 0, 20, 20, 1).getTime(), phase: '第1天', text: '先说的' })
    expect(lines.map((l) => l.text)).toEqual(['先说的', '后说的'])
    expect(transcriptForAI(lines)).toBe('—— 第1天 ——\n[20:01] 先说的\n—— 第2天 ——\n[21:05] 后说的')
    expect(transcriptForAI(undefined)).toBe('')
    expect(transcriptForAI(lines, 10)).toHaveLength(10)
  })
})
