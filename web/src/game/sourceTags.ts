// 某个座位死亡、挂上“死亡”、中毒、醉酒时，他放在别人身上的标签（僧侣的“受保护”、投毒者的“中毒”）多半要移除或倒置。
// 这里只找出是哪些标签，问不问、怎么问在 overlays/SourceTags.tsx（2026-12-18 用户要的）
import type { Reminder } from './types'
import { isDeathTag } from './phasePrompts'

/** 让这个座位能力失效的标签：“死亡”“中毒”“醉酒”（中文、英文剧本的写法；“是酒鬼”Is The Drunk 不算） */
export function disablingTag(r: Pick<Reminder, 'effect' | 'isReversed'>): 'death' | 'impaired' | null {
  if (r.isReversed) return null
  const e = r.effect.trim()
  if (isDeathTag({ ...r, effect: e } as Reminder)) return 'death'
  if (/中毒|醉酒/.test(e) && !e.startsWith('是')) return 'impaired' // i18n-ignore 比较的是剧本里的标签
  if (/^(poisoned|drunk)\b/i.test(e)) return 'impaired'
  return null
}

/** 标签在哪：'global' 全局标签，数字是座位（从 0 数） */
export type TagPlace = 'global' | number

export interface PlacedTag {
  place: TagPlace
  reminder: Reminder
}

/**
 * 这个座位（从 0 数）放在别处、还生效的标签。不算：他自己身上的（“是酒鬼”这类说的是他自己）、
 * 已经倒置的、“死亡”标签（恶魔杀的人照样死）、刚放上去触发这次询问的那一个。
 */
export function placedBy(
  s: { playersStates: readonly Reminder[][]; globalStates: readonly Reminder[] },
  seat: number,
  skip?: Reminder,
): PlacedTag[] {
  const mine = (r: Reminder) => r.playerId === seat && r !== skip && !r.isReversed && !isDeathTag(r)
  return [
    ...s.playersStates.flatMap((list, i) => (i === seat ? [] : list.filter(mine).map((reminder) => ({ place: i, reminder })))),
    ...s.globalStates.filter(mine).map((reminder) => ({ place: 'global' as const, reminder })),
  ]
}
