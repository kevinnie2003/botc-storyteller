import { describe, expect, it } from 'vitest'
import type { HostedGame, PlayRecord } from '../net/protocol'
import { isRare } from './achievements'
import { yearRange, yearReview } from './yearReview'
import { REVIEW_OPENS } from './yearReviewTime'
import wrangler from '../../../relay/wrangler.jsonc?raw'

const at = (m: number, d: number, h = 21, min = 0) => new Date(2026, m - 1, d, h, min).getTime()
let n = 0
const play = (o: Partial<PlayRecord>): PlayRecord => ({
  gameId: `g${++n}`, roomCode: 'ABCD', playName: '暗流涌动', seat: 0, playerCount: 8, nickname: '我', role: '洗衣妇', evil: false,
  win: true, winner: 'good', endedAt: at(3, 1), team: 'townsfolk', ...o,
})
const perf = (o: Partial<NonNullable<PlayRecord['perf']>>) => ({ nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, days: 3, nights: 3, ...o })

it('开放时间是美西 12 月 31 日 18:00，中转的定时任务是同一刻', () => {
  const d = new Date(REVIEW_OPENS)
  expect(d.toLocaleString('sv-SE', { timeZone: 'America/Los_Angeles' })).toBe('2026-12-31 18:00:00')
  expect(wrangler).toContain(`"${d.getUTCMinutes()} ${d.getUTCHours()} ${d.getUTCDate()} ${d.getUTCMonth() + 1} *"`)
})

describe('yearReview', () => {
  it('只算这一年结束的局', () => {
    const [from, to] = yearRange(2026)
    const r = yearReview([play({ endedAt: from - 1 }), play({ endedAt: from }), play({ endedAt: to - 1 }), play({ endedAt: to })], [])
    expect(r.games).toBe(2)
  })

  it('本命角色、恶魔爪牙次数、最长、人最多的一局、举手次数、最晚结束的一局（凌晨算最晚）', () => {
    const r = yearReview([
      play({ role: '小恶魔', evil: true, team: 'demon', endedAt: at(5, 2, 23, 30), perf: perf({ minutes: 150, votes: 3 }) }),
      play({ role: '小恶魔', evil: true, team: 'demon', endedAt: at(5, 9, 1, 15), playName: '黯月初升', playerCount: 13, perf: perf({ minutes: 200, votes: 4 }) }),
      play({ role: '投毒者', evil: true, team: 'minion', win: false, endedAt: at(5, 20) }),
      play({ role: '洗衣妇', endedAt: at(2, 3) }),
    ], [])
    expect(r.topRole?.role).toBe('小恶魔')
    expect(r.demon).toBe(2)
    expect(r.minion).toBe(1)
    expect(r.longest).toEqual({ minutes: 200, name: '黯月初升' })
    expect(r.biggest).toEqual({ players: 13, name: '黯月初升' })
    expect(r.votes).toBe(7)
    expect(r.latest).toEqual({ hour: 1, minute: 15 })
    // 小镇广场从早到晚排
    expect(r.seats.map((x) => x.evil)).toEqual([false, true, true, true])
  })

  it('这一年解锁的成就：以前就达成、没升级的不算；别的年份的局不算；稀有的排最前', () => {
    const old = [play({ endedAt: new Date(2025, 5, 1).getTime() })]
    const firstYear = yearReview([play({})], []).unlocked.map((a) => a.id)
    expect(firstYear.length).toBeGreaterThan(0)
    // 去年已经打过一模一样的一局：今年再打一局，第一次的那些不再算
    const again = yearReview([play({}), ...old], []).unlocked
    expect(again.length).toBeLessThan(firstYear.length)
    // 今年没打，什么都没解锁
    expect(yearReview(old, []).unlocked).toEqual([])
    const r = yearReview(Array.from({ length: 40 }, (_, i) => play({ endedAt: at(1 + (i % 12), 1 + i % 28), peerMvp: true, peerVotes: 3 })), [])
    const flags = r.unlocked.map((a) => isRare(a.id, a.level))
    expect(r.rare).toBe(flags.filter((x) => x).length)
    expect(flags.indexOf(false)).toBe(r.rare)
  })

  it('小时数：没记时长的按平均估', () => {
    const r = yearReview([play({ perf: perf({ minutes: 90 }) }), play({ perf: perf({ minutes: 150 }) }), play({}), play({})], [])
    expect(r.hours).toBe(8)
  })

  it('最佳搭档至少一起玩两局', () => {
    const mate = { id: 'u2', evil: false, name: '小红' }
    expect(yearReview([play({ mates: [mate] })], []).partner).toBeUndefined()
    expect(yearReview([play({ mates: [mate] }), play({ mates: [mate] })], []).partner?.name).toBe('小红')
  })

  it('说书人只算这一年结束了的、没设不计入的', () => {
    const g = (o: Partial<HostedGame>): HostedGame => ({ id: `h${++n}`, savedAt: at(6, 1), playName: '暗流涌动', players: 8, winner: 'good', days: 3, nights: 3, up: 2, ...o })
    const r = yearReview([], [g({}), g({ playName: '黯月初升', players: 10 }), g({ playName: '黯月初升' }), g({ winner: undefined }), g({ hidden: true }), g({ savedAt: at(1, 1) - 86400000 * 2 })])
    expect(r.host).toEqual({ games: 3, likes: 6, players: 26 })
  })
})

describe('年度称号', () => {
  it('没有对局是“明年见”，局数少是“初来乍到”（几局都被处决也不给“绞架熟面孔”）', () => {
    expect(yearReview([], []).title.id).toBe('none')
    expect(yearReview([play({})], []).title.id).toBe('newcomer')
    expect(yearReview([1, 2, 3].map(() => play({ perf: perf({ death: 'executed' }) })), []).title.id).toBe('newcomer')
  })

  it('邪恶胜率高是“月黑风高”', () => {
    const evil = Array.from({ length: 6 }, () => play({ evil: true, team: 'minion', role: '投毒者' }))
    const lost = Array.from({ length: 3 }, () => play({ win: false }))
    expect(yearReview([...evil, ...lost], []).title.id).toBe('shadow')
  })

  it('夜里死得多是“恶魔的夜宵”', () => {
    const night = Array.from({ length: 6 }, (_, i) => play({ win: i < 2, perf: perf({ death: 'night', nominations: 1 }) }))
    const alive = Array.from({ length: 3 }, () => play({ perf: perf({ nominations: 1 }) }))
    expect(yearReview([...night, ...alive], []).title.id).toBe('prey')
    // 正好一半也给
    const half = Array.from({ length: 8 }, (_, i) => play({ win: i % 2 === 0, perf: perf({ death: i < 4 ? 'night' : i < 6 ? 'executed' : undefined, nominations: 1 }) }))
    expect(yearReview(half, []).title).toMatchObject({ id: 'prey', why: '夜里被杀 4 次，恶魔都记住你了' })
  })

  it('看这一年的倾向：被提名多是“众矢之的”', () => {
    const death = (i: number) => (['night', 'executed', undefined] as const)[i % 3]
    const many = Array.from({ length: 6 }, (_, i) => play({ win: i % 2 === 0, perf: perf({ nominations: 1, nominated: 2, death: death(i) }) }))
    expect(yearReview(many, []).title.id).toBe('target')
  })

  it('输了 65% 以上是“屡败屡战”；玩过很多剧本不给称号', () => {
    const games = (wins: number) => Array.from({ length: 15 }, (_, i) => play({ win: i % 3 === 0 && i / 3 < wins, playName: `剧本${i}`, role: `角色${i}` }))
    expect(yearReview(games(5), []).title).toMatchObject({ id: 'undaunted', why: '输了 10 局，还在钟楼里' })
    expect(yearReview([...games(5), play({}), play({})], []).title.id).toBe('villager')
    // 输得不算多，又两次当选全场 MVP：给“全场焦点”
    expect(yearReview(games(5).map((p, i) => (i < 2 ? { ...p, peerMvp: true } : p)), []).title.id).toBe('mvp')
  })

  it('说书人带得比玩得多是“钟楼之主”', () => {
    const hosted = Array.from({ length: 12 }, (_, i): HostedGame => ({ id: `s${i}`, savedAt: at(4, 1), playName: '暗流涌动', players: 8, winner: 'evil', days: 3, nights: 3 }))
    expect(yearReview([play({})], hosted).title.id).toBe('storyteller')
    // 只带了几局、没怎么玩：不说成“初来乍到”
    expect(yearReview([], hosted.slice(0, 6)).title).toMatchObject({ id: 'teller', why: '带了 6 局' })
    expect(yearReview([play({}), play({})], hosted.slice(0, 1)).title.id).toBe('newcomer')
  })
})
