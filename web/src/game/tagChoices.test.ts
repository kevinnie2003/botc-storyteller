import { describe, expect, it } from 'vitest'
import { tagChoices } from './tagChoices'
import { makeReminder, type Character } from './types'

const role = (name: string) => ({ name }) as Character
const seats = ['投毒者', '僧侣', '投毒者', '洗衣妇'].map(role)

describe('选标签页列哪些标签', () => {
  it('角色的标记给场上每个拿着这个角色的座位来一份，没人拿着的不列', () => {
    const list = tagChoices([makeReminder('投毒者', '中毒', 2), makeReminder('占卜师', '红鲱鱼', 0)], seats, [])
    expect(list.map((r) => [r.effect, r.playerId])).toEqual([['中毒', 0], ['中毒', 2]])
  })

  it('全局标记照列，传奇角色的只列已经加上的', () => {
    const list = tagChoices([
      makeReminder('善良', '善良', 0, true),
      makeReminder('天使', '庇护', 5, false, -2),
      makeReminder('公爵夫人', '访客', 5, false, -2),
    ], seats, [role('天使')])
    expect(list.map((r) => r.effect)).toEqual(['善良', '庇护'])
  })

  it('指定了座位的自定义标记，同一个角色的别的座位也各来一份；别的编号不列', () => {
    const list = tagChoices([makeReminder('投毒者', '自制', 2, false, 2), makeReminder('说书人', '奇怪', 5, false, -3)], seats, [])
    expect(list.map((r) => r.playerId)).toEqual([2, 0])
  })

  it('按剧本里标记的顺序排', () => {
    const list = tagChoices([makeReminder('僧侣', '保护', 0), makeReminder('投毒者', '中毒', 2), makeReminder('洗衣妇', '镇民', 0)], seats, [])
    expect(list.map((r) => `${r.effect}${r.playerId}`)).toEqual(['保护1', '中毒0', '中毒2', '镇民3'])
  })

  it('剧本自己写的传奇角色：标记读进来编号是 -1，加上了这个角色才列', () => {
    const own = [makeReminder('自制传奇', '祝福', 5)]
    expect(tagChoices(own, seats, [])).toEqual([])
    expect(tagChoices(own, seats, [role('自制传奇')]).map((r) => [r.effect, r.playerId])).toEqual([['祝福', -2]])
  })
})
