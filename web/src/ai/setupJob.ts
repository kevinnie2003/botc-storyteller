// AI 配版的几种问法：生成（补齐说书人选剩下的）、换一套、按要求改、点评。结果直接选在配版页的牌上（setup/aiSetup.ts）
import type { Character } from '../game/types'
import { game } from '../game/store'
import { runAIJob } from './jobs'
import { AIError } from './client'
import { setupReviewSystem, setupSystem, setupUser, withHouseRules, type SetupAsk } from './prompts'
import { aiRequestJSON, isObject, str, strings } from './common'
import { bagOf, TEAM_ORDER, useSetupFlow } from '../setup/flowState'
import { chosenBy, openSetup, receiveBag, receiveReview, setAISetup, setupKey, useAISetup, type AIBag, type AIReview } from '../setup/aiSetup'
import { t } from '../i18n'

/** 剧本里能进抽卡堆的 */
const candidates = (): Character[] => game().playableCharacters.filter((c) => (TEAM_ORDER as readonly string[]).includes(c.team))
const join = (...parts: (string | undefined)[]) => parts.map((x) => x?.trim()).filter(Boolean).join(t('；'))

/** AI 回的一套整理好：名字对上剧本里的角色，对不上的另外列出来 */
export function bagFrom(object: Record<string, unknown>, roles: Character[], from: Pick<AIBag, 'kept' | 'dropped' | 'wish'>): AIBag {
  const bag: Character[] = [], unknown: string[] = []
  for (const name of strings(object.bag)) {
    const c = roles.find((x) => x.name === name.trim())
    if (c) bag.push(c)
    else unknown.push(name)
  }
  if (!bag.length) throw new AIError('badFormat', t('AI 给的角色都不在这个剧本里'))
  return { ...from, bag, unknown, reasoning: str(object.reasoning), tally: str(object.tally), postDraw: strings(object.post_draw) }
}

/** 点评：换牌的建议里，换出的要在这一套里、换进的要在剧本里、还没选上 */
export function reviewFrom(object: Record<string, unknown>, roles: Character[], bag: Character[]): AIReview {
  const text = str(object.text)
  if (!text) throw new AIError('badFormat', t('AI 没有写点评'))
  const swaps = (Array.isArray(object.swaps) ? object.swaps.filter(isObject) : []).flatMap((x) => {
    const out = bag.find((c) => c.name === str(x.out).trim()), into = roles.find((c) => c.name === str(x.in).trim())
    return out && into && !bag.some((c) => c.name === into.name) ? [{ out, in: into, why: str(x.why) }] : []
  })
  const lean = str(object.lean).trim()
  return { text, swaps: swaps.slice(0, 3), lean: lean === 'good' || lean === 'evil' || lean === 'even' ? lean : '' }
}

async function generate(ask: SetupAsk, from: Pick<AIBag, 'kept' | 'dropped' | 'wish'>, effort?: string) {
  const roles = candidates(), key = setupKey(), draft = useAISetup.getState().draft
  const got = await runAIJob('setup', key, { title: t('AI 配版'), open: () => openSetup(true) }, async (io) =>
    bagFrom(await aiRequestJSON(withHouseRules(setupSystem), setupUser(roles, game().playerCount, ask), t('正在写出配版…'), io, effort), roles, from))
  if (!got) return
  // 按要求改时，他自己选的也可能照要求换掉了，不算没放进来
  receiveBag(key, ask.change ? { ...got, kept: got.kept.filter((n) => got.bag.some((c) => c.name === n)) } : got)
  // 要求已经用上了，清空输入框；生成时又写了别的就留着
  if (useAISetup.getState().draft === draft) setAISetup({ draft: '' })
}

const current = () => { const { bags, at } = useAISetup.getState(); return bags[at] as AIBag | undefined }
const chosen = () => bagOf(useSetupFlow.getState())

/** 生成：已经选了几张的，留着它们补齐其余的 */
export function fillBag() {
  const last = current(), { bag, own, dropped } = chosenBy(chosen(), last)
  const wish = join(last?.wish, useAISetup.getState().draft)
  void generate({ wish, kept: bag, dropped }, { kept: own, dropped, wish })
}

/** 换一套：说书人先选好的照样留着，看点要和给过的不一样 */
export function anotherBag() {
  const { bags, draft } = useAISetup.getState(), last = current()
  const { own: kept, dropped } = chosenBy(chosen(), last), wish = join(last?.wish, draft)
  void generate({ wish, kept, dropped, previous: bags.slice(-4).map((b) => b.bag.map((c) => c.name)) }, { kept, dropped, wish })
}

/** 按要求改现在这一套，只动要动的 */
export function changeBag(change: string) {
  const last = current(), { bag, own, dropped } = chosenBy(chosen(), last)
  void generate({ wish: last?.wish, bag, change }, { kept: last ? own : [], dropped, wish: join(last?.wish, change) }, 'medium')
}

/** 点评现在这一套（说书人自己配的也行） */
export async function reviewBag() {
  const roles = candidates(), key = setupKey(), bag = chosen()
  const got = await runAIJob('setup', key, { title: t('AI 点评'), open: () => openSetup(true) }, async (io) =>
    reviewFrom(await aiRequestJSON(withHouseRules(setupReviewSystem), setupUser(roles, game().playerCount, { wish: current()?.wish, bag: bag.map((c) => c.name) }), t('正在写点评…'), io, 'medium'), roles, bag))
  if (got) receiveReview(key, got)
}
