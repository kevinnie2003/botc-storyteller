// 提名的来回、夜里选人、死人票这些谁都有的个人表现，和说书人的平安夜、换角色人数
import { describe, expect, it } from 'vitest'
import { achievements } from '../account/achievements'
import { hostedStats, playStats } from '../account/stats'
import { hostedSummary, seatPerf } from './playMetrics'
import type { PlayRecord } from './protocol'

let n = 0
const L = (type: number, messager = 0, extra: Record<string, unknown> = {}) => ({ id: `s${n++}`, type, messager, message: '', playerNumbers: [], playerCharacters: [], playerTeams: [], ...extra })
const role = (who: number, card: string, team: number) => L(0, who, { playerCharacters: [card], playerTeams: [team] })
const nom = (by: number, who: number) => L(4, by, { playerNumbers: [by, who] })
const vote = (...voters: number[]) => L(5, 0, { playerNumbers: voters, playerCharacters: voters.map(() => '') })
const pick = (who: number, ...seats: number[]) => L(3, who, { message: '选了', playerNumbers: seats })
const told = (who: number, card: string) => L(3, 21, { message: `发给${who}号：角色：${card}`, sentTo: who, sentKind: 'role' })
// 7 人局，6号爪牙、7号恶魔
const roles = [1, 2, 3, 4, 5, 6, 7].map((i) => ({ name: `角色${i}`, evil: i >= 6, team: i === 7 ? 'demon' : i === 6 ? 'minion' : 'townsfolk' }))
const start = () => [...roles.map((r, i) => role(i + 1, r.name, i === 6 ? 3 : i === 5 ? 2 : 0)), L(8)]
const game = (...logs: ReturnType<typeof L>[]) => ({ playName: '', winner: '', playersAssignedCharacters: roles, allLogs: [...start(), ...logs] })
const perf = (seat: number, ...logs: ReturnType<typeof L>[]) => seatPerf(game(...logs), seat - 1, roles)
const D1 = () => [L(9), L(10)]

describe('提名的来回', () => {
  it('只有自己投了票；被提名一票都没有', () => {
    expect(perf(1, ...D1(), nom(1, 2), vote(1), nom(1, 3), vote(1, 4), nom(1, 1), vote(1)).soloNoms).toBe(1)
    const zero = [...D1(), nom(1, 2), vote(), nom(3, 3), vote(), L(11)]
    expect(perf(2, ...zero).zeroNoms).toBe(1)
    // 自己提名自己不算；投票前当场死了人、没投票的不算
    expect(perf(3, ...zero).zeroNoms).toBeUndefined()
    expect(perf(2, ...D1(), nom(1, 2), L(6, 1), L(11)).zeroNoms).toBeUndefined()
  })
  it('同一天互相提名；隔了一天不算', () => {
    const same = [...D1(), nom(1, 2), vote(1), nom(2, 1), vote(2)]
    expect(perf(1, ...same).faceOff).toBe(true)
    expect(perf(2, ...same).faceOff).toBe(true)
    expect(perf(1, ...D1(), nom(1, 2), vote(1), L(11), L(10), nom(2, 1), vote(2)).faceOff).toBeUndefined()
  })
  it('差一票：7 个人活着要 4 票；后来还是被处决了不算', () => {
    expect(perf(2, ...D1(), nom(1, 2), vote(1, 3, 4), L(11)).oneShort).toBe(1)
    expect(perf(2, ...D1(), nom(1, 2), vote(1, 3), L(11)).oneShort).toBeUndefined()
    expect(perf(2, ...D1(), nom(1, 2), vote(1, 3, 4), nom(3, 2), vote(1, 3, 4, 5), L(6, 2)).oneShort).toBeUndefined()
  })
  it('投的全是邪恶；提名处决了几个对面的人', () => {
    const logs = [...D1(), nom(1, 6), vote(1, 2, 3, 4), L(6, 6), L(11), L(10), nom(1, 7), vote(1, 2, 3), L(6, 7)]
    expect(perf(1, ...logs)).toMatchObject({ evilOnlyVotes: true, enemyNomExecuted: 2 })
    expect(perf(1, ...D1(), nom(1, 6), vote(1), nom(1, 2), vote(1)).evilOnlyVotes).toBeUndefined()
    // 邪恶不算；处决了队友不算对面
    expect(perf(7, ...D1(), nom(7, 6), vote(1, 2, 3, 7), L(6, 6)).evilOnlyVotes).toBeUndefined()
    expect(perf(7, ...D1(), nom(7, 6), vote(1, 2, 3, 7), L(6, 6)).enemyNomExecuted).toBeUndefined()
    expect(perf(7, ...D1(), nom(7, 2), vote(1, 3, 6, 7), L(6, 2)).enemyNomExecuted).toBe(1)
  })
})

describe('夜里用手机选人', () => {
  it('同一晚被 3 个别人选中；自己选自己、同一个人选两次不算多', () => {
    expect(perf(1, L(9), pick(2, 1), pick(3, 1, 4), pick(4, 1), L(10)).chosenBy).toBe(3)
    expect(perf(1, L(9), pick(1, 1), pick(2, 1), pick(2, 1), pick(3, 1), L(10)).chosenBy).toBeUndefined()
    expect(perf(1, L(9), pick(2, 1), pick(3, 1), L(10), L(11), pick(4, 1), L(10)).chosenBy).toBeUndefined()
  })
  it('同一晚互相选；重发后重选的看最后一次；隔了一晚不算', () => {
    const both = [L(9), pick(1, 2), pick(2, 1), L(10)]
    expect(perf(1, ...both).mutualPick).toBe(true)
    expect(perf(2, ...both).mutualPick).toBe(true)
    expect(perf(1, L(9), pick(1, 2), pick(1, 3), pick(2, 1), L(10)).mutualPick).toBeUndefined()
    expect(perf(1, L(9), pick(1, 2), L(10), L(11), pick(2, 1), L(10)).mutualPick).toBeUndefined()
  })
})

it('死人票一直没用：死后至少 3 次提名', () => {
  const noms = (...v: number[]) => [nom(2, 3), vote(2), nom(3, 4), vote(3), nom(4, 5), vote(4, ...v)]
  expect(perf(1, L(9), L(10), L(11), L(6, 1), L(10), ...noms()).ticketKept).toBe(true)
  expect(perf(1, L(9), L(10), L(11), L(6, 1), L(10), ...noms(1)).ticketKept).toBeUndefined()
  expect(perf(1, L(9), L(10), ...noms(), L(11), L(6, 1), L(10), nom(2, 3), vote(2)).ticketKept).toBeUndefined()
  expect(perf(1, L(9), L(10), ...noms()).ticketKept).toBeUndefined()
})

describe('说书人：平安夜、换角色', () => {
  const host = (...logs: ReturnType<typeof L>[]) => hostedSummary('h', 1, game(...logs))
  it('第二晚起没人死才算；天亮后才点的死亡也算夜里死的，提名当场死的不算', () => {
    expect(host(L(9), L(10), L(11), L(10), nom(1, 2), vote(1), L(11), L(10))?.calmNights).toBe(2)
    expect(host(L(9), L(10), L(11), L(6, 1), L(10), L(11), L(10), L(6, 2))?.calmNights).toBeUndefined()
    // 女巫诅咒的 3号提名时死了：死亡记在提名前面
    expect(host(L(9), L(10), L(11), L(10), L(6, 3), nom(3, 2), vote())?.calmNights).toBe(1)
    // 游戏结束在夜里的那一晚不算
    expect(host(L(9), L(10), L(11))?.calmNights).toBeUndefined()
  })
  it('换过角色的人数：没发给玩家的、旅行者不算', () => {
    expect(host(L(9), role(1, '甲', 0), told(1, '甲'), role(2, '乙', 0), role(3, '丙', 4), told(3, '丙'), L(10), role(1, '丁', 0), told(1, '丁'))?.swapped).toBe(1)
  })
})

it('成就：连着两局同一个角色、连着 3 局邪恶、邪恶提名处决善良、说书人两项', () => {
  const p = { nominations: 2, nominated: 0, votes: 3, votedOut: 0, votedDemon: 0, days: 3, nights: 3 }
  const play = (name: string, evil: boolean, extra = {}): PlayRecord => ({ gameId: `${n++}`, roomCode: '', playName: '', seat: 0, playerCount: 7, nickname: '', role: name, evil, win: true, winner: evil ? 'evil' : 'good', endedAt: 1, perf: { ...p, ...extra } })
  const done = (plays: PlayRecord[], hosted: Parameters<typeof hostedStats>[0] = []) => achievements(playStats(plays), hostedStats(hosted), plays).filter((a) => a.done).map((a) => a.id)
  // 英文剧本的 Imp 和小恶魔是同一个角色
  expect(done([play('小恶魔', true), play('Imp', true), play('投毒者', true, { enemyNomExecuted: 2, evilOnlyVotes: true })])).toEqual(expect.arrayContaining(['sameRole', 'evilRun', 'framer']))
  expect(done([play('小恶魔', true), play('厨师', false, { enemyNomExecuted: 2, evilOnlyVotes: true }), play('小恶魔', true)])).toEqual(expect.arrayContaining(['insight', 'evilOnlyVotes']))
  const not = done([play('小恶魔', true), play('厨师', false), play('小恶魔', true, { enemyNomExecuted: 2 })])
  for (const id of ['sameRole', 'evilRun', 'insight', 'evilOnlyVotes']) expect(not).not.toContain(id)
  const g = { id: 'a', savedAt: 1, playName: '', players: 7, winner: 'good' as const, days: 3, nights: 3 }
  expect(done([], [{ ...g, calmNights: 2, swapped: 5 }])).toEqual(expect.arrayContaining(['hostCalm', 'hostSwaps']))
  expect(done([], [{ ...g, calmNights: 1, swapped: 4 }]).filter((x) => x === 'hostCalm' || x === 'hostSwaps')).toEqual([])
})
