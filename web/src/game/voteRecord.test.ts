import { describe, expect, it } from 'vitest'
import { defaultCharacter, type Character } from './types'
import { recordVote, type VoteInput } from './voteRecord'

const ch = (name: string, team: string): Character => ({ ...defaultCharacter, name, team })
const chars = [ch('洗衣妇', 'townsfolk'), ch('小恶魔', 'demon'), ch('圣徒', 'outsider'), ch('乞丐', 'traveler'), ch('投毒者', 'minion')]
const base: VoteInput = {
  draft: { from: 0, to: 1, votes: [] }, characters: chars, playerCount: 5, aliveCount: 4,
  alive: [true, true, false, true, true], deathVotes: [true, true, true, true, true], exile: false, storytellerName: '说书人',
}
const pick = (l: object, keys: string[]) => Object.fromEntries(keys.map((k) => [k, (l as Record<string, unknown>)[k]]))
const K = ['message', 'messager', 'source', 'type', 'characterName', 'playerNumbers', 'playerCharacters', 'playerTeams', 'exile', 'alive', 'players', 'ghosts']

describe('记下投票', () => {
  it('提名和投票两条，死人投了用掉死人票', () => {
    const { logs, deathVotes } = recordVote({ ...base, draft: { from: 0, to: 1, votes: [3, 2, 0] } })
    expect(pick(logs[0], K)).toEqual({
      message: '', messager: 1, source: '', type: 4, characterName: '洗衣妇',
      playerNumbers: [1, 2], playerCharacters: ['洗衣妇', '小恶魔'], playerTeams: [0, 3],
      exile: undefined, alive: undefined, players: undefined, ghosts: undefined,
    })
    expect(pick(logs[1], K)).toEqual({
      message: '', messager: 1, source: '', type: 5, characterName: '洗衣妇',
      playerNumbers: [4, 3, 1], playerCharacters: ['乞丐', '圣徒', '洗衣妇'], playerTeams: [4, 1, 0],
      exile: undefined, alive: 4, players: 5, ghosts: [2],
    })
    expect(deathVotes).toEqual([true, true, false, true, true])
  })
  it('说书人提名、说书人投票、加减票', () => {
    const { logs } = recordVote({ ...base, draft: { from: 21, to: 4, votes: [21, 1, 23, 26], plus: 1, minus: 0 } })
    expect(logs[0]).toMatchObject({ messager: 21, characterName: '说书人', playerNumbers: [21, 5], playerCharacters: ['说书人', '投毒者'], playerTeams: [5, 2] })
    expect(logs[1]).toMatchObject({
      playerNumbers: [21, 2, 21, 21, 21], playerCharacters: ['说', '小恶魔', '正', '正', '负'], playerTeams: [5, 3, 5, 5, 5],
    })
  })
  it('流放旅行者：死人投票不用掉死人票', () => {
    const { logs, deathVotes } = recordVote({ ...base, draft: { from: 0, to: 3, votes: [2] }, exile: true })
    expect(logs[0]).toMatchObject({ exile: true })
    expect(logs[1].ghosts).toBeUndefined()
    expect(deathVotes).toEqual(base.deathVotes)
  })
})
