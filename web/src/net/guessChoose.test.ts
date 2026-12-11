import { describe, expect, it } from 'vitest'
import { ANY_COUNT } from './choose'
import { guessChoose } from './guessChoose'

describe('让他选：按能力预先选好', () => {
  it('麻脸巫婆、洗脑师：一名玩家和一个角色；洗脑师只能选善良角色', () => {
    expect(guessChoose('每个夜晚*，你要选择一名玩家和一个角色，如果该角色不在场，他变成该角色。', '')).toMatchObject({ count: 1, roles: 1, roleTeams: undefined, canSkip: false })
    expect(guessChoose('每个夜晚，你要选择一名玩家和一个善良角色，他明天白天和夜晚需要“疯狂”地证明自己是这个角色。', '')).toMatchObject({ count: 1, roles: 1, roleTeams: ['townsfolk', 'outsider'] })
    expect(guessChoose('每个夜晚*，你要选择一名玩家和一个外来者角色：如果该角色不在场，他变成该角色。如果他是该角色，他死亡。[-1或+1外来者]', '凯选择一名玩家和一个外来者角色：如果该角色不在场，该玩家变成该角色；如果他正是该角色，他死亡。')).toMatchObject({ count: 1, roles: 1, roleTeams: ['outsider'] })
    expect(guessChoose('Each night*, choose a player & an outsider character: if not in play, they become it.', '')).toMatchObject({ count: 1, roles: 1, roleTeams: ['outsider'] })
    expect(guessChoose('Each night, choose a player & a good character: they are "mad" they are this character tomorrow, or might be executed.', '')).toMatchObject({ count: 1, roles: 1, roleTeams: ['townsfolk', 'outsider'] })
  })

  it('哲学家：只选角色，可以不发动', () => {
    expect(guessChoose('每局游戏限一次，你可以在夜晚时选择一个善良角色：你获得该角色的能力。如果这个角色在场，他醉酒。', '')).toMatchObject({ count: 0, roles: 1, roleTeams: ['townsfolk', 'outsider'], canSkip: true })
    expect(guessChoose('Once per game, at night, choose a good character: gain that ability. If this character is in play, they are drunk.', '')).toMatchObject({ count: 0, roles: 1, canSkip: true })
  })

  it('赌徒猜角色算选角色；守鸦人“得知他的角色”不算', () => {
    expect(guessChoose('每个夜晚*，你要选择一名玩家并猜测他的角色：如果你猜错了，你会死亡。', '')).toMatchObject({ count: 1, roles: 1 })
    expect(guessChoose('每个夜晚*，你要选择一名玩家并猜测该玩家的角色：如果你猜错了，你会死亡。', '')).toMatchObject({ count: 1, roles: 1 })
    expect(guessChoose('如果你在夜晚死亡，你会被唤醒并选择一名玩家：你会得知他的角色。', '')).toMatchObject({ count: 1, roles: 0 })
  })

  it('管家、僧侣不能选自己；占卜师选两个人', () => {
    expect(guessChoose('每个夜晚，你要选择除你以外的一名玩家：明天白天，只有他投票时你才能投票。', '')).toMatchObject({ count: 1, roles: 0, notSelf: true })
    expect(guessChoose('Each night*, choose a player (not yourself): they are safe from the Demon tonight.', '')).toMatchObject({ count: 1, notSelf: true })
    expect(guessChoose('每个夜晚，你要选择两名玩家：你会得知他们之中是否有恶魔。', '')).toMatchObject({ count: 2, roles: 0, notSelf: false })
    expect(guessChoose('', 'The Fortune Teller points to two players.')).toMatchObject({ count: 2 })
  })

  it('能力里写了几名就按能力，提示里别的“两名”“三名”不算', () => {
    // 流莺：提示里“两名玩家是否会一起死去”；珀：提示里“三名”是上次没选时
    expect(guessChoose('每个夜晚*，你要选择一名存活的玩家：如果他同意，你会得知他的角色，但是你们两个可能同时死亡。', '流莺选择一名玩家，将其唤醒，那名玩家选择同意或拒绝。如果同意，将他的角色标记展示给流莺看。然后说书人可以决定两名玩家是否会一起死去。')).toMatchObject({ count: 1, roles: 0, aliveOnly: true })
    expect(guessChoose('每个夜晚*，你可以选择一名玩家：他死亡。如果你上次选择时没有选择任何玩家，当晚你要选择三名玩家：他们死亡。', '珀可以选择一名玩家；或如果上一次他被唤醒时未做选择，让他选择三名玩家。')).toMatchObject({ count: 1, canSkip: true })
    expect(guessChoose('每个夜晚，你要选择除你以外的两名存活的玩家：你会得知他们中有几人在当晚因其自身能力而被唤醒。', '')).toMatchObject({ count: 2, notSelf: true, aliveOnly: true })
    expect(guessChoose("Each night, choose a living player (different to last night): if executed tomorrow, they don't die.", '')).toMatchObject({ count: 1, aliveOnly: true })
  })

  it('教授、集骨者只能选死了的；驱魔人、魔鬼代言人不能选上一晚选过的', () => {
    expect(guessChoose('每局游戏限一次，在夜晚时*，你可以选择一名死亡的玩家：如果他是镇民，你会将他起死回生。', '')).toMatchObject({ count: 1, deadOnly: true, aliveOnly: false, canSkip: true })
    expect(guessChoose('Once per game, at night*, choose a dead player: they regain their ability until dusk.', '')).toMatchObject({ deadOnly: true })
    expect(guessChoose('每个夜晚*，你要选择一名玩家（与上个夜晚不同）：如果你选中了恶魔，他会得知你是驱魔人，但他当晚不会因其自身能力而被唤醒。', '')).toMatchObject({ count: 1, notLast: true, deadOnly: false })
    expect(guessChoose("Each night, choose a living player (different to last night): if executed tomorrow, they don't die.", '')).toMatchObject({ aliveOnly: true, notLast: true })
    expect(guessChoose('每个夜晚，你要选择一名玩家：他在当晚和明天白天中毒。', '')).toMatchObject({ notLast: false, deadOnly: false })
    expect(guessChoose('Each night, choose a player: if you nominate & execute them, their team loses. All players know if you choose a new player.', 'The Fearmonger chooses a player. If the target is different to last night, announce that the Fearmonger has chosen a player.')).toMatchObject({ notLast: false })
  })

  it('写了几个就猜几个：三个、四个角色，四名玩家', () => {
    expect(guessChoose('每个夜晚，你要选择四个角色：你会得知其中有几个在场。', '')).toMatchObject({ count: 0, roles: 4 })
    expect(guessChoose('首个夜晚，你要选择4个不同的善良角色。', '')).toMatchObject({ count: 0, roles: 4, roleTeams: ['townsfolk', 'outsider'] })
    expect(guessChoose('每个夜晚*，你要选择一名玩家和三个角色。', '')).toMatchObject({ count: 1, roles: 3 })
    expect(guessChoose('每个夜晚，你要选择四名玩家：你会得知他们中有几名是邪恶的。', '')).toMatchObject({ count: 4, roles: 0 })
    expect(guessChoose('Each night, choose a player & two characters: something happens.', '')).toMatchObject({ count: 1, roles: 2 })
    expect(guessChoose('Each night, choose four players.', '')).toMatchObject({ count: 4, roles: 0 })
  })

  it('萨满：四个不同类型的角色，可以不发动', () => {
    expect(guessChoose('每局游戏限一次，在夜晚时*，你可以选择四个不同类型的角色：对每个不在场的角色，一名同类型的玩家会变成该角色。', '唤醒萨满，他可以选择四个不同类型的角色；不在场者由一名同类型玩家变成。'))
      .toMatchObject({ count: 0, roles: 4, roleTeams: undefined, oneEach: true, fewer: false, canSkip: true })
    expect(guessChoose('在你的首个夜晚，你要选择每种角色类型的各一个角色：你会得知其中不在场的角色数量。', '', true)).toMatchObject({ count: 0, roles: 4, oneEach: true, canSkip: false })
    expect(guessChoose('每个夜晚，你要选择四个不同的角色：', '')).toMatchObject({ roles: 4, oneEach: false })
    expect(guessChoose('每个夜晚*，你要选择两个善良角色：', '')).toMatchObject({ roles: 2, oneEach: false })
  })

  it('换个说法也认：善良身份、一对玩家、是或否', () => {
    expect(guessChoose('整局游戏限一次，夜晚，选择一个善良身份，获取他的技能，如果有玩家为该身份，他醉酒。', '', true)).toMatchObject({ count: 0, roles: 1, roleTeams: ['townsfolk', 'outsider'], canSkip: true })
    expect(guessChoose('每个夜晚，你要选择一对邻座的其他玩家：你会得知他们之中是否有爪牙。', '')).toMatchObject({ count: 2, notSelf: true })
    expect(guessChoose('每个夜晚，你要选择是或否：如果选择是，王得知的数字会+1。', '')).toMatchObject({ count: 0, roles: 0, withNote: true, canSkip: false })
  })

  it('选四个角色的各种写法', () => {
    for (const a of ['每个夜晚，你要选择四个角色：', '每个夜晚，你要选择四种角色：', '每个夜晚，你要选择镇民、外来者、爪牙、恶魔角色各一个：', '每个夜晚，你要选择一个镇民、一个外来者、一个爪牙和一个恶魔角色：', '每个夜晚，你要宣布四个角色：', 'Each night, choose a Townsfolk, Outsider, Minion & Demon character: one is drunk.']) {
      expect(guessChoose(a, ''), a).toMatchObject({ count: 0, roles: 4, roleTeams: undefined, fewer: false, canSkip: false })
    }
    expect(guessChoose('每个夜晚，你要猜测四名玩家的角色：', '')).toMatchObject({ count: 4, roles: 4 })
  })

  it('理发师“交换角色”不算选角色；侍臣只选角色', () => {
    expect(guessChoose('如果你死亡，在当晚恶魔可以选择两名玩家（不能选择其他恶魔）交换角色。', '')).toMatchObject({ count: 2, roles: 0 })
    expect(guessChoose('If you died today or tonight, the Demon may choose 2 players (not another Demon) to swap characters.', '')).toMatchObject({ count: 2, roles: 0 })
    expect(guessChoose('每局游戏限一次，在夜晚时，你可以选择一个角色：如果该角色在场，该角色之一从当晚开始醉酒三天三夜。', '')).toMatchObject({ count: 0, roles: 1, canSkip: true })
  })

  it('“要”必须选，“可以”能不发动；没写要也没写可以的，每局限一次算能不发动', () => {
    expect(guessChoose('每个夜晚*，你要选择一名玩家：他死亡。', '')).toMatchObject({ count: 1, canSkip: false })
    expect(guessChoose('每个夜晚*，你可以选择一名玩家：他死亡。', '')).toMatchObject({ count: 1, canSkip: true })
    expect(guessChoose('每局游戏限一次，在夜晚时，你要选择一个非恶魔的角色：如果这个角色在场，你会得知他。', '')).toMatchObject({ count: 0, roles: 1, canSkip: false, roleTeams: ['townsfolk', 'outsider', 'minion'] })
    expect(guessChoose('每局游戏限一次，在夜晚时*，选择一名玩家。如果他是恶魔，你死亡。', '')).toMatchObject({ count: 1, canSkip: true })
    expect(guessChoose('每个夜晚，选择一名其他玩家，你得知一个善良身份与一个邪恶身份，其中一个是他的真实身份。', '')).toMatchObject({ count: 1, notSelf: true, canSkip: false })
  })

  it('至多、任意、一到两名可以少选；写死几名的要选满', () => {
    expect(guessChoose('每个夜晚，你要选择至多三名玩家：你会得知今晚是否有邪恶玩家选择了他们。', '', true)).toMatchObject({ count: 3, fewer: true })
    expect(guessChoose('每个夜晚，你可以选择一到两名玩家：他们知道自己被猴选中。', '')).toMatchObject({ count: 2, fewer: true, canSkip: true })
    expect(guessChoose('每个夜晚*，你要选择任意名玩家：如果他们之中有多于一名邪恶玩家，你死亡。', '')).toMatchObject({ count: ANY_COUNT, fewer: true })
    expect(guessChoose('每个夜晚*，你要选择至少三名其他玩家，如果他们均是善良的，你死亡。', '')).toMatchObject({ count: ANY_COUNT, fewer: true, notSelf: true })
    expect(guessChoose('每个夜晚*，你可以选择三名玩家（所有玩家会得知你选择了谁）', '')).toMatchObject({ count: 3, fewer: false })
    expect(guessChoose('每局游戏限一次，在夜晚时，你可以选择最多五个角色：你会得知与你选择的在场邪恶角色相邻的玩家。', '')).toMatchObject({ count: 0, roles: 5, fewer: true })
  })

  it('其他玩家、没选过的、死了的', () => {
    expect(guessChoose('每个夜晚，你要选择一名你未选择过的其他存活玩家，他要选择是否打开宝箱：如果他选择否，他中毒。', '')).toMatchObject({ count: 1, notSelf: true, aliveOnly: true, notUsed: true, notLast: false })
    expect(guessChoose('每个夜晚*，你要选择一名玩家（与之前不同）。从现在开始，他被告知不能提名或投票。', '')).toMatchObject({ notUsed: true, notLast: false })
    expect(guessChoose('每个夜晚*，你要选择一名死亡玩家并猜测他的角色：如果猜对，你获得他的角色能力直到下个黄昏。', '')).toMatchObject({ count: 1, roles: 1, deadOnly: true, canSkip: false })
  })

  it('首夜和之后不一样：痢蛭、卡扎力', () => {
    const lleech = '每个夜晚*，你要选择一名玩家：他死亡。在你的首个夜晚，你要选择一名存活的玩家：他中毒。只有他死亡时你才会死亡。'
    expect(guessChoose(lleech, '', true)).toMatchObject({ count: 1, aliveOnly: true })
    expect(guessChoose(lleech, '', false)).toMatchObject({ count: 1, aliveOnly: false })
    const kazali = '每个夜晚*，你要选择一名玩家：他死亡。[由你决定谁是什么爪牙，-或+任意数量外来者]'
    expect(guessChoose(kazali, '', true)).toMatchObject({ count: 4, roles: 4, roleTeams: ['minion'], fewer: true })
    expect(guessChoose(kazali, '', false)).toMatchObject({ count: 1, roles: 0 })
  })

  it('选的不是人也不是角色：让他打字', () => {
    expect(guessChoose('每个夜晚，你要选择左或右：你得知该方向上的下一名存活玩家的阵营。', '')).toMatchObject({ count: 0, roles: 0, withNote: true, canSkip: false })
    expect(guessChoose('所有玩家在投票时闭眼，且票数会秘密统计。每个夜晚，你要选择自己是否醉酒直到下个黄昏。', '', true)).toMatchObject({ count: 0, roles: 0, withNote: true })
    expect(guessChoose('每局游戏限一次，在夜晚时*，你可以选择杀死自己，随后所有玩家解除恐慌状态。', '')).toMatchObject({ count: 0, roles: 0, withNote: true, canSkip: true })
  })

  it('还要选变成什么：召唤师、帽匠、工程师', () => {
    expect(guessChoose('在首个夜晚，你会得知三个伪装。在第三个夜晚，你要选择一名玩家：他变成由你选择的邪恶恶魔。[没有恶魔]', '')).toMatchObject({ count: 1, roles: 1, roleTeams: ['demon'] })
    expect(guessChoose('如果你死亡，当晚爪牙和恶魔玩家可以选择变成新的爪牙和恶魔角色。', '')).toMatchObject({ count: 0, roles: 1, roleTeams: ['minion', 'demon'], canSkip: true })
    expect(guessChoose('You get 3 bluffs. On the 3rd night, choose a player: they become an evil Demon of your choice. [No Demon]', '')).toMatchObject({ count: 1, roles: 1, roleTeams: ['demon'] })
    expect(guessChoose('Once per game, at night, choose which Minions or which Demon is in play.', '')).toMatchObject({ count: 0, roles: 4, fewer: true, canSkip: true })
  })
})
