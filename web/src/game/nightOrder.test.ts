import { describe, expect, it } from 'vitest'
import { awakeSeat, isAbsentRow, isAwakeRow, nextToWake, nightOrder, nightRowKey, notWoken, restsWhenDead, setInfoOrder, skipsTonight, tonight, wakesWhenDying } from './nightOrder'
import { defaultCharacter, type Character, type GameLogEntry, type OrderInfo, type Reminder } from './types'

const row = (playerID: number, characterName: string): OrderInfo => ({ order: 1, reminder: '', playerID, imageURL: '', characterName, team: 'townsfolk' })
const log = (type: number, messager = 0, characterName = '', playerNumbers?: number[]) => ({ type, messager, characterName, playerNumbers }) as GameLogEntry
const rows = [row(-2, '所有爪牙'), row(3, '投毒者'), row(0, '洗衣妇'), row(6, '守鸦人')]
const never = () => false

describe('夜晚顺序“下一个”', () => {
  it('只算最后一次入夜之后叫过的、死的', () => {
    const t = tonight([log(9), log(2, 4, '投毒者'), log(6, 0, '', [1]), log(10), log(11), log(2, 4, '投毒者'), log(6, 0, '', [7])])
    expect([...t.woken]).toEqual(['3|投毒者'])
    expect([...t.died]).toEqual([6])
    expect(tonight([log(11), log(2, 4, '投毒者'), log(10)]).woken.size).toBe(0)
  })
  it('从头开始、接着正在叫的往下、叫完了没有', () => {
    expect(nextToWake(rows, -666, new Set(), never)?.characterName).toBe('所有爪牙')
    expect(nextToWake(rows, 3, new Set(), never)?.characterName).toBe('洗衣妇')
    expect(nextToWake(rows, 6, new Set(), never)).toBeUndefined()
  })
  it('正在叫的不在列表里时，从今晚叫过的最后一个往后', () => {
    expect(nextToWake(rows, -666, new Set(['3|投毒者']), never)?.characterName).toBe('洗衣妇')
  })
  it('回头点了前面的人，叫过的不再叫', () => {
    expect(nextToWake(rows, -2, new Set(['-2|所有爪牙', '3|投毒者']), never)?.characterName).toBe('洗衣妇')
  })
  it('叫过的人中途换了角色：还从刚才的位置往后', () => {
    // 3号舞蛇人选中5号恶魔，两人换了角色
    const before = [row(3, '舞蛇人'), row(1, '女巫'), row(5, '诺-达鲺'), row(2, '筑梦师')]
    const after = [row(5, '舞蛇人'), row(1, '女巫'), row(3, '诺-达鲺'), row(2, '筑梦师')]
    const woken = new Set(['3|舞蛇人'])
    expect(nextToWake(before, 3, woken, never)?.characterName).toBe('女巫')
    expect(nextToWake(after, 3, woken, never)?.characterName).toBe('女巫')
    expect(after.map((r) => isAwakeRow(r, 3, woken))).toEqual([false, false, false, false])
    expect(nextToWake(after, 1, new Set(['3|舞蛇人', '1|女巫']), never)?.characterName).toBe('诺-达鲺')
    // 变成了剧本里排在前面的角色、原来的角色不在场了：从叫过的最后一个往后
    expect(nextToWake([row(4, '女巫'), row(1, '麻脸巫婆'), row(2, '筑梦师')], 4, new Set(['1|麻脸巫婆', '4|洗脑师']), never)?.characterName).toBe('筑梦师')
  })
  it('误点死亡又点活的，不算今晚死的', () => {
    expect([...tonight([log(11), log(6, 5, '', [5]), log(6, 6, '', [6]), log(12, 5, '', [5])]).died]).toEqual([5])
  })
  it('跳过不用叫的', () => {
    expect(nextToWake(rows, 3, new Set(), (r) => r.playerID === 0)?.characterName).toBe('守鸦人')
  })
  it('死人：能力死后才用的、保留能力的不跳', () => {
    expect(restsWhenDead('每个夜晚，你要选择一名玩家：他在当晚和明天白天中毒。', [])).toBe(true)
    expect(restsWhenDead('每个夜晚*，你要选择一名玩家：他死亡。如果你以这种方式自杀，一名爪牙会变成小恶魔。', [])).toBe(true)
    expect(restsWhenDead('当你首次死亡后，你仍存活，但会被当作死亡。', [])).toBe(false)
    expect(restsWhenDead('每个夜晚，你要选择一名玩家：他中毒。', ['保留能力'])).toBe(false)
    expect(restsWhenDead('每个夜晚，你要选择一名玩家：他中毒。', ['失去能力', '没有能力'])).toBe(true)
    expect(restsWhenDead('The 1st time you die, you live but register as dead.', [])).toBe(false)
    // 守鸦人只在死的那晚叫（那晚算今晚刚死的，本来就不跳）
    expect(restsWhenDead('If you die at night, you are woken to choose a player.', [])).toBe(true)
  })
  it('“即使你当天死于处决”只管死的那天晚上：以前的晚上死的化妆师不再叫（2026-12-23）', () => {
    const makeup = '如果你被非镇民玩家提名，当晚恶魔要选择并变成不在场的角色，即使你当天死于处决。'
    expect(restsWhenDead(makeup, [], true)).toBe(false)
    expect(restsWhenDead(makeup, [])).toBe(true)
    expect(restsWhenDead('你一直有能力，即使你已死亡。', [])).toBe(false)
    // 天亮前记的死算夜里死的，白天死的才算今天；点错又点活的不算
    const dayOut = [log(9), log(10), log(6, 1, '', [1]), log(11)]
    expect([...tonight(dayOut).today]).toEqual([0])
    expect([...tonight([...dayOut, log(6, 2, '', [2]), log(10), log(6, 3, '', [3]), log(12, 3, '', [3]), log(11)]).today]).toEqual([])
  })
})

describe('今晚刚死的人还叫不叫', () => {
  it('能力和自己死有关的照样叫，别的跳过', () => {
    // 冰与火之歌：纹章官、捕虫少年被杀了就不该再叫
    expect(wakesWhenDying('每局游戏限一次，在夜晚时，你可以选择一名其他玩家：你会得知两名玩家。这三名玩家的角色类型各不相同。[+1外来者]', [])).toBe(false)
    expect(wakesWhenDying('如果你提名了一名其他玩家，在当晚你会被唤醒并得知他是否为恶魔。', [])).toBe(false)
    expect(wakesWhenDying('每个夜晚*，你会得知今天白天死于处决的玩家的角色。', [])).toBe(false)
    expect(wakesWhenDying('每个夜晚*，你会得知有多少名死亡的玩家属于邪恶阵营。', [])).toBe(false)
    expect(wakesWhenDying('每局游戏限一次，在夜晚时*，你可以选择一名死亡的玩家：如果他是镇民，你会将他起死回生。', [])).toBe(false)
    expect(wakesWhenDying('每个夜晚*，你要选择一名玩家：他死亡。如果你以这种方式自杀，一名爪牙会变成小恶魔。', [])).toBe(false)
    // 守鸦人、空中飞人、死后还有用的、保留能力的
    expect(wakesWhenDying('如果你在夜晚死亡，你会被唤醒，然后你要选择一名玩家：你会得知他的角色。', [])).toBe(true)
    expect(wakesWhenDying('你死亡的当晚会知所有角色类型的玩家各一名。你死于善良玩家发起的提名处决或能力时，你醉酒。', [])).toBe(true)
    expect(wakesWhenDying('每个夜晚，你能查看魔典。你可能会被当作善良阵营、镇民角色或外来者角色，即使你已死亡。', [])).toBe(true)
    expect(wakesWhenDying('每个夜晚，你要选择一名玩家：他中毒。', ['保留能力'])).toBe(true)
    expect(wakesWhenDying('If you die at night, you are woken to choose a player: you learn their character.', [])).toBe(true)
    expect(wakesWhenDying('Each night, choose a player: they are poisoned tonight and tomorrow day.', [])).toBe(false)
  })
})

describe('天亮前提醒今晚还没唤醒的', () => {
  const card = (name: string, team: Character['team'], ability: string, first: number, other: number) => ({ ...defaultCharacter, name, team, ability, firstNightOrder: first, otherNightOrder: other }) as Character
  const poisoner = card('投毒者', 'minion', '每个夜晚，你要选择一名玩家：他在当晚和明天白天中毒。', 5, 1)
  const imp = card('小恶魔', 'demon', '每个夜晚*，你要选择一名玩家：他死亡。', 0, 2)
  const empath = card('共情者', 'townsfolk', '每个夜晚，你会得知有多少名邻近你的存活玩家属于邪恶阵营。', 9, 3)
  const mayor = card('镇长', 'townsfolk', '如果只有三名玩家存活且白天没有人被处决，你的阵营获胜。', 0, 0)
  const state = (seats: Character[], gameState: number, allLogs: GameLogEntry[], extra: { alive?: boolean[]; states?: Reminder[][]; fabled?: Character[]; added?: Character[] } = {}) => ({
    characters: [...seats, ...(extra.fabled ?? [])], fabled: extra.fabled ?? [], selectedFabledCharacters: extra.added ?? [],
    playersAssignedCharacters: seats, playableCharacters: seats, gameState, allLogs,
    playersStates: extra.states ?? seats.map(() => []), playersIsAlive: extra.alive ?? seats.map(() => true),
  })
  const names = (s: ReturnType<typeof state>) => notWoken(s).map((r) => r.characterName)
  const seven = [poisoner, imp, empath, mayor, mayor, mayor, mayor]

  it('一个都没点过唤醒的不提醒，白天不提醒', () => {
    expect(names(state(seven, 3, [log(11)]))).toEqual([])
    expect(names(state(seven, 2, [log(11), log(2, 1, '投毒者')]))).toEqual([])
  })
  it('写出还没唤醒的，夜里不用醒的不算', () => {
    expect(names(state(seven, 3, [log(11), log(2, 1, '投毒者')]))).toEqual(['小恶魔', '共情者'])
    expect(names(state(seven, 3, [log(11), log(2, 1, '投毒者'), log(2, 2, '小恶魔'), log(2, 3, '共情者')]))).toEqual([])
  })
  it('死了又没有死后能力的不提醒', () => {
    expect(names(state(seven, 3, [log(11), log(2, 1, '投毒者')], { alive: [true, true, false, true, true, true, true] }))).toEqual(['小恶魔'])
  })
  it('小镇上加了的传奇、奇遇角色也提醒，剧本里有、没加的不提醒', () => {
    const gift = card('圣诞礼物', 'fabled', '每个夜晚限一次，一名玩家的角色能力会获得一些改动。', 1, 0.5)
    const wake = [log(11), log(2, 1, '投毒者')]
    expect(names(state(seven, 3, wake, { fabled: [gift] }))).toEqual(['小恶魔', '共情者'])
    expect(names(state(seven, 3, wake, { fabled: [gift], added: [gift] }))).toEqual(['圣诞礼物', '小恶魔', '共情者'])
  })
  it('七人以下的局没有爪牙信息、恶魔信息', () => {
    const wake = [log(9), log(2, 1, '投毒者')]
    expect(names(state(seven, 1, wake)).length).toBe(names(state(seven.slice(0, 6), 1, wake)).length + 2)
    const table = (n: number) => ({ seats: seven.slice(0, n), states: [], alive: Array(n).fill(true), died: new Set<number>() })
    expect(skipsTonight(row(-2, '所有爪牙'), table(7))).toBe(false)
    expect(skipsTonight(row(-2, '所有爪牙'), table(6))).toBe(true)
  })
})

describe('标题栏、旁观写的正在唤醒谁（awakeSeat）', () => {
  const card = (name: string) => ({ ...defaultCharacter, name })
  it('今晚唤醒过的座位照写；换了角色、新角色还没唤醒的不写', () => {
    expect(awakeSeat(2, card('舞蛇人'), new Set(['2|舞蛇人']))).toBe(2)
    expect(awakeSeat(2, card('小恶魔'), new Set(['2|舞蛇人']))).toBe(-666)
  })
  it('爪牙信息、恶魔信息和没有唤醒谁时不变', () => {
    expect(awakeSeat(-2, undefined, new Set(['-2|所有爪牙']))).toBe(-2)
    expect(awakeSeat(-666, undefined, new Set())).toBe(-666)
  })
})

describe('传奇、奇遇角色排进夜晚顺序', () => {
  const card = (name: string, team: Character['team'], first: number, other: number, reminder = '') =>
    ({ ...defaultCharacter, name, team, ability: `${name}的能力`, firstNightOrder: first, otherNightOrder: other, firstNightReminder: reminder, otherNightReminder: reminder }) as Character
  const snake = card('舞蛇人', 'townsfolk', 3100, 600), imp = card('小恶魔', 'demon', 0, 900)
  const gift = card('圣诞礼物', 'fabled', 1100, 200, '选择一名玩家'), duchess = card('公爵夫人', 'fabled', 0, 700), sentinel = card('哨兵', 'fabled', 0, 0)
  const seats = [snake, imp], characters = [snake, imp, gift, duchess, sentinel]
  const order = (added: Character[], first = false) => nightOrder(seats, seats, first, { characters, fabled: [gift, sentinel], selectedFabledCharacters: added })

  it('加在小镇上的按剧本的位置排，没写夜晚顺序的不列，没写提示的放能力', () => {
    const { night, idle } = order([sentinel, duchess, gift])
    expect(night.map((r) => r.characterName)).toEqual(['圣诞礼物', '舞蛇人', '公爵夫人', '小恶魔'])
    expect(night.map((r) => r.reminder)).toEqual(['选择一名玩家', '', '公爵夫人的能力', ''])
    expect(night.some((r) => isAbsentRow(r.playerID))).toBe(false)
    expect(idle).toEqual([])
    setInfoOrder([2000, 3000])
    expect(order([gift], true).night.map((r) => r.characterName)).toEqual(['圣诞礼物', '所有爪牙', '恶魔', '舞蛇人'])
  })
  it('剧本里有、没加的算不在场，不在剧本里也没加的不列', () => {
    const { night, unassigned } = order([])
    expect(night.filter((r) => isAbsentRow(r.playerID)).map((r) => r.characterName)).toEqual(['圣诞礼物'])
    expect(unassigned.has('圣诞礼物')).toBe(true)
  })
  it('能唤醒、接着往下叫；中途移除别的传奇角色，叫过的还算叫过', () => {
    const before = order([duchess, gift]).night
    expect(nextToWake(before, -666, new Set(), () => false)?.characterName).toBe('圣诞礼物')
    const { playerID } = before[0]
    const { woken } = tonight([log(11), log(2, playerID + 1, '圣诞礼物')])
    const after = order([gift]).night
    expect(woken.has(nightRowKey(after[0]))).toBe(true)
    expect(isAwakeRow(after[0], playerID, woken)).toBe(true)
    expect(nextToWake(after, playerID, woken, () => false)?.characterName).toBe('舞蛇人')
  })
  it('几个传奇角色编号不一样，只有正在叫的那个亮着', () => {
    const { night } = order([duchess, gift])
    const [a, , b] = night
    const woken = new Set([nightRowKey(a), nightRowKey(b)])
    expect(night.filter((r) => isAwakeRow(r, b.playerID, woken)).map((r) => r.characterName)).toEqual(['公爵夫人'])
  })
})
