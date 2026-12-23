// 录音条上写的“已录几段、转好几段、失败几段”
import { describe, expect, it } from 'vitest'
import { countTalk, newerStat } from './talkCount'
import { talkText } from './TalkStatus'

describe('录音几段的数', () => {
  it('房间里的和还在手机上的加在一起，几项加起来就是已录的段数', () => {
    const c = countTalk({ got: 6, done: 3, empty: 1, lost: 1 }, { busy: 1, failed: 1 })
    expect(c).toEqual({ total: 8, done: 3, waiting: 2, empty: 1, failed: 2, sending: 1 })
    expect(c.done + c.waiting + c.empty + c.failed).toBe(c.total)
  })

  it('没开房间：全由这台手机数', () => {
    expect(countTalk(null, { busy: 2, done: 3, empty: 0, failed: 0 })).toEqual({ total: 5, done: 3, waiting: 2, empty: 0, failed: 0, sending: 2 })
  })

  it('中转收到了、回音还没到：同一段只算一次，也不用再等着不关页面', () => {
    expect(countTalk({ got: 2, done: 2, empty: 0, lost: 0, ids: ['a', 'b'] }, { busy: 1, ids: ['b'] })).toEqual({ total: 2, done: 2, waiting: 0, empty: 0, failed: 0, sending: 0 })
    expect(countTalk({ got: 1, done: 1, empty: 0, lost: 0, ids: ['a'] }, { busy: 1, ids: ['b'] })).toEqual({ total: 2, done: 1, waiting: 1, empty: 0, failed: 0, sending: 1 })
  })

  const text = (...a: Parameters<typeof talkText>) => talkText(...a).join('，')
  it('写成一句话：没录完一段时写多久转一次，全转成了、全在转时只写一句', () => {
    expect(text(countTalk(null, { busy: 0 }))).toBe('每半分钟自动转一次文字')
    expect(text(countTalk({ got: 5, done: 5, empty: 0, lost: 0 }, { busy: 0 }))).toBe('录了 5 段，都转成文字了')
    expect(text(countTalk({ got: 5, done: 2, empty: 1, lost: 0 }, { busy: 1 }))).toBe('录了 6 段，2 段已转成文字，3 段还在转，1 段没听到人声')
    expect(text(countTalk({ got: 2, done: 0, empty: 0, lost: 0 }, { busy: 0 }), true)).toBe('录了 2 段，2 段等着转')
    expect(text(countTalk({ got: 2, done: 0, empty: 0, lost: 0 }, { busy: 1 }))).toBe('录了 3 段，正在转文字')
  })

  it('传完一段回来的数比已经收到的旧：不要', () => {
    const now = { got: 3, done: 2, empty: 0, lost: 0 }
    expect(newerStat(now, { got: 3, done: 1, empty: 0, lost: 0 })).toBe(now)
    expect(newerStat(now, undefined)).toBe(now)
    expect(newerStat(null, now)).toBe(now)
    expect(newerStat(now, { got: 4, done: 2, empty: 0, lost: 0 })?.got).toBe(4)
  })
})
