// 发给间谍、寡妇的魔典快照：npm test
import { describe, expect, it } from 'vitest'
import { grimoireSnapshot } from './grimoire'
import { defaultCharacter, makeReminder, type Character } from '../game/types'

const char = (name: string, team: string): Character => ({ ...defaultCharacter, id: name, name, team, imageURL: `https://example.com/${name}.png` })

describe('grimoireSnapshot：魔典快照', () => {
  const players = [char('洗衣妇', 'townsfolk'), char('小恶魔', 'demon'), char('投毒者', 'minion')]
  const poisoned = makeReminder('投毒者', '中毒', 2, false, 0)
  const drunk = { ...makeReminder('说书人', '是酒鬼', 5, false, 0), isReversed: true }
  const base = {
    playersAssignedCharacters: players,
    playersIsAlive: [true, false, true],
    playersHasDeathVote: [true, false, true],
    playersStates: [[poisoned, drunk], [], []],
    notPresentedGoodCharacters: [char('士兵', 'townsfolk'), defaultCharacter, char('僧侣', 'townsfolk')],
    globalStates: [makeReminder('说书人', '今晚没人死', 5, true)],
  }

  it('每个座位的角色、图标、阵营都在', () => {
    const g = grimoireSnapshot(base)
    expect(g.seats.map((x) => x.role)).toEqual(players.map((c) => ({ name: c.name, imageURL: c.imageURL, team: c.team })))
  })
  it('谁死了、谁还有死人票', () => {
    const g = grimoireSnapshot(base)
    expect(g.seats.map((x) => x.alive)).toEqual([true, false, true])
    expect(g.seats.map((x) => x.deadVote)).toEqual([true, false, true])
  })
  it('身上的标记全都在，包括“是酒鬼”这类，倒置的标出来', () => {
    expect(grimoireSnapshot(base).seats[0].reminders).toEqual([
      { from: '投毒者', effect: '中毒' },
      { from: '说书人', effect: '是酒鬼', reversed: true },
    ])
  })
  it('恶魔伪装（没选的空位不算）和全局标记', () => {
    const g = grimoireSnapshot(base)
    expect(g.bluffs.map((b) => b.name)).toEqual(['士兵', '僧侣'])
    expect(g.globals).toEqual([{ from: '说书人', effect: '今晚没人死' }])
  })
  it('没有记录死活、死人票的座位算活着、有票', () => {
    const g = grimoireSnapshot({ ...base, playersIsAlive: [], playersHasDeathVote: [], playersStates: [] })
    expect(g.seats.every((x) => x.alive && x.deadVote && x.reminders.length === 0)).toBe(true)
  })
  it('不带能力说明这些多余的东西，数据很小', () => {
    const g = grimoireSnapshot({ ...base, playersAssignedCharacters: players.map((c) => ({ ...c, ability: '很长的能力说明'.repeat(50) })) })
    expect(JSON.stringify(g)).not.toContain('很长的能力说明')
  })
})
