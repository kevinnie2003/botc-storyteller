// AI 配版的几种问法：生成（补齐说书人选剩下的）、按要求改、点评。结果直接选在配版页的牌上（setup/setupDraft.ts）
import type { Character } from '../game/types'
import { game } from '../game/store'
import { runAIJob } from './jobs'
import { AIError } from './client'
import { setupReviewSystem, setupSystem, setupUser, withHouseRules, type SetupAsk } from './prompts'
import { aiRequestJSON, isObject, str, strings } from './common'
import { bagOf, TEAM_ORDER, useSetupFlow } from '../setup/flowState'
import { bagText, chosenBy, joinWish, openSetup, receiveBag, receiveReview, setAISetup, setupKey, useAISetup, type AIAsking, type AIBag, type AIReview } from '../setup/setupDraft'
import { t } from '../i18n'

/** 剧本里能进抽卡堆的 */
const candidates = (): Character[] => game().playableCharacters.filter((c) => (TEAM_ORDER as readonly string[]).includes(c.team))

/** AI 回的一套整理好：名字对上剧本里的角色，对不上的另外列出来 */
export function bagFrom(object: Record<string, unknown>, roles: Character[], from: Pick<AIBag, 'kept' | 'dropped' | 'wish'>): AIBag {
  const bag: Character[] = [], unknown: string[] = []
  for (const name of strings(object.bag)) {
    const c = roles.find((x) => x.name === name.trim())
    if (c) bag.push(c)
    else unknown.push(name)
  }
  if (!bag.length) throw new AIError('badFormat', t('AI 返回的角色均不在当前剧本中'))
  return { ...from, bag, given: bag.map((c) => c.name), unknown, reasoning: str(object.reasoning), postDraw: strings(object.post_draw) }
}

/** 点评：换牌的建议里，换出的要在这一套里、换进的要在剧本里、还没选上 */
export function reviewFrom(object: Record<string, unknown>, roles: Character[], bag: Character[]): AIReview {
  const text = str(object.text)
  if (!text) throw new AIError('badFormat', t('未能生成点评'))
  const swaps = (Array.isArray(object.swaps) ? object.swaps.filter(isObject) : []).flatMap((x) => {
    const out = bag.find((c) => c.name === str(x.out).trim()), into = roles.find((c) => c.name === str(x.in).trim())
    return out && into && !bag.some((c) => c.name === into.name) ? [{ out, in: into, why: str(x.why) }] : []
  })
  const lean = str(object.lean).trim()
  return { text, of: bagText(bag), swaps: swaps.slice(0, 3), lean: lean === 'good' || lean === 'evil' || lean === 'even' ? lean : '' }
}

type From = Pick<AIBag, 'kept' | 'dropped' | 'wish'>

/** 生成时先写好在做什么，配版页上照着显示；停掉、出错、好了都清掉 */
async function asking<T>(what: AIAsking, run: () => Promise<T>): Promise<T> {
  setAISetup({ asking: what })
  try { return await run() } finally { setAISetup({ asking: null }) }
}

async function generate(ask: SetupAsk, from: From, what: AIAsking, effort?: string) {
  const roles = candidates(), key = setupKey()
  const got = await asking(what, () => runAIJob('setup', key, { title: t('AI 配版'), open: () => openSetup(true) }, async (io) =>
    bagFrom(await aiRequestJSON(withHouseRules(setupSystem), setupUser(roles, game().playerCount, ask), t('正在生成配版…'), io, effort), roles, from)))
  // 按要求改时，他自己选的也可能照要求换掉了，不算没放进来
  if (got) receiveBag(key, ask.change ? { ...got, kept: got.kept.filter((n) => got.bag.some((c) => c.name === n)) } : got)
}

const state = () => { const s = useAISetup.getState(); return { ...s, last: s.bags[s.at] as AIBag | undefined, picks: bagOf(useSetupFlow.getState()) } }

/** 生成：选着的都留着，补齐其余的。在“新的一套”上，看点要和给过的几套不一样 */
export function fillBag() {
  const { last, picks, bags, wish, draft, dropped: gone } = state()
  const { bag, own, dropped } = chosenBy(picks, last, gone), want = last ? joinWish(last.wish, draft) : wish.trim()
  void generate(
    { wish: want, kept: bag, dropped, previous: last ? undefined : bags.slice(-4).map((b) => b.bag.map((c) => c.name)) },
    { kept: own, dropped, wish: want }, { kind: 'fill', keep: bag.length, text: want },
  )
}

/** 按要求改现在这一套，只动要动的 */
export function changeBag() {
  const { last, picks, draft } = state(), change = draft.trim()
  if (!change) return
  const { bag, own, dropped } = chosenBy(picks, last)
  void generate({ wish: last?.wish, bag, change }, { kept: last ? own : [], dropped, wish: joinWish(last?.wish, change) }, { kind: 'change', keep: bag.length, text: change }, 'medium')
}

/** 点评现在这一套（说书人自己配的也行） */
export async function reviewBag() {
  const { last, picks } = state(), roles = candidates(), key = setupKey()
  const got = await asking({ kind: 'review', keep: picks.length, text: '' }, () => runAIJob('setup', key, { title: t('AI 点评'), open: () => openSetup(true) }, async (io) =>
    reviewFrom(await aiRequestJSON(withHouseRules(setupReviewSystem), setupUser(roles, game().playerCount, { wish: last?.wish, bag: picks.map((c) => c.name) }), t('正在生成点评…'), io, 'medium'), roles, picks)))
  if (got) receiveReview(key, got)
}
