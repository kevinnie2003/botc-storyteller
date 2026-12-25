// 入夜后自动写夜晚信息：写好的话什么时候能用、情况变了先不给用、什么时候重写
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultCharacter, type Character, type GameLogEntry, type Reminder } from '../game/types'
import type { RoomMessage } from '../net/protocol'
import { nightFacts, nightPicks, nightRows, nightStale, nightText, readNightInfo, type NightInfo } from '../game/nightInfo'
import { nightRowKey } from '../game/nightOrder'
import { game, setGame } from '../game/store'
import { useHost } from '../net/host'
import { useNav } from '../nav'
import { settings } from '../settings/store'
import { AISettings } from './providers'
import { makeAIContext } from './context'
import { nightSystem, nightUser } from './prompts'
import { nightSent, runNightAI, useNightAI, writeNow } from './nightAuto'

const store = vi.hoisted(() => {
  const data = new Map<string, string>(), g = globalThis as Record<string, unknown>
  g.location = { pathname: '/', search: '' }
  g.localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) }, removeItem: (k: string) => { data.delete(k) } }
  return data
})
const ask = vi.hoisted(() => vi.fn())
// 任务要看网页在不在前台（jobs.ts）；加载完再放，免得别的模块以为真有网页
beforeEach(() => { (globalThis as Record<string, unknown>).document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} } })
vi.mock('./nightWrite', () => ({ writeNight: ask }))
// 真的那个一加载就要网页
vi.mock('../net/host', async () => ({ useHost: (await import('zustand')).create(() => ({ room: null, messages: [], chatSeat: -1 })) }))

const card = (name: string, team: string, other: number, ability = '') => ({ ...defaultCharacter, id: name, name, team, firstNightOrder: other, otherNightOrder: other, ability, otherNightReminder: `${name}的提示` }) as Character
const poisoner = card('投毒者', 'minion', 1), monk = card('僧侣', 'townsfolk', 2), vortox = card('涡流', 'demon', 3), seer = card('占卜师', 'townsfolk', 4), empath = card('共情者', 'townsfolk', 5)
const seats = [poisoner, monk, vortox, seer, empath]
const log = (type: number, more: Partial<GameLogEntry> = {}) => ({ id: `${type}-${Math.random()}`, type, messager: 0, characterName: '', message: '', logText: '', timestamp: 0, ...more }) as GameLogEntry
const tag = (from: string, effect: string) => ({ from, effect, team: 1, isGlobal: false, playerId: 0, isReversed: false }) as Reminder
const picked = (seat: number, picks?: number[], more: Partial<RoomMessage> = {}) => ({ id: `${seat}-${picks}`, seat, kind: 'choose', text: '', phase: '第2夜', sentAt: 1, picks, ...more }) as RoomMessage
const wakeLog = (i: number) => log(2, { messager: i + 1, characterName: seats[i].name })

const seerItem: NightInfo = { seat: 3, role: '占卜师', fake: true, why: '涡流在场', among: [2], yes: '没有', no: '有' }
const empathItem: NightInfo = { seat: 4, role: '共情者', fake: true, why: '涡流在场', text: '1' }

describe('写好的话能不能用', () => {
  it('要先选人的：没选时等着，选完马上有答案，没料到的选法要重写', () => {
    expect(nightText(seerItem, undefined).state).toBe('wait')
    expect(nightText(seerItem, { seats: [2, 4], roles: [], skipped: false, reply: '' })).toEqual({ state: 'ready', text: '没有' })
    expect(nightText(seerItem, { seats: [0, 4], roles: [], skipped: false, reply: '' })).toEqual({ state: 'ready', text: '有' })
    const one: NightInfo = { seat: 3, role: '筑梦师', fake: false, why: '', picks: { 0: '占卜师 珀' } }
    expect(nightText(one, { seats: [0], roles: [], skipped: false, reply: '' })).toEqual({ state: 'ready', text: '占卜师 珀' })
    expect(nightText(one, { seats: [1], roles: [], skipped: false, reply: '' }).state).toBe('unknown')
    expect(nightText(one, { seats: [], roles: [], skipped: true, reply: '' }).state).toBe('none')
  })
  it('只认今晚最后一次“让他选”', () => {
    const list = [picked(3, [0, 1]), picked(2, [4], { phase: '第一夜' }), picked(1, [3], { cancelled: true }), picked(3)]
    expect(nightPicks(list, '第2夜')).toEqual({})
    expect(nightPicks(list.slice(0, 3), '第2夜')).toEqual({ 3: { seats: [0, 1], roles: [], skipped: false, reply: '' } })
  })
  it('整理 AI 的回复：座位从 1 开始，不在名单里的、没写内容的不要', () => {
    const rows = [seer, empath].map((c, i) => ({ order: 1, reminder: '', playerID: i + 3, imageURL: '', characterName: c.name, team: c.team }))
    expect(readNightInfo({ info: [
      { seat: 4, fake: true, why: '涡流在场', among: [3, '9'], yes: '没有', no: '有' },
      { seat: '5号', fake: false, text: 0 },
      { seat: 1, text: '不该有' }, { seat: 4, text: '重复' },
    ] }, rows, 5)).toEqual([seerItem, { seat: 4, role: '共情者', fake: false, why: '', text: '0' }])
    expect(readNightInfo({ info: [{ seat: 5 }] }, rows, 5)).toEqual([])
    expect(readNightInfo(null, rows, 5)).toEqual([])
  })
})

function table(more: object = {}) {
  setGame({
    gameID: 'g', gameWinner: '', gameState: 3, firstNightOrder: false, currentlyAwakePlayerIndex: -666, allLogs: [log(9), log(10), log(11)],
    playersAssignedCharacters: seats, playableCharacters: seats, playersStates: seats.map(() => []), playersIsAlive: seats.map(() => true), ...more,
  })
}
const mark = (seat: number, r: Reminder) => setGame((s) => ({ playersStates: s.playersStates.map((l, i) => (i === seat ? [...l, r] : l)) }))
const wake = (i: number) => setGame((s) => ({ currentlyAwakePlayerIndex: i, allLogs: [...s.allLogs, wakeLog(i)] }))
const send = (...messages: RoomMessage[]) => useHost.setState((s) => ({ messages: [...s.messages, ...messages] }))
const view = (i: number) => useNightAI.getState().rows[nightRowKey({ playerID: i, characterName: seats[i].name })]

describe('情况变了没有', () => {
  beforeEach(() => table())
  const facts = (...m: RoomMessage[]) => nightFacts(game(), nightPicks(m, '第2夜'))
  it('按选的人放上去的标记不算变；死亡、别处来的标记算', () => {
    const pick = picked(1, [3]), was = facts(pick), stale = () => nightStale(was, facts(pick), [seerItem], nightPicks([pick], '第2夜'))
    mark(3, tag('僧侣', '安全')); expect(stale()).toBe(false)
    mark(4, tag('涡流', '死亡')); expect(stale()).toBe(true)
  })
  it('收信息的人自己选了人不算变，别人选了算', () => {
    const was = facts(), check = (m: RoomMessage) => nightStale(was, facts(m), [seerItem], nightPicks([m], '第2夜'))
    expect(check(picked(3, [0, 1]))).toBe(false)
    expect(check(picked(0, [3]))).toBe(true)
  })
  it('今晚刚被杀的不在名单里', () => {
    expect(nightRows(game()).map((r) => r.playerID)).toEqual([0, 1, 2, 3, 4])
    mark(4, tag('涡流', '死亡'))
    expect(nightRows(game()).map((r) => r.playerID)).toEqual([0, 1, 2, 3])
  })
})

describe('什么时候写', () => {
  let stop = () => {}
  beforeEach(() => {
    stop(); vi.useFakeTimers(); store.clear(); ask.mockReset(); ask.mockResolvedValue([seerItem, empathItem])
    AISettings.setAPIKey('假的', AISettings.provider)
    useNav.setState({ demo: false }); settings().set('nightAI', 'on')
    useHost.setState({ room: { seats: [], phase: '第2夜' } as never, messages: [], chatSeat: -1, chatRow: undefined })
    useNightAI.setState({ saved: null, rows: {}, bar: '', error: '' })
    table({ gameState: 2, allLogs: [log(9), log(10)] })
    stop = runNightAI()
  })
  afterAll(() => { stop(); vi.useRealTimers() })
  const dusk = () => setGame((s) => ({ gameState: 3, allLogs: [...s.allLogs, log(11)] }))
  const run = (ms: number) => vi.advanceTimersByTimeAsync(ms)

  it('没选过开不开：只问，不花额度；没开房间、演示、结束了都不写', async () => {
    settings().set('nightAI', 'ask'); dusk(); await run(9000)
    expect(useNightAI.getState().bar).toBe('ask'); expect(ask).not.toHaveBeenCalled()
    settings().set('nightAI', 'on')
    setGame({ gameWinner: 'good' }); await run(9000)
    setGame({ gameWinner: '' }); useHost.setState({ room: null }); await run(9000)
    expect(ask).not.toHaveBeenCalled()
  })
  it('入夜写一次；投毒者、僧侣选了人先不给用，轮到要收信息的人前才重写一次', async () => {
    dusk(); await run(1500)
    expect(ask).toHaveBeenCalledTimes(1)
    expect(view(4)).toMatchObject({ state: 'ready', text: '1', fake: true, why: '涡流在场' })
    expect(view(3)!.state).toBe('wait')
    wake(0); send(picked(0, [4])); await run(9000)
    expect(view(4)).toMatchObject({ state: 'stale', text: '' })
    wake(1); send(picked(1, [3])); mark(3, tag('僧侣', '安全')); await run(9000)
    expect(ask).toHaveBeenCalledTimes(1)
    ask.mockResolvedValue([{ ...seerItem, fake: false, why: '僧侣保护了他', yes: '有', no: '没有' }, empathItem])
    wake(2); await run(3500)
    expect(ask).toHaveBeenCalledTimes(2)
    expect(ask.mock.calls[1][0].before).toEqual([seerItem, empathItem])
    wake(3); send(picked(3, [0, 2])); await run(9000)
    expect(view(3)).toMatchObject({ state: 'ready', text: '有', fake: false })
    expect(ask).toHaveBeenCalledTimes(2)
  })
  it('正叫着要收信息的人时变了：马上重写，写好以前不给旧的', async () => {
    dusk(); await run(1500); wake(4)
    let done: (items: NightInfo[]) => void = () => {}
    ask.mockImplementation(() => new Promise((ok) => { done = ok }))
    mark(4, tag('哲学家', '醉酒')); await run(400)
    expect(ask).toHaveBeenCalledTimes(2); expect(view(4)).toMatchObject({ state: 'busy', text: '' })
    done([{ ...empathItem, text: '2' }]); await run(10)
    expect(view(4)).toMatchObject({ state: 'ready', text: '2' })
  })
  it('发过的不再放；他重新选了人又有', async () => {
    dusk(); await run(1500); send(picked(3, [2, 4]))
    const row = nightRows(game())[3]
    expect(view(3)!.text).toBe('没有')
    nightSent(row); expect(view(3)).toBeUndefined()
    send(picked(3, [0, 4])); expect(view(3)!.text).toBe('有')
    expect(ask).toHaveBeenCalledTimes(1)
  })
  it('刷新网页接着用；天亮就没了', async () => {
    dusk(); await run(1500); stop()
    expect(view(4)).toBeUndefined()
    stop = runNightAI(); await run(9000)
    expect(view(4)!.text).toBe('1'); expect(ask).toHaveBeenCalledTimes(1)
    setGame((s) => ({ gameState: 2, allLogs: [...s.allLogs, log(10)] }))
    expect(view(4)).toBeUndefined()
  })
  it('写失败了停下来等人点重试，不自己一直花额度', async () => {
    ask.mockRejectedValue(new Error('坏了')); dusk(); await run(20000)
    expect(ask).toHaveBeenCalledTimes(1); expect(useNightAI.getState()).toMatchObject({ bar: 'error', error: '坏了' })
    ask.mockResolvedValue([empathItem]); void writeNow(); await run(10)
    expect(useNightAI.getState().bar).toBe(''); expect(view(4)!.text).toBe('1')
  })
  it('提示词里有今晚的顺序、各人选了谁、刚才写的（座位从 1 开始）', () => {
    dusk(); mark(4, tag('涡流', '死亡'))
    const ctx = makeAIContext(), rows = nightRows(game())
    const text = nightUser(ctx, { rows, picks: nightPicks([picked(1, [3])], '第2夜'), before: [seerItem] })
    expect(text).toContain('- 2号 僧侣（今晚已经选了 4号）：僧侣的提示')
    expect(text).toContain('- 5号 共情者（今晚死亡）（不叫他）')
    expect(text).toContain('【名单】1号 投毒者、2号 僧侣、3号 涡流、4号 占卜师\n')
    expect(text).toContain('{"seat":4,"fake":true,"why":"涡流在场","among":[3],"yes":"没有","no":"有"}')
    // 同一局里这一段不变，Claude 才记得住
    const before = nightSystem(ctx)
    mark(0, tag('涡流', '死亡')); expect(nightSystem(makeAIContext())).toBe(before)
  })
})
