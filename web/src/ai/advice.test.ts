// AI 说书的回答里哪几行是给玩家看的：npm test
import { describe, expect, it } from 'vitest'
import { sayLine } from './advice'
import { recentLines } from './logText'

describe('sayLine：给玩家看的那一行', () => {
  it('认出几号和要发的话，外面的列表符号、加粗、引号去掉', () => {
    expect(sayLine('【给3号】你的邻座里有 1 名邪恶。', 8)).toEqual({ seat: 2, text: '你的邻座里有 1 名邪恶。' })
    expect(sayLine('- **【给 6号】** “你选的两个人里有恶魔。”', 8)).toEqual({ seat: 5, text: '你选的两个人里有恶魔。' })
    expect(sayLine('1. 【给8号 送葬者】：昨天被处决的是“圣徒”。', 8)).toEqual({ seat: 7, text: '昨天被处决的是“圣徒”。' })
  })
  it('普通的话、没有这个座位、没写内容的不算', () => {
    expect(sayLine('给3号 0 比较好，他会更站得住。', 8)).toBeNull()
    expect(sayLine('【真】1号 和 3号 是同一阵营。', 8)).toBeNull()
    expect(sayLine('【给9号】你好', 8)).toBeNull()
    expect(sayLine('【给0号】你好', 8)).toBeNull()
    expect(sayLine('【给3号】', 8)).toBeNull()
  })
})

describe('recentLines：太长时只留最近的', () => {
  const text = ['—— 第1夜 ——', '甲', '—— 第1天 ——', '乙乙乙乙', '丙丙丙丙'].join('\n')
  it('放得下就原样', () => expect(recentLines(text, 100)).toBe(text))
  it('从整行开始，补上是第几天', () => expect(recentLines(text, 7)).toBe('（更早的省略了）\n—— 第1天 ——\n丙丙丙丙'))
  it('正好从分段那一行开始就不重复写', () => expect(recentLines(text, 21)).toBe('（更早的省略了）\n—— 第1天 ——\n乙乙乙乙\n丙丙丙丙'))
})
