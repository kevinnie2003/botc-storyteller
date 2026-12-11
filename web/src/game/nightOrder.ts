// 夜晚唤醒顺序（纯函数）：说书人的夜晚顺序面板（panels/OrderView）和旁观的人看的（说书人这边排好发过去）都用这一份
import type { Character, OrderInfo } from './types'
import { demonInfo, minionInfo } from './builtins'

/**
 * 剧本没写“所有爪牙”“恶魔”排第几时用的位置。角色的夜晚顺序有两套编号：一套是一两位数（哲学家 3、疯子 7、国王 9），
 * 一套是几百几千（魔术师 1100、疯子 2300、国王 3100），看剧本里首夜顺序的中位数是哪一套
 */
export function defaultInfoOrder(characters: Character[]): [number, number] {
  const orders = characters.filter((c) => ['townsfolk', 'outsider', 'minion', 'demon'].includes(c.team) && c.firstNightOrder > 0)
    .map((c) => c.firstNightOrder).sort((a, b) => a - b)
  return (orders[Math.floor(orders.length / 2)] ?? 0) > 200 ? [2000, 3000] : [4.5, 7.5]
}

/** 换了一局（读剧本、载入存档）时，把“所有爪牙”“恶魔”放到这一局的位置上 */
export function setInfoOrder([minions, demon]: [number, number]) {
  minionInfo.order = minions
  demonInfo.order = demon
}

export interface NightOrder {
  /** 要唤醒的，按顺序 */
  night: OrderInfo[]
  /** 不需要唤醒的 */
  idle: OrderInfo[]
  /** 不在场的角色（剧本里有、没发给任何人的，不含旅行者），显示得淡一些 */
  unassigned: Set<string>
}

/** 第一晚（firstNight）或其他晚的顺序。不在场的角色 playerID 是 -4 往下 */
export function nightOrder(seats: Character[], playable: Character[], firstNight: boolean): NightOrder {
  const assignedNames = new Set(seats.map((c) => c.name))
  const unassignedCharacters = playable.filter((c) => !assignedNames.has(c.name) && c.team !== 'traveler')
  const order = (c: Character) => (firstNight ? c.firstNightOrder : c.otherNightOrder)
  const toInfo = (c: Character, playerID: number, reminder: string): OrderInfo => ({
    order: order(c), reminder, playerID, imageURL: c.imageURL, characterName: c.name, team: c.team,
  })
  const nightReminder = (c: Character) => (firstNight ? c.firstNightReminder : c.otherNightReminder)
  // enumerated() 之后再 filter，所以序号是过滤前的下标
  const combined: OrderInfo[] = [
    ...seats.map((c, i) => [c, i] as const).filter(([c]) => order(c) !== 0).map(([c, i]) => toInfo(c, i, nightReminder(c))),
    ...(firstNight ? [minionInfo, demonInfo] : []),
    ...unassignedCharacters.map((c, i) => [c, i] as const).filter(([c]) => order(c) !== 0).map(([c, i]) => toInfo(c, -4 - i, nightReminder(c))),
  ]
  return {
    // Swift 的 sorted 不保证稳定，这里用稳定排序
    night: [...combined].sort((a, b) => a.order - b.order),
    idle: [
      ...seats.map((c, i) => [c, i] as const).filter(([c]) => order(c) === 0).map(([c, i]) => toInfo(c, i, c.ability)),
      ...unassignedCharacters.map((c, i) => [c, i] as const).filter(([c]) => order(c) === 0).map(([c, i]) => toInfo(c, -4 - i, c.ability)),
    ],
    unassigned: new Set(unassignedCharacters.map((c) => c.name)),
  }
}
