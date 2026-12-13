// 角色专属成就要记的个人表现：每个角色在什么时候（有人死了、有人提名、有人换了角色、一天结束、整局结束……）看什么，记哪一项。
// playMetrics.ts 的 seatPerf 走整局记录时，按“我现在拿的牌”查这张表（myGain 按我开局拿的牌查）。
// 加一个角色的成就：在 ROLE_FEATS 里加一行（键是中文名，roleNames.ts 的 ROLES 里也要有，英文剧本才认得），SeatPerf 加一项，achievements.ts 里用它
import type { SeatPerf } from './protocol'
import { STORYTELLER_SEAT } from '../game/deathRules'
import { isRoleName, roleKey } from '../game/roleNames'

/** 记录里的角色类型编号（loadScript.ts 的 team2Int）：0 镇民，1 外来者，2 爪牙，3 恶魔，4 旅行者 */
export const TOWNSFOLK = 0
export const OUTSIDER = 1
export const MINION = 2
export const DEMON = 3
export const TRAVELER = 4

/** F4：只在首夜得到信息的镇民（F4 成就按真实身份认，achievements.ts） */
export const F4_ROLES = ['洗衣妇', '图书管理员', '调查员', '厨师', '事务官', '骑士', '贵族', '钟表匠', '修行者'] // i18n-ignore
export const isF4 = (name: string) => F4_ROLES.some((r) => isRoleName(name, r))

/** 说书人在魔典上放的标记：放在谁身上（座位号）、哪个角色的（记录里的 source）、写的什么、第几晚（白天算前一晚）、放的时候一共有过几次提名 */
export interface Mark { who: number; from: string; effect: string; night: number; isDay: boolean; noms: number }

/** 一天里的一次提名：谁提名谁、得了几票、谁投的（其中哪些是死人）、处决要几票（活人的一半，向上取整）、投完票没有（counted，当场有人死了就不投了） */
export interface Nomination { by: number; nominee: number; votes: number; voters: number[]; dead: number[]; need: number; counted?: boolean }

/** seatPerf 走到当前这条记录时的情况（座位号都从 1 开始） */
/** 我夜里用手机选的：座位从 1 开始，按点的顺序；roles 是选的角色名（照剧本写） */
export interface Pick { night: number; seats: number[]; roles: string[] }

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
  /** 今天的流放（提名旅行者）：不在 today 里，不算提名、处决 */
  exiles: Nomination[]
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
  /** 我现在这张牌的角色类型编号 */
  myTeam(): number | undefined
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
  /** 放过的标记（开局就放好的 night 是 0） */
  marks: Mark[]
  /** 我夜里用手机选的人、角色 */
  picks: Pick[]
  /** 整局的每一次提名（today 里的也在） */
  noms: Nomination[]
  /** 第几晚是平安夜：那一晚没人死，第二天第一次提名前也没有不是处决的死亡（说书人天亮后才点死的） */
  peaceful(night: number): boolean
  /** 这一晚恶魔在手机上点了“这次不发动”（珀憋刀这类）：那晚的平安夜不是谁守护出来的 */
  demonHeld(night: number): boolean
  /** 这一晚恶魔在手机上选了谁（没选、没用手机是空的） */
  demonPicked(night: number): number[]
  /** 第几晚死的人：夜里死的，加上第二天第一次提名前不是处决死的 */
  killedAt(night: number): number[]
}

/** 能记的项：SeatPerf 里的是非项，加上麻脸巫婆的次数 */
type Flag = { [K in keyof SeatPerf]-?: NonNullable<SeatPerf[K]> extends boolean ? K : never }[keyof SeatPerf]
export type Feat = Flag | 'hagChanges'
/** 返回要记的项，不记就返回别的（false、null 之类） */
type Got = Feat | false | null | undefined | 0 | ''

export interface RoleFeat {
  /** 有人死了（白天或夜里）；hit 是处决他的那次提名，不是处决的就没有 */
  death?: (c: PerfCtx, who: number, hit: Nomination | undefined) => Got
  /** 一次投票记完了（n 是今天最后一次提名，voters 已经填好） */
  vote?: (c: PerfCtx, n: Nomination) => Got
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
  /** 说书人放了一个标记（开局以后） */
  mark?: (c: PerfCtx, m: Mark) => Got
  /** 我夜里用手机选了人或角色（说书人“让他选”） */
  pick?: (c: PerfCtx, p: Pick) => Got | Got[]
  /** 一个白天结束（天黑、或者记录完了），today 还在 */
  dayEnd?: (c: PerfCtx) => Got
  /** 一天结束：得票最多的只有一个人（可能是说书人座位 21）、票数过半，当天却没人被处决 */
  block?: (c: PerfCtx, nominee: number) => Got
  /** 整局记录走完 */
  end?: (c: PerfCtx) => Got
}

/** 白天别人死了，不是被处决、不是提名后投票前当场死的，我还活着（精神病患者、洗脑师、鹰身女妖、黑帮） */
const dayKill = (c: PerfCtx, who: number, hit?: Nomination) => c.isDay && !hit && who !== c.me && !c.pending && !c.dead.has(c.me)
/** 死的是我昨晚用手机选的人（洗脑师、鹰身女妖）；昨晚没用手机选（举设备给他看）就不管 */
const pickedLastNight = (c: PerfCtx, who: number) => {
  const last = c.picks.filter((p) => p.night === c.night)
  return !last.length || last.some((p) => p.seats.includes(who))
}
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
/** 某个角色放的标记（标记的 source 是角色名，中英文都认） */
const marksFrom = (c: PerfCtx, role: string) => c.marks.filter((m) => isRoleName(m.from, role))
/** 这个角色第二晚起夜里放的标记，那一晚是平安夜（旅店老板、驱魔人）；恶魔自己没出手（珀憋刀）的那晚不算，2026-12-13 用户说的 */
const savedNight = (c: PerfCtx, role: string, ok: (m: Mark) => boolean) => marksFrom(c, role).some((m) => !m.isDay && m.night >= 2 && ok(m) && c.peaceful(m.night) && !c.demonHeld(m.night))
const drunkText = (s: string) => /醉|drunk/i.test(s) // i18n-ignore

export const ROLE_FEATS: Record<string, RoleFeat> = {
  // 我开局的角色换了牌
  舞蛇人: { myGain: (_c, _card, team) => team === DEMON && 'charmedDemon' },
  红唇女郎: { myGain: (_c, _card, team) => team === DEMON && 'scarletHeir' },
  哲学家: { myGain: () => 'philosopherGained' },
  落难少女: { myGain: (_c, _card, team) => team === TOWNSFOLK && 'damselSaved' },

  // 别人换了角色、阵营
  工程师: { otherGain: (_c, g) => g.team === DEMON && g.prevTeam === DEMON && !!g.card && g.card !== g.prevCard && 'engineerDemon' },
  巡山人: { otherGain: (c, g) => isRoleName(c.startCard(g.who), '落难少女') && 'huntsmanSave' },
  // 夜里别人换了角色，麻脸巫婆还活着；她在手机上选过人的局，只算她这一晚选的那个人或那个角色（别的是工程师、理发师这类换的）
  麻脸巫婆: { otherGain: (c, g) => !c.isDay && !c.dead.has(c.me) && (!c.picks.length || c.picks.some((p) => p.night === c.night && (p.seats.includes(g.who) || p.roles.includes(g.card)))) && 'hagChanges' },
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
  送葬者: { death: (c, who, hit) => !!hit && who !== c.me && c.isDemon(who) && !c.dead.has(c.me) && 'undertakerDemon' },
  男爵: { death: (c, who, hit) => !!hit && who !== c.me && c.teamOf(who) === 'outsider' && 'baronOutsider' },
  // 奥赫每次猜的角色都在场，那个人当晚死了（天亮后、第一次提名前才点死的也算），至少猜了两晚
  奥赫: {
    end: (c) => {
      const ps = c.picks.filter((p) => p.roles.length)
      return ps.length >= 2 && ps.every((p) => c.killedAt(p.night).some((w) => w !== c.me && p.roles.some((r) => roleKey(r) === roleKey(c.cardOf(w))))) && 'ojoHit'
    },
  },
  半兽人: { death: (c, who) => !c.isDay && who !== c.me && c.evilOf(who) === false && !c.dead.has(c.me) && 'lycanKill' },
  主教: { death: (c, who, hit) => !!hit && hit.by === STORYTELLER_SEAT && who !== c.me && 'bishopExec' },
  '诺-达鲺': { death: (c, who, hit) => !!hit && who !== c.me && marksFrom(c, '诺-达鲺').some((m) => m.who === who && /毒|poison/i.test(m.effect)) && 'nodashiiExec' }, // i18n-ignore
  // 举手的人不够半数，加上多给的票（官员）过了半数，被处决了
  官员: { death: (_c, _who, hit) => !!hit && hit.need > 0 && hit.voters.length < hit.need && hit.votes >= hit.need && 'bureaucratExec' },
  // 我活着，死了的人里至少有 2 个邪恶
  神谕者: { death: (c, who) => who !== c.me && !c.dead.has(c.me) && [...c.dead, who].filter((n) => c.evilOf(n) === true).length >= 2 && 'oracleDead' },
  造谣者: { death: (c) => !c.isDay && c.nightDeaths >= 2 && 'gossipDouble' },
  // 这一晚之前已经死了的不算；有的自制剧本有同名的镇民，也不算
  刺客: { death: (c, who) => !c.isDay && c.nightDeaths >= 2 && [undefined, MINION].includes(c.myTeam()) && (!c.dead.has(c.me) || !!c.nightDead.get(c.night)?.includes(c.me) || who === c.me) && 'assassinDouble' },
  赏金猎人: { death: (c, who, hit) => !!hit && who !== c.me && c.teamOf(who) === 'townsfolk' && c.evilOf(who) === true && 'bountyEvil' },
  投毒者: { death: (c, who, hit) => !!hit && who !== c.me && c.evilOf(who) === false && marksFrom(c, '投毒者').some((m) => m.who === who) && 'poisonerExec' },
  // 占卜师的标记只有红鲱鱼（多半开局就放好）
  占卜师: {
    death: (c, who, hit) => !!hit && who !== c.me && marksFrom(c, '占卜师').some((m) => m.who === who) && 'redHerringExec',
    pick: (c, { seats }) => [
      seats.some((n) => c.isDemon(n)) && seats.some((n) => !c.isDemon(n) && marksFrom(c, '占卜师').some((m) => m.who === n)) && 'ftDemonHerring',
      c.night === 1 && seats.some((n) => c.isDemon(n)) && 'ftFirstDemon',
    ],
  },
  恐惧之灵: { death: (c, who, hit) => !!hit && who !== c.me && marksFrom(c, '恐惧之灵').at(-1)?.who === who && 'fearExec' },
  镜像双子: { death: (c, who, hit) => !!hit && who !== c.me && c.evilOf(who) === false && marksFrom(c, '镜像双子').some((m) => m.who === who) && 'twinExec' },
  猎手: { death: (c, who, hit) => c.isDay && !hit && who !== c.me && c.isDemon(who) && 'slayerShot' },
  贞洁者: { death: (c, who) => c.isDay && !!c.pending && c.pending.nominee === c.me && c.pending.by !== c.me && who === c.pending.by && 'virginKill' },
  女巫: { death: (c, who) => c.isDay && !!c.pending && who !== c.me && who === c.pending.by && 'witchCurse' },
  魔像: { death: (c, who) => c.isDay && !!c.pending && who !== c.me && c.pending.by === c.me && who === c.pending.nominee && 'golemKill' },
  侏儒: { death: (c, who) => c.isDay && !!c.pending && who !== c.me && who === c.pending.by && !c.dead.has(c.me) && 'gnomeKill' },
  // 刚投完票，投票的人死了
  枪手: { death: (c, who, hit) => c.isDay && !hit && who !== c.me && !c.pending && !!c.today.at(-1)?.voters.includes(who) && 'gunKill' },
  精神病患者: { death: (c, who, hit) => dayKill(c, who, hit) && 'psychoKill' },
  洗脑师: { death: (c, who, hit) => dayKill(c, who, hit) && pickedLastNight(c, who) && 'cerenovusExec' },
  鹰身女妖: { death: (c, who, hit) => dayKill(c, who, hit) && pickedLastNight(c, who) && 'harpyExec' },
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
  水手: { block: (c, n) => n === c.me && 'sailorSurvive' },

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
  共情者: { end: (c) => c.seats >= 3 && [((c.me + c.seats - 2) % c.seats) + 1, (c.me % c.seats) + 1].every((n) => { const t = c.startTeam(n); return t === MINION || t === DEMON }) && 'empathFlanked' },
  乞丐: { end: (c) => c.perf.votes > 0 && 'beggarVote' },
  // 白天结束游戏，那天没有处决，恶魔都活着（戏法师公开猜中了，善良直接获胜；输赢在 achievements.ts 里看）
  戏法师: { end: (c) => c.isDay && c.day > 0 && !c.dead.has(c.me) && !c.execs.some((x) => x.day === c.day) && ![...c.dead].some((n) => c.isDemon(n)) && 'alsaahirCall' },
  // 守护的正好是恶魔那晚在手机上选的人，他没死（2026-12-13 用户定的，代替以前的“守护那晚是平安夜”：珀憋刀那晚也算了）
  僧侣: { end: (c) => marksFrom(c, '僧侣').some((m) => !m.isDay && m.night >= 2 && m.who !== c.me && c.demonPicked(m.night).includes(m.who) && !c.killedAt(m.night).includes(m.who)) && 'monkBlock' },
  旅店老板: { end: (c) => savedNight(c, '旅店老板', (m) => !drunkText(m.effect)) && 'innkeeperSave' },
  驱魔人: { end: (c) => savedNight(c, '驱魔人', (m) => c.isDemon(m.who)) && 'exorcistSave' },
  // 跟着主人（管家最后放的“主人”标记）一起举手至少 3 次
  管家: {
    end: (c) => {
      const masters = marksFrom(c, '管家').filter((m) => m.who !== c.me)
      const master = (k: number) => masters.filter((m) => m.noms <= k).at(-1)?.who
      return c.noms.filter((x, k) => { const m = master(k); return m !== undefined && x.voters.includes(c.me) && x.voters.includes(m) }).length >= 3 && 'butlerFollow'
    },
  },

  // 放了标记
  侍臣: { mark: (c, m) => isRoleName(m.from, '侍臣') && m.who !== c.me && (c.isMinion(m.who) || c.isDemon(m.who)) && 'courtierEvil' },
  食人族: { mark: (c, m) => isRoleName(m.from, '食人族') && m.who === c.me && /毒|poison/i.test(m.effect) && 'cannibalPoisoned' }, // i18n-ignore
  村夫: { mark: (c, m) => isRoleName(m.from, '村夫') && m.who === c.me && drunkText(m.effect) && 'idiotDrunk' },

  传教士: { mark: (c, m) => isRoleName(m.from, '传教士') && c.isMinion(m.who) && 'preacherMinion' },
  // 我死了以后，心上人的醉酒放到了别人身上
  心上人: { mark: (c, m) => isRoleName(m.from, '心上人') && !!c.myDeath && m.who !== c.me && drunkText(m.effect) && 'sweetheartDrunk' },
  集骨者: { mark: (c, m) => isRoleName(m.from, '集骨者') && m.who !== c.me && c.dead.has(m.who) && 'boneCollect' },

  // 守夜人用过能力后自己身上放“失去能力”，看不出亮给了谁，只认用了能力
  守夜人: { mark: (c, m) => isRoleName(m.from, '守夜人') && m.who === c.me && 'nightwatchUsed' },
  小精灵: { mark: (c, m) => isRoleName(m.from, '小精灵') && m.who === c.me && /能力|ability/i.test(m.effect) && 'pixieGain' }, // i18n-ignore
  // 我死了以后放了瘟疫医生的标记（说书人获得爪牙能力）
  瘟疫医生: { mark: (c, m) => isRoleName(m.from, '瘟疫医生') && !!c.myDeath && 'plagueSpread' },

  巫师: { mark: (_c, m) => isRoleName(m.from, '巫师') && 'wizardWish' },
  咖啡师: { mark: (_c, m) => isRoleName(m.from, '咖啡师') && /两次|twice/i.test(m.effect) && 'baristaTwice' }, // i18n-ignore

  // 整局没被放上自己的醉酒（至少过了一个白天）
  街头风琴手: { end: (c) => c.day >= 1 && !marksFrom(c, '街头风琴手').some((m) => m.who === c.me && drunkText(m.effect)) && 'grinderSober' },

  // 提名、投票
  // 举手的人够半数，因为有负票（窃贼）没过半
  窃贼: { vote: (_c, n) => n.need > 0 && n.voters.length >= n.need && n.votes < n.need && 'thiefSteal' },
  城镇公告员: { nominate: (c, by) => by !== c.me && !c.dead.has(c.me) && c.isMinion(by) && 'crierMinion' },
  卖花女孩: { vote: (c, n) => n.voters.some((v) => v !== c.me && c.isDemon(v)) && 'flowergirlDemon' },
  // 别人夜里换了角色
  笑匠: { otherGain: (c) => !c.isDay && 'cacklejackSwap' },
  // 连着 3 晚都不是平安夜
  普卡: { end: (c) => Array.from({ length: Math.max(0, c.night - 2) }, (_, i) => i + 1).some((n) => [n, n + 1, n + 2].every((k) => !c.peaceful(k))) && 'pukkaChain' },

  狂热者: { end: (c) => c.perf.votes >= 10 && 'zealotVotes' },
  // 活到了第 4 天（第 4 天开始时还活着）
  士兵: { end: (c) => c.day >= 4 && (!c.myDeath || (c.myDeath.isDay ? c.perf.deathDay ?? 0 : c.myDeath.night) >= (c.myDeath.isDay ? 4 : 5)) && 'soldierDay4' },
  // 一天里有人票数过半，投票的全是邪恶，他当天没被处决
  军团: { dayEnd: (c) => c.today.some((x) => x.need > 0 && x.votes >= x.need && x.voters.length > 0 && x.voters.every((v) => c.evilOf(v) === true) && !c.execs.some((e) => e.day === c.day && e.who === x.nominee)) && 'legionHold' },
  // 开局两边邻座都是爪牙，都被处决了（输赢在 achievements.ts 里看）
  堤丰之首: { end: (c) => c.seats >= 3 && [((c.me + c.seats - 2) % c.seats) + 1, (c.me % c.seats) + 1].every((n) => c.startTeam(n) === MINION && c.execs.some((x) => x.who === n)) && 'typhonSacrifice' },
  杂耍艺人: { end: (c) => marksFrom(c, '杂耍艺人').length >= 3 && 'jugglerThree' },
  // 同一晚（白天算前一晚）放了至少 3 个数学家的标记
  数学家: { end: (c) => { const per = new Map<number, number>(); for (const m of marksFrom(c, '数学家')) per.set(m.night, (per.get(m.night) ?? 0) + 1); return [...per.values()].some((k) => k >= 3) && 'mathChaos' } },
  // 我夜里死了，那晚我选的人（杂技演员的标记）身上有中毒或醉酒
  杂技演员: {
    end: (c) => {
      const d = c.myDeath
      if (!d || d.isDay) return false
      const chosen = new Set(marksFrom(c, '杂技演员').filter((m) => m.who !== c.me && m.night === d.night && !m.isDay).map((m) => m.who))
      return c.marks.some((m) => chosen.has(m.who) && m.night <= d.night && /毒|醉|poison|drunk/i.test(m.effect)) && 'acrobatFall' // i18n-ignore
    },
  },
  // 一个白天结束：被提名流放，这天还活着
  怪咖: { dayEnd: (c) => [...c.exiles, ...c.today].some((x) => x.nominee === c.me) && !c.dead.has(c.me) && 'deviantSafe' },
}

/** 这张牌（中文名或英文名）在表里的那一行 */
export const featsOf = (card: string): RoleFeat | undefined => {
  const k = roleKey(card)
  return Object.hasOwn(ROLE_FEATS, k) ? ROLE_FEATS[k] : undefined
}
