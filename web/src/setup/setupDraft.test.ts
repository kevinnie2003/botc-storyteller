// AI 配版：说书人先选的牌留着、换过的记住、照点评换一张：npm test
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Character } from '../game/types'
import { game, setGame } from '../game/store'
import { useNav } from '../nav'
import { settings } from '../settings/store'
import { bagFrom, reviewFrom } from '../ai/setupJob'
import { setupUser } from '../ai/prompts'
import { bagOf, setFlow, useSetupFlow } from './flowState'
import {
  chosenBy, clearPicks, dealCards, dropCard, goToBag, keepEdits, loadSetupDraft, newBag, openSetup, receiveBag, setAISetup, setupKey,
  startAISetup, swapCard, toggleAISetup, undoClear, useAISetup, type AIBag,
} from './setupDraft'

// nav.ts 一加载就看网址，选到一半的牌存在 localStorage，测试里都没有
const store = vi.hoisted(() => {
  const data = new Map<string, string>(), g = globalThis as Record<string, unknown>
  g.location = { pathname: '/', search: '' }
  g.localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) }, removeItem: (k: string) => { data.delete(k) } }
  return data
})

const teams: Record<string, string> = { 小恶魔: 'demon', 投毒者: 'minion', 男爵: 'minion', 管家: 'outsider', 圣徒: 'outsider' }
const roles = ['小恶魔', '投毒者', '男爵', '管家', '圣徒', '厨师', '共情者', '僧侣', '士兵', '镇长'].map((name) => ({
  id: name, name, team: teams[name] ?? 'townsfolk', ability: '', imageURL: '', reminders: [], firstNight: 0, otherNight: 0,
}) as unknown as Character)
const of = (...list: string[]) => list.map((n) => roles.find((c) => c.name === n)!)
const plan = (list: string[], more: Partial<AIBag> = {}): AIBag => ({ bag: of(...list), given: list, kept: [], dropped: [], wish: '', unknown: [], reasoning: '', postDraw: [], ...more })
const now = () => bagOf(useSetupFlow.getState()).map((c) => c.name).sort()
const sorted = (...list: string[]) => [...list].sort()
const ai = () => useAISetup.getState()
const one = ['小恶魔', '投毒者', '厨师', '共情者', '僧侣'], two = ['小恶魔', '男爵', '管家', '圣徒', '士兵']
/** 说书人在桌上点一张 */
const tap = (name: string) => { const { deck, picked } = useSetupFlow.getState(); setFlow({ picked: picked.map((v, k) => (deck[k].name === name ? !v : v)) }) }
const close = () => { keepEdits(); setGame({ showSetup: false }) }
const reopen = () => { openSetup(true); startAISetup() }
/** 刷新网页：手上的都没了，只剩存下来的 */
const reload = () => {
  const kept = store.get('SetupDraft')
  setAISetup({ game: '', players: 0, bags: [], at: 0, from: 0, fresh: null, wish: '', dropped: [], draft: '', review: null, cleared: null })
  setFlow({ deck: [], picked: [], extras: [], extrasPicked: [] })
  if (kept) store.set('SetupDraft', kept)
}

beforeEach(() => {
  store.clear()
  setAISetup({ game: '' })
  setGame({ gameID: 'g', gameState: 0, playerCount: 5, playableCharacters: roles, showSetup: false, aiSetupNotes: '' })
  reopen()
})

describe('选的牌一直留着', () => {
  it('没用 AI、没选够，关掉再打开也还在', () => {
    toggleAISetup()
    tap('厨师'); tap('管家')
    close(); openSetup(); startAISetup()
    expect(now()).toEqual(sorted('厨师', '管家'))
  })
  it('刷新网页也还在：选的牌、给过的几套、写到一半的要求', () => {
    receiveBag(setupKey(), plan(one, { reasoning: '好' }))
    receiveBag(setupKey(), plan(two))
    goToBag(0); tap('厨师'); setAISetup({ draft: '换掉管家' })
    reload(); loadSetupDraft()
    expect(now()).toEqual(sorted('小恶魔', '投毒者', '共情者', '僧侣'))
    reopen()
    expect(now()).toEqual(sorted('小恶魔', '投毒者', '共情者', '僧侣'))
    expect([ai().at, ai().bags.length, ai().draft, ai().bags[0].reasoning]).toEqual([0, 2, '换掉管家', '好'])
    goToBag(1); expect(now()).toEqual(sorted(...two))
  })
  it('加减了人：选的牌留着，AI 给的几套人数不对，不留', () => {
    receiveBag(setupKey(), plan(one)); close()
    setGame({ playerCount: 6 }); reopen()
    expect(now()).toEqual(sorted(...one))
    expect(ai().bags).toEqual([])
  })
  it('换了一局从头来', () => {
    receiveBag(setupKey(), plan(one)); close()
    setGame({ gameID: 'h' }); reopen()
    expect(now()).toEqual([])
    expect(ai().bags).toEqual([])
  })
  it('全部取消能恢复', () => {
    receiveBag(setupKey(), plan(one)); tap('厨师')
    clearPicks()
    expect(now()).toEqual([])
    expect(ai().at).toBe(1)
    undoClear()
    expect(now()).toEqual(sorted('小恶魔', '投毒者', '共情者', '僧侣'))
    expect(ai().at).toBe(0)
  })
  it('开始游戏以后打不开', () => {
    close(); setGame({ gameState: 1 }); openSetup(true)
    expect(game().showSetup).toBe(false)
  })
})

describe('AI 给的几套', () => {
  it('直接选好，选中的排在每一类最前面；关着配版时好了，打开也是选好的', () => {
    tap('厨师'); close()
    receiveBag(setupKey(), plan(one, { kept: ['厨师'] }))
    reopen()
    expect(now()).toEqual(sorted(...one))
    const { deck, picked } = useSetupFlow.getState()
    expect(picked.slice(0, 5)).toEqual([true, true, true, true, true])
    expect(deck).toHaveLength(roles.length)
  })
  it('翻回上一套还在，在那一套上改过的也记住', () => {
    receiveBag(setupKey(), plan(one))
    swapCard(of('厨师')[0], of('士兵')[0])
    receiveBag(setupKey(), plan(two))
    expect(now()).toEqual(sorted(...two))
    goToBag(0)
    expect(now()).toEqual(sorted('小恶魔', '投毒者', '士兵', '共情者', '僧侣'))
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
    expect(now()).toEqual(sorted(...one))
    swapCard(of('士兵')[0], of('镇长')[0])
    expect(now()).toEqual(sorted(...one))
  })
  it('加的重复角色也能换掉、去掉', () => {
    receiveBag(setupKey(), plan(one))
    setFlow({ extras: of('厨师'), extrasPicked: [true] })
    swapCard(of('厨师')[0], of('镇长')[0])
    expect(now().filter((n) => n === '厨师')).toHaveLength(1)
    expect(now()).toContain('镇长')
    dropCard(of('厨师')[0])
    expect(now()).not.toContain('厨师')
  })
  it('AI 写的待办开抽时才带过去，打开看一眼不动它', () => {
    receiveBag(setupKey(), plan(one, { postDraw: ['选干扰项'] }))
    expect(game().aiSetupNotes).toBe('')
    dealCards()
    expect(game().aiSetupNotes).toBe('选干扰项')
    close(); reopen()
    expect(game().aiSetupNotes).toBe('选干扰项')
    clearPicks(); for (const n of two) tap(n)
    dealCards()
    expect(game().aiSetupNotes).toBe('')
  })
})

describe('换一套：先到“新的一套”，不会马上生成', () => {
  beforeEach(() => receiveBag(setupKey(), plan(one, { kept: ['厨师'], wish: '有新手' })))
  it('只留说书人自己选的牌，要求带过来，取消过的列出来', () => {
    tap('投毒者'); tap('男爵'); setAISetup({ draft: '邪恶方强一点' })
    newBag()
    expect(now()).toEqual(sorted('厨师', '男爵'))
    expect([ai().at, ai().bags.length, ai().wish, ai().dropped, ai().draft]).toEqual([1, 1, '有新手；邪恶方强一点', ['投毒者'], ''])
  })
  it('改过的那一套关掉再打开，还认得出哪几张是他自己换上的', () => {
    swapCard(of('僧侣')[0], of('士兵')[0]); close(); reopen()
    newBag()
    expect(now()).toEqual(sorted('厨师', '士兵'))
    expect(ai().dropped).toEqual(['僧侣'])
  })
  it('翻去看上一套再翻回来，新的一套上选的还在；生成好了就是第二套', () => {
    newBag(); tap('镇长')
    goToBag(0); expect(now()).toEqual(sorted(...one))
    goToBag(1); expect(now()).toEqual(sorted('厨师', '镇长'))
    receiveBag(setupKey(), plan(two))
    expect([ai().at, ai().bags.length, ai().fresh, ai().wish]).toEqual([1, 2, null, ''])
    expect(now()).toEqual(sorted(...two))
    goToBag(2); expect(ai().at).toBe(1)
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
  it('剧本里唯一的恶魔取消了，也还能再选', () =>
    expect(chosenBy(of('投毒者', '共情者', '僧侣'), plan(one)).dropped).toEqual(['厨师']))
  it('一张都没留是想从头来，不算取消了那几张', () =>
    expect(chosenBy([], plan(one)).dropped).toEqual([]))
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
