import { describe, expect, it } from 'vitest'
import type { GameLogEntry, GameSaveData } from '../game/types'
import { slimFinal } from '../net/playDetail'
import type { FinalInfo } from '../net/protocol'
import type { TranscriptLine } from '../game/transcript'
import { wasSaid } from '../game/transcript'
import { withTrueRoles } from '../game/rules'
import { tidyGame } from '../game/tidyLogs'
import { timelineOf } from '../net/timeline'
import { aiTimeline } from './logText'
import { normalizeRecap, parseWhen, recapFrom } from './recapData'
import { recapIconURLs, recapSeats } from './recapSeats'
import { nightsOf, votesByDay } from './recapVotes'

const T = new Date(2026, 11, 20, 20, 0).getTime()
let id = 0
const log = (type: number, messager = 0, more: Partial<GameLogEntry> = {}, min = 0): GameLogEntry => ({
  id: String(++id), type, messager, message: '', source: '', characterName: '', playerNumbers: [], playerCharacters: [], playerTeams: [],
  audioURL: '', logText: '', timestamp: T + min * 60_000, ...more,
})
const nominate = (from: number, to: number, votes: number[], more: { alive?: number; players?: number; exile?: boolean; at?: number; min?: number } = {}) => [
  log(4, from, { playerNumbers: [from, to], playerCharacters: ['甲', '乙'], ...(more.exile ? { exile: true } : {}), ...(more.at ? { at: more.at } : {}) }, more.min),
  log(5, from, { playerNumbers: votes, playerCharacters: votes.map((v) => (v > 21 ? (v > 24 ? '负' : '正') : '甲')), ...(more.alive ? { alive: more.alive } : {}), ...(more.players ? { players: more.players } : {}) }, more.min),
]
const said = (text: string, min: number, phase = '第1天', secret?: TranscriptLine['private']): TranscriptLine => ({ at: T + min * 60_000, phase, text, ...(secret ? { private: secret } : {}) })

describe('复盘里的提名从记录里算', () => {
  it('谁被处决、差几票、死人票', () => {
    const logs = [
      log(9), log(10), ...nominate(1, 2, [1, 3], { alive: 7 }), ...nominate(3, 4, [1, 3, 5, 6], { alive: 7 }), log(6, 4),
      log(11), log(6, 1), log(10), ...nominate(5, 6, [1, 5], { alive: 5 }), ...nominate(2, 21, [], { alive: 5 }),
    ]
    const days = votesByDay(logs, 5, 7)
    expect(days.map((d) => d.map((v) => [v.from, v.to, v.votes, v.need, v.end]))).toEqual([
      [[1, 2, 2, 4, 'short'], [3, 4, 4, 4, 'executed']],
      [[5, 6, 2, 3, 'short'], [2, 21, 0, 3, 'short']],
    ])
    expect(days[1][0].dead).toEqual([1, 4])
    expect(nightsOf(logs)).toBe(2)
  })
  it('没投票就当场死的（敲钟人）也画，票够了没死的写明为什么', () => {
    // 《逆流而下》那局：第2天 8号提名2号，2号当场被处决；第3天 6号有 2 票，过半了，但 3号有 5 票
    const logs = [
      log(9), log(10), ...nominate(2, 3, [2], { alive: 6 }), log(4, 8, { playerNumbers: [8, 2], playerCharacters: ['甲', '乙'] }), log(6, 2), log(11),
      log(10), ...nominate(8, 3, [4, 6, 8, 2, 3], { alive: 4 }), ...nominate(3, 6, [7, 3], { alive: 4 }), log(6, 3), log(11),
      log(10), ...nominate(1, 4, [1, 4], { alive: 4 }), ...nominate(4, 1, [6, 8], { alive: 4 }), log(11),
      log(10), ...nominate(1, 4, [1, 4], { alive: 4 }), log(4, 5, { playerNumbers: [5, 6], playerCharacters: ['甲', '乙'] }),
    ]
    const days = votesByDay(logs, 4, 8)
    expect(days.map((d) => d.map((v) => [v.from, v.to, v.end, v.instant ?? v.lost ?? '']))).toEqual([
      [[2, 3, 'short', ''], [8, 2, 'alive', true]],
      [[8, 3, 'executed', ''], [3, 6, 'alive', 'beaten']],
      [[1, 4, 'alive', 'tie'], [4, 1, 'alive', 'tie']],
      [[1, 4, 'alive', '']],
    ])
  })
  it('以前的记录没写投票时活着几个，从结束时往回推', () => {
    const logs = [log(9), log(10), ...nominate(1, 2, [1, 2, 3, 4]), log(6, 2), log(11), log(6, 3), log(10)]
    expect(votesByDay(logs, 5, 7)[0][0]).toMatchObject({ need: 4, end: 'executed' })
  })
  it('流放按全部玩家算，加票减票另外写，票够没死的是 alive', () => {
    const logs = [log(9), log(10), ...nominate(1, 3, [1, 2, 4], { alive: 4, players: 5, exile: true }), log(6, 3), ...nominate(2, 4, [2, 22, 22], { alive: 4 })]
    expect(votesByDay(logs, 3, 5)[0]).toMatchObject([{ need: 3, end: 'exiled' }, { votes: 3, voters: [2], extra: 2, end: 'alive' }])
  })
  it('夜里死的不算处决', () => {
    const logs = [log(9), log(10), ...nominate(1, 2, [1, 3, 4, 5], { alive: 7 }), log(11), log(6, 2)]
    expect(votesByDay(logs, 6, 7)[0][0].end).toBe('alive')
  })
})

describe('处决的认法和战绩时间线一样', () => {
  const seats = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `甲${i}`, team: i === 1 ? 'demon' : 'townsfolk', imageURL: '' }))
  const both = (logs: GameLogEntry[], more: object = {}) => {
    const game = { allLogs: logs, playersAssignedCharacters: seats(7), ...more }
    const outs = timelineOf(game).phases.filter((p) => !p.night).map((p) => p.seats.flatMap((evs) => evs.flatMap((e) => (e.k === 'nominate' ? [e.out] : []))))
    const { logs: tidy, alive } = tidyGame(game)
    const mine = votesByDay(tidy, alive?.filter(Boolean).length ?? 7, 7).map((d) => d.map((v) => (v.end === 'executed' || v.end === 'exiled' ? v.end : 'none')))
    expect(mine).toEqual(outs)
    return mine.at(-1)
  }
  it('最后一天没点死亡就结束的、点错又复活的', () => {
    expect(both([log(9), log(10), ...nominate(1, 2, [1, 3, 4, 5])], { winner: 'good', playersIsAlive: Array(7).fill(true) })).toEqual(['executed'])
    expect(both([log(9), log(10), ...nominate(1, 3, [1, 2, 4, 5]), log(6, 3), log(12, 3)])).toEqual(['none'])
  })
  it('处决已经死了的人；提名贞洁者当场被处决', () => {
    expect(both([log(9), log(6, 2), log(10), ...nominate(1, 2, [1, 3, 4, 5]), log(11)])).toEqual(['executed'])
    const virgin = [log(9), log(10), log(6, 1), log(1, 3, { message: '失去能力', source: '贞洁者' })]
    expect(both(virgin)).toEqual(['executed'])
    expect(votesByDay(virgin, 6, 7)[0][0]).toMatchObject({ from: 1, to: 3, votes: 0, virgin: true })
  })
})

describe('中途换过角色的，前面几夜写当时的角色', () => {
  const card = (name: string, team: string) => ({ id: name, name, team, imageURL: `/${name}.png` })
  const gets = (seat: number, name: string, team: number) => log(0, seat, { playerCharacters: [name], playerTeams: [team] })
  const tag = (seat: number, side: string, source: string) => log(1, seat, { message: side, source, playerCharacters: ['', source], playerTeams: [0, 5] })
  const game = {
    playersAssignedCharacters: [card('舞蛇人', 'townsfolk'), card('灵言师', 'minion'), card('亡骨魔', 'demon')],
    playableCharacters: [card('舞蛇人', 'townsfolk'), card('博学者', 'townsfolk'), card('灵言师', 'minion'), card('哈迪寂亚', 'demon'), card('亡骨魔', 'demon'), card('没上场', 'demon')],
    allLogs: [
      gets(1, '舞蛇人', 0), gets(2, '博学者', 0), gets(3, '哈迪寂亚', 3), log(9), log(10),
      log(11), gets(2, '灵言师', 2), tag(2, '善良', '善良'), log(10), tag(2, '邪恶', '灵言师'),
      log(11), gets(3, '亡骨魔', 3), log(10),
    ],
  } as unknown as GameSaveData
  const row = (cards: { name: string; was?: string; evil: boolean }[]) => cards.map((c) => `${c.was ? c.was + '→' : ''}${c.name}${c.evil ? '坏' : '好'}`)
  it('换的那一夜写旧的→新的；白天按天亮时算好坏', () => {
    const s = recapSeats(game)
    expect(row(s.at(true, 1))).toEqual(['舞蛇人好', '博学者好', '哈迪寂亚坏'])
    expect(row(s.at(true, 2))).toEqual(['舞蛇人好', '博学者→灵言师好', '哈迪寂亚坏'])
    expect(row(s.at(false, 2))).toEqual(['舞蛇人好', '灵言师好', '哈迪寂亚坏'])
    expect(row(s.at(true, 3))).toEqual(['舞蛇人好', '灵言师坏', '哈迪寂亚→亡骨魔坏'])
    expect(row(s.at(false, 3))).toEqual(row(s.last))
    expect(s.at(true, 1)[1]).toMatchObject({ team: 'townsfolk', imageURL: '/博学者.png' })
  })
  it('手上的牌不是真实身份的，按真实身份算好坏；之后挂的阵营标记照样算', () => {
    const g = {
      playersAssignedCharacters: [card('小恶魔', 'demon'), card('厨师', 'townsfolk'), card('小恶魔', 'demon')],
      playableCharacters: [card('小恶魔', 'demon'), card('厨师', 'townsfolk'), card('疯子', 'outsider'), card('提线木偶', 'minion')],
      playersStates: [[], [{ effect: '是提线木偶', from: '提线木偶' }], [{ effect: '是疯子', from: '疯子' }]],
      allLogs: [gets(1, '小恶魔', 3), gets(2, '厨师', 0), gets(3, '小恶魔', 3), log(9), log(10), log(11), tag(3, '邪恶', '灵言师'), log(10)],
    } as unknown as GameSaveData
    const roles = [{ name: '小恶魔', team: 'demon' }, { name: '提线木偶', team: 'minion' }, { name: '疯子', team: 'outsider' }]
    const s = recapSeats(withTrueRoles(g, roles))
    expect(row(s.at(false, 1))).toEqual(['小恶魔坏', '提线木偶坏', '疯子好'])
    expect(row(s.at(false, 2))).toEqual(['小恶魔坏', '提线木偶坏', '疯子坏'])
  })
  it('战绩里的精简版也画得一样', () => {
    const slim = slimFinal({ winner: 'evil', results: [], roles: [], game } as unknown as FinalInfo).game as unknown as GameSaveData
    expect(slim.playableCharacters.map((c) => c.name)).toEqual(['博学者', '哈迪寂亚'])
    expect(recapSeats(slim).at(true, 1)).toEqual(recapSeats(game).at(true, 1))
    expect(recapIconURLs(slim).sort()).toEqual(recapIconURLs(game).sort())
    expect(recapIconURLs(game)).toHaveLength(5)
  })
})

describe('记录和录音排在一起', () => {
  it('提名用选好人的时刻，提名发言排在提名和投票之间', () => {
    const logs = [log(9), log(10, 0, {}, 1), ...nominate(1, 2, [1], { at: T + 5 * 60_000, min: 9 })]
    const lines = aiTimeline(logs, [said('我提二号', 6), said('大家好', 2), said('我找九号', 3, '第1天', { seat: 1, name: '小红', with: [8] })]).split('\n')
    const at = (x: string) => lines.findIndex((l) => l.includes(x))
    expect(at('大家好')).toBeLessThan(at('我找九号'))
    expect(at('我找九号')).toBeLessThan(at('提名了'))
    expect(at('提名了')).toBeLessThan(at('我提二号'))
    expect(at('我提二号')).toBeLessThan(at('投票'))
    expect(lines[at('我找九号')]).toBe('[20:03] 录音（私聊，2号小红的手机录的，和9号聊）：我找九号')
  })
  it('投票后面写过半要几票，以前的存档没记活着几个就不写', () => {
    const vote = (more: object) => aiTimeline([log(9), log(10), ...nominate(1, 2, [1], more)], []).split('\n').at(-1)
    expect(vote({ alive: 9 })).toMatch(/，处决要 5 票$/)
    expect(vote({ alive: 9, players: 12, exile: true })).toMatch(/，流放要 6 票$/)
    expect(vote({})).not.toContain('要')
  })
  it('记录太长只留后面的，录音还在自己那一天', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => log(3, 1, { message: `话${i}`, characterName: '甲' }))
    const out = aiTimeline([log(9), log(10), ...many(300), log(11), log(10), ...many(700)], [said('第一天的话', 1), said('第二天的话', 1, '第2天')]).split('\n').map((l) => l.replace(/^\[.*?\] /, ''))
    expect(out.filter((l) => l.startsWith('——'))).toEqual(['—— 第1夜 ——', '—— 第1天 ——', '—— 第2夜 ——', '—— 第2天 ——'])
    expect(out[out.indexOf('—— 第1天 ——') + 1]).toBe('录音：第一天的话')
    expect(out).toHaveLength(4 + 600 + 2)
  })
  it('群聊按时间排进去，夜里的也在', () => {
    const logs = [log(9), log(10, 0, {}, 10), log(11, 0, {}, 20)]
    const m = (from: number, min: number, text: string) => ({ id: text, from, text, at: T + min * 60_000 })
    const out = aiTimeline(logs, [], [{ id: 'g', name: '邪恶', seats: [2, 7], messages: [m(2, 5, '今晚刀谁'), m(-1, 21, '好的')] }]).split('\n').map((l) => l.replace(/^\[.*?\] /, ''))
    expect(out).toEqual(['—— 第1夜 ——', '群聊（3号、8号）3号：今晚刀谁', '—— 第1天 ——', '—— 第2夜 ——', '群聊（3号、8号）说书人：好的'])
  })
  it('时钟差了也留在自己那一天', () => {
    const logs = [log(9), log(10, 0, {}, 1), log(11, 0, {}, 5), log(10, 0, {}, 9)]
    expect(aiTimeline(logs, [said('晚了的一句', 7)]).split('\n').map((l) => l.replace(/^\[.*?\] /, ''))).toEqual(['—— 第1夜 ——', '—— 第1天 ——', '录音：晚了的一句', '—— 第2夜 ——', '—— 第2天 ——'])
  })
})

describe('模型返回的复盘', () => {
  const lines = [said('我提名八号，因为他昨天说自己是圣图，圣图哪有这么跳的', 5), said('我真的是圣徒，投我就输了', 6), said('我是占卜师别说出去', 3, '第1天', { seat: 1, name: '小红', with: [8] })]
  const raw = {
    winner: '善良', headline: '标题', mvp_win: { player: '7号送葬者', reason: '好' }, mvp_lose: { player: '4号小恶魔', reason: '也好' },
    phases: [
      { when: '第1天', title: '吵', text: '吵了', events: [{ seat: 1, did: '不要' }], chats: [{ seats: ['9号', 2], text: '对了信息' }, { seats: [3, 4], text: '编的' }] },
      { when: '第1夜', title: '夜', events: [{ seat: '4号', did: '醒了', note: '' }], chats: [{ seats: [2], text: '夜里没有' }] },
      { when: '后来', text: '认不出' },
    ],
    duels: [{ day: 1, from: 1, to: 8, attack: '因为他昨天说自己是圣徒，圣徒哪有这么跳的', defense: '我可是守鸦人，你们别乱投啊各位', truth: '提错了' }],
    players: [{ seat: 2, line: '二' }, { seat: 1, line: '一' }, { seat: 2, line: '重复' }],
  }
  it('按顺序排好，编出来的原话和私聊不要', () => {
    const r = recapFrom(raw, lines)
    expect(r.phases.map((p) => [p.night, p.n])).toEqual([[true, 1], [false, 1]])
    expect(r.phases[0]).toMatchObject({ events: [{ seat: 4, did: '醒了', note: '' }], chats: [] })
    expect(r.phases[1]).toMatchObject({ events: [], chats: [{ seats: [2, 9], text: '对了信息' }] })
    expect(r.duels).toEqual([{ day: 1, from: 1, to: 8, attack: '因为他昨天说自己是圣徒，圣徒哪有这么跳的', defense: '', truth: '提错了' }])
    expect(r.players).toEqual([{ seat: 1, line: '一' }, { seat: 2, line: '二' }])
    expect([r.mvpWinPlayer, r.mvpLosePlayer]).toEqual(['7号送葬者', '4号小恶魔'])
  })
  it('说书人录的私聊：写上说书人；没人录过的不要', () => {
    const his = [said('我用能力，杀手点四号', 3, '第1天', { seat: -1, name: '', with: [4] })]
    const day = (chats: unknown[]) => recapFrom({ phases: [{ when: '第1天', chats }] }, his).phases[0].chats
    expect(day([{ seats: [5, '说书人'], text: '用了能力' }, { seats: ['5号'], text: '忘了写说书人' }, { seats: [2, 3], text: '编的' }]))
      .toEqual([{ seats: [5], text: '用了能力', storyteller: true }, { seats: [5], text: '忘了写说书人', storyteller: true }])
    const kept = recapFrom({ phases: [{ when: '第1天', chats: [{ seats: [5, '说书人'], text: '用了能力' }] }] }, his)
    expect(normalizeRecap(JSON.parse(JSON.stringify(kept)))).toEqual(kept)
    expect(aiTimeline([log(9), log(10, 0, {}, 1)], his)).toContain('录音（私聊，说书人的手机录的，和5号聊）：我用能力')
  })
  it('群聊：夜里白天都能写，引的原话要对得上，是谁说的从群里查', () => {
    const g = (phase: string, seats: number[], from: number, text: string) => ({ id: text, phase, seats, from, text, at: T })
    const groups = [g('第1夜', [3, 5], 5, '我是投毒者，今晚毒3号'), g('第1夜', [3, 5], -1, '收到'), g('第1天', [3, 5], 3, '本来想刀9号 怕是守鸦人'), g('第1天', [1, 3, 5], 1, '别人的群')]
    const chats = [
      { seats: [4, 6], group: true, text: '商量好了', quote: '“今晚毒3号”' }, { seats: [4, 6], text: '夜里忘了写是群聊', quote: '收到' },
      { seats: [4, 6], group: true, text: '编了一句', quote: '先刀1号' }, { seats: [1, 2], group: true, text: '没有这个群' },
    ]
    const r = recapFrom({ phases: [{ when: '第1夜', chats }, { when: '第1天', chats: [{ seats: ['4号', '6号', 9], group: true, text: '改了主意', quote: '怕是守鸦人' }, { seats: [4, 9], text: '没录音的私聊', quote: '编的' }] }, { when: '第2夜', chats }] }, [], groups)
    expect(r.phases[0].chats).toEqual([
      { seats: [4, 6], text: '商量好了', group: true, quote: '今晚毒3号', by: 6 }, { seats: [4, 6], text: '夜里忘了写是群聊', group: true, quote: '收到', by: 0 },
      { seats: [4, 6], text: '编了一句', group: true },
    ])
    expect(r.phases[1].chats).toEqual([{ seats: [4, 6], text: '改了主意', group: true, quote: '怕是守鸦人', by: 4 }])
    expect(r.phases[2].chats).toEqual([])
    expect(normalizeRecap(JSON.parse(JSON.stringify(r)))).toEqual(r)
  })
  it('私聊以录的人选的名单为准：AI 写错了人就换掉，忘了写也补上', () => {
    const day = (chats: unknown[], ...talks: TranscriptLine['private'][]) => recapFrom({ phases: [{ when: '第1天', chats }] }, talks.map((p) => said('说了点什么', 3, '第1天', p))).phases[0].chats
    const two = { seat: 1, name: '小红', with: [8] }
    expect(day([{ seats: [2, 5], text: '甲' }], two)).toEqual([{ seats: [2, 9], text: '甲' }])
    expect(day([{ seats: [2], text: '甲' }], two)).toEqual([{ seats: [2, 9], text: '甲' }])
    expect(day([{ seats: [2, 5], text: '甲' }], two, { seat: 1, name: '小红' })).toEqual([{ seats: [2, 5], text: '甲' }])
    expect(day([{ seats: [2], text: '甲' }], { seat: 1, name: '小红', with: [-1] })).toEqual([{ seats: [2], text: '甲', storyteller: true }])
    expect(day([{ seats: [5, 6], text: '甲' }], two)).toEqual([])
  })
  it('白天的群聊忘了标 group 也认得出', () => {
    const groups = [{ id: 'm', phase: '第1天', seats: [2, 7], from: 2, text: '今天先保住你', at: T }]
    const day = (c: object) => recapFrom({ phases: [{ when: '第1天', chats: [c] }] }, [said('别的', 3, '第1天', { seat: 2, name: '老周' })], groups).phases[0].chats
    expect(day({ seats: [3, 8], text: '商量', quote: '今天先保住你' })).toEqual([{ seats: [3, 8], text: '商量', group: true, quote: '今天先保住你', by: 3 }])
    expect(recapFrom({ phases: [{ when: '第1天', chats: [{ seats: [3, 8], text: '商量' }, { seats: [3, 5], text: '编的' }] }] }, [], groups).phases[0].chats).toEqual([{ seats: [3, 8], text: '商量', group: true }])
  })
  it('时间写成第二天、First Night 也认；没录音的不留“为了发言”和谁在骗人', () => {
    expect(['第二天', '第十二夜', 'First Night', 'Day Three', '首夜', '后来'].map(parseWhen)).toEqual([{ night: false, n: 2 }, { night: true, n: 12 }, { night: true, n: 1 }, { night: false, n: 3 }, { night: true, n: 1 }, null])
    const o = { duels: [{ day: '第二天', from: 1, to: 2, speech: true, attack: '我就想说两句话啊' }], liars: [{ seat: 1, said: '我是占卜师' }] }
    expect(recapFrom(o).duels).toEqual([{ day: 2, from: 1, to: 2, attack: '', defense: '', truth: '' }])
    expect(recapFrom(o).liars).toEqual([])
    const heard = recapFrom(o, [said('我就想说两句话啊你们别投', 1, '第2天')])
    expect(heard.duels[0]).toMatchObject({ speech: true, attack: '我就想说两句话啊' })
    expect(heard.liars).toHaveLength(1)
  })
  it('英文原话按词核对', () => {
    const lines = [said('I am the Empath and I got a zero last night. The Chef said one, so I trust the Washerwoman about number five.', 1)]
    expect(wasSaid("I'm the Empath and I got a zero last night", lines)).toBe(true)
    expect(wasSaid('I think number three is the demon because he lied', lines)).toBe(false)
  })
  it('没有录音就没有原话和私聊', () => {
    const r = recapFrom(raw)
    expect(r.duels[0]).toMatchObject({ attack: '', defense: '' })
    expect(r.phases[1].chats).toEqual([])
  })
  it('存了再读一样，以前的复盘 phases 是空的', () => {
    const r = recapFrom(raw, lines)
    expect(normalizeRecap(JSON.parse(JSON.stringify(r)))).toEqual(r)
    // “就差一点”2026-12-23 删了：以前存下的里有也读不出来，长图上就不画
    expect(normalizeRecap({ ...r, almost: [{ if: '如果没人被处决', then: '邪恶就赢了' }] })).toEqual(r)
    const old = normalizeRecap({ winner: '邪恶', headline: '旧', turningPoints: [{ when: '第1夜', text: '刀' }], keyInfo: [{ player: '1号', info: 'x', effect: 'y', inferred: true }], mvpWinPlayer: '1号' })!
    expect(old.phases).toEqual([])
    expect(old.turningPoints).toHaveLength(1)
    expect(old.keyInfo[0].inferred).toBe(true)
  })
  it('认得出的时间', () => {
    expect(parseWhen('第2天')).toEqual({ night: false, n: 2 })
    expect(parseWhen('首夜')).toEqual({ night: true, n: 1 })
    expect(parseWhen('Night 3')).toEqual({ night: true, n: 3 })
    expect(parseWhen('后来')).toBeNull()
  })
})

it('原话：听错的字改过来也算说过，跨两段也算', () => {
  const lines = [said('我查到四号和五号里面', 1), said('有一个是恶魔，你们信我', 2)]
  expect(wasSaid('我查到4号和五号里面有一个是恶魔', lines)).toBe(true)
  expect(wasSaid('三号你根本就没有说实话', lines)).toBe(false)
})
