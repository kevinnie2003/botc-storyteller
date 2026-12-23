// 恶魔伪装：给恶魔看的三个不在场的善良角色。规则写成纯函数，界面在 overlays/BluffPage.tsx
import type { Character, Reminder } from './types'
import { defaultCharacter } from './types'
import { trueRoleName } from './rules'

/** 存下来的固定是三个，没选的是空牌（以前的存档、换得只剩两个时可能少了或中间空着，画图标、开始游戏时会崩） */
export function bluffTrio(list: readonly (Character | null | undefined)[] | undefined): Character[] {
  return [0, 1, 2].map((i) => list?.[i] ?? defaultCharacter)
}

/** 在场的角色名：座位上的牌，加上“是酒鬼”这类标记写着的真实身份 */
export function namesInPlay(seats: Character[], tags: Reminder[][], all: Character[]): Set<string> {
  const names = new Set(all.map((c) => c.name).filter(Boolean))
  const held = new Set(seats.map((c) => c.name).filter(Boolean))
  return new Set([...held, ...seats.map((c, i) => trueRoleName(c, tags[i], names, held)).filter(Boolean)])
}

/** 能当伪装的：剧本里的镇民、外来者，在场的单独放一组（一般不选，说书人想选也行） */
export function bluffChoices(playable: Character[], inPlay: ReadonlySet<string>) {
  const good = playable.filter((c, i) => (c.team === 'townsfolk' || c.team === 'outsider') && c.name && playable.findIndex((x) => x.name === c.name) === i)
  const free = good.filter((c) => !inPlay.has(c.name))
  return {
    townsfolk: free.filter((c) => c.team === 'townsfolk'),
    outsider: free.filter((c) => c.team === 'outsider'),
    inPlay: good.filter((c) => inPlay.has(c.name)),
    /** 要选几个才能确定：平时三个，剧本里不在场的善良角色不够时有几个算几个 */
    need: Math.min(3, free.length),
  }
}
