// AI 配版：说书人先选的牌留着、换过的记住、照点评换一张：npm test
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Character } from '../game/types'
import { setGame } from '../game/store'
import { useNav } from '../nav'
import { settings } from '../settings/store'
import { bagFrom, reviewFrom } from '../ai/setupJob'
import { setupUser } from '../ai/prompts'
import { bagOf, setFlow, useSetupFlow } from './flowState'
import { chosenBy, flipBag, openSetup, receiveBag, setupKey, startAISetup, swapCard, toggleAISetup, useAISetup, type AIBag } from './aiSetup'
import { startSetupFlow } from './flowState'

// nav.ts 一加载就看网址，测试里没有
vi.hoisted(() => { (globalThis as Record<string, unknown>).location = { pathname: '/', search: '' } })

const teams: Record<string, string> = { 小恶魔: 'demon', 投毒者: 'minion', 男爵: 'minion', 管家: 'outsider', 圣徒: 'outsider' }
const roles = ['小恶魔', '投毒者', '男爵', '管家', '圣徒', '厨师', '共情者', '僧侣', '士兵', '镇长'].map((name) => ({
  id: name, name, team: teams[name] ?? 'townsfolk', ability: '', imageURL: '', reminders: [], firstNight: 0, otherNight: 0,
}) as unknown as Character)
const of = (...list: string[]) => list.map((n) => roles.find((c) => c.name === n)!)
const plan = (list: string[], more: Partial<AIBag> = {}): AIBag => ({ bag: of(...list), kept: [], dropped: [], wish: '', unknown: [], reasoning: '', tally: '', postDraw: [], ...more })
const now = () => bagOf(useSetupFlow.getState()).map((c) => c.name).sort()
const one = ['小恶魔', '投毒者', '厨师', '共情者', '僧侣'], two = ['小恶魔', '男爵', '管家', '圣徒', '士兵']

beforeEach(() => {
  setGame({ gameID: 'g', playerCount: 5, playableCharacters: roles, showSetup: false })
  useAISetup.setState({ key: '', on: false, draft: '', bags: [], at: 0, review: null })
  openSetup(true); startSetupFlow(); startAISetup()
})

describe('AI 给的几套', () => {
  it('配版开着就直接选好，选中的排在每一类最前面', () => {
    receiveBag(setupKey(), plan(one))
    expect(now()).toEqual([...one].sort())
    const { deck, picked } = useSetupFlow.getState()
    expect(picked.slice(0, 5)).toEqual([true, true, true, true, true])
    expect(deck).toHaveLength(roles.length)
  })
  it('翻回上一套还在，在那一套上改过的也记住', () => {
    receiveBag(setupKey(), plan(one))
    swapCard(of('厨师')[0], of('士兵')[0])
    receiveBag(setupKey(), plan(two))
    expect(now()).toEqual([...two].sort())
    flipBag(-1)
    expect(now()).toEqual(['小恶魔', '投毒者', '士兵', '共情者', '僧侣'].sort())
  })
  it('关掉再打开还在；换了一局、改了人数从头来', () => {
    receiveBag(setupKey(), plan(one))
    startSetupFlow(); startAISetup()
    expect(now()).toEqual([...one].sort())
    setGame({ playerCount: 6 }); startSetupFlow(); startAISetup()
    expect(now()).toEqual([])
    expect(useAISetup.getState().bags).toEqual([])
  })
  it('生成时换了一局，晚到的那一套不用', () => {
    const key = setupKey()
    setGame({ gameID: 'h' })
    receiveBag(key, plan(one))
    expect(now()).toEqual([])
  })
  it('换上以后再换回来，还是原来那一套；没选着的换不了', () => {
    receiveBag(setupKey(), plan(one))
    swapCard(of('厨师')[0], of('镇长')[0]); swapCard(of('镇长')[0], of('厨师')[0])
    expect(now()).toEqual([...one].sort())
    swapCard(of('士兵')[0], of('镇长')[0])
    expect(now()).toEqual([...one].sort())
  })
  it('加的重复角色也能换掉', () => {
    receiveBag(setupKey(), plan(one))
    setFlow({ extras: of('厨师'), extrasPicked: [true] })
    swapCard(of('厨师')[0], of('镇长')[0])
    expect(now().filter((n) => n === '厨师')).toHaveLength(1)
    expect(now()).toContain('镇长')
  })
})

describe('AI 开不开：照上次选的', () => {
  const on = () => useAISetup.getState().on
  it('在配版页上开过，下次打开还开着；关了就关着；通知点进来的不算他选的', () => {
    settings().set('setupAI', false)
    openSetup(); expect(on()).toBe(false)
    openSetup(true); openSetup(); expect(on()).toBe(false)
    toggleAISetup(); openSetup(); expect(on()).toBe(true)
    toggleAISetup(); openSetup(); expect(on()).toBe(false)
  })
  it('教程里一律先关着，教程里开关也不记', () => {
    settings().set('setupAI', true)
    useNav.setState({ demo: true })
    openSetup(); expect(on()).toBe(false)
    toggleAISetup(); toggleAISetup(); expect(settings().setupAI).toBe(true)
    useNav.setState({ demo: false })
    settings().set('setupAI', false)
  })
})

describe('chosenBy：说书人动过哪些', () => {
  it('还没有 AI 的一套：选着的都是他自己选的', () =>
    expect(chosenBy(of('厨师', '管家'), undefined)).toEqual({ bag: ['厨师', '管家'], own: ['厨师', '管家'], dropped: [] }))
  it('从 AI 那一套里取消的不再选，自己加上的留着', () =>
    expect(chosenBy(of('小恶魔', '投毒者', '共情者', '镇长'), plan(one, { kept: ['共情者'], dropped: ['男爵'] })))
      .toEqual({ bag: ['小恶魔', '投毒者', '共情者', '镇长'], own: ['共情者', '镇长'], dropped: ['男爵', '厨师', '僧侣'] }))
  it('以前取消、后来又自己选上的，算他要的', () =>
    expect(chosenBy(of(...one, '男爵'), plan(one, { dropped: ['男爵'] })).dropped).toEqual([]))
})

describe('整理 AI 的回复', () => {
  it('不在剧本里的名字另外列', () => {
    const b = bagFrom({ bag: ['小恶魔', '厨师 ', '没有的人'], reasoning: '好' }, roles, { kept: [], dropped: [], wish: '' })
    expect(b.bag.map((c) => c.name)).toEqual(['小恶魔', '厨师'])
    expect(b.unknown).toEqual(['没有的人'])
    expect(() => bagFrom({ bag: ['没有的人'] }, roles, { kept: [], dropped: [], wish: '' })).toThrow()
  })
  it('换牌的建议：换出的要选着、换进的要在剧本里又没选着', () => {
    const r = reviewFrom({ lean: 'evil', text: '好', swaps: [{ out: '厨师', in: '士兵' }, { out: '镇长', in: '士兵' }, { out: '厨师', in: '僧侣' }, { out: '厨师', in: '没有的人' }] }, roles, of(...one))
    expect(r.swaps.map((s) => [s.out.name, s.in.name])).toEqual([['厨师', '士兵']])
    expect(r.lean).toBe('evil')
    expect(reviewFrom({ lean: '??', text: '好' }, roles, []).lean).toBe('')
    expect(() => reviewFrom({}, roles, [])).toThrow()
  })
})

describe('setupUser：交给 AI 的话', () => {
  it('留着的、取消的、要改的都写上', () => {
    const text = setupUser(roles, 8, { wish: '有新手', kept: ['厨师'], dropped: ['男爵'] })
    expect(text).toContain('说书人的诉求：有新手')
    expect(text).toContain('已经选好 1 张：厨师')
    expect(text).toContain('其余 7 张')
    expect(text).toContain('不要再选：男爵')
    expect(setupUser(roles, 5, { bag: one, change: '换掉厨师' })).toContain('说书人想这样改：换掉厨师')
    expect(setupUser(roles, 5, {})).not.toMatch(/说书人的诉求|已经选好|不要再选|之前给过|现在抽卡堆里|想这样改/)
  })
})
