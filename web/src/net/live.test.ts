import { describe, expect, it } from 'vitest'
import { liveFrames, type LiveFrame } from './live'
import { encodeForRelay, MAX_FRAME } from './relay'
import type { GrimoireInfo, LiveLog, LiveStory } from './protocol'

const grimoire: GrimoireInfo = { seats: [], bluffs: [], globals: [] }
const log = (i: number, text = '选择一名玩家，然后告知他两名玩家。'.repeat(8)): LiveLog => ({ id: `log-${i}`, timestamp: i, type: 2, messager: 1, playerNumbers: [1, 2], playerCharacters: ['纹章官'], playerTeams: [0], message: text, source: '', characterName: '纹章官', logText: text })
const story = (logs: LiveLog[]): LiveStory => ({ firstNight: false, awake: -1, night: [], idle: [], unassigned: [], alive: [true], logs })
/** 中转那边怎么拼（relay/src/index.ts 的 grimoireLive） */
const merge = (have: LiveLog[], frames: LiveFrame[]) => frames.reduce((a, f) => [...a.slice(0, f.logsFrom), ...f.story!.logs], have)

describe('发给旁观的人的记录', () => {
  it('记录再多，每一条消息中转都收得下，拼起来是完整的', () => {
    const logs = Array.from({ length: 600 }, (_, i) => log(i))
    expect(encodeForRelay(story(logs)).length).toBeGreaterThan(MAX_FRAME * 3)
    const { frames } = liveFrames(grimoire, story(logs), [])
    expect(frames.length).toBeGreaterThan(3)
    for (const f of frames) expect(encodeForRelay(f).length).toBeLessThan(MAX_FRAME)
    expect(frames.map((f) => !!f.more)).toEqual([...frames.slice(1).map(() => true), false])
    expect(merge([], frames)).toEqual(logs)
  })

  it('之后只发新增的；撤销、改了以前的记录，从改的那条开始重发', () => {
    const logs = Array.from({ length: 300 }, (_, i) => log(i))
    const first = liveFrames(grimoire, story(logs), [])
    const same = liveFrames(grimoire, story(logs), first.logs)
    expect(same.frames).toMatchObject([{ logsFrom: 300, story: { logs: [] } }])
    const more = liveFrames(grimoire, story([...logs, log(300)]), first.logs)
    expect(more.frames).toHaveLength(1)
    expect(more.frames[0].story!.logs.map((l) => l.id)).toEqual(['log-300'])
    const undone = logs.slice(0, 298)
    expect(merge(logs, liveFrames(grimoire, story(undone), first.logs).frames)).toEqual(undone)
    const edited = logs.map((l, i) => (i === 290 ? log(i, '改过') : l))
    const e = liveFrames(grimoire, story(edited), first.logs)
    expect(e.frames[0].logsFrom).toBe(290)
    expect(merge(logs, e.frames)).toEqual(edited)
  })

  it('一条特别长的文字也发得出去；还没有记录时也发一条', () => {
    const { frames } = liveFrames(grimoire, story([log(0, '字'.repeat(80_000)), log(1)]), [])
    for (const f of frames) expect(encodeForRelay(f).length).toBeLessThan(MAX_FRAME)
    expect(liveFrames(grimoire, story([]), []).frames).toMatchObject([{ logsFrom: 0, story: { logs: [] } }])
  })
})
