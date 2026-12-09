import { describe, expect, it } from 'vitest'
import { gameTimeline, lastDeath, timelineOf } from './timeline'

const L = (type: number, messager = 0, extra: Record<string, unknown> = {}) => ({ type, messager, message: '', playerNumbers: [], playerCharacters: [], playerTeams: [], ...extra })
const role = (n: number, card: string, team: number) => L(0, n, { playerCharacters: [card], playerTeams: [team] })
const nom = (by: number, who: number) => L(4, by, { playerNumbers: [by, who] })
const vote = (...voters: number[]) => L(5, 0, { playerNumbers: voters, playerCharacters: voters.map(() => '') })

describe('结算页时间线', () => {
  const game = {
    playersAssignedCharacters: [1, 2, 3, 4, 5].map(() => ({ name: '' })),
    allLogs: [
      role(1, '占卜师', 0), role(2, '小恶魔', 3), role(3, '僧侣', 0), role(4, '投毒者', 2), role(5, '士兵', 0),
      L(8), L(9),
      L(1, 1, { message: '中毒', source: '投毒者' }),
      L(3, 1, { message: '选了 2号、3号', playerNumbers: [2, 3] }),
      L(10),
      // 白天点的死亡就是白天死的（分不出是不是昨晚的，精神病患者这类白天也会杀人）
      L(6, 3),
      nom(1, 1), vote(1),
      nom(1, 2), vote(1, 4, 5),
      L(6, 2),
    ],
  }
  const tl = gameTimeline(game)
  it('按夜、天分阶段，白天点的死亡算白天', () => {
    expect(tl.map((p) => `${p.night ? 'N' : 'D'}${p.n}`)).toEqual(['N1', 'D1'])
    expect(lastDeath(tl, 2)).toMatchObject({ how: 'day', phase: { night: false, n: 1 } })
    expect(lastDeath(tl, 1)).toMatchObject({ how: 'executed', phase: { night: false, n: 1 } })
  })
  it('夜里选人、被放的标记、提名自己只写一条、投票', () => {
    expect(tl[0].seats[0]).toEqual([{ k: 'mark', tag: '中毒', from: '投毒者' }, { k: 'pick', seats: [2, 3], roles: [] }])
    const day = tl[1].seats[0]
    expect(day.filter((e) => e.k === 'nominated')).toEqual([])
    expect(day.filter((e) => e.k === 'nominate')).toEqual([
      { k: 'nominate', target: 1, votes: 1, out: 'none', exile: false },
      { k: 'nominate', target: 2, votes: 3, out: 'executed', exile: false },
    ])
    expect(tl[1].seats[3]).toEqual([{ k: 'vote', target: 2, dead: false, out: 'executed' }])
  })
  it('换成另一边的角色跟着换阵营；被变成爪牙又挂上“善良”是保持阵营', () => {
    const t2 = timelineOf({
      playersAssignedCharacters: [1, 2, 3].map(() => ({ name: '' })),
      allLogs: [
        role(1, '舞蛇人', 0), role(2, '痢蛭', 3), role(3, '洗衣妇', 0),
        L(8), L(9),
        role(1, '痢蛭', 3), role(2, '舞蛇人', 0),
        role(3, '男爵', 2), L(1, 3, { message: '善良', source: '麻脸巫婆' }),
      ],
    })
    expect(t2.start).toEqual(['good', 'evil', 'good'])
    expect(t2.phases[0].seats[0]).toEqual([{ k: 'role', card: '痢蛭', team: 3, side: 'evil' }])
    expect(t2.phases[0].seats[1]).toEqual([{ k: 'role', card: '舞蛇人', team: 0, side: 'good' }])
    expect(t2.phases[0].seats[2]).toEqual([{ k: 'role', card: '男爵', team: 2, side: 'good' }])
  })
  it('半路换成旅行者是入场：线从入场那个阶段开始，入场挂的阵营不算转阵营', () => {
    const t3 = timelineOf({
      playersAssignedCharacters: [1, 2].map(() => ({ name: '' })),
      allLogs: [
        role(1, '洗衣妇', 0), role(2, '食人族', 0),
        L(8), L(9), L(10),
        role(2, '窃贼', 4), L(1, 2, { message: '邪恶', source: '说书人' }), role(2, '替罪羊', 4), role(2, '窃贼', 4),
      ],
    })
    expect(t3.enter).toEqual([0, 1])
    expect(t3.phases[1].seats[1]).toEqual([{ k: 'role', card: '窃贼', team: 4, side: 'evil', enter: true }])
  })
})
