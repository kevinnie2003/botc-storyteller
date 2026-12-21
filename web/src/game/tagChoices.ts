// 选标签页列哪些标签：剧本里的标签对上场上的座位
import type { Character, Reminder } from './types'

/**
 * 全局标签照列；传奇角色的标签（playerId -2）只列已经加上的传奇角色的；
 * 角色的标签（playerId -1）场上谁拿着这个角色就给谁来一份（playerId 换成他的座位），没人拿着就不列；
 * 剧本自己写的传奇角色，标签读进来也是 -1，加上了这个传奇角色就照传奇角色的列；
 * 自定义时指定了座位的（playerId >= 0）列它自己，同一个角色在别的座位上也各来一份
 */
export function tagChoices(reminders: readonly Reminder[], seats: readonly Character[], fabled: readonly Character[]): Reminder[] {
  const added = new Set(fabled.map((c) => c.name))
  const holders = (name: string, except = -1) => seats.flatMap((c, seat) => (c.name === name && seat !== except ? [seat] : []))
  return reminders.flatMap((r) => {
    if (r.isGlobal) return [r]
    if (r.playerId === -2) return added.has(r.from) ? [r] : []
    if (r.playerId === -1) {
      const held = holders(r.from)
      return held.length || !added.has(r.from) ? held.map((seat) => ({ ...r, playerId: seat })) : [{ ...r, playerId: -2 }]
    }
    if (r.playerId >= 0) return [r, ...holders(r.from, r.playerId).map((seat) => ({ ...r, playerId: seat }))]
    return []
  })
}
