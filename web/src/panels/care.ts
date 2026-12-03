// 能力里提到提名、被提名、投票、处决的角色，要留意（ExtraCareView 列表和 VotingView 的波纹都用）
// 看的是剧本里的能力原文，中文剧本按中文词找，英文剧本按英文词找
import type { Character } from '../game/types'

const beingNominated = (a: string) => a.includes('被提名') || a.includes('提名你') || /nominated|nominates you/i.test(a) // i18n-ignore 剧本原文里找词

export const needsCareForNomination = (c: Character) =>
  (c.ability.includes('提名') || /nominat/i.test(c.ability)) && !beingNominated(c.ability) // i18n-ignore 同上
export const needsCareForBeingNominated = (c: Character) => beingNominated(c.ability)
export const needsCareForVoting = (c: Character) => c.ability.includes('投票') || /\bvot/i.test(c.ability) // i18n-ignore 同上
export const needsCareForExecution = (c: Character) => c.ability.includes('处决') || /execut/i.test(c.ability) // i18n-ignore 同上
