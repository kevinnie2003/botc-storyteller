// 文件名不能和界面的 AISetup.tsx 只差大小写（以前叫 aiSetup.ts）：Windows 上认成同一个文件，类型检查、打包都过不了
// 配版页的状态：选到一半的牌、AI 给过的几套、写到一半的要求、点评。生成在 ai/setupJob.ts（带着很长的提示词，用到才下载）。
// 选的牌一直留着：关掉配版、刷新网页、加减一个人都还在（2026-12-22 用户嫌退出去就没了），存在 localStorage 的 SetupDraft，只存最近一局。
// AI 给的一套是一页（at 是第几页），最后面那一页是“新的一套”：点“换一套”先到这一页，只剩说书人自己选的牌，看清楚了再生成
import { create } from 'zustand'
import type { Character } from '../game/types'
import { game, setGame } from '../game/store'
import { aiJobBusy, cancelAIJob, useAIJob } from '../ai/jobs'
import { useNav } from '../nav'
import { settings } from '../settings/store'
import { bagCount, bagOf, cardsShort, fillSetupBag, setFlow, setSetupStep, startSetupFlow, useSetupFlow } from './flowState'
import { t } from '../i18n'

/** AI 给的一套 */
export interface AIBag {
  /** 现在是哪几张，说书人改过的也算 */
  bag: Character[]
  /** AI 一开始给的，用来认说书人改过哪些 */
  given: string[]
  /** 说书人自己选的，换一套时也留着 */
  kept: string[]
  /** 说书人取消过的，之后都不再选 */
  dropped: string[]
  wish: string
  /** 不在剧本里的名字 */
  unknown: string[]
  reasoning: string
  postDraw: string[]
}

export interface AISwap { out: Character; in: Character; why: string }
export interface AIReview { lean: 'good' | 'even' | 'evil' | ''; text: string; swaps: AISwap[]; /** 点评的是哪几张（bagText） */ of: string }
/** 正在生成的是哪一种：keep 是会留着的有几张，text 是说书人要改什么 */
export interface AIAsking { kind: 'fill' | 'change' | 'review'; keep: number; text: string }

interface AISetupState {
  /** 手上这些是哪一局、几个人的 */
  game: string
  players: number
  /** 配版页上开着 AI */
  on: boolean
  bags: AIBag[]
  /** 正在看第几套，等于 bags.length 是“新的一套” */
  at: number
  /** 从第几套点的“换一套”，点“返回”回到它 */
  from: number
  /** “新的一套”上选到一半的牌，翻去看别的时先放这里；null 是没有在选新的一套 */
  fresh: Character[] | null
  /** “新的一套”想要什么样的，和不再选的牌 */
  wish: string
  dropped: string[]
  /** 想改现在这一套的哪里 */
  draft: string
  /** 点评的是现在选着的这一套，换了一套就没了。reviewOff 是先收起来看说明 */
  review: AIReview | null
  reviewOff: boolean
  asking: AIAsking | null
  /** 刚点了“全部取消”：能恢复 */
  cleared: { picks: Character[]; at: number } | null
}

const blank: AISetupState = {
  game: '', players: 0, on: false, bags: [], at: 0, from: 0, fresh: null, wish: '', dropped: [], draft: '',
  review: null, reviewOff: false, asking: null, cleared: null,
}
export const useAISetup = create<AISetupState>(() => blank)
const ai = () => useAISetup.getState()
export const setAISetup = (partial: Partial<AISetupState>) => useAISetup.setState(partial)

const names = (list: Character[]) => list.map((c) => c.name)
const picks = () => bagOf(useSetupFlow.getState())
export const bagText = (list: Character[]) => names(list).sort().join('、')
export const joinWish = (...parts: (string | undefined)[]) => parts.map((x) => x?.trim()).filter(Boolean).join(t('；'))

const gameKey = (s = game()) => `${s.gameID}|${names(s.playableCharacters).join(',')}`
/** 同一局、同样的人数和剧本才算同一次配版 */
export const setupKey = (s = game()) => `${s.playerCount}|${gameKey(s)}`
export const useSetupJob = () => useAIJob<unknown>('setup', setupKey())
export const setupBusy = () => aiJobBusy('setup')
/** 新手教程里的不记，每次从头来 */
const isDemo = () => useNav.getState().demo || game().gameID === 'demo'

// MARK: 存下来

const STORE = 'SetupDraft'
type SavedBag = Omit<AIBag, 'bag'> & { bag: string[] }
interface Saved extends Pick<AISetupState, 'game' | 'players' | 'at' | 'from' | 'wish' | 'dropped' | 'draft'> {
  picks: string[]
  fresh: string[] | null
  bags: SavedBag[]
}

function save() {
  const { game: of, players, at, from, wish, dropped, draft, fresh, bags } = ai()
  if (isDemo() || of !== gameKey() || players !== game().playerCount) return
  const data: Saved = {
    game: of, players, at, from, wish, dropped, draft, picks: names(picks()), fresh: fresh && names(fresh), bags: bags.map((b) => ({ ...b, bag: names(b.bag) })),
  }
  try { localStorage.setItem(STORE, JSON.stringify(data)) } catch { /* 存不进去就只在这次打开时留着 */ }
}
useAISetup.subscribe(save)
useSetupFlow.subscribe(save)

/** 名字换回剧本里的角色 */
const find = (list: string[]) => list.flatMap((n) => game().playableCharacters.find((c) => c.name === n) ?? [])

/** 上次打开网页时这一局选到一半的 */
function saved(): Saved | null {
  try {
    const data = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Saved | null
    return data?.game === gameKey() && Array.isArray(data.picks) && Array.isArray(data.bags) ? data : null
  } catch {
    return null
  }
}

/** 接着上次的：手上有这一局的就用手上的，没有就读存下来的。换了一局从头来；只是加减了人，选的牌留着，AI 给的几套人数不对，不留 */
function resume() {
  const here = !isDemo() && ai().game === gameKey()
  const old = here || isDemo() ? null : saved()
  const bag = here ? picks() : find(old?.picks ?? [])
  startSetupFlow()
  if (!here) {
    const { on } = ai()
    if (setupBusy() && !isDemo()) cancelAIJob('setup')
    setAISetup({
      ...blank, on, players: game().playerCount,
      ...(old ? { players: old.players, at: old.at, from: old.from, wish: old.wish, dropped: old.dropped, draft: old.draft, fresh: old.fresh && find(old.fresh), bags: old.bags.map((b) => ({ ...b, bag: find(b.bag) })) } : null),
      game: gameKey(),
    })
  }
  if (ai().players !== game().playerCount) {
    if (setupBusy()) cancelAIJob('setup')
    setAISetup({ players: game().playerCount, bags: [], at: 0, from: 0, fresh: null, dropped: [], review: null, asking: null, cleared: null })
  }
  if (bag.length) fillSetupBag(bag)
}

/** 小镇的按钮上要写选到第几张了：网页刚打开时先把存下来的读出来 */
export function loadSetupDraft() {
  if (!isDemo() && ai().game !== gameKey() && saved()) resume()
}
/** 手上的牌是不是这一局的 */
export const draftIsMine = () => ai().game === gameKey()

// MARK: 打开、开关、开抽

/** 打开配版。AI 开不开照说书人上次在这一页选的（教程里一律先关着），通知上点“查看”进来的写明要开。所有打开配版的地方都走这里 */
export function openSetup(withAI = !useNav.getState().demo && settings().setupAI) {
  // 开始游戏以后才点通知上的“查看”
  if (game().gameState !== 0) return
  setAISetup({ on: withAI })
  setGame({ showSetup: true })
}

/** 配版页刚打开：洗好牌，把上次选到一半的放回去 */
export function startAISetup() {
  resume()
  setAISetup({ on: ai().on || (setupBusy() && !isDemo()) })
}

/** 右上角的“AI 配版”开关，选着的牌不动 */
export function toggleAISetup() {
  const on = !ai().on
  setAISetup({ on })
  if (!useNav.getState().demo) settings().set('setupAI', on)
}

/** 玩家开抽。AI 配的那一套写了“抽完卡之后要做”的，留给 AI 补完配版 */
export function dealCards() {
  keepEdits()
  if (isFull()) setGame({ aiSetupNotes: ai().bags[ai().at]?.postDraw.join('\n') ?? '' })
  setSetupStep('deal')
}

const isFull = () => cardsShort(bagCount(useSetupFlow.getState()), game().playerCount) === 0

// MARK: 几套之间换

/** 新给的一套：记下来，直接选好 */
export function receiveBag(key: string, b: AIBag) {
  if (setupKey() !== key) return
  keepEdits()
  const { bags: before, at, fresh } = ai(), isNew = at >= before.length
  const bags = [...before, b].slice(-9)
  setAISetup({ bags, at: bags.length - 1, review: null, cleared: null, draft: '', ...(isNew ? { fresh: null, wish: '', dropped: [] } : { fresh }) })
  fillSetupBag(b.bag)
  if (game().showSetup) setAISetup({ on: true })
}
export function receiveReview(key: string, review: AIReview) {
  if (setupKey() === key) setAISetup({ review, reviewOff: false, on: true })
}

/** 说书人在这一套上改过的牌也记住，翻回来还在。没选够、选多了的不记（正在改） */
export function keepEdits() {
  const { bags, at, fresh } = ai()
  if (!bags[at]) { if (fresh) setAISetup({ fresh: picks() }) }
  else if (isFull()) setAISetup({ bags: bags.map((b, i) => (i === at ? { ...b, bag: picks() } : b)) })
}

/** 看第几套，bags.length 是选到一半的“新的一套” */
export function goToBag(at: number) {
  const { bags, fresh } = ai()
  if (!bags[at] && !(at === bags.length && fresh)) return
  keepEdits()
  setAISetup({ at, review: null, cleared: null })
  fillSetupBag(ai().bags[at]?.bag ?? ai().fresh ?? [])
}

/** 换一套：先到“新的一套”，只留说书人自己选的牌，要求也带过来，都能再改。点生成才开始 */
export function newBag() {
  const { bags, at, draft } = ai(), last = bags[at]
  if (!last) return
  const { own, dropped } = chosenBy(picks(), last), keep = find(own)
  keepEdits()
  setAISetup({ at: bags.length, from: at, fresh: keep, wish: joinWish(last.wish, draft), dropped, draft: '', review: null, cleared: null })
  fillSetupBag(keep)
}

/** 全部取消，从头选 */
export function clearPicks() {
  const { bags, at, from } = ai(), old = picks()
  keepEdits()
  setAISetup({ cleared: { picks: old, at }, at: bags.length, from: bags[at] ? at : from, fresh: bags.length ? [] : null, dropped: [], review: null })
  fillSetupBag([])
}
export function undoClear() {
  const { cleared } = ai()
  if (!cleared) return
  setAISetup({ at: cleared.at, cleared: null })
  fillSetupBag(cleared.picks)
}

/** 不要这一张 */
export function dropCard(c: Character) {
  const { deck, picked, extras, extrasPicked } = useSetupFlow.getState()
  const extra = extras.findIndex((x, k) => extrasPicked[k] && x.name === c.name), main = deck.findIndex((x, k) => picked[k] && x.name === c.name)
  if (extra >= 0) setFlow({ extrasPicked: extrasPicked.map((v, k) => (k === extra ? false : v)) })
  else setFlow({ picked: picked.map((v, k) => (k === main ? false : v)) })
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
 * dropped 是从 AI 那一套里取消的，连同以前取消的（before），都别再选。一张都没选着是想从头来，不算取消
 */
export function chosenBy(bag: Character[], last: AIBag | undefined, before = last?.dropped ?? []): { bag: string[]; own: string[]; dropped: string[] } {
  const now = names(bag), fromAI = last?.given ?? [], rest = [...now]
  const gone = fromAI.filter((n) => { const i = rest.indexOf(n); if (i >= 0) rest.splice(i, 1); return i < 0 })
  // 这一类在剧本里只有它一个（比如唯一的恶魔）：不让选就没牌可补了
  const all = game().playableCharacters
  const only = (n: string) => { const team = all.find((c) => c.name === n)?.team; return all.filter((c) => c.team === team).length === 1 }
  return {
    bag: now,
    // rest 是 AI 那一套里没有、他后来加上的
    own: last ? [...last.kept.filter((n) => now.includes(n) && !rest.includes(n)), ...rest] : now,
    dropped: [...new Set([...before, ...(now.length ? gone : [])])].filter((n) => !now.includes(n) && !only(n)),
  }
}
