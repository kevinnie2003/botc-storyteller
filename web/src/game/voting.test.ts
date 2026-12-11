import { describe, expect, it } from 'vitest'
import { makeLog } from './log'
import { dayState, draftCount } from './voting'

const day = () => makeLog({ message: '白天', messager: 0, type: 10 })
/** 座位都从 1 开始写 */
const nominate = (from: number, to: number, voters: number[], o: { alive?: number; players?: number; exile?: boolean; marks?: string[]; ghosts?: number[] } = {}) => [
  makeLog({ message: '', messager: from, type: 4, playerNumbers: [from, to], playerTeams: [0, 0], exile: o.exile }),
  makeLog({ message: '', messager: from, type: 5, playerNumbers: voters, playerCharacters: o.marks ?? voters.map(() => '厨师'), alive: o.alive, players: o.players, ghosts: o.ghosts }),
]
const die = (n: number) => makeLog({ message: '', messager: n, type: 6 })
const revive = (n: number) => makeLog({ message: '', messager: n, type: 12 })
const state = (logs: Parameters<typeof dayState>[0], alive = 8, players = 8) => dayState(logs, alive, players)

describe('今天的提名和处决台', () => {
  it('从记录里算，刷新以后还在；昨天的不算', () => {
    const s = state([day(), ...nominate(1, 2, [1, 3, 4, 5], { alive: 8 }), day(), ...nominate(3, 6, [1, 2, 3, 4], { alive: 8 })])
    expect(s.votes).toHaveLength(1)
    expect(s.votes[0]).toMatchObject({ from: 2, to: 5, votes: 4, need: 4 })
    expect(s.block).toBe(0)
  })
  it('没过半不上台，票数更多的换下台上的人，少的不动', () => {
    const one = nominate(1, 2, [1, 2, 3], { alive: 8 })
    const two = nominate(2, 3, [1, 2, 3, 4], { alive: 8 })
    const three = nominate(3, 4, [1, 2, 3, 4, 5], { alive: 8 })
    expect(state([day(), ...one])).toMatchObject({ block: -1, top: 0 })
    expect(state([day(), ...one, ...two])).toMatchObject({ block: 1, top: 4 })
    expect(state([day(), ...one, ...two, ...three])).toMatchObject({ block: 2, top: 5 })
    expect(state([day(), ...three, ...two])).toMatchObject({ block: 0, top: 5 })
  })
  it('平票两个都不处决，再上台要超过那个票数', () => {
    const a = nominate(1, 2, [1, 2, 3, 4], { alive: 8 })
    const b = nominate(2, 3, [1, 2, 3, 5], { alive: 8 })
    expect(state([day(), ...a, ...b])).toMatchObject({ block: -1, top: 4, tied: [0, 1] })
    expect(state([day(), ...a, ...b, ...nominate(3, 4, [1, 2, 3, 4, 5], { alive: 8 })])).toMatchObject({ block: 2, tied: [] })
  })
  it('处决以后重新算（屠夫可以再提名），点错了点活就不算处决', () => {
    const a = nominate(1, 2, [1, 2, 3, 4], { alive: 8 })
    expect(state([day(), ...a, die(2)], 7)).toMatchObject({ executed: 1, block: -1, top: 0 })
    expect(state([day(), ...a, die(2), revive(2)])).toMatchObject({ executed: -1, block: 0 })
    expect(state([day(), ...a, die(2), ...nominate(5, 6, [1, 3, 4, 5], { alive: 7 })], 7)).toMatchObject({ executed: 1, block: 1 })
    // 别的原因死的不是处决
    expect(state([day(), ...a, die(7)], 7)).toMatchObject({ executed: -1, block: 0 })
  })
  it('流放不上处决台，过半看全部玩家', () => {
    const s = state([day(), ...nominate(1, 8, [1, 2, 3, 4], { alive: 5, players: 8, exile: true })], 5)
    expect(s.votes[0]).toMatchObject({ exile: true, need: 4 })
    expect(s.block).toBe(-1)
  })
  it('以前的记录没写活着几个，从现在往回推', () => {
    expect(state([day(), ...nominate(1, 2, [1, 2, 3, 4]), die(2)], 7).votes[0].need).toBe(4)
  })
  it('说书人被提名、特殊票', () => {
    const s = state([day(), ...nominate(21, 21, [1, 21, 21], { alive: 4, marks: ['厨师', '说', '负'] })], 4)
    expect(s.votes[0]).toMatchObject({ from: 21, to: 21, votes: 1 })
    expect(s.votes[0].voters[1]).toEqual({ seat: 21, mark: '说' })
    expect(draftCount({ from: 0, to: 1, votes: [0, 1, 21, 22, 25] })).toBe(3)
    expect(draftCount({ from: 0, to: 1, votes: [0, 21], plus: 12, minus: 2 })).toBe(12)
    expect(draftCount({ from: 0, to: 1, votes: [0, 22, 23], plus: 1 })).toBe(4)
  })
})
