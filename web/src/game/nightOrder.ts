// 夜晚唤醒顺序（纯函数）：说书人的夜晚顺序面板（panels/OrderView）和旁观的人看的（说书人这边排好发过去）都用这一份
import type { Character, GameLogEntry, OrderInfo, Reminder } from './types'
import { isDeathTag } from './phasePrompts'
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

/** 传奇角色、奇遇角色没有座位，playerID 从这里往下排（-2 爪牙、-3 恶魔、-4 往下不在场、-666 没有唤醒谁） */
const FABLED_ROW = -1000
/** 不在场的角色那一行 */
export const isAbsentRow = (playerID: number) => playerID <= -4 && playerID > FABLED_ROW

/** 夜晚顺序要看的传奇角色：加在小镇上的，剧本里有、没加的 */
export interface NightFabled { characters: Character[]; fabled: Character[]; selectedFabledCharacters: Character[] }

/**
 * 第一晚（firstNight）或其他晚的顺序。不在场的角色 playerID 是 -4 往下。
 * 传奇、奇遇角色只列剧本写了夜晚顺序的（“圣诞礼物”每晚送一次）：加在小镇上的照常排，剧本里有、没加的算不在场
 */
export function nightOrder(seats: Character[], playable: Character[], firstNight: boolean, extra?: NightFabled): NightOrder {
  const assignedNames = new Set(seats.map((c) => c.name))
  const unassignedCharacters = playable.filter((c) => !assignedNames.has(c.name) && c.team !== 'traveler')
  const order = (c: Character) => (firstNight ? c.firstNightOrder : c.otherNightOrder)
  const toInfo = (c: Character, playerID: number, reminder: string): OrderInfo => ({
    order: order(c), reminder, playerID, imageURL: c.imageURL, characterName: c.name, team: c.team,
  })
  const nightReminder = (c: Character) => (firstNight ? c.firstNightReminder : c.otherNightReminder)
  // 编号按整份角色列表里的位置，中途加减别的传奇角色，今晚叫过的还对得上。没写提示的（官方传奇角色大多没写）放能力
  const added = (extra?.selectedFabledCharacters ?? []).filter((c) => order(c) !== 0)
    .map((c, i) => { const at = extra!.characters.findIndex((x) => x.name === c.name); return toInfo(c, FABLED_ROW - (at < 0 ? extra!.characters.length + i : at), nightReminder(c) || c.ability) })
  const onTable = new Set(extra?.selectedFabledCharacters.map((c) => c.name))
  const notAdded = (extra?.fabled ?? []).filter((c) => order(c) !== 0 && !onTable.has(c.name))
  // enumerated() 之后再 filter，所以序号是过滤前的下标
  const combined: OrderInfo[] = [
    ...seats.map((c, i) => [c, i] as const).filter(([c]) => order(c) !== 0).map(([c, i]) => toInfo(c, i, nightReminder(c))),
    ...(firstNight ? [minionInfo, demonInfo] : []),
    ...unassignedCharacters.map((c, i) => [c, i] as const).filter(([c]) => order(c) !== 0).map(([c, i]) => toInfo(c, -4 - i, nightReminder(c))),
    ...added,
    ...notAdded.map((c, i) => toInfo(c, -4 - unassignedCharacters.length - i, nightReminder(c) || c.ability)),
  ]
  return {
    // 用稳定排序
    night: [...combined].sort((a, b) => a.order - b.order),
    idle: [
      ...seats.map((c, i) => [c, i] as const).filter(([c]) => order(c) === 0).map(([c, i]) => toInfo(c, i, c.ability)),
      ...unassignedCharacters.map((c, i) => [c, i] as const).filter(([c]) => order(c) === 0).map(([c, i]) => toInfo(c, -4 - i, c.ability)),
    ],
    unassigned: new Set([...unassignedCharacters, ...notAdded].map((c) => c.name)),
  }
}

/** 夜晚顺序里的一行是谁：同一个座位换了角色算另一行 */
export const nightRowKey = (r: { playerID: number; characterName: string }) => `${r.playerID}|${r.characterName}`

/** 今晚（最后一次入夜之后）叫过谁、谁死了，入夜前的那个白天谁死了（today），都从整局记录现算，刷新、换设备也在 */
export function tonight(logs: GameLogEntry[]): { woken: Set<string>; died: Set<number>; today: Set<number> } {
  let from = logs.length
  while (from > 0 && logs[from - 1].type !== 9 && logs[from - 1].type !== 10 && logs[from - 1].type !== 11) from--
  const woken = new Set<string>()
  const died = new Set<number>()
  for (const l of logs.slice(from)) {
    if (l.type === 2) woken.add(nightRowKey({ playerID: l.messager - 1, characterName: l.characterName }))
    if (l.type === 6 && l.playerNumbers?.[0]) died.add(l.playerNumbers[0] - 1)
    // 点错了又点活、被救活的，不算今晚死的
    if (l.type === 12) died.delete(l.messager - 1)
  }
  const today = new Set<number>()
  if (logs[from - 1]?.type === 11) {
    let dawn = from - 1
    while (dawn > 0 && logs[dawn - 1].type !== 10) dawn--
    for (const l of logs.slice(dawn, from - 1)) {
      if (l.type === 6 && l.playerNumbers?.[0]) today.add(l.playerNumbers[0] - 1)
      if (l.type === 12) today.delete(l.messager - 1)
    }
  }
  return { woken, died, today }
}

/** 挂着“保留能力”这类标记（亡骨魔杀死的爪牙）：死了也照样有能力 */
const keepsAbility = (effects: string[]) => effects.some((e) => /(保留|恢复|有).{0,2}能力|(has|keeps?|regains?) ability/i.test(e) && !/没有/.test(e)) // i18n-ignore 比较的是剧本里的字

/**
 * 点“下一个”时跳过的死人：入夜前就死了、能力也不是死后用的。能力写着死后还有用的、
 * 挂着“保留能力”这类标记的不跳。“即使你当天死于处决”（化妆师）只管死的那天晚上，以前的晚上死的照样跳
 * （2026-12-23，《逆流而下》里第二夜死的化妆师第三夜又被叫到）。只是不自动叫到，列表里照样能点
 */
export function restsWhenDead(ability: string, effects: string[], diedToday = false): boolean {
  if (keepsAbility(effects)) return false
  const now = diedToday ? ability : ability.replace(/即使你?(当天|今天)[^，。；]{0,4}死/g, '') // i18n-ignore 同上
  return !/死亡后|死后|即使.{0,6}死|register as dead|even (if|when) (you are |you.re )?dead/i.test(now) // i18n-ignore 同上
}

/**
 * 今晚刚死的、挂上“死亡”标签等天亮再死的人，夜里还叫不叫：能力写着自己死的时候（守鸦人“如果你在夜晚死亡”、
 * 空中飞人“你死亡的当晚”）、死后还有用的、挂着“保留能力”的照样叫，别的（被恶魔杀了的纹章官）“下一个”跳过
 * （2026-12-12，冰与火之歌里说书人把信息发给了刚被杀的纹章官）
 */
export function wakesWhenDying(ability: string, effects: string[]): boolean {
  if (keepsAbility(effects)) return true
  // “你会得知今天白天死于处决的玩家”（送葬者）、“你可以选择一名死亡的玩家”（教授）说的是别人死
  return /你(?:(?!得知|会知|选择)[^，。；：:,]){0,8}?(?:死亡|死去|死于|被杀)|即使.{0,6}死|\byou (?:die|are killed)\b|register as dead|even (if|when) (you are |you.re )?dead/i.test(ability) // i18n-ignore 比较的是剧本里的字
}

/** 算今晚谁不用叫要看的：座位、标记、死活、今晚死了谁、入夜前的白天死了谁 */
export interface NightTable {
  seats: Character[]
  states: Reminder[][]
  alive: boolean[]
  died: Set<number>
  today?: Set<number>
}

/** 今晚刚死的、挂上“死亡”标签等天亮再死的 */
export const isDying = (id: number, { states, alive, died }: NightTable) => id >= 0 && (died.has(id) || (!!alive[id] && (states[id] ?? []).some(isDeathTag)))

/** “下一个”跳过的：七人以下的局没有爪牙信息、恶魔信息；死了又没有死后能力的 */
export function skipsTonight(r: OrderInfo, table: NightTable): boolean {
  if (r.playerID === -2 || r.playerID === -3) return table.seats.filter((c) => c.team !== 'traveler').length < 7
  if (r.playerID < 0) return false
  const ability = table.seats[r.playerID]?.ability ?? ''
  const effects = (table.states[r.playerID] ?? []).map((x) => x.effect)
  if (isDying(r.playerID, table)) return !wakesWhenDying(ability, effects)
  return !table.alive[r.playerID] && restsWhenDead(ability, effects, table.today?.has(r.playerID))
}

/**
 * 天亮前还没叫的（2026-12-21，以前整个跳过也不提醒）：今晚该叫、在场、没叫过的。
 * 今晚一个都没点过唤醒的不算，那样的说书人是自己记着叫的，不用这个面板
 */
export function notWoken(s: NightFabled & { playersAssignedCharacters: Character[]; playableCharacters: Character[]; playersStates: Reminder[][]; playersIsAlive: boolean[]; gameState: number; allLogs: GameLogEntry[] }): OrderInfo[] {
  const { woken, died, today } = tonight(s.allLogs)
  if (!woken.size || (s.gameState !== 1 && s.gameState !== 3)) return []
  const table: NightTable = { seats: s.playersAssignedCharacters, states: s.playersStates, alive: s.playersIsAlive, died, today }
  return nightOrder(s.playersAssignedCharacters, s.playableCharacters, s.gameState === 1, s).night
    .filter((r) => !isAbsentRow(r.playerID) && !woken.has(nightRowKey(r)) && !skipsTonight(r, table))
}

/**
 * 正在叫的是不是这一行。唤醒时按座位记，光看座位不够：舞蛇人选中恶魔后两人换了角色，那个座位这时对上的是后面恶魔那一行，
 * 可恶魔还没叫过（以前“下一个”就从恶魔往后找，中间的女巫、洗脑师都跳过去了，2026-12-22）。所以还要是今晚叫过的
 */
export const isAwakeRow = (r: OrderInfo, awake: number, woken: Set<string>) => r.playerID === awake && (!woken.size || woken.has(nightRowKey(r)))

/** 正在叫的座位；叫完换了角色、这个座位现在对着的是还没叫过的那一行时，不算正在叫（-666 和没有叫人一样） */
export function awakeSeat(awake: number, seat: Character | undefined, woken: Set<string>): number {
  if (awake < 0 || !seat) return awake
  return isAwakeRow({ playerID: awake, characterName: seat.name } as OrderInfo, awake, woken) ? awake : -666
}

/** “下一个”是谁：正在叫的那行往后找；没有正在叫的，就从今晚叫过的最后一个往后。叫过的不再叫（回头点了前面的人也一样） */
export function nextToWake(rows: OrderInfo[], awake: number, woken: Set<string>, skip: (r: OrderInfo) => boolean): OrderInfo | undefined {
  let at = rows.findIndex((r) => isAwakeRow(r, awake, woken))
  if (at < 0) {
    // 叫过以后换了角色的，那一行没有了：按叫他时的角色找位置（舞蛇人换到了别的座位上，也不用再叫一次）
    const keys = new Set(rows.map(nightRowKey))
    const moved = new Set([...woken].filter((k) => !keys.has(k)).map((k) => k.slice(k.indexOf('|') + 1)))
    rows.forEach((r, i) => { if (woken.has(nightRowKey(r)) || moved.has(r.characterName)) at = i })
  }
  return rows.slice(at + 1).find((r) => !woken.has(nightRowKey(r)) && !skip(r))
}
