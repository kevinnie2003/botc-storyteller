// 游戏规则的自动测试：npm test。规则约定见仓库的 .claude/rules/game.md
// 提线木偶、疯子、炼金术士不会有人直接拿着这张牌，都是拿着别的牌、挂“是某某”标记
import { describe, expect, it } from 'vitest'
import { firstNightInfo, hasBlankLine, isEvil, seatIs, shareableStatus, trueRoleName, withTrueRoles, type FirstNightTable } from './rules'
import { rolesOf } from './seatRoles'
import { sideOf } from './side'
import { deathVotesAfterVote, exiledToday, isTravelerSeat, noDeathVoteOnDeath } from './traveler'
import { defaultCharacter, makeReminder, type Character, type GameLogEntry, type GameSaveData, type Reminder } from './types'

const char = (name: string, team: string): Character => ({ ...defaultCharacter, id: name, name, team })
/** 角色自己的标记，比如提线木偶的“是提线木偶” */
const mark = (from: string, effect: string): Reminder => makeReminder(from, effect)
/** 说书人自己加的标记 */
const stMark = (effect: string): Reminder => makeReminder('说书人', effect)

const 洗衣妇 = char('洗衣妇', 'townsfolk')
const 厨师 = char('厨师', 'townsfolk')
const 共情者 = char('共情者', 'townsfolk')
const 小恶魔 = char('小恶魔', 'demon')
const 投毒者 = char('投毒者', 'minion')
const 间谍 = char('间谍', 'minion')
const 男爵 = char('男爵', 'minion')
const 管家 = char('管家', 'outsider')
const 罂粟种植者 = char('罂粟种植者', 'townsfolk')
const 魔术师 = char('魔术师', 'townsfolk')
const 炼金术士 = char('炼金术士', 'townsfolk')
const 替罪羊 = char('替罪羊', 'traveler')
const bluffs = [char('士兵', 'townsfolk'), char('镇长', 'townsfolk'), char('僧侣', 'townsfolk')]

/** 摆一桌：每个座位一张牌，可以挂标记 */
function table(seats: (Character | [Character, ...Reminder[]])[], extra: Partial<FirstNightTable> = {}): FirstNightTable {
  const players = seats.map((s) => (Array.isArray(s) ? s[0] : s))
  const states = seats.map((s) => (Array.isArray(s) ? s.slice(1) as Reminder[] : []))
  return { players, states, alive: players.map(() => true), bluffs, ...extra }
}
const textsBySeat = (d: { items: { seat: number; text: string }[] }) => Object.fromEntries(d.items.map((x) => [x.seat + 1, x.text]))

describe('seatIs：座位是不是某个角色', () => {
  it('座位上就是这张牌', () => {
    expect(seatIs(魔术师, [], '魔术师')).toBe(true)
  })
  it('拿着别的牌，挂着角色自己的“是某某”标记', () => {
    expect(seatIs(厨师, [mark('提线木偶', '是提线木偶')], '提线木偶')).toBe(true)
  })
  it('拿着别的牌，挂着说书人自己加的“是某某”标记', () => {
    expect(seatIs(小恶魔, [stMark('是疯子')], '疯子')).toBe(true)
  })
  it('那个角色的其他标记不算', () => {
    expect(seatIs(厨师, [mark('提线木偶', '邻座')], '提线木偶')).toBe(false)
  })
  it('别的角色的标记不算', () => {
    expect(seatIs(厨师, [mark('投毒者', '中毒')], '提线木偶')).toBe(false)
  })
})

describe('isEvil：结束游戏时算不算邪恶', () => {
  it('镇民、外来者、旅行者算善良', () => {
    expect(isEvil(洗衣妇)).toBe(false)
    expect(isEvil(管家)).toBe(false)
    expect(isEvil(替罪羊)).toBe(false)
  })
  it('爪牙、恶魔算邪恶', () => {
    expect(isEvil(投毒者)).toBe(true)
    expect(isEvil(小恶魔)).toBe(true)
  })
  it('爪牙、恶魔挂了“善良”标记算善良', () => {
    expect(isEvil(投毒者, [stMark('善良')])).toBe(false)
    expect(isEvil(小恶魔, [stMark('善良')])).toBe(false)
  })
  it('善良角色挂了“邪恶”标记算邪恶', () => {
    expect(isEvil(洗衣妇, [stMark('邪恶')])).toBe(true)
    expect(isEvil(替罪羊, [stMark('邪恶')])).toBe(true)
  })
  it('写着变过去了的也算：转为邪恶、加入邪恶、Turns Evil', () => {
    for (const m of ['转为邪恶', '变成邪恶', '变为邪恶', '转变为邪恶阵营', '加入邪恶', '极恶（加入邪恶）', '邪恶阵营', 'Evil', 'Turns Evil', 'Is evil']) expect(isEvil(洗衣妇, [stMark(m)]), m).toBe(true)
    for (const m of ['转为善良', 'Good', 'Becomes good']) expect(isEvil(投毒者, [stMark(m)]), m).toBe(false)
  })
  it('只是提到阵营的标记不改阵营', () => {
    for (const m of ['唤醒邪恶', '禁止邪恶', '邪恶醉酒', '当做邪恶', '提名邪恶方', '邻近无邪恶', '不会变成邪恶', 'Evil Wakes', 'No More Evil', 'Nominate Evil', 'Evil Twin']) expect(isEvil(洗衣妇, [stMark(m)]), m).toBe(false)
    for (const m of ['善良被处决', '善良中毒', 'Good Player Executed']) expect(isEvil(小恶魔, [stMark(m)]), m).toBe(true)
  })
  it('拿着好人牌、挂“是提线木偶”的提线木偶算邪恶', () => {
    expect(isEvil(厨师, [mark('提线木偶', '是提线木偶')])).toBe(true)
  })
  it('拿着恶魔牌、挂“是疯子”的疯子算善良', () => {
    expect(isEvil(小恶魔, [mark('疯子', '是疯子')])).toBe(false)
  })
  it('说书人自己写的“是疯子”也算', () => {
    expect(isEvil(小恶魔, [stMark('是疯子')])).toBe(false)
  })
  it('疯子挂了“邪恶”标记算邪恶', () => {
    expect(isEvil(小恶魔, [mark('疯子', '是疯子'), stMark('邪恶')])).toBe(true)
  })
  it('拿着爪牙牌、挂“是炼金术士”的炼金术士算善良', () => {
    expect(isEvil(间谍, [mark('炼金术士', '是炼金术士')])).toBe(false)
    expect(isEvil(间谍, [stMark('是炼金术士')])).toBe(false)
  })
  it('炼金术士挂了“邪恶”标记算邪恶', () => {
    expect(isEvil(间谍, [mark('炼金术士', '是炼金术士'), stMark('邪恶')])).toBe(true)
  })
})

describe('firstNightInfo：首夜爪牙信息和恶魔信息', () => {
  // 1 洗衣妇 2 小恶魔 3 投毒者 4 间谍 5 厨师
  const basic = table([洗衣妇, 小恶魔, 投毒者, 间谍, 厨师])

  it('爪牙得知恶魔和其他爪牙', () => {
    const d = firstNightInfo('minion', basic)
    expect(textsBySeat(d)).toEqual({
      3: '恶魔是 2号\n你的爪牙同伴：4号',
      4: '恶魔是 2号\n你的爪牙同伴：3号',
    })
    expect(d.notes).toEqual([])
  })

  it('只有一个爪牙时不写同伴', () => {
    const d = firstNightInfo('minion', table([洗衣妇, 小恶魔, 投毒者, 厨师]))
    expect(textsBySeat(d)).toEqual({ 3: '恶魔是 2号' })
  })

  it('恶魔得知爪牙和三个不在场的角色', () => {
    const d = firstNightInfo('demon', basic)
    expect(textsBySeat(d)).toEqual({ 2: '你的爪牙：3号、4号\n不在场的角色：士兵、镇长、僧侣' })
  })

  it('还没选恶魔伪装时提醒', () => {
    const d = firstNightInfo('demon', { ...basic, bluffs: [defaultCharacter, defaultCharacter, defaultCharacter] })
    expect(textsBySeat(d)[2]).toBe('你的爪牙：3号、4号\n不在场的角色：（还没选恶魔伪装）')
  })

  it('没有爪牙时恶魔看到“没有”', () => {
    const d = firstNightInfo('demon', table([洗衣妇, 小恶魔, 厨师]))
    expect(textsBySeat(d)[2]).toBe('你的爪牙：没有\n不在场的角色：士兵、镇长、僧侣')
  })

  describe('提线木偶', () => {
    // 5 号拿着厨师牌，其实是提线木偶
    const t = table([洗衣妇, 小恶魔, 投毒者, 间谍, [厨师, mark('提线木偶', '是提线木偶')]])
    it('不收爪牙信息，也不出现在别的爪牙的同伴里', () => {
      expect(textsBySeat(firstNightInfo('minion', t))).toEqual({
        3: '恶魔是 2号\n你的爪牙同伴：4号',
        4: '恶魔是 2号\n你的爪牙同伴：3号',
      })
    })
    it('恶魔知道他是提线木偶', () => {
      const d = firstNightInfo('demon', t)
      expect(textsBySeat(d)[2]).toBe('你的爪牙：3号、4号、5号（提线木偶）\n不在场的角色：士兵、镇长、僧侣')
      expect(d.notes).toEqual(['提线木偶（5号）以为自己是善良的，不会收到爪牙信息，恶魔会看到他是提线木偶。'])
    })
  })

  describe('疯子', () => {
    // 1 号拿着小恶魔牌，其实是疯子；2 号是真恶魔
    const t = table([[小恶魔, mark('疯子', '是疯子')], 小恶魔, 投毒者, 厨师])
    it('疯子不算恶魔：爪牙只得知真恶魔', () => {
      const d = firstNightInfo('minion', t)
      expect(textsBySeat(d)).toEqual({ 3: '恶魔是 2号' })
      expect(d.notes).toEqual(['疯子（1号）不算恶魔，爪牙只会得知真恶魔。'])
    })
    it('真恶魔得知谁是疯子', () => {
      expect(textsBySeat(firstNightInfo('demon', t))[2]).toBe('你的爪牙：3号\n疯子：1号\n不在场的角色：士兵、镇长、僧侣')
    })
    it('疯子也有一条：格式和真恶魔一样，爪牙写真爪牙，伪装留空给说书人填', () => {
      const d = firstNightInfo('demon', t)
      expect(textsBySeat(d)[1]).toBe('你的爪牙：3号\n不在场的角色：')
      expect(hasBlankLine(textsBySeat(d)[1])).toBe(true)
      expect(d.notes).toEqual(['疯子（1号）以为自己是恶魔，也收一条恶魔信息，请填上给他的不在场角色，一般和真恶魔的不一样。真恶魔会得知谁是疯子。'])
    })
    it('疯子不会得知谁是疯子，也看不到真恶魔的伪装', () => {
      const text = textsBySeat(firstNightInfo('demon', t))[1]
      expect(text).not.toContain('疯子')
      expect(text).not.toContain('士兵')
    })
    it('罂粟种植者在场：真恶魔照样得知疯子，疯子那条只留伪装', () => {
      const d = firstNightInfo('demon', table([[小恶魔, mark('疯子', '是疯子')], 小恶魔, 投毒者, 罂粟种植者]))
      expect(textsBySeat(d)).toEqual({
        1: '不在场的角色：',
        2: '疯子：1号\n不在场的角色：士兵、镇长、僧侣',
      })
    })
    it('说书人手写的“是疯子”也算', () => {
      const d = firstNightInfo('demon', table([[小恶魔, stMark('是疯子')], 小恶魔, 投毒者]))
      expect(textsBySeat(d)[2]).toBe('你的爪牙：3号\n疯子：1号\n不在场的角色：士兵、镇长、僧侣')
    })
    it('没有疯子时恶魔信息里没有疯子这一行', () => {
      expect(textsBySeat(firstNightInfo('demon', table([小恶魔, 投毒者])))[1]).not.toContain('疯子')
    })
  })

  describe('hasBlankLine：有没填完的一行就不让发', () => {
    it('写到冒号就没了', () => {
      expect(hasBlankLine('你的爪牙：3号\n不在场的角色：')).toBe(true)
      expect(hasBlankLine('不在场的角色： ')).toBe(true)
    })
    it('填好了就可以发', () => {
      expect(hasBlankLine('你的爪牙：3号\n不在场的角色：士兵、镇长、僧侣')).toBe(false)
      expect(hasBlankLine('恶魔是 2号')).toBe(false)
    })
  })

  describe('罂粟种植者', () => {
    const t = table([罂粟种植者, 小恶魔, 投毒者, 间谍])
    it('活着时爪牙什么都不收', () => {
      const d = firstNightInfo('minion', t)
      expect(d.poppy).toBe(true)
      expect(d.items).toEqual([])
    })
    it('活着时恶魔只得知不在场的角色', () => {
      const d = firstNightInfo('demon', t)
      expect(textsBySeat(d)).toEqual({ 2: '不在场的角色：士兵、镇长、僧侣' })
      expect(d.notes).toEqual(['罂粟种植者在场：恶魔不知道爪牙是谁，只得知不在场的角色。'])
    })
    it('死了就照常', () => {
      const d = firstNightInfo('minion', { ...t, alive: [false, true, true, true] })
      expect(d.poppy).toBe(false)
      expect(d.items).toHaveLength(2)
    })
    it('没有记录活没活的座位算活着', () => {
      expect(firstNightInfo('minion', { ...t, alive: [] }).poppy).toBe(true)
    })
  })

  describe('拿着罂粟种植者、魔术师的牌，其实是酒鬼、提线木偶', () => {
    it('没有能力：恶魔、爪牙照常互相知道，名单里也没有多出来的人', () => {
      for (const real of ['酒鬼', '提线木偶']) {
        const t = table([[罂粟种植者, mark(real, `是${real}`)], 小恶魔, 投毒者, [魔术师, mark(real, `是${real}`)], 洗衣妇])
        const minion = firstNightInfo('minion', t)
        expect(minion.poppy).toBe(false)
        expect(textsBySeat(minion)[3]).toContain('恶魔是 2号')
        expect(textsBySeat(minion)[3]).not.toContain('4号')
        expect(textsBySeat(firstNightInfo('demon', t))[2]).toContain('3号')
      }
    })
    it('“是酒鬼”倒置了（暂不生效）就照旧算在场', () => {
      expect(firstNightInfo('minion', table([[罂粟种植者, { ...mark('酒鬼', '是酒鬼'), isReversed: true }], 小恶魔, 投毒者])).poppy).toBe(true)
    })
  })

  describe('魔术师', () => {
    // 5 号是魔术师
    const t = table([洗衣妇, 小恶魔, 投毒者, 间谍, 魔术师])
    it('爪牙看到的恶魔里多一个魔术师，按座位号排', () => {
      expect(textsBySeat(firstNightInfo('minion', t))[3]).toBe('恶魔是 2号、5号\n你的爪牙同伴：4号')
    })
    it('恶魔看到的爪牙里多一个魔术师', () => {
      const d = firstNightInfo('demon', t)
      expect(textsBySeat(d)[2]).toBe('你的爪牙：3号、4号、5号\n不在场的角色：士兵、镇长、僧侣')
      expect(d.notes).toEqual(['名单里已经加上魔术师（5号），按座位号排，看不出谁是魔术师。'])
    })
    it('魔术师坐在前面也按座位号排', () => {
      const d = firstNightInfo('demon', table([魔术师, 投毒者, 小恶魔]))
      expect(textsBySeat(d)[3]).toBe('你的爪牙：1号、2号\n不在场的角色：士兵、镇长、僧侣')
    })
    it('和罂粟种植者同时在场：大家都不知道，也不提醒魔术师', () => {
      const t2 = table([罂粟种植者, 小恶魔, 投毒者, 魔术师])
      expect(firstNightInfo('minion', t2).items).toEqual([])
      const d = firstNightInfo('demon', t2)
      expect(textsBySeat(d)[2]).toBe('不在场的角色：士兵、镇长、僧侣')
      expect(d.notes.some((n) => n.includes('魔术师'))).toBe(false)
    })
    it('魔术师和提线木偶同时在场', () => {
      const d = firstNightInfo('demon', table([魔术师, 小恶魔, 投毒者, [厨师, mark('提线木偶', '是提线木偶')]]))
      expect(textsBySeat(d)[2]).toBe('你的爪牙：1号、3号、4号（提线木偶）\n不在场的角色：士兵、镇长、僧侣')
    })
  })

  describe('炼金术士（拿着爪牙牌、挂“是炼金术士”）', () => {
    // 4 号拿着间谍牌，其实是善良的炼金术士
    const t = table([洗衣妇, 小恶魔, 投毒者, [间谍, mark('炼金术士', '是炼金术士')], 厨师])
    it('不收爪牙信息，也不算别的爪牙的同伴', () => {
      const d = firstNightInfo('minion', t)
      expect(textsBySeat(d)).toEqual({ 3: '恶魔是 2号' })
      expect(d.notes).toEqual(['炼金术士（4号）是善良的，没算进爪牙，不会收到爪牙信息。'])
    })
    it('恶魔的爪牙名单里没有他', () => {
      const d = firstNightInfo('demon', t)
      expect(textsBySeat(d)[2]).toBe('你的爪牙：3号\n不在场的角色：士兵、镇长、僧侣')
      expect(d.notes).toEqual(['炼金术士（4号）是善良的，没算进爪牙，恶魔不会看到他。'])
    })
    it('说书人自己写的“是炼金术士”也算', () => {
      const d = firstNightInfo('demon', table([小恶魔, [男爵, stMark('是炼金术士')]]))
      expect(textsBySeat(d)[1]).toBe('你的爪牙：没有\n不在场的角色：士兵、镇长、僧侣')
    })
    it('剧本里写的“炼金术师”（非官方译名）也认', () => {
      const d = firstNightInfo('demon', table([小恶魔, [男爵, stMark('是炼金术师')]]))
      expect(textsBySeat(d)[1]).toBe('你的爪牙：没有\n不在场的角色：士兵、镇长、僧侣')
    })
    it('直接拿着炼金术士牌的是镇民，本来就不算，也不提醒', () => {
      const d = firstNightInfo('demon', table([炼金术士, 小恶魔, 投毒者]))
      expect(textsBySeat(d)[2]).toBe('你的爪牙：3号\n不在场的角色：士兵、镇长、僧侣')
      expect(d.notes).toEqual([])
    })
  })

  describe('挂着“善良”标记的爪牙', () => {
    // 4 号拿着间谍牌，挂着“善良”
    const t = table([洗衣妇, 小恶魔, 投毒者, [间谍, stMark('善良')], 厨师])
    it('不收爪牙信息，也不算别的爪牙的同伴', () => {
      const d = firstNightInfo('minion', t)
      expect(textsBySeat(d)).toEqual({ 3: '恶魔是 2号' })
      expect(d.notes).toEqual(['4号挂着“善良”，没算进爪牙，不会收到爪牙信息。'])
    })
    it('恶魔的爪牙名单里没有他', () => {
      const d = firstNightInfo('demon', t)
      expect(textsBySeat(d)[2]).toBe('你的爪牙：3号\n不在场的角色：士兵、镇长、僧侣')
      expect(d.notes).toEqual(['4号挂着“善良”，没算进爪牙，恶魔不会看到他。'])
    })
    it('两个都挂着“善良”时恶魔看到“没有”', () => {
      const d = firstNightInfo('demon', table([小恶魔, [投毒者, stMark('善良')], [间谍, stMark('善良')]]))
      expect(textsBySeat(d)[1]).toBe('你的爪牙：没有\n不在场的角色：士兵、镇长、僧侣')
      expect(d.notes).toEqual(['2号、3号挂着“善良”，没算进爪牙，恶魔不会看到他们。'])
    })
  })

  it('其他人身上和这些角色有关的标记不影响（比如共情者旁边的“是提线木偶”以外的标记）', () => {
    const d = firstNightInfo('minion', table([[共情者, mark('投毒者', '中毒')], 小恶魔, 投毒者]))
    expect(textsBySeat(d)).toEqual({ 3: '恶魔是 2号' })
  })
})

describe('shareableStatus：夜里的死亡天亮后才同步', () => {
  const alive = [true, false, true]
  const deadVote = [true, true, true]
  it('第一夜和之后的夜晚不同步', () => {
    expect(shareableStatus(1, alive, deadVote)).toBeNull()
    expect(shareableStatus(3, alive, deadVote)).toBeNull()
  })
  it('白天和配版时同步', () => {
    expect(shareableStatus(2, alive, deadVote)).toEqual({ alive, deadVote })
    expect(shareableStatus(0, alive, deadVote)).toEqual({ alive, deadVote })
  })
})

describe('旅行者', () => {
  const log = (type: number, playerNumbers: number[] = [], playerCharacters: string[] = []): GameLogEntry => ({
    id: String(Math.random()), timestamp: 0, message: '', messager: 0, source: '', type, characterName: '',
    logText: '', audioURL: '', playerNumbers, playerCharacters, playerTeams: [],
  })
  const state = (players: Character[], states: Reminder[][] = [], allLogs: GameLogEntry[] = []) => ({
    travelers: [替罪羊], characters: [], playableCharacters: [], playersAssignedCharacters: players,
    playersStates: players.map((_, i) => states[i] ?? []), allLogs,
  })

  describe('isTravelerSeat：算不算旅行者', () => {
    it('牌是旅行者', () => {
      expect(isTravelerSeat(state([洗衣妇, 替罪羊]), 1)).toBe(true)
    })
    it('拿着别的牌，挂着“是替罪羊”', () => {
      expect(isTravelerSeat(state([投毒者], [[stMark('是替罪羊')]]), 0)).toBe(true)
      expect(isTravelerSeat(state([投毒者], [[mark('替罪羊', '是替罪羊')]]), 0)).toBe(true)
    })
    it('普通角色不算', () => {
      expect(isTravelerSeat(state([洗衣妇]), 0)).toBe(false)
    })
    it('“是某某”的某某不是旅行者就不算', () => {
      expect(isTravelerSeat(state([厨师], [[mark('提线木偶', '是提线木偶')]]), 0)).toBe(false)
    })
    it('座位号超出范围', () => {
      expect(isTravelerSeat(state([洗衣妇]), 5)).toBe(false)
    })
  })

  describe('死了以后有没有死人票：只有因为流放（票数过半）死的旅行者没有', () => {
    // 1 洗衣妇 2 替罪羊 3 厨师 4 共情者：4 个玩家，流放要 2 票
    const players = [洗衣妇, 替罪羊, 厨师, 共情者]
    /** 提名记录（谁提名谁，座位号从 1 开始）和紧跟着的投票记录（投票的人的角色名，“负”是负票，“说”是说书人票） */
    const nominate = (by: number, target: number, voters: string[]) => [log(4, [by, target]), log(5, [], voters)]
    const day = (gameState: number, allLogs: GameLogEntry[]) => ({ ...state(players, [], allLogs), gameState })
    const today = [log(9), log(10)]

    it('旅行者今天被流放（票数过半）死了，没有死人票', () => {
      const s = day(2, [...today, ...nominate(1, 2, ['洗衣妇', '厨师'])])
      expect(exiledToday(s, 1)).toBe(true)
      expect(noDeathVoteOnDeath(s, 1)).toBe(true)
    })
    it('说书人票也算一票', () => {
      expect(noDeathVoteOnDeath(day(2, [...today, ...nominate(1, 2, ['说', '洗衣妇'])]), 1)).toBe(true)
    })
    it('票数不够没流放成，白天因为别的原因死了，还有死人票', () => {
      expect(noDeathVoteOnDeath(day(2, [...today, ...nominate(1, 2, ['洗衣妇'])]), 1)).toBe(false)
    })
    it('负票要减掉：2 票加 1 张负票不够', () => {
      expect(noDeathVoteOnDeath(day(2, [...today, ...nominate(1, 2, ['洗衣妇', '厨师', '负'])]), 1)).toBe(false)
    })
    it('今天没被提名，白天死了（比如被女巫诅咒后发起提名），还有死人票', () => {
      expect(noDeathVoteOnDeath(day(2, [...today, log(4, [2, 3])]), 1)).toBe(false)
    })
    it('白天被流放成了，但到了夜里才死，还有死人票', () => {
      expect(noDeathVoteOnDeath(day(3, [...today, ...nominate(1, 2, ['洗衣妇', '厨师']), log(11)]), 1)).toBe(false)
    })
    it('昨天被流放过，今天白天死了，还有死人票', () => {
      expect(noDeathVoteOnDeath(day(2, [...today, ...nominate(1, 2, ['洗衣妇', '厨师']), log(11), log(10)]), 1)).toBe(false)
    })
    it('同一天别人的提名不影响他', () => {
      const s = day(2, [...today, ...nominate(1, 2, ['洗衣妇', '厨师']), ...nominate(3, 4, ['洗衣妇'])])
      expect(noDeathVoteOnDeath(s, 1)).toBe(true)
      expect(noDeathVoteOnDeath(s, 3)).toBe(false)
    })
    it('普通玩家被处决死了，还有死人票', () => {
      expect(noDeathVoteOnDeath(day(2, [...today, ...nominate(2, 1, ['洗衣妇', '厨师', '共情者'])]), 0)).toBe(false)
    })
    it('第一夜（还没有白天）死了，还有死人票', () => {
      expect(noDeathVoteOnDeath(day(1, [log(9)]), 1)).toBe(false)
    })
  })

  describe('投票后用掉死人票', () => {
    // 3 个座位，2 号死了
    const alive = [true, false, true]
    it('死人投了票就用掉死人票，活人不受影响', () => {
      expect(deathVotesAfterVote([true, true, true], alive, [0, 1], false)).toEqual([true, false, true])
    })
    it('流放旅行者时不消耗死人票', () => {
      expect(deathVotesAfterVote([true, true, true], alive, [0, 1], true)).toEqual([true, true, true])
    })
    it('说书人、正负票（超出座位数的）不管', () => {
      expect(deathVotesAfterVote([true, true, true], alive, [21, 22], false)).toEqual([true, true, true])
    })
    it('不改原来的数组', () => {
      const before = [true, true, true]
      deathVotesAfterVote(before, alive, [1], false)
      expect(before).toEqual([true, true, true])
    })
  })
})

describe('真实身份（记战绩用）', () => {
  const names = new Set(['洗衣妇', '酒鬼', '提线木偶', '疯子', '小恶魔', '红唇女郎', '学徒'])
  it('挂着“是酒鬼”的镇民是酒鬼', () => {
    expect(trueRoleName(char('洗衣妇', 'townsfolk'), [makeReminder('酒鬼', '是酒鬼', 1, true)], names)).toBe('酒鬼')
  })
  it('说书人手写的“是某某”也算', () => {
    expect(trueRoleName(char('小恶魔', 'demon'), [makeReminder('说书人', '是疯子')], names)).toBe('疯子')
  })
  it('角色自己放的同名标记也算（拿着镇民牌的双生花），有人拿着那张牌时不算', () => {
    const all = new Set([...names, '双生花'])
    expect(trueRoleName(char('洗衣妇', 'townsfolk'), [makeReminder('双生花', '双生花', 2, true)], all, new Set(['洗衣妇']))).toBe('双生花')
    expect(trueRoleName(char('洗衣妇', 'townsfolk'), [makeReminder('双生花', '双生花', 2, true)], all, new Set(['洗衣妇', '双生花']))).toBe('洗衣妇')
    expect(isEvil(char('洗衣妇', 'townsfolk'), [], 'minion')).toBe(true)
  })
  it('“是恶魔”这类不是角色名的标记不算', () => {
    expect(trueRoleName(char('红唇女郎', 'minion'), [makeReminder('红唇女郎', '是恶魔', 2, true)], names)).toBe('红唇女郎')
  })
  it('没有标记就是手里的牌', () => {
    expect(trueRoleName(char('洗衣妇', 'townsfolk'), [makeReminder('投毒者', '中毒')], names)).toBe('洗衣妇')
  })
  it('复盘、时间线上的座位显示真实身份：按存档里的标记现算，或者用结束游戏时算好的', () => {
    const drunk = { ...char('酒鬼', 'outsider'), imageURL: 'drunk.png' }
    const game = {
      playableCharacters: [洗衣妇, 厨师, drunk], travelers: [], characters: [],
      playersAssignedCharacters: [洗衣妇, 厨师], playersStates: [[makeReminder('酒鬼', '是酒鬼', 1, true)], []],
    } as unknown as GameSaveData
    const shown = withTrueRoles(game).playersAssignedCharacters
    expect(shown.map((c) => [c.name, c.team, c.imageURL])).toEqual([['酒鬼', 'outsider', 'drunk.png'], ['厨师', 'townsfolk', '']])
    // 战绩里存的复盘精简过，没有标记和剧本角色，只有结束游戏时算好的 roles
    const slim = { playersAssignedCharacters: [洗衣妇, 厨师] } as unknown as GameSaveData
    expect(withTrueRoles(slim, [{ name: '酒鬼', team: 'outsider', icon: 'drunk.png' }, { name: '厨师' }]).playersAssignedCharacters[0]).toMatchObject({ name: '酒鬼', team: 'outsider', imageURL: 'drunk.png' })
    // 没有要换的就原样返回
    expect(withTrueRoles(slim)).toBe(slim)
  })
})

describe('英文剧本：按官方 id 和英文标记认角色', () => {
  const en = (id: string, name: string, team: string): Character => ({ ...defaultCharacter, id, name, team })
  const imp = en('imp', 'Imp', 'demon')
  const poisoner = en('poisoner', 'Poisoner', 'minion')
  const spy = en('spy', 'Spy', 'minion')
  const chef = en('chef', 'Chef', 'townsfolk')
  const washer = en('washerwoman', 'Washerwoman', 'townsfolk')
  const poppy = en('poppygrower', 'Poppy Grower', 'townsfolk')

  it('拿着镇民牌、挂官方的 "Is The Drunk" 是酒鬼', () => {
    expect(seatIs(chef, [mark('Drunk', 'Is The Drunk')], '酒鬼')).toBe(true)
    expect(seatIs(chef, [], '酒鬼')).toBe(false)
  })
  it('说书人手写的 "is the lunatic" 也认，大小写不管', () => {
    expect(seatIs(imp, [stMark('is the lunatic')], '疯子')).toBe(true)
  })
  it('提线木偶是邪恶，挂 Good 的爪牙是善良，挂 Evil 的镇民是邪恶', () => {
    expect(isEvil(chef, [mark('Marionette', 'Is The Marionette')])).toBe(true)
    expect(isEvil(poisoner, [stMark('Good')])).toBe(false)
    expect(isEvil(washer, [stMark('Evil')])).toBe(true)
    expect(isEvil(washer, [])).toBe(false)
  })
  it('罂粟种植者按 id 认：爪牙不收信息', () => {
    expect(firstNightInfo('minion', table([poppy, imp, poisoner, spy])).items).toEqual([])
  })
  it('疯子拿着恶魔牌：爪牙只得知真恶魔', () => {
    const d = firstNightInfo('minion', table([[imp, stMark('Is The Lunatic')], imp, poisoner, chef]))
    expect(textsBySeat(d)[3]).toBe('恶魔是 2号')
  })
  it('战绩里的真实角色认英文标记', () => {
    expect(trueRoleName(chef, [mark('Drunk', 'Is The Drunk')], new Set(['Chef', 'Drunk']))).toBe('Drunk')
  })
})

describe('“善良”“邪恶”标记不是角色', () => {
  const card = (name: string, team: string) => ({ name, team, imageURL: `${name}.png` }) as unknown as Character
  const tag = (from: string, effect: string) => ({ from, effect }) as unknown as Reminder
  const chars = [card('政客', 'outsider'), card('小恶魔', 'demon'), card('酒鬼', 'outsider'), card('善良', 'misc'), card('邪恶', 'misc'), card('爪牙', 'misc'), card('恶魔', 'misc')]
  const table = (states: Reminder[][]) => ({ playableCharacters: chars, travelers: [], characters: chars, playersAssignedCharacters: [card('政客', 'outsider'), card('小恶魔', 'demon')], playersStates: states }) as unknown as GameSaveData
  it('挂着“邪恶”的政客还是政客，算邪恶；“是酒鬼”照旧认', () => {
    expect(rolesOf(table([[tag('邪恶', '邪恶')], [tag('善良', '善良')]]))).toMatchObject([{ name: '政客', team: 'outsider', evil: true }, { name: '小恶魔', team: 'demon', evil: false }])
    expect(rolesOf(table([[tag('邪恶', '邪恶'), tag('酒鬼', '是酒鬼')], []]))[0]).toMatchObject({ name: '酒鬼', evil: true })
    expect(rolesOf(table([[tag('', '是恶魔')], []]))[0].name).toBe('政客')
  })
  it('以前存下的真实身份写着“邪恶”的，显示手上那张牌', () => {
    const g = withTrueRoles(table([[], []]), [{ name: '邪恶', team: 'misc', icon: '邪恶.png' }, { name: '小恶魔', team: 'demon' }])
    expect(g.playersAssignedCharacters[0]).toMatchObject({ name: '政客', team: 'outsider', imageURL: '政客.png' })
  })
  it('标记写的是哪边：战绩和判胜负认法一样', () => {
    expect(['善良', '邪恶', '变成邪恶', '转为善良阵营', 'Good', 'Turns Evil', '唤醒邪恶', '善良被处决', '不会变成邪恶', '中毒'].map(sideOf))
      .toEqual(['good', 'evil', 'evil', 'good', 'good', 'evil', null, null, null, null])
  })
})

describe('倒置（暂不生效）的标记不算阵营和真实身份（2026-12-22 用户定的）', () => {
  const off = (r: Reminder): Reminder => ({ ...r, isReversed: true })
  it('倒置的“善良”“邪恶”', () => {
    expect(isEvil(洗衣妇, [stMark('邪恶')])).toBe(true)
    expect(isEvil(洗衣妇, [off(stMark('邪恶'))])).toBe(false)
    expect(isEvil(投毒者, [off(stMark('善良'))])).toBe(true)
    // 倒置了一个，另一个还在
    expect(isEvil(洗衣妇, [off(stMark('邪恶')), stMark('邪恶')])).toBe(true)
  })
  it('倒置的“是某某”', () => {
    const names = new Set(['洗衣妇', '酒鬼', '疯子', '小恶魔'])
    expect(trueRoleName(洗衣妇, [off(mark('酒鬼', '是酒鬼'))], names)).toBe('洗衣妇')
    expect(seatIs(洗衣妇, [off(mark('提线木偶', '是提线木偶'))], '提线木偶')).toBe(false)
    expect(isEvil(洗衣妇, [off(mark('提线木偶', '是提线木偶'))])).toBe(false)
    expect(isEvil(小恶魔, [off(mark('疯子', '是疯子'))])).toBe(true)
    expect(isTravelerSeat({ travelers: [替罪羊], characters: [], playableCharacters: [], playersAssignedCharacters: [洗衣妇], playersStates: [[off(stMark('是替罪羊'))]] }, 0)).toBe(false)
  })
})
