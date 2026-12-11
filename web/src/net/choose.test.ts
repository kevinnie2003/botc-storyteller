import { describe, expect, it } from 'vitest'
import { abilityMarks, chooseResult, chooseStatus, chooseWhat, guessMarks, isTextChoose } from './choose'
import type { RoomMessage } from './protocol'

describe('让他选：选好后放什么标记', () => {
  it('选好人后放哪个标记：中文看夜晚提示里“标记那名玩家…”，放在自己身上的不算', () => {
    const zh = (name: string, reminder: string, effects: string[]) => guessMarks({ id: '1_1', name }, reminder, effects)
    expect(zh('投毒者', '让投毒者选择一名玩家。标记那名玩家中毒。', ['中毒'])).toEqual([{ effect: '中毒' }])
    // 旅店老板：两个人都不会死亡，醉酒只放其中一人
    expect(zh('旅店老板', '让旅店老板选择两名玩家。标记这两名玩家不会死亡，并标记其中一人醉酒。', ['不会死亡', '醉酒'])).toEqual([{ effect: '不会死亡' }, { effect: '醉酒', one: true }])
    expect(zh('水手', '让水手选择一名存活玩家。标记那名玩家或水手醉酒。', ['醉酒'])).toEqual([{ effect: '醉酒' }])
    expect(zh('赌徒', '让赌徒选择一名玩家和一个角色。如果赌徒猜错了，标记赌徒死亡。', ['死亡'])).toEqual([])
    expect(zh('占卜师', '让占卜师选择两名玩家。对他点头或摇头。', ['干扰项'])).toEqual([])
    expect(zh('沙巴洛斯', '上一夜被沙巴洛斯选择且当前已死亡的玩家之一可能被反刍，如果被反刍，标记那名玩家被复活。让沙巴洛斯选择两名玩家。标记这两名玩家死亡。', ['死亡', '复活'])).toEqual([{ effect: '死亡' }])
    expect(zh('教授', '教授可以选择一名死亡玩家。如果他这么做了，标记教授失去能力，然后如果那名玩家是镇民，标记那名玩家被复活。', ['复活', '失去能力'])).toEqual([{ effect: '复活' }])
    expect(zh('学徒', '对学徒展示一个镇民或爪牙标记。在魔典中，用那个角色标记代替学徒标记，并在一旁标识该玩家是学徒。', ['是学徒'])).toEqual([])
  })

  it('官方角色按 id 查表（英文官方提示不写放什么标记）：按顺序的、其中一人的、首夜不一样的', () => {
    const en = (id: string, effects: string[], first = false) => guessMarks({ id, name: id }, 'chooses a player.', effects, first)
    expect(en('poisoner', ['Poisoned'])).toEqual([{ effect: 'Poisoned' }])
    expect(en('innkeeper', ['Safe', 'Safe', 'Drunk'])).toEqual([{ effect: 'Safe' }, { effect: 'Drunk', one: true }])
    expect(en('harpy', ['Mad', '2nd'])).toEqual([{ effect: 'Mad', pick: 0 }, { effect: '2nd', pick: 1 }])
    expect(en('alhadikhia', ['1', '2', '3'])).toEqual([{ effect: '1', pick: 0 }, { effect: '2', pick: 1 }, { effect: '3', pick: 2 }])
    expect(en('lleech', ['Dead', 'Poisoned'])).toEqual([{ effect: 'Dead' }])
    expect(en('lleech', ['Dead', 'Poisoned'], true)).toEqual([{ effect: 'Poisoned' }])
    expect(en('fortuneteller', ['Red Herring'])).toEqual([])
    expect(en('gambler', ['Dead'])).toEqual([])
    // 英文名也认；中文剧本拿官方 id 但标记是中文的：对不上就看提示文字
    expect(guessMarks({ name: "Devil's Advocate" }, '', ['Survives Execution'])).toEqual([{ effect: 'Survives Execution' }])
    expect(guessMarks({ id: 'poisoner', name: '投毒者' }, '让投毒者选择一名玩家。标记那名玩家中毒。', ['中毒'])).toEqual([{ effect: '中毒' }])
  })
})

describe('让他选：怎么写', () => {
  it('要选什么', () => {
    expect(chooseWhat({ count: 3, fewer: true })).toBe('最多 3 名玩家')
    expect(chooseWhat({ count: 20, fewer: true })).toBe('任意名玩家')
    expect(chooseWhat({ count: 1, roles: 4, fewer: true })).toBe('1 名玩家、最多 4 个角色')
    expect(chooseWhat({ count: 1, roles: 1 })).toBe('1 名玩家、1 个角色')
    expect(chooseWhat({ count: 0, roles: 1 })).toBe('1 个角色')
    expect(chooseWhat({ count: 2 })).toBe('2 名玩家')
    expect(chooseWhat({})).toBe('1 名玩家')
  })

  it('结果按点的顺序写，角色跟在座位后面，附言写最后；不发动就写不发动', () => {
    expect(chooseResult({ picks: [2, 0], rolePicks: ['小恶魔'] })).toBe('3号、1号、小恶魔')
    expect(chooseResult({ picks: [], rolePicks: ['僧侣'], reply: '先试试' })).toBe('僧侣，附言：先试试')
    expect(chooseResult({ picks: [], skipped: true })).toBe('这次不发动')
    expect(chooseResult({ picks: [] })).toBe('没有人')
  })

  it('人和角色都不选就是只打字回答：说书人看到的是“回复：…”', () => {
    const base: RoomMessage = { id: 'x', seat: 0, kind: 'choose', text: '', phase: '', sentAt: 0, count: 0 }
    expect(isTextChoose(base)).toBe(true)
    expect(isTextChoose({ count: 0, roles: 1 })).toBe(false)
    expect(isTextChoose({})).toBe(false)
    expect(chooseStatus({ ...base, picks: [], reply: '我猜我是厨师' })).toBe('回复：我猜我是厨师')
    expect(chooseStatus({ ...base, picks: [], skipped: true })).toBe('这次不发动')
    expect(chooseStatus({ ...base, count: 1, picks: [3], reply: '先看看' })).toBe('选了 4号，附言：先看看')
  })
})

describe('从能力原文认标记（剧本没写标记）', () => {
  it('恶魔杀人、投毒者、痢蛭首夜和之后不同', () => {
    const lleech = '每个夜晚*，你要选择一名玩家：他死亡。在你的首个夜晚，你要选择一名存活的玩家：他中毒，只有当他处于死亡状态时你才会立即死亡。'
    expect(abilityMarks(lleech)).toEqual(['死亡'])
    expect(abilityMarks(lleech, true)).toEqual(['中毒'])
    const wuchang = '每个夜晚*，你要选择一名玩家：他死亡。在首个夜晚，你要选择一名其他玩家：他得知无常在场且在第三个黎明变成邪恶的无常。[-1爪牙]'
    expect(abilityMarks(wuchang)).toEqual(['死亡'])
    expect(abilityMarks(wuchang, true)).toEqual([])
    expect(abilityMarks('每个夜晚，你要选择一名玩家：他在当晚和明天白天中毒。', true)).toEqual(['中毒'])
    expect(abilityMarks('每个夜晚*，你要选择两名玩家：他们死亡。')).toEqual(['死亡'])
    expect(abilityMarks('Each night*, choose a player: they die. If you kill yourself this way, a Minion becomes the Imp.')).toEqual(['Dead'])
    expect(abilityMarks('Each night, choose a player: they are poisoned tonight and tomorrow day.')).toEqual(['Poisoned'])
  })
  it('“如果……”和不放在被选的人身上的不认', () => {
    expect(abilityMarks('每个夜晚，你要选择一名玩家：如果你选中了恶魔，你和他交换角色和阵营，然后他中毒。')).toEqual([])
    expect(abilityMarks('每个夜晚，你要选择一名存活的玩家：你或他之一会醉酒直到下个黄昏。')).toEqual([])
    expect(abilityMarks('每个夜晚*，你要选择一名玩家：他在当晚不会被恶魔杀害。')).toEqual([])
  })
})
