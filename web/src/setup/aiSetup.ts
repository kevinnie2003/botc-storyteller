// 配版页里 AI 那部分的状态：开没开、写到一半的要求、给过的几套、点评。生成在 ai/setupJob.ts（带着很长的提示词，用到才下载）。
// 给过的几套按这一局、人数、剧本记：关掉配版再打开还在；换了一局、加减了人就从头来
import { create } from 'zustand'
import type { Character } from '../game/types'
import { game, setGame } from '../game/store'
import { aiJobBusy, useAIJob } from '../ai/jobs'
import { useNav } from '../nav'
import { settings } from '../settings/store'
import { bagCount, bagOf, cardsShort, fillSetupBag, setFlow, useSetupFlow } from './flowState'

/** AI 给的一套 */
export interface AIBag {
  bag: Character[]
  /** 说书人自己选的，换一套时也留着 */
  kept: string[]
  /** 说书人取消过的，之后都不再选 */
  dropped: string[]
  wish: string
  /** 不在剧本里的名字 */
  unknown: string[]
  reasoning: string
  /** AI 自己数的：强信息位、每晚信息位、首夜信息位、错误信息来源、邪恶玩家各几个 */
  tally: string
  postDraw: string[]
}

export interface AISwap { out: Character; in: Character; why: string }
export interface AIReview { lean: 'good' | 'even' | 'evil' | ''; text: string; swaps: AISwap[] }

interface AISetupState {
  key: string
  /** 配版页上开着 AI */
  on: boolean
  /** 输入框里写到一半的 */
  draft: string
  bags: AIBag[]
  /** 正在看第几套 */
  at: number
  /** 点评的是现在选着的这一套，换了一套就没了 */
  review: AIReview | null
}

export const useAISetup = create<AISetupState>(() => ({ key: '', on: false, draft: '', bags: [], at: 0, review: null }))
const ai = () => useAISetup.getState()
export const setAISetup = (partial: Partial<AISetupState>) => useAISetup.setState(partial)

/** 同一局、同样的人数和剧本才算同一次配版 */
export function setupKey(s = game()): string {
  return `${s.gameID}|${s.playerCount}|${s.playableCharacters.map((c) => c.name).join(',')}`
}
export const useSetupJob = () => useAIJob<unknown>('setup', setupKey())
export const setupBusy = () => aiJobBusy('setup')

/** 换了一局、加减了人：以前给的几套用不上了 */
function sameSetup() {
  const key = setupKey()
  if (ai().key !== key) setAISetup({ key, bags: [], at: 0, review: null })
}

const apply = (b: AIBag) => fillSetupBag(b.bag, b.postDraw.join('\n'))
const names = (list: Character[]) => list.map((c) => c.name)

/** 打开配版。AI 开不开照说书人上次在这一页选的（教程里一律先关着），通知上点“查看”进来的写明要开。所有打开配版的地方都走这里 */
export function openSetup(withAI = !useNav.getState().demo && settings().setupAI) {
  setAISetup({ on: withAI })
  setGame({ showSetup: true })
}

/** 配版页刚打开、洗好牌：开着 AI 的，这一局已经给过的那一套直接选好 */
export function startAISetup() {
  sameSetup()
  const on = ai().on || setupBusy()
  setAISetup({ on })
  if (on) showLast()
}

/** 右上角的“AI 配版”开关 */
export function toggleAISetup() {
  const on = !ai().on
  setAISetup({ on })
  if (!useNav.getState().demo) settings().set('setupAI', on)
  if (on) showLast()
}

/** 一张都没选时，把上次看的那一套选上 */
function showLast() {
  const b = ai().bags[ai().at]
  if (b && bagCount(useSetupFlow.getState()) === 0) apply(b)
}

/** 新给的一套：记下来。配版页开着、停在选牌页就直接选好 */
export function receiveBag(key: string, b: AIBag) {
  sameSetup()
  if (ai().key !== key) return
  keepEdits()
  const bags = [...ai().bags, b].slice(-9)
  setAISetup({ bags, at: bags.length - 1, review: null })
  if (game().showSetup && useSetupFlow.getState().step === 'pick') { setAISetup({ on: true }); apply(b) }
}
export function receiveReview(key: string, review: AIReview) {
  sameSetup()
  if (ai().key === key) setAISetup({ review, on: true })
}

/** 说书人在这一套上改过的牌也记住，翻回来、关掉再打开都还在。没选够、选多了的不记（正在改） */
export function keepEdits() {
  const { bags, at, on } = ai(), flow = useSetupFlow.getState()
  if (!bags[at] || !on || !game().showSetup || cardsShort(bagCount(flow), game().playerCount) !== 0) return
  setAISetup({ bags: bags.map((b, i) => (i === at ? { ...b, bag: bagOf(flow) } : b)) })
}

/** 看上一套、下一套 */
export function flipBag(step: number) {
  const { bags, at } = ai()
  if (!bags[at + step]) return
  keepEdits()
  setAISetup({ at: at + step, review: null })
  apply(ai().bags[at + step])
}

/** 照点评换一张（或者换回来）：桌上取消 out、选上 into。out 没选着就换不了 */
export function swapCard(out: Character, into: Character) {
  const { deck, picked, extras, extrasPicked } = useSetupFlow.getState()
  const at = (list: Character[], on: boolean[], c: Character, want: boolean) => list.findIndex((x, k) => on[k] === want && x.name === c.name)
  const from = at(deck, picked, out, true), fromExtra = at(extras, extrasPicked, out, true)
  if (from < 0 && fromExtra < 0) return
  const to = at(deck, picked, into, false)
  const nextPicked = picked.map((v, k) => (k === to ? true : fromExtra < 0 && k === from ? false : v))
  const nextExtras = extrasPicked.map((v, k) => (k === fromExtra ? false : v))
  // 桌上那张已经选着了（同一个角色要两张）：加成重复角色
  setFlow(to < 0 ? { picked: nextPicked, extras: [...extras, into], extrasPicked: [...nextExtras, true] } : { picked: nextPicked, extrasPicked: nextExtras })
}

/**
 * 补齐以前，看说书人动过哪些：bag 是现在选着的（都留着），own 是他自己选的（换一套时也留着），
 * dropped 是从 AI 那一套里取消的，连同以前取消的，都别再选
 */
export function chosenBy(bag: Character[], last: AIBag | undefined): { bag: string[]; own: string[]; dropped: string[] } {
  const now = names(bag), fromAI = names(last?.bag ?? []), rest = [...now]
  const gone = fromAI.filter((n) => { const i = rest.indexOf(n); if (i >= 0) rest.splice(i, 1); return i < 0 })
  return {
    bag: now,
    // rest 是 AI 那一套里没有、他后来加上的
    own: last ? [...last.kept.filter((n) => now.includes(n) && !rest.includes(n)), ...rest] : now,
    dropped: [...new Set([...(last?.dropped ?? []), ...gone])].filter((n) => !now.includes(n)),
  }
}
