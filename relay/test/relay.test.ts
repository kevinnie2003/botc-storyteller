// 中转的联机规则：开一个房间，说书人和几个玩家用 WebSocket 连上，按协议发消息，看中转发出来的东西对不对。
// 规则约定见仓库的 CLAUDE.md“游戏规则上的约定”
import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { ClientMessage, GrimoireInfo, RoomInfo, RoomMessage, ServerMessage } from '../../web/src/net/protocol'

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
  return { code, host, players }
}

const grimoire = (name = '间谍'): GrimoireInfo => ({
  seats: [
    { role: { name, imageURL: '', team: 'minion' }, alive: true, deadVote: true, reminders: [{ from: '投毒者', effect: '中毒' }] },
    { role: { name: '小恶魔', imageURL: '', team: 'demon' }, alive: false, deadVote: false, reminders: [] },
  ],
  bluffs: [{ name: '士兵', imageURL: '', team: 'townsfolk' }],
  globals: [],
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
