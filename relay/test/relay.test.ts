// 中转的联机规则：开一个房间，说书人和几个玩家用 WebSocket 连上，按协议发消息，看中转发出来的东西对不对。
// 规则约定见仓库的 .claude/rules/game.md
import { env, exports } from 'cloudflare:workers'
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import type { ScriptInfo, ClientMessage, GrimoireInfo, LiveStory, RoomInfo, RoomMessage, ServerMessage } from '../../web/src/net/protocol'

const BASE = 'https://relay.test'

/** 一个连上房间的人：收到的消息都记下来，可以等某条消息出现 */
class Client {
  log: ServerMessage[] = []
  constructor(public ws: WebSocket) {
    ws.addEventListener('message', (e) => { this.log.push(JSON.parse(String(e.data)) as ServerMessage) })
  }
  send(msg: ClientMessage) { this.ws.send(JSON.stringify(msg)) }
  /** 等到收到一条满足条件的消息（只看 since 之后的），返回它 */
  async waitFor<T extends ServerMessage['type']>(type: T, pred: (m: Extract<ServerMessage, { type: T }>) => boolean = () => true, since = 0) {
    for (let i = 0; i < 300; i++) {
      const hit = this.log.slice(since).reverse().find((m) => m.type === type && pred(m as Extract<ServerMessage, { type: T }>))
      if (hit) return hit as Extract<ServerMessage, { type: T }>
      await new Promise((r) => setTimeout(r, 10))
    }
    throw new Error(`等不到 ${type}`)
  }
  /** 最近一次收到的房间信息、收件箱、说书人看到的消息 */
  room(): RoomInfo | undefined { return (this.log.filter((m) => m.type === 'room').at(-1) as { room: RoomInfo } | undefined)?.room }
  inbox(): RoomMessage[] { return (this.log.filter((m) => m.type === 'inbox').at(-1) as { messages: RoomMessage[] } | undefined)?.messages ?? [] }
  hostMessages(): RoomMessage[] { return (this.log.filter((m) => m.type === 'host').at(-1) as { messages: RoomMessage[] } | undefined)?.messages ?? [] }
  /** 等一会儿，让中转把该发的都发完 */
  async settle() { await new Promise((r) => setTimeout(r, 80)) }
  close() { this.ws.close() }
}

async function connect(code: string): Promise<Client> {
  const res = await exports.default.fetch(`${BASE}/rooms/${code}/ws`, { headers: { Upgrade: 'websocket' } })
  const ws = res.webSocket
  if (!ws) throw new Error('没连上 WebSocket')
  ws.accept()
  return new Client(ws)
}

/** 开房间：说书人连上，seats 个玩家入座（昵称是 玩家1、玩家2…） */
async function openRoom(seats: number, seated = seats) {
  const res = await exports.default.fetch(`${BASE}/rooms`, { method: 'POST', body: JSON.stringify({ seats }) })
  const { code, hostToken } = (await res.json()) as { code: string; hostToken: string }
  const host = await connect(code)
  host.send({ type: 'hello', hostToken })
  await host.waitFor('host')
  const players: Client[] = []
  for (let seat = 0; seat < seated; seat++) {
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat, name: `玩家${seat + 1}` })
    await p.waitFor('seated')
    players.push(p)
  }
  await host.settle()
  return { code, hostToken, host, players }
}

/** 说书人结束游戏（发复盘） */
const endGame = (code: string, hostToken: string, seats: number) => exports.default.fetch(`${BASE}/rooms/${code}/final`, {
  method: 'POST', headers: { Authorization: `Bearer ${hostToken}` },
  body: JSON.stringify({ winner: 'good', results: Array.from({ length: seats }, () => true), recap: null, game: { gameID: 'mvp-game' }, roles: [] }),
})

const grimoire = (name = '间谍'): GrimoireInfo => ({
  seats: [
    { role: { name, imageURL: '', team: 'minion' }, alive: true, deadVote: true, reminders: [{ from: '投毒者', effect: '中毒' }] },
    { role: { name: '小恶魔', imageURL: '', team: 'demon' }, alive: false, deadVote: false, reminders: [] },
  ],
  bluffs: [{ name: '士兵', imageURL: '', team: 'townsfolk' }],
  globals: [],
})

/** 说书人的夜晚顺序和记录（旁观的人看） */
const story = (awake = 0): LiveStory => ({
  firstNight: true, awake,
  night: [{ order: 1, reminder: '得知一个恶魔', playerID: 0, imageURL: '', characterName: '间谍', team: 'minion' }],
  idle: [], unassigned: [], alive: [true, false],
  logs: [{ id: 'l1', timestamp: 1, type: 4, messager: 0, playerNumbers: [1, 2], playerCharacters: [], message: '', source: '', characterName: '', logText: '1号提名2号', playerTeams: [] }],
})

const send = (host: Client, messages: Extract<ClientMessage, { type: 'send' }>['messages']) => host.send({ type: 'send', messages })

describe('在线状态', () => {
  it('玩家看不到别人掉线，说书人看得到', async () => {
    const { host, players } = await openRoom(3)
    players[1].close()
    await host.waitFor('room', (m) => m.room.seats[1].taken && !m.room.seats[1].online)
    await players[0].settle()
    expect(host.room()!.seats.map((s) => s.online)).toEqual([true, false, true])
    expect(players[0].room()!.seats.map((s) => s.online)).toEqual([true, true, true])
  })

  it('空座位对玩家显示不在线（没人坐）', async () => {
    const { players } = await openRoom(3, 2)
    await players[0].settle()
    expect(players[0].room()!.seats.map((s) => [s.taken, s.online])).toEqual([[true, true], [true, true], [false, false]])
  })
})

describe('消息只发给对应的座位', () => {
  it('发给 2 号的信息，1 号收不到', async () => {
    const { host, players } = await openRoom(2)
    send(host, [{ id: 'm1', seat: 1, kind: 'text', text: '恶魔是 3号' }])
    await players[1].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'm1'))
    await players[0].settle()
    expect(players[0].log.some((m) => m.type === 'inbox' && m.messages.some((x) => x.id === 'm1'))).toBe(false)
  })
})

describe('魔典', () => {
  it('玩家收到魔典，看完后中转删掉内容，刷新也拿不到', async () => {
    const { code, host, players } = await openRoom(2)
    send(host, [{ id: 'g1', seat: 0, kind: 'grimoire', text: '', grimoire: grimoire() }])
    const got = await players[0].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'g1'))
    expect(got.messages.find((x) => x.id === 'g1')!.grimoire!.seats[0].role.name).toBe('间谍')
    players[0].send({ type: 'ack', id: 'g1' })
    await host.waitFor('host', (m) => m.messages.some((x) => x.id === 'g1' && !!x.readAt))
    expect(host.hostMessages().find((x) => x.id === 'g1')!.grimoire).toBeUndefined()
    // 重新连上（刷新页面）：收件箱里这条已经没有魔典内容
    const seated = players[0].log.find((m) => m.type === 'seated') as { seatToken: string }
    const again = await connect(code)
    again.send({ type: 'hello', seatToken: seated.seatToken })
    const inbox = await again.waitFor('inbox')
    expect(inbox.messages.find((x) => x.id === 'g1')!.grimoire).toBeUndefined()
  })

  it('同一个座位发新的一份，旧的收回', async () => {
    const { host, players } = await openRoom(1)
    send(host, [{ id: 'g1', seat: 0, kind: 'grimoire', text: '', grimoire: grimoire('第一份') }])
    await players[0].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'g1'))
    send(host, [{ id: 'g2', seat: 0, kind: 'grimoire', text: '', grimoire: grimoire('第二份') }])
    const inbox = await players[0].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'g2'))
    const [g1, g2] = ['g1', 'g2'].map((id) => inbox.messages.find((x) => x.id === id)!)
    expect(g1.grimoire).toBeUndefined()
    expect(g1.cancelled).toBe(true)
    expect(g2.grimoire!.seats[0].role.name).toBe('第二份')
  })

  it('天亮了收回，还没看的也不再显示', async () => {
    const { host, players } = await openRoom(1)
    host.send({ type: 'phase', phase: '第一夜', night: true })
    send(host, [{ id: 'g1', seat: 0, kind: 'grimoire', text: '', grimoire: grimoire() }])
    await players[0].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'g1' && !!x.grimoire))
    host.send({ type: 'phase', phase: '第1天', night: false })
    const inbox = await players[0].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'g1' && !x.grimoire))
    expect(inbox.messages.find((x) => x.id === 'g1')!.cancelled).toBe(true)
  })

  it('只留认识的字段，太长的截断；不像样的魔典不收', async () => {
    const { host, players } = await openRoom(1)
    const dirty = { ...grimoire('很长'.repeat(40)), extra: '不该留下' } as GrimoireInfo
    send(host, [
      { id: 'bad', seat: 0, kind: 'grimoire', text: '', grimoire: { bluffs: [] } as unknown as GrimoireInfo },
      { id: 'g1', seat: 0, kind: 'grimoire', text: '', grimoire: dirty },
    ])
    const inbox = await players[0].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'g1'))
    expect(inbox.messages.some((x) => x.id === 'bad')).toBe(false)
    const g = inbox.messages.find((x) => x.id === 'g1')!.grimoire!
    expect(g.seats[0].role.name.length).toBe(30)
    expect('extra' in g).toBe(false)
  })
})

describe('新的一晚', () => {
  it('上一晚没回的选人、发动能力收回，角色和今晚的不动', async () => {
    const { host, players } = await openRoom(1)
    host.send({ type: 'phase', phase: '第一夜', night: true })
    send(host, [
      { id: 'role', seat: 0, kind: 'role', text: '', role: { name: '占卜师', ability: '', imageURL: '', team: 'townsfolk' } },
      { id: 'c1', seat: 0, kind: 'choose', text: '占卜师：请选择 2 名玩家', count: 2 },
      { id: 'a1', seat: 0, kind: 'ask', text: '请发动你的能力' },
    ])
    await players[0].waitFor('inbox', (m) => m.messages.length === 3)
    host.send({ type: 'phase', phase: '第1天', night: false })
    await host.settle()
    host.send({ type: 'phase', phase: '第2夜', night: true })
    await host.settle()
    send(host, [{ id: 'c2', seat: 0, kind: 'choose', text: '今晚的', count: 2 }])
    const inbox = await players[0].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'c2'))
    const state = Object.fromEntries(inbox.messages.map((x) => [x.id, !!x.cancelled]))
    expect(state).toEqual({ role: false, c1: true, a1: true, c2: false })
  })

  it('已经回过的不算没回，不会被改成收回', async () => {
    const { host, players } = await openRoom(1)
    host.send({ type: 'phase', phase: '第一夜', night: true })
    send(host, [{ id: 'c1', seat: 0, kind: 'choose', text: '选人', count: 1 }])
    await players[0].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'c1'))
    players[0].send({ type: 'respond', id: 'c1', picks: [0] })
    await host.waitFor('host', (m) => m.messages.some((x) => x.id === 'c1' && !!x.picks))
    host.send({ type: 'phase', phase: '第1天', night: false })
    host.send({ type: 'phase', phase: '第2夜', night: true })
    await host.settle()
    const c1 = host.hostMessages().find((x) => x.id === 'c1')!
    expect(c1.cancelled).toBeFalsy()
    expect(c1.picks).toEqual([0])
  })

  it('多选按玩家点的顺序原样保存，不排序', async () => {
    const { host, players } = await openRoom(3)
    send(host, [{ id: 'c1', seat: 0, kind: 'choose', text: '选两个人', count: 2 }])
    await players[0].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'c1'))
    players[0].send({ type: 'respond', id: 'c1', picks: [2, 0] })
    const m = await host.waitFor('host', (h) => h.messages.some((x) => x.id === 'c1' && !!x.picks))
    expect(m.messages.find((x) => x.id === 'c1')!.picks).toEqual([2, 0])
  })
})

describe('选人、选角色', () => {
  it('设置只留认识的；人和角色都不选就是只打字回答；选的角色、附带的话按设置收；说书人允许才能不发动', async () => {
    const { host, players } = await openRoom(3)
    send(host, [
      // 麻脸巫婆：一名玩家和一个角色，不认识的阵营去掉，角色最多 5 个
      { id: 'c1', seat: 0, kind: 'choose', text: '', count: 1, roles: 9, roleTeams: ['townsfolk', 'outsider', 'traveler'], notSelf: true, aliveOnly: 'yes' as never },
      // 哲学家：只选角色，可以不发动、附带一句话
      { id: 'c2', seat: 0, kind: 'choose', text: '', count: 0, roles: 1, canSkip: true, withNote: true },
      // 人和角色都不选：只让他打字回答，一定收他写的话
      { id: 'c3', seat: 0, kind: 'choose', text: '', count: 0 },
      // 最多三名：可以少选；萨满：四个角色，每种类型一个
      { id: 'c4', seat: 0, kind: 'choose', text: '', count: 3, fewer: true, oneEach: true },
      { id: 'c5', seat: 0, kind: 'choose', text: '', count: 0, roles: 4, oneEach: true },
    ])
    const inbox = await players[0].waitFor('inbox', (m) => m.messages.length === 5)
    const [c1, c2, c3, c4, c5] = inbox.messages
    expect(c1).toMatchObject({ count: 1, roles: 5, roleTeams: ['townsfolk', 'outsider'], notSelf: true })
    expect(c1.aliveOnly).toBeUndefined()
    expect(c1.canSkip).toBeUndefined()
    expect(c2).toMatchObject({ count: 0, roles: 1, canSkip: true, withNote: true })
    expect(c2.roleTeams).toBeUndefined()
    expect(c3).toMatchObject({ count: 0, withNote: true })
    expect(c3.roles).toBeUndefined()
    expect(c1.fewer).toBeUndefined()
    expect(c4).toMatchObject({ count: 3, fewer: true })
    expect(c4.oneEach).toBeUndefined()
    expect(c5).toMatchObject({ roles: 4, oneEach: true })
    expect(c5.fewer).toBeUndefined()

    // 没开“可以不发动”：点了不发动也照常记选的人；附带的话选角色时收（没剧本只能打字），只打字回答的也收
    players[0].send({ type: 'respond', id: 'c1', picks: [1], roles: ['筑梦师', '  '], skip: true, note: '写一句' })
    players[0].send({ type: 'respond', id: 'c3', picks: [], roles: ['小恶魔'], note: '我猜我能看到一个邪恶玩家' })
    players[0].send({ type: 'respond', id: 'c2', picks: [1], roles: ['僧侣'], skip: true, note: '不发动' })
    const h = await host.waitFor('host', (m) => ['c1', 'c2', 'c3'].every((id) => m.messages.find((x) => x.id === id)?.picks))
    const got = Object.fromEntries(h.messages.map((x) => [x.id, { picks: x.picks, rolePicks: x.rolePicks, skipped: x.skipped, reply: x.reply }]))
    expect(got.c1).toEqual({ picks: [1], rolePicks: ['筑梦师'], skipped: undefined, reply: '写一句' })
    expect(got.c3).toEqual({ picks: [], rolePicks: undefined, skipped: undefined, reply: '我猜我能看到一个邪恶玩家' })
    expect(got.c2).toEqual({ picks: [], rolePicks: undefined, skipped: true, reply: undefined })
  })

  it('只能选死了的、不能选的座位（上一晚选过的）照收，座位号去重、去掉不像样的；不选人时不收', async () => {
    const { host, players } = await openRoom(3)
    send(host, [
      { id: 'd1', seat: 0, kind: 'choose', text: '', count: 1, deadOnly: true, notSeats: [2, 2, -1, 'x' as never, 1.7] },
      { id: 'd2', seat: 0, kind: 'choose', text: '', count: 0, roles: 1, deadOnly: true, notSeats: [1] },
    ])
    const inbox = await players[0].waitFor('inbox', (m) => m.messages.length === 2)
    const [d1, d2] = inbox.messages
    expect(d1).toMatchObject({ count: 1, deadOnly: true, notSeats: [2, 1] })
    expect(d2.deadOnly).toBeUndefined()
    expect(d2.notSeats).toBeUndefined()
  })
})

describe('MVP 评选', () => {
  it('游戏结束前不能投；公布前只看得到几个人投了；投了就不能改、可以投自己；都投完自动公布，平票并列', async () => {
    const { code, hostToken, host, players } = await openRoom(4)
    players[0].send({ type: 'mvpVote', seat: 1 })
    await host.settle()
    expect(host.room()?.ended).toBeNull()
    expect(players[0].log.some((m) => m.type === 'mvpPick')).toBe(false)

    await endGame(code, hostToken, 4)
    await host.waitFor('room', (m) => !!m.room.ended)
    expect(host.room()?.ended?.mvp).toEqual({ voted: 0, total: 4 })
    // 写着结束的是哪一局（说书人打开别的存档时不拿这一局的 MVP、成就）
    expect(host.room()?.ended?.gameId).toBe('mvp-game')

    players[0].send({ type: 'mvpVote', seat: 2 })
    expect((await players[0].waitFor('mvpPick')).seat).toBe(2)
    // 投了就锁住：再改、再撤回都不算，只回他原来投的
    const since0 = players[0].log.length
    players[0].send({ type: 'mvpVote', seat: 1 })
    players[0].send({ type: 'mvpVote', seat: null })
    await players[0].waitFor('mvpPick', (m) => m.seat === 2, since0)
    players[1].send({ type: 'mvpVote', seat: 1 })
    players[2].send({ type: 'mvpVote', seat: 2 })
    await host.waitFor('room', (m) => m.room.ended?.mvp?.voted === 3)
    // 公布前谁都看不到票数
    for (const c of [host, ...players]) expect(c.room()?.ended?.mvp).toEqual({ voted: 3, total: 4 })

    players[3].send({ type: 'mvpVote', seat: 1 })
    const done = await players[2].waitFor('room', (m) => !!m.room.ended?.mvp?.winners)
    expect(done.room.ended?.mvp).toEqual({ voted: 4, total: 4, counts: [0, 2, 2, 0], winners: [1, 2] })

    players[3].send({ type: 'mvpVote', seat: 0 })
    await host.settle()
    expect(host.room()?.ended?.mvp?.counts).toEqual([0, 2, 2, 0])
  })

  it('说书人不能投，可以提前公布；没人投就没有 MVP；投完自己离座的照样算，被移出的不算', async () => {
    const { code, hostToken, host, players } = await openRoom(3)
    await endGame(code, hostToken, 3)
    await host.waitFor('room', (m) => !!m.room.ended)
    host.send({ type: 'mvpVote', seat: 0 })
    players[0].send({ type: 'mvpVote', seat: 0 })
    players[1].send({ type: 'mvpVote', seat: 0 })
    await host.waitFor('room', (m) => m.room.ended?.mvp?.voted === 2)
    const left = host.log.length
    players[0].send({ type: 'leave' })
    await host.waitFor('room', (m) => !m.room.seats[0].taken, left)
    expect(host.room()?.ended?.mvp).toEqual({ voted: 2, total: 3 })
    host.send({ type: 'kick', seat: 1 })
    await host.waitFor('room', (m) => m.room.ended?.mvp?.total === 2)
    expect(host.room()?.ended?.mvp?.voted).toBe(1)
    // 玩家不能公布
    players[2].send({ type: 'mvpReveal' })
    await host.settle()
    expect(host.room()?.ended?.mvp?.winners).toBeUndefined()
    host.send({ type: 'mvpReveal' })
    const r = await host.waitFor('room', (m) => !!m.room.ended?.mvp?.winners)
    expect(r.room.ended?.mvp).toMatchObject({ voted: 1, counts: [1, 0, 0], winners: [0] })

    const empty = await openRoom(2)
    await endGame(empty.code, empty.hostToken, 2)
    await empty.host.waitFor('room', (m) => !!m.room.ended)
    empty.host.send({ type: 'mvpReveal' })
    expect((await empty.host.waitFor('room', (m) => !!m.room.ended?.mvp?.winners)).room.ended?.mvp).toMatchObject({ voted: 0, winners: [] })
  })

  it('没沿用过的房间不按 gameId 拒绝（以前记下的可能是很早以前那一局的）', async () => {
    const { code, hostToken, host } = await openRoom(2)
    host.send({ type: 'hello', hostToken, gameId: 'old-game' })
    await host.waitFor('host')
    const now = await connect(code)
    now.send({ type: 'hello', hostToken, gameId: 'this-game' })
    await now.waitFor('host')
    expect(now.log.some((m) => m.type === 'error')).toBe(false)
  })

  it('沿用房间开新的一局：上一局的说书人页面连不上来，不会把上一局的死活发回来', async () => {
    const { code, hostToken, host, players } = await openRoom(3)
    host.send({ type: 'hello', hostToken, gameId: 'game-1' })
    await host.settle()
    host.send({ type: 'status', alive: [false, true, false], deadVote: [true, true, true] })
    await players[0].waitFor('room', (m) => m.room.alive[0] === false)
    // 新的一局在另一个标签页里沿用这个房间
    const fresh = await connect(code)
    fresh.send({ type: 'hello', hostToken, gameId: 'game-2', reset: true })
    await fresh.waitFor('host')
    expect((await host.waitFor('error')).code).toBe('reused')
    expect((await players[0].waitFor('kicked')).reason).toBe('reset')
    expect(fresh.room()?.alive).toEqual([])
    // 旧的那页重新连上：不让连，它发的死活不算
    const stale = await connect(code)
    stale.send({ type: 'hello', hostToken, gameId: 'game-1' })
    expect((await stale.waitFor('error')).code).toBe('reused')
    // 没更新的旧版网页不带 gameId，也不让连
    const old = await connect(code)
    old.send({ type: 'hello', hostToken })
    expect((await old.waitFor('error')).code).toBe('reused')
    old.send({ type: 'status', alive: [false, false, false], deadVote: [true, true, true] })
    stale.send({ type: 'status', alive: [false, false, false], deadVote: [true, true, true] })
    await fresh.settle()
    expect(fresh.room()?.alive).toEqual([])
    // 新的一局自己重连照常，不再清一遍
    const again = await connect(code)
    again.send({ type: 'hello', hostToken, gameId: 'game-2' })
    await again.waitFor('host')
    again.send({ type: 'status', alive: [true, false, true], deadVote: [true, true, true] })
    expect((await again.waitFor('room', (m) => m.room.alive[1] === false)).room.alive).toEqual([true, false, true])
  })

  it('重新连上收到自己投了谁；新的一局清掉评选', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    await endGame(code, hostToken, 2)
    await host.waitFor('room', (m) => !!m.room.ended)
    players[0].send({ type: 'mvpVote', seat: 1 })
    await players[0].waitFor('mvpPick')
    const token = (await players[0].waitFor('seated')).seatToken
    players[0].close()
    const again = await connect(code)
    again.send({ type: 'hello', seatToken: token })
    expect((await again.waitFor('mvpPick')).seat).toBe(1)
    const since = host.log.length
    host.send({ type: 'reset' })
    // 没公布的评选先公布：0 号投的 1 号当选
    expect((await host.waitFor('room', (m) => !!m.room.ended?.mvp?.winners, since)).room.ended?.mvp?.winners).toEqual([1])
    // 大家都被请下座位，重新选
    expect((await again.waitFor('kicked')).reason).toBe('reset')
    expect((await players[1].waitFor('kicked')).reason).toBe('reset')
    const fresh = await host.waitFor('room', (m) => !m.room.ended, since)
    expect(fresh.room.seats.every((s) => !s.taken)).toBe(true)
    await endGame(code, hostToken, 2)
    const r = await host.waitFor('room', (m) => !!m.room.ended)
    expect(r.room.ended?.mvp).toEqual({ voted: 0, total: 0 })
    // 第二局的复盘编号接着往上加，不从 1 重来（玩家手机按编号认复盘）
    expect(r.room.ended?.version).toBe(2)
  })
})

describe('私信', () => {
  it('说书人给这个座位发了东西，他之前的私信就算已读；别的座位的不动', async () => {
    const { host, players } = await openRoom(2)
    players[0].send({ type: 'whisper', id: 'w1', kind: 'text', text: '我想发动能力' })
    players[1].send({ type: 'whisper', id: 'w2', kind: 'text', text: '在吗' })
    await players[1].waitFor('inbox', (m) => !!m.sent?.length)
    expect((await players[0].waitFor('inbox', (m) => !!m.sent?.length)).sent?.[0].readAt).toBeFalsy()
    send(host, [{ id: 'm1', seat: 0, kind: 'text', text: '可以' }])
    const got = await players[0].waitFor('inbox', (m) => !!m.sent?.[0]?.readAt)
    expect(got.messages.map((m) => m.text)).toEqual(['可以'])
    await players[1].settle()
    const last = [...players[1].log].reverse().find((m) => m.type === 'inbox') as { sent?: { readAt?: number }[] }
    expect(last.sent?.[0].readAt).toBeFalsy()
  })
})

describe('成就统计', () => {
  it('玩家发来的新成就只给说书人，换了人的座位不算，新的一局清掉', async () => {
    const { code, hostToken, host, players } = await openRoom(3)
    players[0].send({ type: 'achievements', list: [{ id: 'games', level: 0, change: 'new' }] })
    await host.settle()
    expect(host.room()?.ended).toBeNull()
    await endGame(code, hostToken, 3)
    await host.waitFor('room', (m) => !!m.room.ended)
    players[0].send({ type: 'achievements', list: [{ id: 'games', level: 1, change: 'up' }, { id: 'bad', level: 99, change: 'new' }] })
    const r = await host.waitFor('room', (m) => !!m.room.ended?.achievements?.[0])
    expect(r.room.ended?.achievements).toEqual([[{ id: 'games', level: 1, change: 'up' }], null, null])
    await players[1].settle()
    expect(players[1].room()?.ended?.achievements).toBeUndefined()
    // 说书人重新生成了 AI 复盘，MVP 换了人：按旧复盘算的 AI 点赞撤掉（他已经走了，不会再重算）
    const upload = (mvp: string) => exports.default.fetch(`${BASE}/rooms/${code}/final`, {
      method: 'POST', headers: { Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ winner: 'good', results: [true, true, true], recap: { mvpWinPlayer: mvp }, game: { gameID: 'mvp-game' }, roles: [] }),
    })
    await upload('1号 厨师')
    players[0].send({ type: 'achievements', list: [{ id: 'games', level: 1, change: 'up' }, { id: 'mvp', level: 1, change: 'new' }] })
    await host.waitFor('room', (m) => m.room.ended?.achievements?.[0]?.length === 2)
    await upload('2号 僧侣')
    expect((await host.waitFor('room', (m) => m.room.ended?.achievements?.[0]?.length === 1)).room.ended?.achievements?.[0]).toEqual([{ id: 'games', level: 1, change: 'up' }])
    host.send({ type: 'kick', seat: 0 })
    expect((await host.waitFor('room', (m) => !m.room.seats[0].taken, host.log.length)).room.ended?.achievements?.[0]).toBeNull()
    host.send({ type: 'reset' })
    await host.waitFor('room', (m) => !m.room.ended)
    players[1].send({ type: 'achievements', list: [{ id: 'games', level: 0, change: 'new' }] })
    await endGame(code, hostToken, 3)
    expect((await host.waitFor('room', (m) => !!m.room.ended)).room.ended?.achievements).toEqual([null, null, null])
  })
})

describe('拉群', () => {
  it('只发给群里的人，成员和说书人能发，别人不能；新的一局解散', async () => {
    const { host, players } = await openRoom(3)
    host.send({ type: 'group', id: 'g1', name: '邪恶', seats: [0, 2, 2, 9] })
    const hg = await host.waitFor('groups', (m) => m.groups.length === 1)
    expect(hg.groups[0]).toMatchObject({ name: '邪恶', seats: [0, 2] })
    expect((await players[0].waitFor('groups', (m) => m.groups.length === 1)).groups[0].id).toBe('g1')
    await players[1].settle()
    expect(players[1].log.filter((m) => m.type === 'groups').every((m) => (m as { groups: unknown[] }).groups.length === 0)).toBe(true)

    players[1].send({ type: 'groupSay', group: 'g1', id: 'x', text: '偷看' })
    players[0].send({ type: 'groupSay', group: 'g1', id: 'a', text: '我是小恶魔' })
    host.send({ type: 'groupSay', group: 'g1', id: 'b', text: '说书人来了' })
    const got = await players[2].waitFor('groups', (m) => m.groups[0]?.messages.length === 2)
    expect(got.groups[0].messages.map((m) => [m.from, m.text])).toEqual([[0, '我是小恶魔'], [-1, '说书人来了']])

    // 把 0 号移出群：他就收不到这个群了
    host.send({ type: 'group', id: 'g1', name: '邪恶', seats: [2] })
    await players[0].waitFor('groups', (m) => m.groups.length === 0)
    host.send({ type: 'reset' })
    await host.waitFor('groups', (m) => m.groups.length === 0)
  })

  it('玩家申请拉群：只有说书人和申请的人看得到，说书人同意了才建群，不同意申请的人能看到', async () => {
    const { host, players } = await openRoom(3)
    players[0].send({ type: 'groupAsk', ask: { id: 'a1', name: '夜聊', seats: [2, 0, 2, 9] } })
    const ha = await host.waitFor('groupAsks', (m) => m.asks.length === 1)
    expect(ha.asks[0]).toMatchObject({ id: 'a1', from: 0, name: '夜聊', seats: [2] })
    expect((await players[0].waitFor('groupAsks', (m) => m.asks.length === 1)).asks[0].id).toBe('a1')
    await players[2].settle()
    expect(players[2].log.filter((m) => m.type === 'groupAsks').every((m) => (m as { asks: unknown[] }).asks.length === 0)).toBe(true)
    expect(players[2].log.some((m) => m.type === 'groups' && m.groups.length > 0)).toBe(false)

    // 别人答不了，说书人同意后建群，0 号和 2 号都在
    players[1].send({ type: 'groupAnswer', id: 'a1', ok: true })
    host.send({ type: 'groupAnswer', id: 'a1', ok: true })
    expect((await players[2].waitFor('groups', (m) => m.groups.length === 1)).groups[0]).toMatchObject({ id: 'a1', name: '夜聊', seats: [0, 2] })
    await host.waitFor('groupAsks', (m) => m.asks.length === 0)
    await players[0].waitFor('groupAsks', (m) => m.asks.length === 0)

    // 不同意：说书人那边没了，申请的人看到“没同意”，点“知道了”才删
    players[1].send({ type: 'groupAsk', ask: { id: 'a2', name: '', seats: [0] } })
    await host.waitFor('groupAsks', (m) => m.asks.length === 1)
    host.send({ type: 'groupAnswer', id: 'a2', ok: false })
    expect((await players[1].waitFor('groupAsks', (m) => !!m.asks[0]?.declined)).asks[0].id).toBe('a2')
    await host.waitFor('groupAsks', (m) => m.asks.length === 0)
    players[1].send({ type: 'groupAsk', ask: null })
    await players[1].waitFor('groupAsks', (m) => m.asks.length === 0)

    // 离开座位，申请也没了
    players[1].send({ type: 'groupAsk', ask: { id: 'a3', name: '', seats: [2] } })
    await host.waitFor('groupAsks', (m) => m.asks.length === 1)
    players[1].send({ type: 'leave' })
    await host.waitFor('groupAsks', (m) => m.asks.length === 0)
  })
})

describe('赞踩自动公布', () => {
  it('坐着的人都评完就自动公布，大家看得到数量', async () => {
    const { code, hostToken, host, players } = await openRoom(3)
    await endGame(code, hostToken, 3)
    await host.waitFor('room', (m) => !!m.room.ended)
    players[0].send({ type: 'rateHost', up: true })
    players[1].send({ type: 'rateHost', up: false })
    await host.waitFor('room', (m) => m.room.ended?.rating?.up === 1 && m.room.ended?.rating?.down === 1)
    expect(host.room()?.ended?.ratingClosed).toBeFalsy()
    players[2].send({ type: 'rateHost', up: true })
    const done = await players[0].waitFor('room', (m) => !!m.room.ended?.ratingClosed)
    expect(done.room.ended?.rating).toEqual({ up: 2, down: 1 })
  })

  it('公布以后有人离座，赞踩数和结束时的昵称不变', async () => {
    const { code, hostToken, host, players } = await openRoom(3)
    await endGame(code, hostToken, 3)
    await host.waitFor('room', (m) => !!m.room.ended)
    for (const p of players) p.send({ type: 'rateHost', up: true })
    await host.waitFor('room', (m) => !!m.room.ended?.ratingClosed)
    const since = host.log.length
    players[0].send({ type: 'leave' })
    host.send({ type: 'kick', seat: 1 })
    const r = await host.waitFor('room', (m) => !m.room.seats[0].taken && !m.room.seats[1].taken, since)
    expect(r.room.ended?.rating).toEqual({ up: 3, down: 0 })
    expect(r.room.ended?.names).toEqual(['玩家1', '玩家2', '玩家3'])
  })

  it('剩下没评、没投的人走了：其他人都评完投完了就自动公布', async () => {
    const { code, hostToken, host, players } = await openRoom(3)
    await endGame(code, hostToken, 3)
    await host.waitFor('room', (m) => !!m.room.ended)
    for (const p of players.slice(0, 2)) { p.send({ type: 'rateHost', up: true }); p.send({ type: 'mvpVote', seat: 1 }) }
    await host.waitFor('room', (m) => m.room.ended?.rating?.up === 2 && m.room.ended?.mvp?.voted === 2)
    expect(host.room()?.ended?.ratingClosed).toBeUndefined()
    // 评过的先走一个，他的赞和票照样算
    players[0].send({ type: 'leave' })
    await host.waitFor('room', (m) => !m.room.seats[0].taken)
    expect(host.room()?.ended?.ratingClosed).toBeUndefined()
    players[2].send({ type: 'leave' })
    const done = await host.waitFor('room', (m) => !!m.room.ended?.ratingClosed && !!m.room.ended?.mvp?.winners)
    expect(done.room.ended?.rating).toEqual({ up: 2, down: 0 })
    expect(done.room.ended?.mvp).toMatchObject({ counts: [0, 2, 0], winners: [1] })
  })
})

describe('下一局的新房间', () => {
  it('说书人开了新房间，旧房间里的人看得到新房间号；只认说书人口令', async () => {
    const { code, hostToken, host, players } = await openRoom(3)
    await endGame(code, hostToken, 3)
    await players[0].waitFor('room', (m) => !!m.room.ended)
    const post = (token: string, next: string) => exports.default.fetch(`${BASE}/rooms/${code}/next`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ code: next }) })
    expect((await post('wrong', 'ABCD')).status).toBe(403)
    expect((await post(hostToken, code)).status).toBe(400)
    expect((await post(hostToken, 'abcd')).status).toBe(200)
    expect((await players[0].waitFor('room', (m) => !!m.room.nextRoom)).room.nextRoom).toBe('ABCD')
    expect((await host.waitFor('room', (m) => !!m.room.nextRoom)).room.nextRoom).toBe('ABCD')
  })
})

describe('给说书人点赞点踩', () => {
  it('游戏结束后才能打分，评了就不能改；只有说书人看到数量，看不到谁打的；新的一局清掉', async () => {
    // 4 个人、只有 3 个人评：还没评完，不自动公布
    const { code, hostToken, host, players } = await openRoom(4)
    players[0].send({ type: 'rateHost', up: true })
    await host.settle()
    expect(players[0].log.some((m) => m.type === 'ratePick')).toBe(false)

    await endGame(code, hostToken, 4)
    await host.waitFor('room', (m) => !!m.room.ended)
    players[0].send({ type: 'rateHost', up: true })
    expect((await players[0].waitFor('ratePick')).up).toBe(true)
    players[1].send({ type: 'rateHost', up: false })
    players[2].send({ type: 'rateHost', up: true })
    await host.waitFor('room', (m) => m.room.ended?.rating?.up === 2 && m.room.ended?.rating?.down === 1)
    // 评了就锁住：改成踩、取消都不算
    const since2 = players[2].log.length
    players[2].send({ type: 'rateHost', up: false })
    players[2].send({ type: 'rateHost', up: null })
    await players[2].waitFor('ratePick', (m) => m.up === true, since2)
    await host.settle()
    expect(host.room()?.ended?.rating).toEqual({ up: 2, down: 1 })
    // 玩家看不到数量
    await players[0].settle()
    for (const p of players) expect(p.room()?.ended?.rating).toBeUndefined()
    // 重新连上还记得自己打的
    const tok = (players[0].log.find((m) => m.type === 'seated') as { seatToken: string }).seatToken
    players[0].close()
    const again = await connect(code)
    again.send({ type: 'hello', seatToken: tok })
    expect((await again.waitFor('ratePick')).up).toBe(true)

    const since = host.log.length
    host.send({ type: 'reset' })
    await host.waitFor('room', (m) => !m.room.ended, since)
    expect(host.room()?.ended?.rating).toBeUndefined()
  })

  it('说书人公布后不能再改；玩家不能公布；新的一局重新开放', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    await endGame(code, hostToken, 2)
    await host.waitFor('room', (m) => !!m.room.ended)
    players[0].send({ type: 'rateHost', up: true })
    await host.waitFor('room', (m) => m.room.ended?.rating?.up === 1)
    players[1].send({ type: 'ratingReveal' })
    await host.settle()
    expect(host.room()?.ended?.ratingClosed).toBeUndefined()
    host.send({ type: 'ratingReveal' })
    // 公布以后玩家也看得到赞踩数
    expect((await players[1].waitFor('room', (m) => !!m.room.ended?.ratingClosed)).room.ended?.rating).toEqual({ up: 1, down: 0 })
    players[0].send({ type: 'rateHost', up: false })
    players[1].send({ type: 'rateHost', up: false })
    await host.settle()
    expect(host.room()?.ended?.rating).toEqual({ up: 1, down: 0 })
    host.send({ type: 'reset' })
    await host.waitFor('room', (m) => !m.room.ended, host.log.length)
    const since = host.log.length
    await endGame(code, hostToken, 2)
    expect((await host.waitFor('room', (m) => !!m.room.ended, since)).room.ended?.ratingClosed).toBeUndefined()
  })
})

describe('结束 1 小时后自动公布', () => {
  const stub = (code: string) => env.ROOM.get(env.ROOM.idFromName(code))
  /** 把自动公布的时刻拨到刚刚过去 */
  const pass = async (code: string) => {
    await runInDurableObject(stub(code), async (o) => {
      ;(o as unknown as { data: { revealAt: number } }).data.revealAt = Date.now() - 1
      await (o as unknown as { save(active: boolean): Promise<void> }).save(false)
    })
    await runDurableObjectAlarm(stub(code))
  }
  const alarmIn = (code: string) => runInDurableObject(stub(code), async (_o, state) => Math.round(((await state.storage.getAlarm())! - Date.now()) / 60_000))

  it('说书人没公布，到点公布 MVP 和赞踩；之后闹钟回到房间过期的时刻', async () => {
    const { code, hostToken, host, players } = await openRoom(3)
    expect(await alarmIn(code)).toBe(24 * 60)
    await endGame(code, hostToken, 3)
    await host.waitFor('room', (m) => !!m.room.ended)
    expect(await alarmIn(code)).toBe(60)
    players[0].send({ type: 'mvpVote', seat: 1 })
    players[0].send({ type: 'rateHost', up: true })
    await host.waitFor('room', (m) => m.room.ended?.mvp?.voted === 1 && m.room.ended?.rating?.up === 1)
    // 没到点不公布
    await runDurableObjectAlarm(stub(code))
    await host.settle()
    expect(host.room()?.ended?.mvp?.winners).toBeUndefined()
    expect(host.room()?.ended?.ratingClosed).toBeUndefined()

    await pass(code)
    const r = await players[2].waitFor('room', (m) => !!m.room.ended?.mvp?.winners)
    expect(r.room.ended).toMatchObject({ mvp: { voted: 1, winners: [1] }, ratingClosed: true, rating: { up: 1, down: 0 } })
    expect(await alarmIn(code)).toBeGreaterThan(23 * 60)
  })

  it('没人投、没人评也到点公布，之后不能再投', async () => {
    const { code, hostToken, host, players } = await openRoom(3)
    await endGame(code, hostToken, 3)
    await host.waitFor('room', (m) => !!m.room.ended)
    await pass(code)
    const r = await players[0].waitFor('room', (m) => !!m.room.ended?.mvp?.winners)
    expect(r.room.ended).toMatchObject({ mvp: { voted: 0, counts: [0, 0, 0], winners: [] }, ratingClosed: true, rating: { up: 0, down: 0 } })
    players[1].send({ type: 'mvpVote', seat: 2 })
    players[1].send({ type: 'rateHost', up: true })
    await host.settle()
    expect(host.room()?.ended).toMatchObject({ mvp: { voted: 0, winners: [] }, rating: { up: 0, down: 0 } })
  })

  it('功能上线前就结束、没有公布时刻的局：有人再动一下就从那时起算 1 小时', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    await endGame(code, hostToken, 2)
    await host.waitFor('room', (m) => !!m.room.ended)
    await runInDurableObject(stub(code), async (o) => { delete (o as unknown as { data: { revealAt?: number } }).data.revealAt })
    players[0].send({ type: 'rateHost', up: true })
    await host.waitFor('room', (m) => m.room.ended?.rating?.up === 1)
    expect(await alarmIn(code)).toBe(60)
  })
})

describe('旁观', () => {
  it('同一台设备不旁观了再回来还是同一个人：名单里只有一个，聊天里以前的话还是自己的', async () => {
    const { code, host } = await openRoom(2)
    const token = crypto.randomUUID()
    const a = await connect(code)
    a.send({ type: 'hello' })
    a.send({ type: 'watch', name: '甲', token })
    const first = await a.waitFor('watching')
    a.send({ type: 'watchSay', id: 'm1', text: '你好' })
    await a.waitFor('watchChat', (m) => m.messages.length === 1)
    // 点“入座”又点“旁观”
    const since = a.log.length
    a.send({ type: 'unwatch' })
    a.send({ type: 'watch', name: '甲', token })
    const second = await a.waitFor('watching', () => true, since)
    expect(second.id).toBe(first.id)
    expect((await a.waitFor('watchChat', () => true, since)).messages[0].from).toBe(second.id)
    // “不旁观了”没送到、换了一条连接再来，也只有一个
    const b = await connect(code)
    b.send({ type: 'hello' })
    b.send({ type: 'watch', name: '甲2', token })
    expect((await b.waitFor('watching')).id).toBe(first.id)
    await host.settle()
    expect(host.room()?.spectators?.map((x) => x.name)).toEqual(['甲2'])
    // 入座时带着口令，旁观名单里就没有他了
    const c = await connect(code)
    c.send({ type: 'hello' })
    c.send({ type: 'leave' })
    host.send({ type: 'seats', count: 3 })
    await host.waitFor('room', (m) => m.room.seats.length === 3)
    c.send({ type: 'claim', seat: 2, name: '甲2', watchToken: token })
    await c.waitFor('seated')
    await host.settle()
    expect(host.room()?.spectators).toEqual([])
  })

  it('“离开座位”没送到就去旁观：座位照样空出来，不会又坐着又旁观；口令不对的不动别人', async () => {
    const { code, host, players } = await openRoom(2)
    const tok = (players[0].log.find((m) => m.type === 'seated') as { seatToken: string }).seatToken
    const a = await connect(code)
    a.send({ type: 'hello' })
    a.send({ type: 'watch', name: '玩家1', token: crypto.randomUUID(), left: tok })
    await a.waitFor('watching')
    await host.waitFor('room', (m) => m.room.spectators?.length === 1 && !m.room.seats[0].taken)
    expect(host.room()?.seats[1].taken).toBe(true)
    // 原来那条连接已经不是玩家了
    players[0].send({ type: 'whisper', id: 'x1', kind: 'text', text: '还在吗' })
    const b = await connect(code)
    b.send({ type: 'hello' })
    b.send({ type: 'claim', seat: 0, name: '新人', left: 'not-a-token' })
    await b.waitFor('seated')
    await host.settle()
    expect(host.room()?.seats.map((x) => x.name)).toEqual(['新人', '玩家2'])
    expect((host.log.filter((m) => m.type === 'host').at(-1) as { whispers: unknown[] }).whispers).toEqual([])
  })

  it('记录分几条发来：收齐了才给旁观的人看，拼起来是完整的；之后只发新增的，后来的旁观也看得到全部', async () => {
    const { code, host } = await openRoom(2)
    const s = await connect(code)
    s.send({ type: 'hello' })
    s.send({ type: 'watch', name: '路人' })
    await s.waitFor('watching')
    host.send({ type: 'watchGrimoire', allow: true })
    await host.waitFor('room', (m) => !!m.room.watchGrimoire)
    const logs = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => ({ ...story().logs[0], id: `l${from + i}` }))
    const ids = (m: { story: LiveStory | null }) => m.story?.logs.map((l) => l.id)
    host.send({ type: 'grimoireLive', grimoire: grimoire(), story: { ...story(), logs: logs(0, 3) }, logsFrom: 0, more: true })
    host.send({ type: 'grimoireLive', grimoire: grimoire(), story: { ...story(), logs: logs(3, 5) }, logsFrom: 3 })
    expect(ids(await s.waitFor('live', (m) => !!m.story))).toEqual(['l0', 'l1', 'l2', 'l3', 'l4'])
    expect(s.log.filter((m) => m.type === 'live' && m.story)).toHaveLength(1)
    host.send({ type: 'grimoireLive', grimoire: grimoire('男爵'), story: { ...story(1), logs: logs(5, 6) }, logsFrom: 5 })
    const next = await s.waitFor('live', (m) => m.story?.awake === 1)
    expect(ids(next)).toEqual(['l0', 'l1', 'l2', 'l3', 'l4', 'l5'])
    expect(next.grimoire?.seats[0].role.name).toBe('男爵')
    // 撤销了两条
    host.send({ type: 'grimoireLive', grimoire: grimoire(), story: { ...story(2), logs: [] }, logsFrom: 4 })
    expect(ids(await s.waitFor('live', (m) => m.story?.awake === 2))).toEqual(['l0', 'l1', 'l2', 'l3'])
    const s2 = await connect(code)
    s2.send({ type: 'hello' })
    s2.send({ type: 'watch', name: '后来的' })
    expect(ids(await s2.waitFor('live', (m) => !!m.story))).toHaveLength(4)
  })

  it('说书人允许了才看得到魔典，不允许就收回；看不到别人在不在线，不能投票', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    const s = await connect(code)
    s.send({ type: 'hello' })
    s.send({ type: 'watch', name: '路人' })
    const w = await s.waitFor('watching')
    expect((await s.waitFor('live')).grimoire).toBeNull()
    const r = await host.waitFor('room', (m) => m.room.spectators?.length === 1)
    expect(r.room.spectators?.[0]).toMatchObject({ name: '路人', online: true })
    expect(players[0].room()?.spectators).toBeUndefined()

    // 不允许时说书人发的魔典不转发
    host.send({ type: 'grimoireLive', grimoire: grimoire() })
    host.send({ type: 'watchGrimoire', allow: true })
    await host.waitFor('room', (m) => !!m.room.watchGrimoire)
    host.send({ type: 'grimoireLive', grimoire: grimoire('男爵'), story: story(1) })
    const live = await s.waitFor('live', (m) => !!m.grimoire)
    expect(live.grimoire?.seats[0].role.name).toBe('男爵')
    // 夜晚顺序、正在唤醒谁、记录也一起发过来
    expect(live.story).toMatchObject({ awake: 1, firstNight: true, alive: [true, false] })
    expect(live.story?.logs[0].logText).toBe('1号提名2号')
    // 玩家收不到
    expect(players[0].log.some((m) => m.type === 'live')).toBe(false)
    // 重新连上的旁观也马上拿到（存着的）
    const s2 = await connect(code)
    s2.send({ type: 'hello', watchToken: w.watchToken })
    expect((await s2.waitFor('live', (m) => !!m.story)).story?.awake).toBe(1)
    s2.close()
    host.send({ type: 'watchGrimoire', allow: false })
    const off = await s.waitFor('live', (m) => !m.grimoire, s.log.length)
    expect(off.story ?? null).toBeNull()

    // 重新连上还是旁观；玩家掉线旁观的人看不出来
    s.close()
    const again = await connect(code)
    again.send({ type: 'hello', watchToken: w.watchToken })
    await again.waitFor('watching')
    players[1].close()
    await host.waitFor('room', (m) => !m.room.seats[1].online)
    await again.settle()
    expect(again.room()?.seats[1].online).toBe(true)

    // 不能投 MVP
    await endGame(code, hostToken, 2)
    await host.waitFor('room', (m) => !!m.room.ended)
    again.send({ type: 'mvpVote', seat: 0 })
    await host.settle()
    expect(host.room()?.ended?.mvp?.voted).toBe(0)

    // 说书人移出旁观
    host.send({ type: 'unwatchKick', id: w.id })
    expect((await again.waitFor('kicked')).reason).toBe('unwatch')
    expect((await host.waitFor('room', (m) => m.room.spectators?.length === 0)).room.spectators).toEqual([])
  })

  it('旁观的人看得到还有谁在旁观；旁观聊天室只有旁观的人和说书人看得到、能发', async () => {
    const { code, host, players } = await openRoom(2)
    const a = await connect(code)
    a.send({ type: 'hello' })
    a.send({ type: 'watch', name: '甲' })
    await a.waitFor('watching')
    expect((await a.waitFor('watchChat')).messages).toEqual([])
    const b = await connect(code)
    b.send({ type: 'hello' })
    b.send({ type: 'watch', name: '乙' })
    await b.waitFor('watching')
    const roster = await a.waitFor('room', (m) => m.room.spectators?.length === 2)
    expect(roster.room.spectators?.map((x) => x.name)).toEqual(['甲', '乙'])
    // 旁观的人互相看得到在不在线，看不到玩家在不在线
    expect(roster.room.spectators?.map((x) => x.online)).toEqual([true, true])
    const c = await connect(code)
    c.send({ type: 'hello' })
    c.send({ type: 'watch', name: '丙' })
    await c.waitFor('watching')
    c.close()
    const left = await a.waitFor('room', (m) => m.room.spectators?.length === 3 && m.room.spectators[2].online === false)
    expect(left.room.spectators?.map((x) => x.online)).toEqual([true, true, false])
    players[1].close()
    await host.waitFor('room', (m) => !m.room.seats[1].online)
    await a.settle()
    expect(a.room()?.seats[1].online).toBe(true)
    // 玩家看不到旁观名单
    await players[0].settle()
    expect(players[0].room()?.spectators).toBeUndefined()

    a.send({ type: 'watchSay', id: 'm1', text: '  这局好看  ' })
    const got = await b.waitFor('watchChat', (m) => m.messages.length === 1)
    expect(got.messages[0]).toMatchObject({ id: 'm1', text: '这局好看', name: '甲' })
    expect((await host.waitFor('watchChat', (m) => m.messages.length === 1)).messages[0].text).toBe('这局好看')
    host.send({ type: 'watchSay', id: 'm2', text: '谢谢' })
    expect((await a.waitFor('watchChat', (m) => m.messages.length === 2)).messages[1]).toMatchObject({ from: 'host', text: '谢谢' })
    // 同一个 id 不重复记；玩家发不进去，也收不到
    a.send({ type: 'watchSay', id: 'm1', text: '这局好看' })
    players[0].send({ type: 'watchSay', id: 'p1', text: '偷看' })
    await host.settle()
    expect(host.log.filter((m) => m.type === 'watchChat').at(-1)).toMatchObject({ messages: [{ id: 'm1' }, { id: 'm2' }] })
    expect(players[0].log.some((m) => m.type === 'watchChat')).toBe(false)
  })
})

describe('死亡同步', () => {
  it('死因跟着死活一起发给玩家：只留死着的座位，字段不像样的修好；新的一局清掉', async () => {
    const { host, players } = await openRoom(3)
    host.send({
      type: 'status', alive: [false, true, false], deadVote: [true, true, false],
      deaths: [
        { seat: 0, cause: 'executed', night: false, n: 1 },
        { seat: 1, cause: 'died', night: true, n: 2 },
        { seat: 2, cause: 'bogus' as 'died', night: true, n: 999 },
        { seat: 0, cause: 'died', night: true, n: 1 },
      ],
    })
    const r = await players[1].waitFor('room', (m) => !!m.room.deaths?.length)
    expect(r.room.deaths).toEqual([{ seat: 0, cause: 'executed', night: false, n: 1 }, { seat: 2, cause: 'died' }])
    host.send({ type: 'reset' })
    expect((await players[1].waitFor('room', (m) => !m.room.deaths?.length, players[1].log.length)).room.deaths).toEqual([])
  })
})

describe('整段群聊不发给玩家', () => {
  it('结束时传上来的存档里带着群聊，玩家拿到的没有', async () => {
    const { code, hostToken, host } = await openRoom(2)
    const groupChats = [{ id: 'g', name: '邪恶', seats: [0, 1], messages: [{ id: 'm', from: 0, text: '今晚刀谁', at: 1 }] }]
    await exports.default.fetch(`${BASE}/rooms/${code}/final`, {
      method: 'POST', headers: { Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ winner: 'evil', results: [true, true], recap: null, game: { gameID: 'mvp-game', playName: '暗流涌动', groupChats }, roles: [] }),
    })
    await host.waitFor('room', (m) => !!m.room.ended)
    const text = await (await exports.default.fetch(`${BASE}/rooms/${code}/final`)).text()
    expect(JSON.parse(text).game).toEqual({ gameID: 'mvp-game', playName: '暗流涌动' })
    expect(text).not.toContain('今晚刀谁')
  })
})

describe('玩家代替说书人生成 AI 复盘', () => {
  const postRecap = (code: string, token: string, recap: unknown) => exports.default.fetch(`${BASE}/rooms/${code}/recap`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(recap),
  })
  const canRecap = (code: string, token: string) => exports.default.fetch(`${BASE}/rooms/${code}/recap`, { headers: { Authorization: `Bearer ${token}` } })
  const getFinal = async (code: string) => (await (await exports.default.fetch(`${BASE}/rooms/${code}/final`)).json()) as { recap: unknown; recapBy?: { seat: number; name: string } }
  const seatTok = (c: Client) => (c.log.find((m) => m.type === 'seated') as { seatToken: string }).seatToken

  it('结束前不收；桌上的玩家传了大家都拿到；已经有了就不收；说书人没带复盘再传也留着；说书人自己生成了就换掉', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    expect((await postRecap(code, seatTok(players[0]), { mvpPlayer: '1号' })).status).toBe(400)
    await endGame(code, hostToken, 2)
    await host.waitFor('room', (m) => !!m.room.ended)
    // 不在桌上的口令不收；生成前先问一下
    expect((await postRecap(code, 'nope', { mvpPlayer: '1号' })).status).toBe(403)
    expect((await canRecap(code, 'nope')).status).toBe(403)
    expect((await canRecap(code, seatTok(players[0]))).status).toBe(200)
    expect((await postRecap(code, seatTok(players[1]), [1, 2])).status).toBe(400)
    const since = players[0].log.length
    expect((await postRecap(code, seatTok(players[1]), { mvpPlayer: '1号' })).status).toBe(200)
    const r = await players[0].waitFor('room', (m) => !!m.room.ended?.recapBy, since)
    expect(r.room.ended?.recapBy).toEqual({ seat: 1, name: '玩家2' })
    expect(await getFinal(code)).toMatchObject({ recap: { mvpPlayer: '1号' }, recapBy: { seat: 1, name: '玩家2' } })
    expect((await postRecap(code, seatTok(players[0]), { mvpPlayer: '2号' })).status).toBe(409)
    expect((await canRecap(code, seatTok(players[0]))).status).toBe(409)
    // 说书人同一次结束再传、没带复盘：玩家那份留着
    await endGame(code, hostToken, 2)
    expect(await getFinal(code)).toMatchObject({ recap: { mvpPlayer: '1号' }, recapBy: { seat: 1 } })
    expect(host.room()?.ended?.recapBy?.seat).toBe(1)
    // 说书人自己生成了：换成说书人的
    await exports.default.fetch(`${BASE}/rooms/${code}/final`, {
      method: 'POST', headers: { Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ winner: 'good', results: [true, true], recap: { mvpPlayer: '2号' }, game: { gameID: 'mvp-game' }, roles: [] }),
    })
    const after = await getFinal(code)
    expect(after.recap).toEqual({ mvpPlayer: '2号' })
    expect(after.recapBy).toBeUndefined()
    await host.settle()
    expect(host.room()?.ended?.recapBy).toBeUndefined()
  })

  it('大家都离座了，结束后才坐下的人也能补生成', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    await endGame(code, hostToken, 2)
    await host.waitFor('room', (m) => !!m.room.ended)
    for (const p of players) p.send({ type: 'leave' })
    await host.waitFor('room', (m) => m.room.seats.every((x) => !x.taken))
    const late = await connect(code)
    late.send({ type: 'hello' })
    late.send({ type: 'claim', seat: 1, name: '后来的' })
    const tok = (await late.waitFor('seated')).seatToken
    expect((await canRecap(code, tok)).status).toBe(200)
    expect((await postRecap(code, tok, { mvpPlayer: '1号' })).status).toBe(200)
    expect(await getFinal(code)).toMatchObject({ recap: { mvpPlayer: '1号' }, recapBy: { seat: 1, name: '后来的' } })
    // 长图上的昵称还是结束时坐着的人
    expect(await getFinal(code)).toMatchObject({ names: ['玩家1', '玩家2'] })
  })

  it('以前结束、没存昵称的局，取结算时按结束时的座位名单补上', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    await endGame(code, hostToken, 2)
    await host.waitFor('room', (m) => !!m.room.ended)
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(code)), async (_o, state) => {
      const f = JSON.parse((await state.storage.get<string>('final'))!)
      delete f.names
      await state.storage.put('final', JSON.stringify(f))
    })
    for (const p of players) p.send({ type: 'leave' })
    await host.waitFor('room', (m) => m.room.seats.every((x) => !x.taken))
    expect(await getFinal(code)).toMatchObject({ names: ['玩家1', '玩家2'] })
  })
})

describe('剧本里嵌着的角色小图', () => {
  const img = (n: number) => `data:image/png;base64,${'A'.repeat(n)}`
  const post = (code: string, token: string, body: unknown) => exports.default.fetch(`${BASE}/rooms/${code}/icons`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
  const get = async (code: string) => (await (await exports.default.fetch(`${BASE}/rooms/${code}/icons`)).json()) as Record<string, string>

  it('说书人传上来，房间信息里带编号，玩家取得到；太大的、不是图片的不收；别人传不了', async () => {
    const { code, hostToken, players } = await openRoom(2)
    expect(await get(code)).toEqual({})
    expect((await post(code, 'nope', { key: 'k', icons: { 亚瑟: img(100) } })).status).toBe(403)
    expect((await post(code, hostToken, { icons: {} })).status).toBe(400)
    const since = players[0].log.length
    expect((await post(code, hostToken, { key: 'k1', icons: { 亚瑟: img(7000), 刺客: img(90_000), 坏的: 'data:text/html;base64,AA' } })).status).toBe(200)
    expect((await players[0].waitFor('room', (m) => !!m.room.icons, since)).room.icons).toBe('k1')
    expect(await get(code)).toEqual({ 亚瑟: img(7000) })
    // 后来的人进房间时也看得到编号
    const late = await connect(code)
    late.send({ type: 'hello' })
    expect((await late.waitFor('room')).room.icons).toBe('k1')
  })
})

describe('房间过期', () => {
  const HOUR = 3_600_000
  const stub = (code: string) => env.ROOM.get(env.ROOM.idFromName(code))
  /** 把房间最后一次有人用的时间往前拨几小时 */
  const age = (code: string, hours: number) => runInDurableObject(stub(code), async (o) => {
    const data = (o as unknown as { data: { updatedAt: number } }).data
    data.updatedAt = Date.now() - hours * HOUR
    await (o as unknown as { save(active: boolean): Promise<void> }).save(false)
  })
  const idleHours = (code: string) => runInDurableObject(stub(code), async (_o, state) => Math.round((Date.now() - (await state.storage.get<{ updatedAt: number }>('room'))!.updatedAt) / HOUR))
  const info = async (code: string) => (await exports.default.fetch(`${BASE}/rooms/${code}`)).status

  it('剧本的特殊规则、爪牙和恶魔信息的位置发给玩家；位置写得不对的不要', async () => {
    const { host, players } = await openRoom(1)
    const jinxes = [{ name: '负伤', description: '负伤的玩家再次负伤，他死亡。', imageURL: '', type: 0 }]
    host.send({ type: 'script', script: { name: '甲', characters: [], jinxes, infoOrder: [2000, 3000] } })
    await host.settle()
    const last = () => (players[0].log.filter((m) => m.type === 'script').at(-1) as { script: ScriptInfo }).script
    expect(last()).toMatchObject({ jinxes, infoOrder: [2000, 3000] })
    host.send({ type: 'script', script: { name: '乙', characters: [], infoOrder: ['x', 1] as unknown as [number, number] } })
    await host.settle()
    expect(last().infoOrder).toBeUndefined()
  })

  it('打开页面自动重连（登记账号、通知，说书人重发剧本、计时这些）不续时间；真的有人用才续', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    host.send({ type: 'phase', phase: '第一夜', night: true })
    host.send({ type: 'status', alive: [true, true], deadVote: [true, true] })
    await host.settle()
    await age(code, 20)
    const seatToken = (await players[0].waitFor('seated')).seatToken
    const again = await connect(code)
    again.send({ type: 'hello', seatToken })
    again.send({ type: 'account', token: null })
    again.send({ type: 'push', sub: null })
    again.send({ type: 'visible', visible: true })
    const h2 = await connect(code)
    h2.send({ type: 'hello', hostToken })
    h2.send({ type: 'account', token: null })
    h2.send({ type: 'script', script: { name: '暗流涌动', characters: [] } })
    h2.send({ type: 'seats', count: 2 })
    h2.send({ type: 'phase', phase: '第一夜', night: true })
    h2.send({ type: 'status', alive: [true, true], deadVote: [true, true] })
    h2.send({ type: 'timer', timer: null })
    await h2.settle()
    expect(await idleHours(code)).toBe(20)
    // 换了阶段、玩家发了私信：在用
    h2.send({ type: 'phase', phase: '第一天', night: false })
    await h2.settle()
    expect(await idleHours(code)).toBe(0)
    await age(code, 20)
    again.send({ type: 'whisper', id: 'w1', kind: 'text', text: '在吗' })
    await h2.settle()
    expect(await idleHours(code)).toBe(0)
  })

  it('谁没开通知只告诉说书人；玩家开了通知，说书人那边马上更新', async () => {
    const { host, players } = await openRoom(2)
    expect(host.room()?.seats[0].noPush).toBe(true)
    expect(players[0].room()?.seats.some((s) => 'noPush' in s)).toBe(false)
    const since = host.log.length
    players[0].send({ type: 'push', sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'a', auth: 'b' } } })
    await host.waitFor('room', (m) => !m.room.seats[0].noPush, since)
    expect(host.room()?.seats[0].noPush).toBeUndefined()
    expect(host.room()?.seats[1].noPush).toBe(true)
    const again = host.log.length
    players[0].send({ type: 'push', sub: null })
    await host.waitFor('room', (m) => !!m.room.seats[0].noPush, again)
  })

  it('24 小时没人用就删掉，再问这个房间就说没有（说书人开房间时不再问要不要接着用）', async () => {
    const { code } = await openRoom(1)
    expect(await info(code)).toBe(200)
    await age(code, 23)
    await runDurableObjectAlarm(stub(code))
    expect(await info(code)).toBe(200)
    await age(code, 25)
    await runDurableObjectAlarm(stub(code))
    expect(await info(code)).toBe(404)
  })
})

describe('两个人坐同一个座位', () => {
  /** 新开一个人，和坐着的人一起坐 */
  async function share(code: string, seat: number, name: string) {
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat, name, share: true })
    return p
  }

  it('说书人没开就坐不下；开了以后能一起坐，最多两个人，名字合起来显示', async () => {
    const { code, host, players } = await openRoom(2)
    const a = await share(code, 0, '小红')
    await a.waitFor('error', (m) => m.code === 'seat-taken')
    expect(a.log.some((m) => m.type === 'seated')).toBe(false)

    host.send({ type: 'shareSeats', on: true })
    await players[0].waitFor('room', (m) => !!m.room.shareSeats)
    const b = await share(code, 0, '小红')
    expect((await b.waitFor('seated')).seat).toBe(0)
    const room = await host.waitFor('room', (m) => !!m.room.seats[0].names)
    expect(room.room.seats[0]).toMatchObject({ taken: true, name: '玩家1、小红', names: ['玩家1', '小红'] })

    // 坐满了
    const c = await share(code, 0, '小刚')
    expect((await c.waitFor('error', (m) => m.code === 'seat-taken')).message).toBe('1号座位已满')

    // 关掉以后已经一起坐的不动
    host.send({ type: 'shareSeats', on: false })
    await host.waitFor('room', (m) => !m.room.shareSeats)
    expect(host.room()?.seats[0].names).toEqual(['玩家1', '小红'])
  })

  it('发给这个座位的两个人都收到，谁回都算；一个人走了另一个留着', async () => {
    const { code, host, players } = await openRoom(2)
    host.send({ type: 'shareSeats', on: true })
    await host.waitFor('room', (m) => !!m.room.shareSeats)
    const b = await share(code, 0, '小红')
    await b.waitFor('seated')
    send(host, [{ id: 'm1', seat: 0, kind: 'ask', text: '你要发动吗' }])
    await players[0].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'm1'))
    await b.waitFor('inbox', (m) => m.messages.some((x) => x.id === 'm1'))
    b.send({ type: 'reply', id: 'm1', text: '发动' })
    // 同座位时写上是谁回的、谁发的私信
    await host.waitFor('host', (m) => m.messages.some((x) => x.id === 'm1' && x.reply === '发动' && x.by === '小红'))
    players[0].send({ type: 'whisper', id: 'w1', kind: 'text', text: '我是1号' })
    const w = await host.waitFor('host', (m) => m.whispers.some((x) => x.id === 'w1'))
    expect(w.whispers.find((x) => x.id === 'w1')?.by).toBe('玩家1')

    // 先坐下的走了，一起坐的顶上
    const since = host.log.length
    players[0].send({ type: 'leave' })
    const left = await host.waitFor('room', (m) => !m.room.seats[0].names, since)
    expect(left.room.seats[0]).toMatchObject({ taken: true, name: '小红' })
    // 他刷新页面还认得
    const seatToken = (await b.waitFor('seated')).seatToken
    const again = await connect(code)
    again.send({ type: 'hello', seatToken })
    expect((await again.waitFor('seated')).name).toBe('小红')
  })

  it('两个人各投各的 MVP、各评各的，都投完才公布', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    host.send({ type: 'shareSeats', on: true })
    await host.waitFor('room', (m) => !!m.room.shareSeats)
    const b = await share(code, 1, '小红')
    await b.waitFor('seated')
    await host.settle()
    await endGame(code, hostToken, 2)
    await host.waitFor('room', (m) => !!m.room.ended)
    expect(host.room()?.ended?.mvp).toEqual({ voted: 0, total: 3 })
    players[0].send({ type: 'mvpVote', seat: 1 })
    players[1].send({ type: 'mvpVote', seat: 0 })
    await host.waitFor('room', (m) => m.room.ended?.mvp?.voted === 2)
    expect(host.room()?.ended?.mvp?.winners).toBeUndefined()
    b.send({ type: 'mvpVote', seat: 0 })
    const done = await host.waitFor('room', (m) => !!m.room.ended?.mvp?.winners)
    expect(done.room.ended?.mvp?.counts).toEqual([2, 1])
    b.send({ type: 'rateHost', up: true })
    expect((await b.waitFor('ratePick')).up).toBe(true)
  })
})

describe('录公聊', () => {
  it('说书人开始、停止录音，玩家都看得到；玩家发了不算', async () => {
    const { host, players } = await openRoom(2)
    host.send({ type: 'recording', on: true })
    await players[0].waitFor('room', (m) => !!m.room.recording)
    await players[1].waitFor('room', (m) => !!m.room.recording)
    host.send({ type: 'recording', on: false })
    await players[0].waitFor('room', (m) => !m.room.recording)
    players[1].send({ type: 'recording', on: true })
    await host.settle()
    host.send({ type: 'shareSeats', on: true })
    const m = await players[0].waitFor('room', (x) => !!x.room.shareSeats)
    expect(m.room.recording).toBeUndefined()
  })
})

describe('录音统一传到房间转（公聊、私聊）、旁观和结束后的玩家看得到', () => {
  const talk = (code: string, token: string, method = 'POST', body?: unknown) => exports.default.fetch(`${BASE}/rooms/${code}/talk`, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const setup = (key?: string) => ({ ...(key ? { key } : {}), languages: ['zh'], keywords: ['厨师'], prompt: '' })
  const audio = btoa('0120'.repeat(50))

  it('没给 Key 用免费额度转（要 WAV）；说书人录的是公聊；允许看魔典的旁观马上看到，玩家结束后才看到', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    expect(host.room()?.talkWav).toBe(true)
    const s = await connect(code)
    s.send({ type: 'hello' })
    s.send({ type: 'watch', name: '路人' })
    await s.waitFor('watching')
    host.send({ type: 'watchGrimoire', allow: true })
    await s.waitFor('room', (m) => !!m.room.watchGrimoire)
    // 没坐在房间里的传不上来
    expect((await talk(code, 'nobody', 'POST', { audio })).status).toBe(403)
    expect((await talk(code, hostToken, 'POST', { audio, type: 'audio/wav', seconds: 30 })).status).toBe(200)
    const done = await host.waitFor('talkDone')
    expect(done.lines).toMatchObject([{ text: '转好了 30 秒' }])
    expect(done.lines[0].private).toBeUndefined()
    expect((await s.waitFor('talk', (m) => m.lines.length > 0)).lines[0].text).toBe('转好了 30 秒')
    await players[0].settle()
    expect(players[0].log.some((m) => m.type === 'talk' && m.lines.length)).toBe(false)
    // 后来的旁观也拿到全部
    const s2 = await connect(code)
    s2.send({ type: 'hello' })
    s2.send({ type: 'watch', name: '后来的' })
    expect((await s2.waitFor('talk')).lines.map((l) => l.text)).toEqual(['转好了 30 秒'])
    // 结束了：玩家收到全部
    await endGame(code, hostToken, 2)
    expect((await players[1].waitFor('talk', (m) => m.lines.length > 0)).lines[0].text).toBe('转好了 30 秒')
    // 结束前录的、这几分钟才传完的照收（按结束前的阶段记），补给大家；再晚就不收了
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(code)), async (o) => (o as unknown as { talkAt: Map<string, number> }).talkAt.clear())
    expect((await talk(code, hostToken, 'POST', { audio, type: 'audio/wav', seconds: 8, phase: '第1天' })).status).toBe(200)
    expect((await players[1].waitFor('talk', (m) => m.lines.some((l) => l.text === '转好了 8 秒'))).lines.some((l) => l.phase === '第1天')).toBe(true)
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(code)), async (o) => { (o as unknown as { data: { talkUntil?: number } }).data.talkUntil = 1 })
    expect((await talk(code, hostToken, 'POST', { audio, type: 'audio/wav' })).status).toBe(400)
  })

  it('没允许看魔典时旁观收不到录音的文字；允许了补发前面的，不允许了收回，结束后都看得到', async () => {
    const { code, hostToken, host } = await openRoom(2)
    const s = await connect(code)
    s.send({ type: 'hello' })
    s.send({ type: 'watch', name: '路人' })
    const w = await s.waitFor('watching')
    const clear = () => runInDurableObject(env.ROOM.get(env.ROOM.idFromName(code)), async (o) => (o as unknown as { talkAt: Map<string, number> }).talkAt.clear())
    const say = async (seconds: number) => {
      await clear()
      expect((await talk(code, hostToken, 'POST', { audio, type: 'audio/wav', seconds })).status).toBe(200)
      await host.waitFor('talkDone', (m) => m.lines.some((l) => l.text === `转好了 ${seconds} 秒`))
    }
    const texts = (c: Client) => c.log.flatMap((m) => (m.type === 'talk' ? m.lines.map((l) => l.text) : []))
    await say(11)
    await s.settle()
    expect(texts(s)).toEqual([])
    // 重新连上也不给
    const s2 = await connect(code)
    s2.send({ type: 'hello', watchToken: w.watchToken })
    await s2.waitFor('watching')
    await s2.settle()
    expect(texts(s2)).toEqual([])
    s2.close()
    // 允许了：前面的一起给，后面的接着给
    host.send({ type: 'watchGrimoire', allow: true })
    expect((await s.waitFor('talk', (m) => m.lines.length > 0))).toMatchObject({ reset: true, lines: [{ text: '转好了 11 秒' }] })
    await say(12)
    await s.waitFor('talk', (m) => m.lines.some((l) => l.text === '转好了 12 秒'))
    // 不允许了：收回，新的也不给
    const n = s.log.length
    host.send({ type: 'watchGrimoire', allow: false })
    expect((await s.waitFor('talk', () => true, n))).toMatchObject({ reset: true, lines: [] })
    await say(13)
    await s.settle()
    expect(s.log.slice(n).some((m) => m.type === 'talk' && m.lines.length)).toBe(false)
    // 结束了：全都看得到
    await endGame(code, hostToken, 2)
    expect((await s.waitFor('talk', (m) => m.lines.length > 0, n)).lines.map((l) => l.text).sort()).toEqual(['转好了 11 秒', '转好了 12 秒', '转好了 13 秒'])
  })

  it('私聊要说书人允许；给了 Key 用 GPT 转；说书人关了网页也照样转，收下才删；旁观的人看得到私聊', async () => {
    const { code, hostToken, host, players } = await openRoom(3)
    const tok = (await players[1].waitFor('seated')).seatToken
    const tok3 = (await players[2].waitFor('seated')).seatToken
    const s = await connect(code)
    s.send({ type: 'hello' })
    s.send({ type: 'watch', name: '路人' })
    await s.waitFor('watching')
    host.send({ type: 'watchGrimoire', allow: true })
    await s.waitFor('room', (m) => !!m.room.watchGrimoire)
    // 说书人没允许：传不上来
    expect((await talk(code, tok, 'POST', { audio, type: 'audio/webm', seconds: 30 })).status).toBe(400)
    host.send({ type: 'talkSetup', setup: setup('sk-test-0120-key') })
    host.send({ type: 'privateTalk', on: true })
    expect((await players[0].waitFor('room', (m) => !!m.room.privateTalk && !m.room.talkWav)).room.privateTalk).toBe(true)
    players[1].send({ type: 'talking', on: true })
    expect((await host.waitFor('room', (m) => !!m.room.talking?.length)).room.talking).toEqual([1])
    await players[0].settle()
    // 谁在录只给说书人看；Key 谁都收不到
    expect(players[0].room()?.talking).toBeUndefined()
    expect(JSON.stringify([...players[0].log, ...s.log])).not.toContain('sk-test')
    expect((await talk(code, tok, 'POST', { audio, type: 'audio/webm', seconds: 30 })).status).toBe(200)
    const done = await host.waitFor('talkDone')
    expect(done.lines).toMatchObject([{ private: { seat: 1, name: '玩家2' }, text: 'GPT 转好了 30 秒' }])
    expect((await s.waitFor('talk', (m) => m.lines.length > 0)).lines[0].private).toEqual({ seat: 1, name: '玩家2' })
    await host.waitFor('talkQueue', (m) => m.n === 0)
    // 说书人也能录私聊（有人来找他用能力）：标着是说书人录的、和几号
    const n = host.log.length
    expect((await talk(code, hostToken, 'POST', { audio, type: 'audio/webm', seconds: 12, private: true, with: [2, -1, 9] })).status).toBe(200)
    const his = await host.waitFor('talkDone', () => true, n)
    expect(his.lines).toMatchObject([{ private: { seat: -1, name: '', with: [2] }, text: 'GPT 转好了 12 秒' }])
    host.send({ type: 'talkAck', ids: his.lines.map((l) => l.id) })
    await host.waitFor('talkQueue', (m) => m.n === 0, n)
    // 马上再传一段：太快
    expect((await talk(code, tok, 'POST', { audio })).status).toBe(429)
    // 说书人关了网页：照样转，再连上时把没收下的一起给他
    host.close()
    // 选了和谁聊的带着（-1 是说书人）；自己、没有的座位、乱写的不要
    expect((await talk(code, tok3, 'POST', { audio, seconds: 20, with: [1, 0, 2, 9, 1, -1, 'x'] })).status).toBe(200)
    await new Promise((r) => setTimeout(r, 200))
    const host2 = await connect(code)
    host2.send({ type: 'hello', hostToken })
    const again = await host2.waitFor('talkDone')
    expect(again.lines.map((l) => [l.private?.seat, l.text])).toEqual([[1, 'GPT 转好了 30 秒'], [2, 'GPT 转好了 20 秒']])
    expect(again.lines.map((l) => l.private?.with)).toEqual([undefined, [-1, 0, 1]])
    // 收下了就不再给
    host2.send({ type: 'talkAck', ids: again.lines.map((l) => l.id) })
    await host2.settle()
    const host3 = await connect(code)
    host3.send({ type: 'hello', hostToken })
    await host3.waitFor('host')
    await host3.settle()
    expect(host3.log.some((m) => m.type === 'talkDone')).toBe(false)
    // 入夜：不再写谁在录
    host3.send({ type: 'phase', phase: '第1夜', night: true })
    await host3.waitFor('room', (m) => m.room.night && !m.room.talking)
    // 说书人关掉：私聊传不上来
    host3.send({ type: 'privateTalk', on: false })
    await players[1].waitFor('room', (m) => !m.room.privateTalk)
    await new Promise((r) => setTimeout(r, 50))
    expect((await talk(code, tok, 'POST', { audio })).status).toBe(400)
  })

  it('不收的带上代号和对的状态码：网页按代号决定过一会儿再传还是停下来，文案怎么改都不影响', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    const tok = (players[0].log.find((m) => m.type === 'seated') as { seatToken: string }).seatToken
    const room = env.ROOM.get(env.ROOM.idFromName(code))
    const why = async (r: Promise<Response>) => { const x = await r; const { error, code: c } = await x.json() as { error?: string; code?: string }; expect(error).toBeTruthy(); return [x.status, c] }
    const post = (path: string, token: string, body: unknown) => exports.default.fetch(`${BASE}/rooms/${code}/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
    for (const path of ['final', 'next', 'icons']) expect(await why(post(path, 'nope', {}))).toEqual([403, 'forbidden'])
    expect(await why(post('recap', 'nope', {}))).toEqual([400, undefined]) // 还没结束
    expect(await why(talk(code, 'nope', 'POST', { audio }))).toEqual([403, 'not-seated'])
    expect(await why(talk(code, tok, 'POST', { audio }))).toEqual([400, undefined]) // 说书人没开私聊录音
    // 太快；等着转的太多；今天的额度用完了
    await runInDurableObject(room, (o) => { (o as unknown as { talkAt: Map<string, number> }).talkAt.set(hostToken, Date.now()) })
    expect(await why(talk(code, hostToken, 'POST', { audio }))).toEqual([429, 'too-fast'])
    await runInDurableObject(room, async (o, state) => {
      (o as unknown as { talkAt: Map<string, number> }).talkAt.clear()
      await state.storage.put('talkIndex', Array.from({ length: 120 }, (_, i) => `x${i}`))
    })
    expect(await why(talk(code, hostToken, 'POST', { audio }))).toEqual([429, 'queue-full'])
    await runInDurableObject(room, async (_, state) => { await state.storage.put('talkIndex', []); await state.storage.put('talkQuota', new Date().toISOString().slice(0, 10)) })
    expect(await why(talk(code, hostToken, 'POST', { audio }))).toEqual([429, 'quota'])
    // 结束后：没坐下的不收，已经有复盘了
    expect((await post('final', hostToken, { winner: 'good', results: [true, true], roles: [], recap: { mvpPlayer: '1号' }, game: null })).status).toBe(200)
    await host.waitFor('room', (m) => !!m.room.ended)
    expect(await why(post('recap', 'nope', {}))).toEqual([403, 'not-seated'])
    expect(await why(post('recap', tok, {}))).toEqual([409, 'has-recap'])
  })

  it('Key 不对：停下告诉说书人，换了 Key 接着转；换回免费额度要 WAV', async () => {
    const { code, hostToken, host } = await openRoom(2)
    host.send({ type: 'talkSetup', setup: setup('bad-key-0120') })
    await host.waitFor('room', (m) => !m.room.talkWav)
    expect((await talk(code, hostToken, 'POST', { audio, seconds: 10 })).status).toBe(200)
    await host.waitFor('talkError', (m) => m.code === 'badKey')
    expect((await host.waitFor('talkQueue')).n).toBe(1)
    host.send({ type: 'talkSetup', setup: setup('sk-test-0120-key') })
    expect((await host.waitFor('talkDone')).lines[0].text).toBe('GPT 转好了 10 秒')
    host.send({ type: 'talkSetup', setup: setup() })
    expect((await host.waitFor('room', (m) => !!m.room.talkWav)).room.talkWav).toBe(true)
  })

  it('录的人知道自己录了几段、转好几段、失败几段；别人收不到，重新连上还在', async () => {
    const { code, hostToken, host, players } = await openRoom(3)
    const tok = (await players[1].waitFor('seated')).seatToken
    host.send({ type: 'talkSetup', setup: setup('bad-key-0120') })
    host.send({ type: 'privateTalk', on: true })
    await players[1].waitFor('room', (m) => !!m.room.privateTalk && !m.room.talkWav)
    const clear = () => runInDurableObject(env.ROOM.get(env.ROOM.idFromName(code)), async (o) => (o as unknown as { talkAt: Map<string, number> }).talkAt.clear())
    const stat = (c: Client) => c.log.filter((m) => m.type === 'talkStat').at(-1)?.stat
    // Key 不对：收到了，等着转
    const res = await talk(code, tok, 'POST', { id: 'a', audio, seconds: 10 })
    expect(await res.json()).toEqual({ ok: true, stat: { got: 1, done: 0, empty: 0, lost: 0, ids: ['a'] } })
    await host.waitFor('talkError', (m) => m.code === 'badKey')
    // 同一段又传来一次：不多算
    await clear()
    expect((await (await talk(code, tok, 'POST', { id: 'a', audio, seconds: 10 })).json() as { stat: unknown }).stat).toEqual({ got: 1, done: 0, empty: 0, lost: 0, ids: ['a'] })
    // 换了 Key：转好了，告诉录的人，不带文字
    host.send({ type: 'talkSetup', setup: setup('sk-test-0120-key') })
    expect((await players[1].waitFor('talkStat', (m) => m.stat.done === 1)).stat).toEqual({ got: 1, done: 1, empty: 0, lost: 0, ids: ['a'] })
    expect(JSON.stringify(players[1].log)).not.toContain('转好了')
    // 说书人录的算说书人自己的
    expect((await talk(code, hostToken, 'POST', { id: 'b', audio, seconds: 10 })).status).toBe(200)
    expect((await host.waitFor('talkStat', (m) => m.stat.done === 1)).stat).toEqual({ got: 1, done: 1, empty: 0, lost: 0, ids: ['b'] })
    // 每人一份，分开记
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(code)), async (_, state) => {
      const all = (await state.storage.get<Record<string, unknown>>('talkStat'))!
      expect(Object.keys(all).sort()).toEqual([tok, 'host'].sort())
    })
    await players[0].settle()
    expect(stat(players[0])).toEqual({ got: 0, done: 0, empty: 0, lost: 0 })
    expect(stat(players[1])).toEqual({ got: 1, done: 1, empty: 0, lost: 0, ids: ['a'] })
    // 刷新了页面：重新连上还是这几个数
    const back = await connect(code)
    back.send({ type: 'hello', seatToken: tok })
    expect((await back.waitFor('talkStat')).stat).toEqual({ got: 1, done: 1, empty: 0, lost: 0, ids: ['a'] })
    const host2 = await connect(code)
    host2.send({ type: 'hello', hostToken })
    expect((await host2.waitFor('talkStat')).stat).toEqual({ got: 1, done: 1, empty: 0, lost: 0, ids: ['b'] })
  })

  it('余额用完：和 Key 不对一样停着、说清楚原因，录音不丢', async () => {
    const { code, hostToken, host } = await openRoom(2)
    host.send({ type: 'talkSetup', setup: setup('broke-key-0120') })
    await host.waitFor('room', (m) => !m.room.talkWav)
    expect((await talk(code, hostToken, 'POST', { audio, seconds: 10 })).status).toBe(200)
    await host.waitFor('talkError', (m) => m.code === 'noMoney')
    const host2 = await connect(code)
    host2.send({ type: 'hello', hostToken })
    expect((await host2.waitFor('talkError')).code).toBe('noMoney')
    host2.send({ type: 'talkSetup', setup: setup('sk-test-0120-key') })
    expect((await host2.waitFor('talkDone')).lines[0].text).toBe('GPT 转好了 10 秒')
  })

  it('临时出错：这一段先放着，不堵后面的，到点自己再试；阶段按开始录的那一刻', async () => {
    const { code, hostToken, host } = await openRoom(2)
    host.send({ type: 'phase', phase: '第1天', night: false })
    host.send({ type: 'talkSetup', setup: setup('down-key-0120') })
    await host.waitFor('room', (m) => !m.room.talkWav && m.room.phase === '第1天')
    host.send({ type: 'phase', phase: '第2夜', night: true })
    await host.waitFor('room', (m) => m.room.phase === '第2夜')
    const before = Date.now()
    expect((await talk(code, hostToken, 'POST', { audio, seconds: 20, phase: '第1天', ago: 40_000 })).status).toBe(200)
    const stub = env.ROOM.get(env.ROOM.idFromName(code))
    await runInDurableObject(stub, async (_r, state) => {
      for (let i = 0; i < 50 && !(await state.storage.get('talkWait')); i++) await new Promise((r) => setTimeout(r, 20))
      const wait = Object.values((await state.storage.get<Record<string, { tries: number; at: number }>>('talkWait')) ?? {})
      expect(wait).toHaveLength(1)
      expect(wait[0].tries).toBe(1)
      expect((await state.storage.get<string[]>('talkIndex'))).toHaveLength(1)
      // 闹钟定在再试的那一刻，不是房间过期
      for (let i = 0; i < 50 && ((await state.storage.getAlarm()) ?? Infinity) > Date.now() + 60_000; i++) await new Promise((r) => setTimeout(r, 20))
      expect(await state.storage.getAlarm()).toBeLessThan(Date.now() + 15_000)
    })
    // 换成能用的 Key：放着的马上再试
    host.send({ type: 'talkSetup', setup: setup('sk-test-0120-key') })
    const line = (await host.waitFor('talkDone')).lines[0]
    expect(line).toMatchObject({ text: 'GPT 转好了 20 秒', phase: '第1天' })
    expect(line.at).toBeLessThan(before - 30_000)
  })

  it('用 GPT 时录的、改成免费的以后认不出格式：再试一次还不行就放弃并告诉说书人，不堵着后面的', async () => {
    const { code, hostToken, host } = await openRoom(2)
    host.send({ type: 'talkSetup', setup: setup('bad-key-0120') })
    await host.waitFor('room', (m) => !m.room.talkWav)
    expect((await talk(code, hostToken, 'POST', { audio, type: 'audio/webm', seconds: 10 })).status).toBe(200)
    await host.waitFor('talkError', (m) => m.code === 'badKey')
    host.send({ type: 'talkSetup', setup: setup() })
    await host.waitFor('room', (m) => !!m.room.talkWav)
    const stub = env.ROOM.get(env.ROOM.idFromName(code))
    await runInDurableObject(stub, async (r, state) => {
      const room = r as unknown as { talkAt: Map<string, number>; data: { talkRetryAt?: number } }
      for (let i = 0; i < 50 && !(await state.storage.get('talkWait')); i++) await new Promise((x) => setTimeout(x, 20))
      room.talkAt.clear()
    })
    // 后面的照样转
    expect((await talk(code, hostToken, 'POST', { audio, type: 'audio/wav', seconds: 12 })).status).toBe(200)
    expect((await host.waitFor('talkDone')).lines[0].text).toBe('转好了 12 秒')
    // 到点了再试一次，还不行就放弃
    await runInDurableObject(stub, async (r, state) => {
      const wait = (await state.storage.get<Record<string, { tries: number; at: number }>>('talkWait'))!
      await state.storage.put('talkWait', Object.fromEntries(Object.entries(wait).map(([k, v]) => [k, { ...v, at: 0 }])))
      ;(r as unknown as { data: { talkRetryAt?: number } }).data.talkRetryAt = 1
      await (r as unknown as { alarm(): Promise<void> }).alarm()
    })
    await host.waitFor('talkError', (m) => m.code === 'lost')
    // 放弃了的那段算失败，说书人录音条上写得出来
    expect((await host.waitFor('talkStat', (m) => m.stat.lost === 1)).stat).toEqual({ got: 2, done: 1, empty: 0, lost: 1 })
    await host.waitFor('talkQueue', (m) => m.n === 0)
  })

  it('GPT 说这段录音不行：WAV 的当场改用免费的转，标着是免费转的，原因记进站长后台', async () => {
    const { code, hostToken, host } = await openRoom(2)
    host.send({ type: 'talkSetup', setup: setup('fmt-key-0120') })
    await host.waitFor('room', (m) => !m.room.talkWav)
    expect((await talk(code, hostToken, 'POST', { audio, type: 'audio/wav', seconds: 17 })).status).toBe(200)
    expect((await host.waitFor('talkDone')).lines[0]).toMatchObject({ text: '转好了 17 秒', by: 'free' })
    await host.waitFor('talkQueue', (m) => m.n === 0)
    expect(host.log.some((m) => m.type === 'talkError')).toBe(false)
    const errors = await env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')).clientErrors()
    expect(errors.find((e) => e.page === '录音转文字' && e.ua === 'audio/wav')?.msg).toMatch(/^OpenAI 400/)
  })

  it('同一段录音传了两次（回音没送到，手机又传）：只转一次', async () => {
    const { code, hostToken, host } = await openRoom(2)
    const once = { audio, type: 'audio/wav', seconds: 7, id: 'chunk-0120' }
    expect((await talk(code, hostToken, 'POST', once)).status).toBe(200)
    await host.waitFor('talkDone')
    const stub = env.ROOM.get(env.ROOM.idFromName(code))
    await runInDurableObject(stub, async (o) => (o as unknown as { talkAt: Map<string, number> }).talkAt.clear())
    expect((await talk(code, hostToken, 'POST', once)).status).toBe(200)
    await host.settle()
    await runInDurableObject(stub, async (_o, state) => {
      expect(await state.storage.get('talkText')).toHaveLength(1)
      expect((await state.storage.get<string[]>('talkIndex')) ?? []).toHaveLength(0)
    })
  })

  it('正在转的那一轮断了（中转重启）：到点自己接着转，不用等说书人连上来', async () => {
    const { code, hostToken, host } = await openRoom(2)
    const stub = env.ROOM.get(env.ROOM.idFromName(code))
    await runInDurableObject(stub, async (o) => { (o as unknown as { kickTalk: () => void }).kickTalk = () => {} })
    expect((await talk(code, hostToken, 'POST', { audio, type: 'audio/wav', seconds: 9 })).status).toBe(200)
    await runInDurableObject(stub, async (o, state) => {
      expect(await state.storage.getAlarm()).toBeLessThan(Date.now() + 5 * 60_000)
      delete (o as { kickTalk?: unknown }).kickTalk
      ;(o as unknown as { data: { talkRetryAt?: number } }).data.talkRetryAt = 1
      await (o as unknown as { alarm(): Promise<void> }).alarm()
    })
    expect((await host.waitFor('talkDone')).lines[0].text).toBe('转好了 9 秒')
  })

  it('结束以后才坐下的：也收到录音转的文字', async () => {
    const { code, hostToken, host } = await openRoom(2, 1)
    expect((await talk(code, hostToken, 'POST', { audio, type: 'audio/wav', seconds: 6 })).status).toBe(200)
    await host.waitFor('talkDone')
    await endGame(code, hostToken, 2)
    const p = await connect(code)
    p.send({ type: 'hello' })
    p.send({ type: 'claim', seat: 1, name: '回来的' })
    expect((await p.waitFor('talk', (m) => m.lines.length > 0)).lines[0].text).toBe('转好了 6 秒')
  })
})

describe('2026-12-22 检查出来的', () => {
  it('入夜时没看的文字信息不收回，没选的人照样收回', async () => {
    const { host, players } = await openRoom(1)
    host.send({ type: 'phase', phase: '第1天', night: false })
    send(host, [{ id: 't1', seat: 0, kind: 'text', text: '好的' }, { id: 'c1', seat: 0, kind: 'choose', text: '', count: 1 }])
    await players[0].waitFor('inbox', (m) => m.messages.some((x) => x.id === 'c1'))
    host.send({ type: 'phase', phase: '第2夜', night: true })
    const inbox = await players[0].waitFor('inbox', (m) => !!m.messages.find((x) => x.id === 'c1')?.cancelled)
    expect(inbox.messages.find((x) => x.id === 't1')!.cancelled).toBeUndefined()
    expect(inbox.messages.find((x) => x.id === 't1')!.readAt).toBeUndefined()
  })

  it('同一个人开着两个标签页：在一页离开座位，另一页也离开，收不到后来那个人的角色', async () => {
    const { code, host, players } = await openRoom(2)
    const { seatToken } = players[0].log.find((m) => m.type === 'seated') as { seatToken: string }
    const tab = await connect(code)
    tab.send({ type: 'hello', seatToken })
    await tab.waitFor('inbox')
    players[0].send({ type: 'leave' })
    expect((await tab.waitFor('kicked')).reason).toBe('left')
    const next = await connect(code)
    next.send({ type: 'hello' })
    next.send({ type: 'claim', seat: 0, name: '后来的' })
    await next.waitFor('seated')
    // 旧标签页再点一次“离开”，不能把后来的人请走
    tab.send({ type: 'leave' })
    send(host, [{ id: 'r1', seat: 0, kind: 'role', text: '', role: { name: '小恶魔', ability: '', imageURL: '', team: 'demon' } }])
    await next.waitFor('inbox', (m) => m.messages.some((x) => x.id === 'r1'))
    await tab.settle()
    expect(tab.log.some((m) => m.type === 'inbox' && m.messages.some((x) => x.id === 'r1'))).toBe(false)
    expect(host.room()!.seats[0]).toMatchObject({ taken: true, name: '后来的' })
  })

  it('换座位也一样：另一页变回没入座', async () => {
    const { code, players } = await openRoom(3, 1)
    const { seatToken } = players[0].log.find((m) => m.type === 'seated') as { seatToken: string }
    const tab = await connect(code)
    tab.send({ type: 'hello', seatToken })
    await tab.waitFor('inbox')
    players[0].send({ type: 'claim', seat: 2, name: '玩家1' })
    expect((await tab.waitFor('kicked')).reason).toBe('left')
  })

  it('接着玩又结束了一次：上一次的 MVP 票不带过来，大家重新投', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    const end = (endId: string) => exports.default.fetch(`${BASE}/rooms/${code}/final`, {
      method: 'POST', headers: { Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ winner: 'good', results: [true, true], recap: null, game: { gameID: 'again' }, roles: [], endId }),
    })
    await end('one')
    players[0].send({ type: 'mvpVote', seat: 1 })
    await host.waitFor('room', (m) => m.room.ended?.mvp?.voted === 1)
    await end('two')
    const r = await host.waitFor('room', (m) => !!m.room.ended && !m.room.ended.mvp?.voted, host.log.length)
    expect(r.room.ended?.mvp?.winners).toBeUndefined()
    players[0].send({ type: 'mvpVote', seat: 0 })
    await host.waitFor('room', (m) => m.room.ended?.mvp?.voted === 1, host.log.length)
  })

  it('结束后换手机坐回来、换座位：投过的票和评价还算，不能再投一次；结束后才坐下的不能投', async () => {
    const { code, hostToken, host, players } = await openRoom(4, 3)
    await endGame(code, hostToken, 4)
    await host.waitFor('room', (m) => !!m.room.ended)
    players[0].send({ type: 'mvpVote', seat: 1 })
    players[0].send({ type: 'rateHost', up: true })
    players[0].send({ type: 'achievements', list: [{ id: 'games', level: 0, change: 'new' }] })
    await host.waitFor('room', (m) => m.room.ended?.rating?.up === 1 && !!m.room.ended.achievements?.[0]?.length)
    // 1号换了一台手机，昵称一样，坐回自己的座位：手机上知道投过了，再投不算
    players[0].close()
    await host.waitFor('room', (m) => !m.room.seats[0].online)
    const phone = await connect(code)
    phone.send({ type: 'hello' })
    phone.send({ type: 'claim', seat: 0, name: '玩家1' })
    expect(await phone.waitFor('mvpPick')).toEqual({ type: 'mvpPick', seat: 1, endSeat: 0 })
    expect((await phone.waitFor('ratePick')).up).toBe(true)
    phone.send({ type: 'mvpVote', seat: 0 })
    await host.settle()
    expect(host.room()?.ended).toMatchObject({ mvp: { voted: 1, total: 3 }, rating: { up: 1, down: 0 } })
    expect(host.room()?.ended?.achievements?.[0]).toHaveLength(1)
    // 2号换到空着的 4号：还是按 2号 投
    const n = players[1].log.length
    players[1].send({ type: 'claim', seat: 3, name: '玩家2' })
    expect(await players[1].waitFor('mvpPick', () => true, n)).toEqual({ type: 'mvpPick', seat: null, endSeat: 1 })
    players[1].send({ type: 'mvpVote', seat: 1 })
    await host.waitFor('room', (m) => m.room.ended?.mvp?.voted === 2)
    // 空出来的 2号 坐了个没打这局的人：不能投、不能评
    const late = await connect(code)
    late.send({ type: 'hello' })
    late.send({ type: 'claim', seat: 1, name: '后来的' })
    expect(await late.waitFor('mvpPick')).toEqual({ type: 'mvpPick', seat: null, endSeat: -1 })
    late.send({ type: 'mvpVote', seat: 0 })
    late.send({ type: 'rateHost', up: false })
    await host.settle()
    expect(host.room()?.ended).toMatchObject({ mvp: { voted: 2, total: 3 }, rating: { up: 1, down: 0 } })
    // 剩下的 3号 投完就公布，票数是对的
    players[2].send({ type: 'mvpVote', seat: 0 })
    expect((await host.waitFor('room', (m) => !!m.room.ended?.mvp?.winners)).room.ended?.mvp).toMatchObject({ voted: 3, counts: [1, 2, 0, 0], winners: [1] })
  })

  it('结束后有人自己离开座位：他那份成就还在；被移出的不留', async () => {
    const { code, hostToken, host, players } = await openRoom(2)
    await endGame(code, hostToken, 2)
    for (const p of players) p.send({ type: 'achievements', list: [{ id: 'games', level: 0, change: 'new' }] })
    await host.waitFor('room', (m) => !!m.room.ended?.achievements?.[0] && !!m.room.ended.achievements[1])
    players[0].send({ type: 'leave' })
    expect((await host.waitFor('room', (m) => !m.room.seats[0].taken, host.log.length)).room.ended?.achievements?.[0]).toHaveLength(1)
    host.send({ type: 'kick', seat: 1 })
    expect((await host.waitFor('room', (m) => !m.room.seats[1].taken, host.log.length)).room.ended?.achievements?.[1]).toBeNull()
  })
})
