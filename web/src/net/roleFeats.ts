// 角色专属成就要记的个人表现：每个角色在什么时候（有人死了、有人提名、有人换了角色、一天结束、整局结束……）看什么，记哪一项。
// playMetrics.ts 的 seatPerf 走整局记录时，按“我现在拿的牌”查这张表（myGain 按我开局拿的牌查）。
// 加一个角色的成就：在 ROLE_FEATS 里加一行（键是中文名，roleNames.ts 的 ROLES 里也要有，英文剧本才认得），SeatPerf 加一项，achievements.ts 里用它
import type { SeatPerf } from './protocol'
import { STORYTELLER_SEAT } from '../game/deathRules'
import { isRoleName, roleKey } from '../game/roleNames'

/** 记录里的角色类型编号（loadScript.ts 的 team2Int）：0 镇民，1 外来者，3 恶魔 */
export const TOWNSFOLK = 0
export const OUTSIDER = 1
export const DEMON = 3

/** 一天里的一次提名：谁提名谁、得了几票、谁投的（其中哪些是死人）、处决要几票（活人的一半，向上取整） */
export interface Nomination { by: number; nominee: number; votes: number; voters: number[]; dead: number[]; need: number }

/** seatPerf 走到当前这条记录时的情况（座位号都从 1 开始） */
export interface PerfCtx {
  me: number
  seats: number
  isDay: boolean
  /** 第几天、第几晚 */
  day: number
  night: number
  /** 已经死了的人（处理一条死亡记录时还不含这个人） */
  dead: Set<number>
  /** 今天的提名 */
  today: Nomination[]
  /** 刚发起、还没投票的提名（投票前有人死了：女巫、魔像、贞洁者） */
  pending: { by: number; nominee: number } | null
  /** 今天死了几个人、这一晚死了几个人、今天处决了几个人、我今天提名了几次 */
  dayDeaths: number
  nightDeaths: number
  execsToday: number
  myNomsToday: number
  /** 上一个白天有外来者死了（教父） */
  outsiderDiedLastDay: boolean
  /** 每一晚死了谁 */
  nightDead: Map<number, number[]>
  /** 开局以后别人获得的角色（第几晚，白天算前一晚） */
  gains: { who: number; card: string; night: number }[]
  /** 每一次处决：谁被处决、谁提名的、第几天、那时是第几晚 */
  execs: { who: number; by: number; day: number; night: number }[]
  /** 我（最后一次）死的时候是第几晚、是不是白天 */
  myDeath: { night: number; isDay: boolean } | null
  /** 开局以后有别人成了恶魔 */
  othersBecameDemon: boolean
  /** 已经算好的个人表现（整局结束时 death、deathDay 都有了） */
  perf: SeatPerf
  teamOf(n: number): unknown
  isDemon(n: number): boolean
  isMinion(n: number): boolean
  /** 游戏结束时是不是邪恶（不知道就是 undefined） */
  evilOf(n: number): boolean | undefined
  /** 现在拿的牌、开局拿的牌、开局的角色类型编号 */
  cardOf(n: number): string
  startCard(n: number): string
  startTeam(n: number): number | undefined
  /** 我两边最近的活人 */
  aliveNeighbors(): number[]
}

/** 能记的项：SeatPerf 里的是非项，加上麻脸巫婆的次数 */
type Flag = { [K in keyof SeatPerf]-?: NonNullable<SeatPerf[K]> extends boolean ? K : never }[keyof SeatPerf]
export type Feat = Flag | 'hagChanges'
/** 返回要记的项，不记就返回别的（false、null 之类） */
type Got = Feat | false | null | undefined | 0 | ''

export interface RoleFeat {
  /** 有人死了（白天或夜里）；hit 是处决他的那次提名，不是处决的就没有 */
  death?: (c: PerfCtx, who: number, hit: Nomination | undefined) => Got
  /** 有人提名（已经记进 today） */
  nominate?: (c: PerfCtx, by: number, nominee: number) => Got
  /** 我开局是这个角色，后来拿到了别的牌 */
  myGain?: (c: PerfCtx, card: string, team: number | undefined) => Got
  /** 开局以后别人获得了角色；prev 是他之前的牌和角色类型 */
  otherGain?: (c: PerfCtx, g: { who: number; card: string; team: number | undefined; prevCard: string; prevTeam: number | undefined }) => Got
  /** 开局以后别人挂上了“邪恶”标记 */
  turnEvil?: (c: PerfCtx, who: number) => Got
  /** 别人复活了 */
  revive?: (c: PerfCtx, who: number) => Got
  /** 一天结束：得票最多的只有一个人（可能是说书人座位 21）、票数过半，当天却没人被处决 */
  block?: (c: PerfCtx, nominee: number) => Got
  /** 整局记录走完 */
  end?: (c: PerfCtx) => Got
}

/** 白天别人死了，不是被处决、不是提名后投票前当场死的，我还活着（精神病患者、洗脑师、鹰身女妖、黑帮） */
const dayKill = (c: PerfCtx, who: number, hit?: Nomination) => c.isDay && !hit && who !== c.me && !c.pending && !c.dead.has(c.me)
/** 处决的票没过半（维齐尔、法官） */
const short = (hit?: Nomination) => !!hit && hit.need > 0 && hit.votes < hit.need
/** 我死后（白天死的是接下来那一晚）换了角色的别人有几个（理发师、帽匠） */
const swappedAfterMe = (c: PerfCtx) => {
  if (!c.myDeath) return 0
  const target = c.myDeath.isDay ? c.myDeath.night + 1 : c.myDeath.night
  return new Set(c.gains.filter((g) => g.who !== c.me && g.night === target).map((g) => g.who)).size
}
/** 我夜里死的，同一晚还有别人死（祖母、交际花） */
const diedWithOther = (c: PerfCtx) => !!c.myDeath && !c.myDeath.isDay && (c.nightDead.get(c.myDeath.night) ?? []).some((n) => n !== c.me)
/** 我夜里死的，同一晚别人拿到了这个角色（小恶魔传位、方古跳、农夫传下去） */
const passedOn = (c: PerfCtx, role: string) => (c.perf.death === 'night' ? c.gains.filter((g) => g.who !== c.me && g.night === c.perf.deathDay && isRoleName(g.card, role)) : [])
/** 一晚死了至少三个（珀、哈迪寂亚、牙噶巴卜） */
const nightBurst = (c: PerfCtx) => !c.isDay && c.nightDeaths >= 3

export const ROLE_FEATS: Record<string, RoleFeat> = {
  // 我开局的角色换了牌
  舞蛇人: { myGain: (_c, _card, team) => team === DEMON && 'charmedDemon' },
  红唇女郎: { myGain: (_c, _card, team) => team === DEMON && 'scarletHeir' },
  哲学家: { myGain: () => 'philosopherGained' },
  落难少女: { myGain: (_c, _card, team) => team === TOWNSFOLK && 'damselSaved' },

  // 别人换了角色、阵营
  工程师: { otherGain: (_c, g) => g.team === DEMON && g.prevTeam === DEMON && !!g.card && g.card !== g.prevCard && 'engineerDemon' },
  巡山人: { otherGain: (c, g) => isRoleName(c.startCard(g.who), '落难少女') && 'huntsmanSave' },
  麻脸巫婆: { otherGain: (c) => !c.isDay && 'hagChanges' },
  灵言师: { turnEvil: () => 'mezTurn' },

  // 提名
  报丧女妖: { nominate: (c, by) => by === c.me && c.isDay && c.myNomsToday >= 2 && !!c.myDeath && !c.myDeath.isDay && 'bansheeNoms' },

  // 处决
  维齐尔: { death: (_c, _who, hit) => short(hit) && 'vizierExec' },
  法官: {
    death: (_c, _who, hit) => short(hit) && 'judgeCall',
    block: (_c, n) => n < STORYTELLER_SEAT && 'judgeCall',
  },
  // 投票的除了我都是死人
  巫毒师: { death: (c, _who, hit) => !!hit && hit.voters.some((v) => v !== c.me) && hit.voters.every((v) => v === c.me || hit.dead.includes(v)) && 'voudonExec' },
  吟游诗人: { death: (c, who, hit) => !!hit && c.isMinion(who) && !c.dead.has(c.me) && 'minstrelHit' },
  屠夫: { death: (c, _who, hit) => !!hit && c.execsToday >= 2 && 'doubleExec' },
  // 第一天我提名的人被处决了，接下来那一晚没人死
  公主: { end: (c) => c.execs.some((x) => x.day === 1 && x.by === c.me && x.who !== c.me && c.day > x.day && !c.nightDead.get(x.night + 1)?.length) && 'princessSave' },

  // 白天死人
  猎手: { death: (c, who, hit) => c.isDay && !hit && who !== c.me && c.isDemon(who) && 'slayerShot' },
  贞洁者: { death: (c, who) => c.isDay && !!c.pending && c.pending.nominee === c.me && c.pending.by !== c.me && who === c.pending.by && 'virginKill' },
  女巫: { death: (c, who) => c.isDay && !!c.pending && who !== c.me && who === c.pending.by && 'witchCurse' },
  魔像: { death: (c, who) => c.isDay && !!c.pending && who !== c.me && c.pending.by === c.me && who === c.pending.nominee && 'golemKill' },
  侏儒: { death: (c, who) => c.isDay && !!c.pending && who !== c.me && who === c.pending.by && !c.dead.has(c.me) && 'gnomeKill' },
  // 刚投完票，投票的人死了
  枪手: { death: (c, who, hit) => c.isDay && !hit && who !== c.me && !c.pending && !!c.today.at(-1)?.voters.includes(who) && 'gunKill' },
  精神病患者: { death: (c, who, hit) => dayKill(c, who, hit) && 'psychoKill' },
  洗脑师: { death: (c, who, hit) => dayKill(c, who, hit) && 'cerenovusExec' },
  鹰身女妖: { death: (c, who, hit) => dayKill(c, who, hit) && 'harpyExec' },
  黑帮: { death: (c, who, hit) => dayKill(c, who, hit) && c.aliveNeighbors().includes(who) && 'gangsterKill' },
  暴乱: { death: (c) => c.isDay && c.dayDeaths >= 3 && 'riotBurst' },
  // 我白天死了，不是投票处决的，也不是自己提名当场死的
  畸形秀演员: { death: (c, who, hit) => c.isDay && !hit && who === c.me && !(c.pending && c.pending.by === c.me) && 'mutantExecuted' },
  修补匠: { death: (c, who, hit) => c.isDay && !hit && who === c.me && !c.pending && 'tinkerDeath' },
  // 我白天死了，不是处决，今天也没人提名我
  替罪羊: { death: (c, who, hit) => c.isDay && !hit && who === c.me && !c.pending && c.today.every((x) => x.nominee !== c.me) && 'scapegoatExec' },

  // 夜里死人
  教父: { death: (c) => !c.isDay && c.outsiderDiedLastDay && c.nightDeaths >= 2 && 'godfatherKill' },
  唱诗男孩: { death: (c, who) => !c.isDay && who !== c.me && isRoleName(c.cardOf(who), '国王') && 'choirKing' },
  珀: { death: (c) => nightBurst(c) && 'poBurst' },
  哈迪寂亚: { death: (c) => nightBurst(c) && 'hadikhiaBurst' },
  牙噶巴卜: { death: (c) => nightBurst(c) && 'yaggaBurst' },
  亡骨魔: { death: (c, who) => !c.isDay && c.isMinion(who) && 'vigorMinion' },

  // 复活
  教授: { revive: () => 'professorRevive' },
  沙巴洛斯: { revive: () => 'shabalothRevive' },

  // 一天结束：票数过半、得票最多的只有一个，却没人被处决
  无神论者: { block: (_c, n) => n === STORYTELLER_SEAT && 'atheistExec' },
  和平主义者: { block: (c, n) => n < STORYTELLER_SEAT && c.evilOf(n) === false && 'pacifistSave' },
  魔鬼代言人: { block: (_c, n) => n < STORYTELLER_SEAT && 'advocateSave' },
  痢蛭: { block: (c, n) => n === c.me && 'lleechSurvive' },
  弄臣: { block: (c, n) => n === c.me && 'foolSurvive' },
  僵怖: { block: (c, n) => n === c.me && 'zombuulSurvive' },

  // 整局结束：我死后发生的事
  理发师: { end: (c) => swappedAfterMe(c) >= 2 && 'barberSwap' },
  帽匠: { end: (c) => swappedAfterMe(c) >= 1 && 'hatterSwap' },
  祖母: { end: (c) => diedWithOther(c) && 'grandmaPair' },
  交际花: { end: (c) => diedWithOther(c) && 'harlotPair' },
  // 我死后接下来那一晚有善良玩家死了
  月之子: { end: (c) => !!c.myDeath && (c.nightDead.get(c.myDeath.night + 1) ?? []).some((n) => n !== c.me && c.evilOf(n) === false) && 'moonchildCurse' },
  小恶魔: { end: (c) => passedOn(c, '小恶魔').length > 0 && 'starPass' },
  方古: { end: (c) => passedOn(c, '方古').some((g) => c.startTeam(g.who) === OUTSIDER) && 'fangJump' },
  农夫: { end: (c) => passedOn(c, '农夫').length > 0 && 'farmerPass' },
  召唤师: { end: (c) => c.othersBecameDemon && 'summoned' },
}

/** 这张牌（中文名或英文名）在表里的那一行 */
export const featsOf = (card: string): RoleFeat | undefined => {
  const k = roleKey(card)
  return Object.hasOwn(ROLE_FEATS, k) ? ROLE_FEATS[k] : undefined
}
