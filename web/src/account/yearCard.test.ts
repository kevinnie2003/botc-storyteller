import { describe, expect, it } from 'vitest'
import type { HostedGame, PlayRecord } from '../net/protocol'
import { cleanPost, cleanYear } from '../game/community'
import { fromYearCard, toYearCard } from './yearCard'
import { yearReview } from './yearReview'

const mates = [{ id: 'u2', evil: false, name: '小红' }]
const plays = Array.from({ length: 24 }, (_, i): PlayRecord => ({
  gameId: `g${i}`, roomCode: 'ABCD', playName: '暗流涌动', seat: 0, playerCount: 8 + (i % 5), nickname: '我', role: i % 3 ? '小恶魔' : '洗衣妇', evil: i % 3 > 0, icon: 'https://x.test/a.png',
  win: i % 2 > 0, winner: 'good', endedAt: new Date(2026, i % 12, 3, 22, i).getTime(), team: i % 3 ? 'demon' : 'townsfolk', mates, peerMvp: i === 5,
  perf: { nominations: 2, nominated: 1, votes: 3, votedOut: 1, votedDemon: 1, nomsTotal: 6, days: 3, nights: 3, minutes: 90 + i, ...(i % 2 ? { death: 'night' } : {}) },
}))
const hosted: HostedGame[] = [{ id: 'h', savedAt: new Date(2026, 5, 1).getTime(), playName: '暗流涌动', players: 9, winner: 'good', days: 3, nights: 3, up: 2 }]

describe('分享的年度总结', () => {
  it('别人照分享的数画出来的和自己看到的一样，只是没有最佳同桌', () => {
    const r = yearReview(plays, hosted)
    expect(r.partner?.name).toBe('小红')
    const card = cleanYear(JSON.parse(JSON.stringify(toYearCard(r))))!
    expect(JSON.stringify(card)).not.toContain('小红')
    const back = fromYearCard(card)
    const { partner: _, unlocked, ...mine } = r
    const { unlocked: shown, ...seen } = back
    expect(seen).toEqual({ ...mine, topRole: expect.objectContaining({ role: r.topRole!.role, games: r.topRole!.games, wins: r.topRole!.wins }) })
    expect(shown.map((a) => [a.id, a.level, a.levels])).toEqual(unlocked.slice(0, 10).map((a) => [a.id, a.level, a.levels]))
  })

  it('只收认得的；一局都没有的不收', () => {
    expect(cleanYear(toYearCard(yearReview([], [])))).toBeNull()
    expect(cleanPost({ kind: 'year', title: 'a' }, 0)).toEqual({ error: '没有年度总结' })
    const card = cleanYear({ ...toYearCard(yearReview(plays, [])), seats: '01239x', partner: { name: '小红' }, top: { role: '小恶魔', icon: 'javascript:alert(1)' }, title: 'nobody' })!
    expect(card.seats).toBe('0123')
    expect(card).not.toHaveProperty('partner')
    expect(card.top).toEqual({ role: '小恶魔', team: '', evil: false, games: 0, wins: 0 })
    expect(fromYearCard(card).title.id).toBe('villager')
  })
})
