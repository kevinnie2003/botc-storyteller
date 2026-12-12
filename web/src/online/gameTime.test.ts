// 聊天里的时间：npm test
import { describe, expect, it } from 'vitest'
import { chatStamps, chatTimeText } from './gameTime'

const at = (h: number, m: number, d = 12) => new Date(2026, 11, d, h, m).getTime()

describe('群聊时间', () => {
  it('第一条和隔了 5 分钟以上的写时间', () => {
    expect(chatStamps([at(20, 0), at(20, 3), at(20, 8), at(20, 9), at(21, 30)])).toEqual([true, false, true, false, true])
    expect(chatStamps([])).toEqual([])
  })
  it('今天只写几点，昨天写“昨天”，更早写日期', () => {
    const now = at(22, 0)
    expect(chatTimeText(at(20, 5), now)).toBe('20:05')
    expect(chatTimeText(at(23, 40, 11), now)).toBe('昨天 23:40')
    expect(chatTimeText(at(9, 5, 8), now)).toMatch(/^12月8日 09:05$/)
  })
})
