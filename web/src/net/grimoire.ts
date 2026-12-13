// 发给间谍、寡妇看的魔典：把说书人此刻的魔典整理成一份数据（不是截图），玩家页自己排版。
// 纯函数，不碰 store，测试见 grimoire.test.ts
import type { GameState } from '../game/store'
import type { Character, Reminder } from '../game/types'
import type { GrimoireInfo, GrimoireReminder } from './protocol'
import { isRoleName } from '../game/rules'

/** 夜里能看魔典的角色：夜晚顺序里这几行有“发魔典”按钮 */
export const GRIMOIRE_VIEWERS = ['间谍', '寡妇'] // i18n-ignore
/** 自制剧本里改了名的间谍（比如“血染阿瓦隆”的梅林“每个夜晚，你能查看魔典”）：按能力、夜晚提示认 */
const VIEWS_GRIMOIRE = /查看魔典|看魔典|展示魔典|魔典展示给|look at the grimoire|show (?:them |him |her )?the grimoire/i // i18n-ignore
export const isGrimoireViewer = (name: string, ability = '', reminder = '') =>
  GRIMOIRE_VIEWERS.some((role) => isRoleName(name, role)) || VIEWS_GRIMOIRE.test(ability) || VIEWS_GRIMOIRE.test(reminder)

const role = (c: Character | undefined) => ({ name: c?.name ?? '', imageURL: c?.imageURL ?? '', team: c?.team ?? '' })
const reminder = (r: Reminder): GrimoireReminder => ({
  from: r.from, effect: r.effect, ...(r.isReversed ? { reversed: true } : {}),
  ...(Number.isInteger(r.team) ? { team: r.team } : {}), ...(r.playerId >= 0 ? { seat: r.playerId } : {}),
})

/** 魔典此刻的样子：每个座位的角色、死活、死人票、标记，加上恶魔伪装和全局标记。说书人看到什么，他就看到什么 */
export function grimoireSnapshot(s: Pick<GameState,
  'playersAssignedCharacters' | 'playersIsAlive' | 'playersHasDeathVote' | 'playersStates' | 'notPresentedGoodCharacters' | 'globalStates'
>): GrimoireInfo {
  return {
    seats: s.playersAssignedCharacters.map((c, i) => ({
      role: role(c),
      alive: s.playersIsAlive[i] !== false,
      deadVote: s.playersHasDeathVote[i] !== false,
      reminders: (s.playersStates[i] ?? []).map(reminder),
    })),
    bluffs: s.notPresentedGoodCharacters.filter((c) => c.name).map(role),
    globals: s.globalStates.map(reminder),
  }
}
