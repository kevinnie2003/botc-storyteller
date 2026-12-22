import { describe, expect, it } from 'vitest'
import { addLine, cleanTranscript, similarity, transcriptChunks, type TranscriptLine } from './transcript'

const transcriptForAI = (lines?: TranscriptLine[]) => transcriptChunks(lines, Infinity)[0] ?? ''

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
    // 多长都整段给，不截
    const many = Array.from({ length: 2000 }, (_, i) => ({ at: new Date(2026, 0, 20, 20, 0).getTime() + i * 1000, phase: i < 1000 ? '第1天' : '第2天', text: '我觉得3号是恶魔，因为他昨天跳了厨师' }))
    expect(transcriptForAI(many)).toContain(`—— 第2天 ——`)
    expect(transcriptForAI(many).split('\n')).toHaveLength(2002)
    // 放不下时切成几段：每段不超过这么长、开头写着第几天，合起来一句不少
    const parts = transcriptChunks(many, 5000)
    expect(parts.length).toBeGreaterThan(5)
    for (const p of parts) { expect(p.length).toBeLessThanOrEqual(5000); expect(p.startsWith('—— 第')).toBe(true) }
    expect(parts.join('\n').split('\n').filter((l) => l.startsWith('[')).length).toBe(2000)
    expect(transcriptChunks(lines, Infinity)).toEqual([transcriptForAI(lines)])
  })
  it('私聊两个人都在录：别的座位一分钟内录到的同一段话只留字多的', () => {
    const at = new Date(2026, 0, 20, 20, 1).getTime()
    const a = { at, phase: '第1天', text: '我是厨师，第一晚得到了1', private: { seat: 3, name: '小明' } }
    const b = { at: at + 5000, phase: '第1天', text: '我是厨师，第一晚得到了1，你呢', private: { seat: 5, name: '小红' } }
    expect(similarity(a.text, b.text)).toBeGreaterThan(0.5)
    expect(similarity('我是厨师', '今天投谁')).toBe(0)
    let lines = addLine([], a)
    lines = addLine(lines, b)
    expect(lines.map((l) => l.text)).toEqual([b.text])
    // 字少的后到，不放
    expect(addLine(lines, { ...a, at: at + 9000 })).toEqual(lines)
    // 同一个座位、隔了一分钟以上、公聊的，都照常放
    expect(addLine(lines, { ...a, private: { seat: 5, name: '小红' } })).toHaveLength(2)
    expect(addLine(lines, { ...a, at: at + 120_000 })).toHaveLength(2)
    expect(addLine(lines, { at, phase: '第1天', text: a.text })).toHaveLength(2)
  })
  it('录的人选了和几号聊：合并时把两边的人凑齐，给 AI 的文字写上', () => {
    const at = new Date(2026, 0, 20, 20, 1).getTime()
    const a = { at, phase: '第1天', text: '我是厨师，第一晚得到了1', private: { seat: 3, name: '小明', with: [5, 0] } }
    const b = { at: at + 5000, phase: '第1天', text: '我是厨师，第一晚得到了1，你呢', private: { seat: 5, name: '小红' } }
    const lines = addLine(addLine([], a), b)
    expect(lines).toEqual([{ ...b, private: { ...b.private, with: [0, 3] } }])
    expect(transcriptForAI(lines)).toContain('（私聊，6号小红的手机录的，和1号、4号聊）')
    expect(transcriptForAI([{ ...b }])).toContain('（私聊，6号小红的手机录的）')
  })
})
