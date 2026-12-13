// 所有成就都在这一个文件里：分类、图标、名字、说明、怎么算、稀不稀有。
// 每次打开战绩时按战绩现算，不另外存（测试在 stats.test.ts）。
// 改了这里要更新成就一览 docs/achievements.md：在 web 目录跑 npx vitest run -u（achievements.test.ts 生成，不更新 CI 会报错）。
// 加成就：在 ACHIEVEMENTS 里合适的分类下加一条，名字、说明包 t()，英文写进 i18n/en/social.ts（或 account.ts）。
// 不做错过了就永远拿不到的成就（比如“第一局就赢”），也不做限定日期的（比如万圣夜），也不做“当某个角色（比如军团）赢一局”这种只看角色和输赢的（按角色类型的恶魔、爪牙、外来者得胜保留），也不做“当某角色活到最后，善良赢了”这种。
// 用户点名要的例外：罂粟种植者活到最后（花开不败）、异端分子善良赢（瞒天过海）。
// id 不要改（玩家结算页、说书人结算页存的成就按 id 认）；分级的每一级按顺序写，到了第几级就显示那一级的名字。
import { t } from '../i18n/core'
import { isRoleName, roleKey } from '../game/roleNames'
import { isF4 } from '../net/roleFeats'
import type { AchievementNote, HostedGame, PlayRecord } from '../net/protocol'
import type { BadgeIconName } from './badgeIconNames'
import { BIG_TABLE, EPIC_MINUTES, FINAL, hostedStats, LONG, playStats, type HostedStats, type PlayStats, TEAMS } from './stats'

/**
 * “几点结束”“哪一天玩的”按玩家那边的时间算（早鸟、夜猫子、一天里玩几局、连续几天）。网页里就是这台设备的本地时间；
 * 中转（服务器是 UTC）没有，说书人结算页取成就时带上设备的时差，中转用 withTimezone 包起来算
 */
let tzOffset: number | null = null
export function withTimezone<T>(offset: number | null, fn: () => T): T {
  const old = tzOffset
  tzOffset = offset
  try { return fn() } finally { tzOffset = old }
}
/** 本地的几点（0–23）和第几天（从 1970 年起，按本地日期） */
export function localTime(ms: number): { h: number; day: number } {
  const d = tzOffset === null ? new Date(ms) : new Date(ms - tzOffset * 60_000)
  const [y, m, dd, h] = tzOffset === null ? [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()] : [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours()]
  return { h, day: Math.round(Date.UTC(y, m, dd) / 86_400_000) }
}

export interface Achievement {
  id: string
  /** 分级的成就（比如局数：初次登场、常客、老玩家、老戏骨）一共几级、到了第几级（0 是还没达成）；不分级的 levels 是 1 */
  level: number
  levels: number
  /** 能多次达成的（比如大义灭亲）达成了几次；只能达成一次的没有 */
  times?: number
  /** 达成了没有（至少到了第一级） */
  done: boolean
  /** 进度：have/need，need 是下一级要的数（到顶了就是最高一级的） */
  have: number
  need: number
}

/** 徽章：icon 是 game-icons 图标的名字（react-icons/gi 里的，比如 GiTrophyCup），画的时候用 badgeIcons.tsx 的 BadgeGlyph。
 * 这个文件不引用图标和 React，中转也用它算成就（说书人结算页的成就统计，relay 的 UserData.endNotes） */
export type BadgeInfo = { icon: string; name: () => string; desc: () => string }
/** 分级成就的一级：要的数和这一级的徽章 */
export type TierBadge = BadgeInfo & { need: number }

/** 成就的分类和分类名（分类名只在成就一览文档里用，不翻） */
export const CATEGORIES = {
  games: '局数和输赢', // i18n-ignore
  roles: '阵营和角色', // i18n-ignore
  change: '游戏中途换角色、换阵营', // i18n-ignore
  play: '表现', // i18n-ignore
  length: '一局的长短、一天玩几局', // i18n-ignore
  mvp: 'MVP',
  mates: '一起玩的人', // i18n-ignore
  host: '说书人', // i18n-ignore
} as const
export type Category = keyof typeof CATEGORIES

/** 算成就要用的数据（每次算一遍，所有成就共用） */
interface Data {
  s: PlayStats
  h: HostedStats | null
  /** 从新到旧 */
  plays: PlayRecord[]
  count: (f: (p: PlayRecord) => boolean) => number
  /** 满足条件的局数（只看记了个人表现的局） */
  perf: (f: (x: NonNullable<PlayRecord['perf']>, p: PlayRecord) => boolean) => number
  /** 每局的数加起来 */
  sum: (f: (x: NonNullable<PlayRecord['perf']>, p: PlayRecord) => number) => number
  maxOf: (xs: number[]) => number
  teamWin: (k: (typeof TEAMS)[number]) => number
  isRole: (zh: string) => number
  /** 一天里玩的局，key 是日期 */
  byDay: Map<string, PlayRecord[]>
  /** 最长连败、连输 3 局以上之后赢了几次、连着两局当恶魔几次 */
  worstStreak: number
  comebacks: number
  demonPairs: number
  /** 最长连着几天每天都玩了 */
  dayStreak: number
  /** 和同一个人一起玩的局里：最长连着几局对立、连着几局同阵营都赢 */
  rivalRun: number
  allyRun: number
}

/** 算一个成就用的：数据加上三种算法 */
interface Calc extends Data {
  /** 只能达成一次的：have 到了 need 就达成 */
  once: (have: number, need: number) => Achievement
  /** 能多次达成的：做到一次算一次（n 是次数）；进度另算的（比如最多几人）传 need 和 have */
  many: (n: number, need?: number, have?: number) => Achievement
  /** 分级的：value 到了第几级 */
  tier: (value: number) => Achievement
}

export interface AchievementDef {
  id: string
  cat: Category
  /** 不分级的是一个徽章；分级的是每一级（要的数从小到大） */
  badge: BadgeInfo | readonly TierBadge[]
  /** 稀有成就：结算页单独列出来。按经验挑的（一个人碰巧才做得到的）；一桌人一起达成的、玩久了都会有的、能力正常发动一次就有的、自己故意就能做到的不算。分级的到了最高一级也算稀有 */
  rare?: boolean
  /** 分级的达成后也写次数（当恶魔赢、投出恶魔、MVP） */
  repeat?: boolean
  calc: (c: Calc) => Achievement
}

const B = (icon: BadgeIconName, name: () => string, desc: () => string): BadgeInfo => ({ icon, name, desc })
const T = (need: number, icon: BadgeIconName, name: () => string, desc: () => string): TierBadge => ({ need, icon, name, desc })

/** 活着过了几个白天（白天死的那天也算；夜里死的 deathDay 是第几夜，那晚之后的白天不算） */
const daysAlive = (f: NonNullable<PlayRecord['perf']>): number => (!f.death ? f.days : f.death === 'night' ? (f.deathDay ?? 1) - 1 : f.deathDay ?? f.days)

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  // ——— 局数和输赢 ———
  {
    id: 'games', cat: 'games', calc: (c) => c.tier(c.s.games), badge: [
      T(1, 'GiFootprint', () => t('初次登场'), () => t('玩完第一局')),
      T(10, 'GiTicket', () => t('常客'), () => t('玩满 10 局')),
      T(50, 'GiMedal', () => t('老玩家'), () => t('玩满 50 局')),
      T(100, 'GiDramaMasks', () => t('老戏骨'), () => t('玩满 100 局')),
    ],
  },
  {
    id: 'wins', cat: 'games', calc: (c) => c.tier(c.s.wins), badge: [
      T(1, 'GiTrophyCup', () => t('首胜'), () => t('赢下第一局')),
      T(10, 'GiPodium', () => t('小有斩获'), () => t('赢满 10 局')),
      T(25, 'GiLaurelsTrophy', () => t('常胜将军'), () => t('赢满 25 局')),
      T(50, 'GiChampions', () => t('战无不胜'), () => t('赢满 50 局')),
    ],
  },
  {
    id: 'streak', cat: 'games', calc: (c) => c.tier(c.s.bestStreak), badge: [
      T(3, 'GiFlame', () => t('三连胜'), () => t('连赢 3 局')),
      T(5, 'GiHeavyLightning', () => t('五连胜'), () => t('连赢 5 局')),
      T(7, 'GiFireRing', () => t('七连胜'), () => t('连赢 7 局')),
      T(10, 'GiRocket', () => t('十连胜'), () => t('连赢 10 局')),
    ],
  },
  { id: 'goodWin10', cat: 'games', badge: B('GiCheckedShield', () => t('正义之师'), () => t('在善良阵营赢 10 局')), calc: (c) => c.once(c.s.good.wins, 10) },
  { id: 'evilWin10', cat: 'games', badge: B('GiMoonBats', () => t('黑暗势力'), () => t('在邪恶阵营赢 10 局')), calc: (c) => c.once(c.s.evil.wins, 10) },
  { id: 'loseStreak', cat: 'games', badge: B('GiMailedFist', () => t('屡败屡战'), () => t('连输 5 局还在玩')), calc: (c) => c.once(c.worstStreak, 5) },
  { id: 'comeback', cat: 'games', badge: B('GiSunrise', () => t('东山再起'), () => t('连输至少 3 局之后赢了一局')), calc: (c) => c.many(c.comebacks) },
  { id: 'twoFaced', cat: 'games', badge: B('GiDoubleFaceMask', () => t('两面派'), () => t('同一天里在善良、邪恶阵营都赢过')), calc: (c) => c.many([...c.byDay.values()].filter((ps) => ps.some((p) => p.win && !p.evil) && ps.some((p) => p.win && p.evil)).length) },

  // ——— 阵营和角色 ———
  {
    id: 'allTeams', cat: 'roles', badge: B('GiCardRandom', () => t('百变'), () => t('镇民、外来者、爪牙、恶魔都当过')),
    calc: (c) => c.once((['townsfolk', 'outsider', 'minion', 'demon'] as const).filter((k) => c.s.byTeam[k].games > 0).length, 4),
  },
  { id: 'roles20', cat: 'roles', badge: B('GiCarnivalMask', () => t('千面人'), () => t('当过 20 个不同的角色')), calc: (c) => c.once(c.s.roles.length, 20) },
  { id: 'mainRole', cat: 'roles', rare: true, badge: B('GiHeartKey', () => t('本命角色'), () => t('同一个角色玩 10 次')), calc: (c) => c.once(c.maxOf(c.s.roles.map((r) => r.games)), 10) },
  { id: 'sameRole', cat: 'roles', rare: true, badge: B('GiRecycle', () => t('再续前缘'), () => t('连着两局拿到同一个角色')), calc: (c) => c.many(c.plays.filter((p, i) => !!p.role && !!c.plays[i + 1] && roleKey(c.plays[i + 1].role) === roleKey(p.role)).length) },
  {
    id: 'scripts', cat: 'roles', calc: (c) => c.tier(c.s.scripts), badge: [
      T(3, 'GiOpenBook', () => t('换换口味'), () => t('玩过 3 个剧本')),
      T(10, 'GiBookPile', () => t('剧本通'), () => t('玩过 10 个剧本')),
      T(20, 'GiBookshelf', () => t('剧本收藏家'), () => t('玩过 20 个剧本')),
      T(30, 'GiSpellBook', () => t('博览群书'), () => t('玩过 30 个剧本')),
    ],
  },
  { id: 'oneScript', cat: 'roles', badge: B('GiBookmark', () => t('情有独钟'), () => t('同一个剧本玩 20 局')), calc: (c) => c.once(c.maxOf(c.s.byScript.map((x) => x.games)), 20) },
  { id: 'slayerShot', cat: 'roles', rare: true, badge: B('GiCrossbow', () => t('一枪毙命'), () => t('当猎手，白天开枪打死了恶魔')), calc: (c) => c.many(c.perf((f) => !!f.slayerShot)) },
  { id: 'virginSword', cat: 'roles', badge: B('GiLotusFlower', () => t('贞洁之剑'), () => t('当贞洁者被提名，提名你的人当场死了')), calc: (c) => c.many(c.perf((f) => !!f.virginKill)) },
  { id: 'snakeCharmer', cat: 'roles', rare: true, badge: B('GiSnake', () => t('引蛇出洞'), () => t('当舞蛇人选中了恶魔，和他换了角色')), calc: (c) => c.many(c.perf((f) => !!f.charmedDemon)) },
  { id: 'mayorStandoff', cat: 'roles', rare: true, badge: B('GiThroneKing', () => t('不战而胜'), () => t('当镇长，只剩 3 人那天没人被处决，善良赢了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '镇长') && !p.evil && p.win && !f.death && f.aliveEnd !== undefined && f.aliveEnd <= FINAL && !!f.noExecEnd)) }, // i18n-ignore 角色名
  { id: 'professorRevive', cat: 'roles', badge: B('GiHealing', () => t('妙手回春'), () => t('当教授，救活了一名玩家')), calc: (c) => c.many(c.perf((f) => !!f.professorRevive)) },
  { id: 'philosopher', cat: 'roles', badge: B('GiIdea', () => t('顿悟'), () => t('开局是哲学家，后来获得了别的角色')), calc: (c) => c.many(c.perf((f) => !!f.philosopherGained)) },
  { id: 'farmerPass', cat: 'roles', badge: B('GiWheat', () => t('薪火相传'), () => t('当农夫在夜里死了，同一晚有善良玩家变成了农夫')), calc: (c) => c.many(c.perf((f) => !!f.farmerPass)) },
  { id: 'ravenkeeper', cat: 'roles', badge: B('GiRaven', () => t('死不瞑目'), () => t('当守鸦人在夜里死了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '守鸦人') && f.death === 'night')) }, // i18n-ignore
  { id: 'sage', cat: 'roles', badge: B('GiScrollUnfurled', () => t('临终遗言'), () => t('当贤者在夜里死了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '贤者') && f.death === 'night')) }, // i18n-ignore
  { id: 'teaLady', cat: 'roles', badge: B('GiTeapotLeaves', () => t('茶香四溢'), () => t('当茶艺师，两边邻座都是善良，你们三个都活到了最后，善良赢了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '茶艺师') && !p.evil && p.win && !!f.neighborsAlive)) }, // i18n-ignore
  { id: 'alchemist', cat: 'roles', badge: B('GiFizzingFlask', () => t('偷师学艺'), () => t('当一次炼金术士')), calc: (c) => c.many(c.isRole('炼金术士')) }, // i18n-ignore
  { id: 'banshee', cat: 'roles', rare: true, badge: B('GiFloatingGhost', () => t('阴魂不散'), () => t('当报丧女妖在夜里死了，之后同一天里提名了两次')), calc: (c) => c.many(c.perf((f) => !!f.bansheeNoms)) },
  { id: 'princess', cat: 'roles', rare: true, badge: B('GiTiara', () => t('金枝玉叶'), () => t('当公主，第一天你提名的人被处决了，当晚没人死')), calc: (c) => c.many(c.perf((f) => !!f.princessSave)) },
  { id: 'huntsman', cat: 'roles', rare: true, badge: B('GiHuntingHorn', () => t('英雄救美'), () => t('当巡山人，落难少女变成了别的镇民')), calc: (c) => c.many(c.perf((f) => !!f.huntsmanSave)) },
  { id: 'choirboy', cat: 'roles', badge: B('GiMusicalNotes', () => t('圣歌送别'), () => t('当唱诗男孩，国王在夜里死了')), calc: (c) => c.many(c.perf((f) => !!f.choirKing)) },
  { id: 'minstrel', cat: 'roles', badge: B('GiLyre', () => t('一曲醉人'), () => t('当吟游诗人，有爪牙被处决了')), calc: (c) => c.many(c.perf((f) => !!f.minstrelHit)) },
  { id: 'grandmother', cat: 'roles', badge: B('GiRockingChair', () => t('祖孙情深'), () => t('当祖母，和孙子同一晚死了')), calc: (c) => c.many(c.perf((f) => !!f.grandmaPair)) },
  { id: 'engineer', cat: 'roles', rare: true, badge: B('GiMonkeyWrench', () => t('偷梁换柱'), () => t('当工程师，恶魔换成了别的恶魔角色')), calc: (c) => c.many(c.perf((f) => !!f.engineerDemon)) },
  { id: 'cultLeader', cat: 'roles', badge: B('GiCultist', () => t('改换门庭'), () => t('当异教领袖，游戏中途换了阵营')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '异教领袖') && !!f.turned)) }, // i18n-ignore 角色名
  { id: 'pacifist', cat: 'roles', rare: true, badge: B('GiPeaceDove', () => t('以和为贵'), () => t('当和平主义者，有善良玩家上了处决台却没死')), calc: (c) => c.many(c.perf((f) => !!f.pacifistSave)) },
  { id: 'fool', cat: 'roles', badge: B('GiJesterHat', () => t('福大命大'), () => t('当弄臣，上了处决台却没死')), calc: (c) => c.many(c.perf((f) => !!f.foolSurvive)) },
  { id: 'atheist', cat: 'roles', rare: true, badge: B('GiBrokenTablet', () => t('推翻神权'), () => t('当无神论者，说书人票数过半被处决，善良赢了')), calc: (c) => c.many(c.perf((f, p) => !!f.atheistExec && !p.evil && p.win)) },
  { id: 'gnome', cat: 'roles', badge: B('GiBadGnome', () => t('护友心切'), () => t('当侏儒，当场杀了提名你朋友的人')), calc: (c) => c.many(c.perf((f) => !!f.gnomeKill)) },
  { id: 'f4Day1', cat: 'roles', badge: B('GiCoffin', () => t('功成身退'), () => t('当 F4（只在首夜得到信息的镇民），第一天被处决了')), calc: (c) => c.many(c.perf((f, p) => isF4(p.role) && f.death === 'executed' && f.deathDay === 1)) },
  {
    id: 'f4Plays', cat: 'roles', calc: (c) => c.tier(c.count((p) => isF4(p.role))), badge: [
      T(5, 'GiMagnifyingGlass', () => t('情报员'), () => t('当 F4（洗衣妇、厨师这类只在首夜得到信息的镇民）玩满 5 局')),
      T(10, 'GiSpyglass', () => t('情报专家'), () => t('当 F4 玩满 10 局')),
      T(20, 'GiSpy', () => t('情报头子'), () => t('当 F4 玩满 20 局')),
      T(30, 'GiSpiderWeb', () => t('情报之王'), () => t('当 F4 玩满 30 局')),
    ],
  },
  { id: 'empathFlanked', cat: 'roles', badge: B('GiTwoShadows', () => t('腹背受敌'), () => t('当共情者，开局两边邻座都是邪恶')), calc: (c) => c.many(c.perf((f) => !!f.empathFlanked)) },
  { id: 'undertaker', cat: 'roles', badge: B('GiTombstone', () => t('验明正身'), () => t('当送葬者，恶魔被处决了')), calc: (c) => c.many(c.perf((f) => !!f.undertakerDemon)) },
  { id: 'monk', cat: 'roles', rare: true, badge: B('GiPrayer', () => t('正中下怀'), () => t('当僧侣，守护的正好是恶魔那晚要杀的人')), calc: (c) => c.many(c.perf((f) => !!f.monkBlock)) },
  { id: 'innkeeper', cat: 'roles', badge: B('GiTavernSign', () => t('宾至如归'), () => t('当旅店老板，你保护人的那晚是平安夜')), calc: (c) => c.many(c.perf((f) => !!f.innkeeperSave)) },
  { id: 'exorcist', cat: 'roles', rare: true, badge: B('GiHolyWater', () => t('驱邪'), () => t('当驱魔人选中了恶魔，那晚是平安夜')), calc: (c) => c.many(c.perf((f) => !!f.exorcistSave)) },
  { id: 'redHerring', cat: 'roles', badge: B('GiFishingHook', () => t('咬钩了'), () => t('当占卜师，红鲱鱼被处决了')), calc: (c) => c.many(c.perf((f) => !!f.redHerringExec)) },
  { id: 'ftFirstDemon', cat: 'roles', rare: true, badge: B('GiCrystalEye', () => t('一眼看穿'), () => t('当占卜师，第一晚就验到了恶魔')), calc: (c) => c.many(c.perf((f) => !!f.ftFirstDemon)) },
  { id: 'ftBoth', cat: 'roles', rare: true, badge: B('GiThirdEye', () => t('真假难辨'), () => t('当占卜师，一晚同时验了恶魔和红鲱鱼')), calc: (c) => c.many(c.perf((f) => !!f.ftDemonHerring)) },
  { id: 'courtier', cat: 'roles', badge: B('GiWineBottle', () => t('灌醉'), () => t('当侍臣，灌醉了爪牙或恶魔')), calc: (c) => c.many(c.perf((f) => !!f.courtierEvil)) },
  { id: 'cannibal', cat: 'roles', badge: B('GiRoastChicken', () => t('食物中毒'), () => t('当食人族，吃到了邪恶，中毒了')), calc: (c) => c.many(c.perf((f) => !!f.cannibalPoisoned)) },
  { id: 'villageIdiot', cat: 'roles', badge: B('GiDunceCap', () => t('糊涂虫'), () => t('当村夫，几个村夫里醉的是你')), calc: (c) => c.many(c.perf((f) => !!f.idiotDrunk)) },
  { id: 'sailor', cat: 'roles', badge: B('GiAnchor', () => t('千杯不醉'), () => t('当水手，上了处决台却没死')), calc: (c) => c.many(c.perf((f) => !!f.sailorSurvive)) },
  { id: 'alsaahir', cat: 'roles', rare: true, badge: B('GiMagicPalm', () => t('一言定乾坤'), () => t('当戏法师，公开猜中了爪牙和恶魔，善良直接获胜')), calc: (c) => c.many(c.perf((f, p) => !!f.alsaahirCall && !p.evil && p.win)) },
  { id: 'townCrier', cat: 'roles', badge: B('GiBugleCall', () => t('听见风声'), () => t('当城镇公告员，有爪牙发起了提名')), calc: (c) => c.many(c.perf((f) => !!f.crierMinion)) },
  { id: 'flowergirl', cat: 'roles', badge: B('GiRose', () => t('花语'), () => t('当卖花女孩，恶魔举手投了票')), calc: (c) => c.many(c.perf((f) => !!f.flowergirlDemon)) },
  { id: 'bountyHunter', cat: 'roles', badge: B('GiWantedReward', () => t('赏金到手'), () => t('当赏金猎人，有邪恶的镇民被处决了')), calc: (c) => c.many(c.perf((f) => !!f.bountyEvil)) },
  { id: 'king', cat: 'roles', badge: B('GiCrownOfThorns', () => t('弑君'), () => t('当国王在夜里死了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '国王') && f.death === 'night')) }, // i18n-ignore
  { id: 'gossip', cat: 'roles', badge: B('GiSpeaker', () => t('一语成真'), () => t('当造谣者，有一晚死了至少 2 个人')), calc: (c) => c.many(c.perf((f) => !!f.gossipDouble)) },
  { id: 'preacher', cat: 'roles', badge: B('GiChurch', () => t('布道'), () => t('当传教士，选中了爪牙')), calc: (c) => c.many(c.perf((f) => !!f.preacherMinion)) },
  { id: 'lycanthrope', cat: 'roles', badge: B('GiWolfHead', () => t('月圆之夜'), () => t('当半兽人，夜里咬死了一名善良玩家')), calc: (c) => c.many(c.perf((f) => !!f.lycanKill)) },
  { id: 'soldier', cat: 'roles', badge: B('GiVisoredHelm', () => t('铜皮铁骨'), () => t('当士兵，活到了第 4 天')), calc: (c) => c.many(c.perf((f) => !!f.soldierDay4)) },
  { id: 'nightwatchman', cat: 'roles', badge: B('GiLantern', () => t('现身'), () => t('当守夜人，把身份告诉了一名玩家')), calc: (c) => c.many(c.perf((f) => !!f.nightwatchUsed)) },
  { id: 'pixie', cat: 'roles', badge: B('GiFairy', () => t('有样学样'), () => t('当小精灵，获得了那个镇民的能力')), calc: (c) => c.many(c.perf((f) => !!f.pixieGain)) },
  { id: 'oracle', cat: 'roles', badge: B('GiCrystalBall', () => t('亡者之声'), () => t('当神谕者，你还活着，邪恶玩家已经死了至少 2 个')), calc: (c) => c.many(c.perf((f) => !!f.oracleDead)) },
  { id: 'juggler', cat: 'roles', badge: B('GiJuggler', () => t('眼疾手快'), () => t('当杂耍艺人，猜中了至少 3 个角色')), calc: (c) => c.many(c.perf((f) => !!f.jugglerThree)) },
  { id: 'mathematician', cat: 'roles', badge: B('GiAbacus', () => t('乱成一锅粥'), () => t('当数学家，一晚有至少 3 个能力出了异常')), calc: (c) => c.many(c.perf((f) => !!f.mathChaos)) },
  { id: 'acrobat', cat: 'roles', badge: B('GiTightrope', () => t('失足'), () => t('当杂技演员在夜里死了，你选的人那晚中毒或醉酒')), calc: (c) => c.many(c.perf((f) => !!f.acrobatFall)) },
  { id: 'poppyGrower', cat: 'roles', badge: B('GiPoppy', () => t('花开不败'), () => t('当罂粟种植者活到了最后')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '罂粟种植者') && !f.death && p.alive !== false)) }, // i18n-ignore 用户点名要的例外
  { id: 'outsiderWin', cat: 'roles', badge: B('GiGhost', () => t('外来者得胜'), () => t('当外来者赢一局')), calc: (c) => c.many(c.teamWin('outsider')) },
  { id: 'drunk', cat: 'roles', badge: B('GiBeerStein', () => t('醉生梦死'), () => t('当一次酒鬼')), calc: (c) => c.many(c.isRole('酒鬼')) }, // i18n-ignore 角色名（英文名也认）
  { id: 'lunatic', cat: 'roles', badge: B('GiDevilMask', () => t('自封恶魔'), () => t('当一次疯子')), calc: (c) => c.many(c.isRole('疯子')) }, // i18n-ignore
  { id: 'saintMartyr', cat: 'roles', rare: true, badge: B('GiSpikedHalo', () => t('圣徒殉道'), () => t('当圣徒被处决，善良因此输了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '圣徒') && f.death === 'executed' && !p.win)) }, // i18n-ignore 角色名
  { id: 'golemPunch', cat: 'roles', badge: B('GiRockGolem', () => t('泥人一拳'), () => t('当魔像，你提名的人当场死了')), calc: (c) => c.many(c.perf((f) => !!f.golemKill)) },
  { id: 'politician', cat: 'roles', badge: B('GiWindsock', () => t('见风使舵'), () => t('当政客，变成邪恶，邪恶赢了')), calc: (c) => c.many(c.count((p) => isRoleName(p.role, '政客') && p.evil && p.win)) }, // i18n-ignore 角色名
  { id: 'recluse', cat: 'roles', badge: B('GiHoodedFigure', () => t('背锅侠'), () => t('当陌客被处决了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '陌客') && f.death === 'executed')) }, // i18n-ignore
  { id: 'mutant', cat: 'roles', badge: B('GiShouting', () => t('祸从口出'), () => t('当畸形秀演员，说漏了嘴，被说书人处决了')), calc: (c) => c.many(c.perf((f) => !!f.mutantExecuted)) },
  { id: 'goon', cat: 'roles', badge: B('GiMagnet', () => t('随波逐流'), () => t('当莽夫，游戏中途换了阵营')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '莽夫') && !!f.turned)) }, // i18n-ignore
  { id: 'damsel', cat: 'roles', rare: true, badge: B('GiClover', () => t('苦尽甘来'), () => t('当落难少女，后来变成了镇民')), calc: (c) => c.many(c.perf((f) => !!f.damselSaved)) },
  { id: 'tinker', cat: 'roles', badge: B('GiGears', () => t('飞来横祸'), () => t('当修补匠，白天突然死了')), calc: (c) => c.many(c.perf((f) => !!f.tinkerDeath)) },
  { id: 'klutz', cat: 'roles', badge: B('GiBanana', () => t('傻人有傻福'), () => t('当呆瓜死了，善良还是赢了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '呆瓜') && !!f.death && !p.evil && p.win)) }, // i18n-ignore
  { id: 'barber', cat: 'roles', badge: B('GiRazor', () => t('乾坤大挪移'), () => t('当理发师死了，当晚有两个人换了角色')), calc: (c) => c.many(c.perf((f) => !!f.barberSwap)) },
  { id: 'hatter', cat: 'roles', badge: B('GiTopHat', () => t('帽子戏法'), () => t('当帽匠死了，当晚有人换了角色')), calc: (c) => c.many(c.perf((f) => !!f.hatterSwap)) },
  { id: 'ogre', cat: 'roles', badge: B('GiOgre', () => t('物以类聚'), () => t('当食人魔，选了邪恶的朋友，邪恶赢了')), calc: (c) => c.many(c.count((p) => isRoleName(p.role, '食人魔') && p.evil && p.win)) }, // i18n-ignore 角色名
  { id: 'moonchild', cat: 'roles', badge: B('GiMoon', () => t('月下诅咒'), () => t('当月之子死了，当晚带走了一名善良玩家')), calc: (c) => c.many(c.perf((f) => !!f.moonchildCurse)) },
  { id: 'lunaticExecuted', cat: 'roles', badge: B('GiCardJoker', () => t('李代桃僵'), () => t('当疯子被处决了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '疯子') && f.death === 'executed')) }, // i18n-ignore
  { id: 'f4Drunk', cat: 'roles', badge: B('GiNewspaper', () => t('假情报'), () => t('拿着 F4（只在首夜得到信息的镇民）的牌，其实是酒鬼')), calc: (c) => c.many(c.perf((f) => !!f.f4Drunk)) },
  { id: 'butler', cat: 'roles', badge: B('GiBowTie', () => t('忠心耿耿'), () => t('当管家，一局里跟着主人投了至少 3 次票')), calc: (c) => c.many(c.perf((f) => !!f.butlerFollow)) },
  { id: 'sweetheart', cat: 'roles', badge: B('GiBrokenHeart', () => t('情深不寿'), () => t('当心上人死了，之后有人因你醉酒')), calc: (c) => c.many(c.perf((f) => !!f.sweetheartDrunk)) },
  { id: 'zealot', cat: 'roles', badge: B('GiKneeling', () => t('狂热信徒'), () => t('当狂热者，一局里投了至少 10 次票')), calc: (c) => c.many(c.perf((f) => !!f.zealotVotes)) },
  { id: 'plagueDoctor', cat: 'roles', badge: B('GiPlagueDoctorProfile', () => t('瘟疫蔓延'), () => t('当瘟疫医生死了，说书人获得了爪牙能力')), calc: (c) => c.many(c.perf((f) => !!f.plagueSpread)) },
  { id: 'heretic', cat: 'roles', badge: B('GiBurningBook', () => t('瞒天过海'), () => t('当异端分子，骗过了邪恶，善良赢了')), calc: (c) => c.many(c.count((p) => isRoleName(p.role, '异端分子') && !p.evil && p.win)) }, // i18n-ignore 用户点名要的例外
  { id: 'minionWin', cat: 'roles', badge: B('GiPoisonBottle', () => t('爪牙得胜'), () => t('当爪牙赢一局')), calc: (c) => c.many(c.teamWin('minion')) },
  { id: 'marionette', cat: 'roles', badge: B('GiPuppet', () => t('身不由己'), () => t('当一次提线木偶')), calc: (c) => c.many(c.isRole('提线木偶')) }, // i18n-ignore
  { id: 'scarletHeir', cat: 'roles', badge: B('GiLips', () => t('接班人'), () => t('开局是红唇女郎，后来变成了恶魔')), calc: (c) => c.many(c.perf((f) => !!f.scarletHeir)) },
  { id: 'hagChef', cat: 'roles', badge: B('GiCauldron', () => t('大锅乱炖'), () => t('当麻脸巫婆，一局里至少 3 次把人换成别的角色')), calc: (c) => c.many(c.perf((f) => (f.hagChanges ?? 0) >= 3)) },
  { id: 'witchCurse', cat: 'roles', badge: B('GiWitchFlight', () => t('诅咒应验'), () => t('当女巫，被你诅咒的人一提名就死了')), calc: (c) => c.many(c.perf((f) => !!f.witchCurse)) },
  { id: 'mastermind', cat: 'roles', rare: true, badge: B('GiChessKnight', () => t('运筹帷幄'), () => t('当主谋，恶魔被处决后邪恶还是赢了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '主谋') && p.win && !!f.demonExecuted)) }, // i18n-ignore 角色名
  { id: 'grimoirePeek', cat: 'roles', badge: B('GiEvilBook', () => t('偷看魔典'), () => t('当间谍或寡妇，看了魔典')), calc: (c) => c.many(c.count((p) => !!p.sawGrimoire)) },
  { id: 'psychopath', cat: 'roles', badge: B('GiDrippingKnife', () => t('白日行凶'), () => t('当精神病患者，白天杀了一个人')), calc: (c) => c.many(c.perf((f) => !!f.psychoKill)) },
  // 用户点名要的：整局拿着精神病患者（没换过角色），活着过了至少 2 个白天
  { id: 'psychoCalm', cat: 'roles', rare: true, badge: B('GiScabbard', () => t('刀不出鞘'), () => t('当精神病患者，活了至少 2 个白天，一刀没开')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '精神病患者') && !f.roleChanges && !f.psychoKill && daysAlive(f) >= 2)) }, // i18n-ignore 角色名
  { id: 'goblin', cat: 'roles', rare: true, badge: B('GiGoblinHead', () => t('舍身取义'), () => t('当哥布林被处决，邪恶赢了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '哥布林') && f.death === 'executed' && p.evil && p.win)) }, // i18n-ignore 角色名
  { id: 'vizier', cat: 'roles', badge: B('GiTurban', () => t('独断专行'), () => t('当维齐尔，票数没过半也强行处决了一个人')), calc: (c) => c.many(c.perf((f) => !!f.vizierExec)) },
  { id: 'boomdandy', cat: 'roles', rare: true, badge: B('GiUnlitBomb', () => t('一炸到底'), () => t('当炸弹人被处决，最后只剩 3 人，邪恶赢了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '炸弹人') && f.death === 'executed' && f.aliveEnd !== undefined && f.aliveEnd <= FINAL && p.win)) }, // i18n-ignore
  { id: 'summoner', cat: 'roles', badge: B('GiPentagramRose', () => t('开坛作法'), () => t('当召唤师，有人变成了恶魔，邪恶赢了')), calc: (c) => c.many(c.perf((f, p) => !!f.summoned && p.evil && p.win)) },
  { id: 'godfather', cat: 'roles', badge: B('GiCigar', () => t('以牙还牙'), () => t('当教父，白天死了外来者，当晚你多杀了一个人')), calc: (c) => c.many(c.perf((f) => !!f.godfatherKill)) },
  { id: 'cerenovus', cat: 'roles', badge: B('GiBrain', () => t('精神控制'), () => t('当洗脑师，被你洗脑的人没照做，被说书人处决了')), calc: (c) => c.many(c.perf((f) => !!f.cerenovusExec)) },
  { id: 'devilsAdvocate', cat: 'roles', badge: B('GiEvilFork', () => t('巧舌如簧'), () => t('当魔鬼代言人，有人上了处决台却没死')), calc: (c) => c.many(c.perf((f) => !!f.advocateSave)) },
  { id: 'mezepheles', cat: 'roles', badge: B('GiLoveMystery', () => t('蛊惑人心'), () => t('当灵言师，有善良玩家变成了邪恶')), calc: (c) => c.many(c.perf((f) => !!f.mezTurn)) },
  { id: 'harpy', cat: 'roles', badge: B('GiHarpy', () => t('挑拨离间'), () => t('当鹰身女妖，你选的人没照做，白天死了')), calc: (c) => c.many(c.perf((f) => !!f.harpyExec)) },
  { id: 'scapegoat', cat: 'roles', badge: B('GiSacrificialDagger', () => t('替罪羊'), () => t('当爪牙被处决，邪恶最后还是赢了')), calc: (c) => c.many(c.perf((f, p) => p.team === 'minion' && p.evil && f.death === 'executed' && p.win)) },
  { id: 'baron', cat: 'roles', badge: B('GiSwordman', () => t('借刀杀人'), () => t('当男爵，有外来者被处决了')), calc: (c) => c.many(c.perf((f) => !!f.baronOutsider)) },
  { id: 'fearmonger', cat: 'roles', rare: true, badge: B('GiScreaming', () => t('恐惧成真'), () => t('当恐惧之灵，你选中的人被处决了')), calc: (c) => c.many(c.perf((f) => !!f.fearExec)) },
  { id: 'evilTwin', cat: 'roles', rare: true, badge: B('GiGemini', () => t('以假乱真'), () => t('当镜像双子，善良的那个双子被处决了')), calc: (c) => c.many(c.perf((f) => !!f.twinExec)) },
  { id: 'poisoner', cat: 'roles', badge: B('GiChemicalDrop', () => t('毒计'), () => t('当投毒者，你下过毒的善良玩家被处决了')), calc: (c) => c.many(c.perf((f) => !!f.poisonerExec)) },
  { id: 'assassin', cat: 'roles', badge: B('GiPlainDagger', () => t('一击必杀'), () => t('当刺客，一晚死了至少 2 个人')), calc: (c) => c.many(c.perf((f) => !!f.assassinDouble)) },
  { id: 'wizard', cat: 'roles', badge: B('GiMagicLamp', () => t('心想事成'), () => t('当巫师许愿成功，邪恶赢了')), calc: (c) => c.many(c.perf((f, p) => !!f.wizardWish && p.evil && p.win)) },
  { id: 'organGrinder', cat: 'roles', badge: B('GiPianoKeys', () => t('琴声悠扬'), () => t('当街头风琴手，一整局没让自己醉酒过')), calc: (c) => c.many(c.perf((f) => !!f.grinderSober)) },
  { id: 'lilMonsta', cat: 'roles', rare: true, badge: B('GiBabyBottle', () => t('轮流带娃'), () => t('小怪宝局里，所有邪恶玩家都照看过小怪宝，你是其中之一')), calc: (c) => c.many(c.perf((f) => !!f.monstaAll)) },
  {
    id: 'demonWin', cat: 'roles', repeat: true, calc: (c) => c.tier(c.teamWin('demon')), badge: [
      T(1, 'GiHornedSkull', () => t('恶魔得胜'), () => t('当恶魔赢一局')),
      T(3, 'GiCrownedSkull', () => t('恶魔领主'), () => t('当恶魔赢 3 局')),
      T(5, 'GiImpLaugh', () => t('魔王'), () => t('当恶魔赢 5 局')),
      T(10, 'GiBatwingEmblem', () => t('万魔之主'), () => t('当恶魔赢 10 局')),
    ],
  },
  { id: 'demonTwice', cat: 'roles', rare: true, badge: B('GiDiceFire', () => t('天选之魔'), () => t('连着两局拿到恶魔')), calc: (c) => c.many(c.demonPairs) },
  { id: 'evilRun', cat: 'roles', rare: true, badge: B('GiBullHorns', () => t('邪恶体质'), () => t('连着 3 局都在邪恶阵营')), calc: (c) => c.many(c.plays.filter((p, i) => p.evil && !!c.plays[i + 1]?.evil && !!c.plays[i + 2]?.evil).length) },
  { id: 'charmedAway', cat: 'roles', rare: true, badge: B('GiSnakeBite', () => t('反被蛇咬'), () => t('当恶魔被舞蛇人选中，换成了舞蛇人')), calc: (c) => c.many(c.perf((f) => !!f.charmedAway)) },
  { id: 'possessed', cat: 'roles', rare: true, badge: B('GiBrainTentacle', () => t('被附身'), () => t('开局是外来者，后来变成了恶魔（比如方古跳到你身上）')), calc: (c) => c.many(c.perf((f) => !!f.possessed)) },
  { id: 'leviathan', cat: 'roles', badge: B('GiGiantSquid', () => t('深海巨兽'), () => t('当利维坦撑到第 5 天，邪恶赢了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '利维坦') && p.win && f.days >= 5)) }, // i18n-ignore
  { id: 'starPass', cat: 'roles', rare: true, badge: B('GiStarSwirl', () => t('星火相传'), () => t('当小恶魔在夜里死了，同一晚有爪牙变成了小恶魔')), calc: (c) => c.many(c.perf((f) => !!f.starPass)) },
  { id: 'fangJump', cat: 'roles', rare: true, badge: B('GiBodySwapping', () => t('移魂换体'), () => t('当方古在夜里死了，同一晚有外来者变成了方古')), calc: (c) => c.many(c.perf((f) => !!f.fangJump)) },
  { id: 'vortox', cat: 'roles', rare: true, badge: B('GiVortex', () => t('颠倒是非'), () => t('当涡流，因为白天没有人被处决，邪恶赢了')), calc: (c) => c.many(c.perf((f, p) => isRoleName(p.role, '涡流') && p.win && !!f.noExecEnd)) }, // i18n-ignore
  { id: 'poBurst', cat: 'roles', badge: B('GiMuscleUp', () => t('蓄力一击'), () => t('当珀，一晚死了至少 3 个人')), calc: (c) => c.many(c.perf((f) => !!f.poBurst)) },
  { id: 'riot', cat: 'roles', badge: B('GiRiotShield', () => t('满城风雨'), () => t('当暴乱，一天里死了至少 3 个人')), calc: (c) => c.many(c.perf((f) => !!f.riotBurst)) },
  { id: 'shabaloth', cat: 'roles', badge: B('GiSharpSmile', () => t('吞吐自如'), () => t('当沙巴洛斯，你吐出来的人复活了')), calc: (c) => c.many(c.perf((f) => !!f.shabalothRevive)) },
  { id: 'hadikhia', cat: 'roles', rare: true, badge: B('GiMoebiusTriangle', () => t('三人同命'), () => t('当哈迪寂亚，一晚死了 3 个人')), calc: (c) => c.many(c.perf((f) => !!f.hadikhiaBurst)) },
  { id: 'vigormortis', cat: 'roles', badge: B('GiRaiseZombie', () => t('亡者大军'), () => t('当亡骨魔，夜里杀了一个爪牙')), calc: (c) => c.many(c.perf((f) => !!f.vigorMinion)) },
  { id: 'lleech', cat: 'roles', badge: B('GiLeechingWorm', () => t('不死之身'), () => t('当痢蛭，上了处决台却没死')), calc: (c) => c.many(c.perf((f) => !!f.lleechSurvive)) },
  { id: 'zombuul', cat: 'roles', badge: B('GiShamblingZombie', () => t('装死'), () => t('当僵怖，上了处决台却没死')), calc: (c) => c.many(c.perf((f) => !!f.zombuulSurvive)) },
  { id: 'yaggababble', cat: 'roles', rare: true, badge: B('GiTalk', () => t('一语成谶'), () => t('当牙噶巴卜，一晚死了至少 3 个人')), calc: (c) => c.many(c.perf((f) => !!f.yaggaBurst)) },
  { id: 'ojo', cat: 'roles', rare: true, badge: B('GiEyeball', () => t('指名道姓'), () => t('当奥赫，至少猜了两晚，每次都猜中在场的角色')), calc: (c) => c.many(c.perf((f) => !!f.ojoHit)) },
  { id: 'pukka', cat: 'roles', badge: B('GiPoisonGas', () => t('慢性毒药'), () => t('当普卡，连着 3 晚都有人死')), calc: (c) => c.many(c.perf((f) => !!f.pukkaChain)) },
  { id: 'legion', cat: 'roles', rare: true, badge: B('GiSpartanHelmet', () => t('众志成城'), () => t('当军团，有人票数过半，但投票的全是邪恶，当天没被处决')), calc: (c) => c.many(c.perf((f) => !!f.legionHold)) },
  { id: 'noDashii', cat: 'roles', badge: B('GiCentipede', () => t('毒邻'), () => t('当诺-达鲺，被你毒到的邻座被处决了')), calc: (c) => c.many(c.perf((f) => !!f.nodashiiExec)) },
  { id: 'lordOfTyphon', cat: 'roles', rare: true, badge: B('GiChessKing', () => t('弃车保帅'), () => t('当堤丰之首，两边的爪牙都被处决了，邪恶还是赢了')), calc: (c) => c.many(c.perf((f, p) => !!f.typhonSacrifice && p.evil && p.win)) },
  { id: 'traveler', cat: 'roles', badge: B('GiBackpack', () => t('过客'), () => t('当一次旅行者')), calc: (c) => c.many(c.s.byTeam.traveler.games) },
  { id: 'gunKill', cat: 'roles', badge: B('GiRevolver', () => t('枪下亡魂'), () => t('当枪手，投票后杀了一个投票的人')), calc: (c) => c.many(c.perf((f) => !!f.gunKill)) },
  { id: 'butcher', cat: 'roles', rare: true, badge: B('GiMeatCleaver', () => t('一日双斩'), () => t('当屠夫，同一天处决了两个人')), calc: (c) => c.many(c.perf((f) => !!f.doubleExec)) },
  { id: 'scapegoatTraveler', cat: 'roles', badge: B('GiGoat', () => t('代人受过'), () => t('当替罪羊（旅行者），没被提名却在白天被处决了')), calc: (c) => c.many(c.perf((f) => !!f.scapegoatExec)) },
  { id: 'harlot', cat: 'roles', badge: B('GiMartini', () => t('共赴黄泉'), () => t('当交际花，和另一个人在同一晚死了')), calc: (c) => c.many(c.perf((f) => !!f.harlotPair)) },
  { id: 'gangster', cat: 'roles', badge: B('GiBrassKnuckles', () => t('清理门户'), () => t('当黑帮，白天杀了邻座')), calc: (c) => c.many(c.perf((f) => !!f.gangsterKill)) },
  { id: 'judge', cat: 'roles', badge: B('GiGavel', () => t('金口玉言'), () => t('当法官，用能力改了一次处决的结果')), calc: (c) => c.many(c.perf((f) => !!f.judgeCall)) },
  { id: 'voudon', cat: 'roles', rare: true, badge: B('GiVoodooDoll', () => t('亡灵审判'), () => t('当巫毒师，全靠死人的票处决了一个人')), calc: (c) => c.many(c.perf((f) => !!f.voudonExec)) },
  { id: 'exiled', cat: 'roles', badge: B('GiExitDoor', () => t('逐客令'), () => t('当旅行者被流放')), calc: (c) => c.many(c.perf((f, p) => f.death === 'exiled' || (p.team === 'traveler' && f.death === 'executed'))) },
  { id: 'deviant', cat: 'roles', badge: B('GiClown', () => t('逗你玩'), () => t('当怪咖被提名流放，当天却没死')), calc: (c) => c.many(c.perf((f) => !!f.deviantSafe)) },
  { id: 'beggar', cat: 'roles', badge: B('GiBowlOfRice', () => t('化缘'), () => t('当乞丐投了票')), calc: (c) => c.many(c.perf((f) => !!f.beggarVote)) },
  { id: 'cacklejack', cat: 'roles', badge: B('GiPartyHat', () => t('恶作剧'), () => t('当笑匠，有人在夜里换了角色')), calc: (c) => c.many(c.perf((f) => !!f.cacklejackSwap)) },
  { id: 'boneCollector', cat: 'roles', badge: B('GiSkeleton', () => t('唤醒亡魂'), () => t('当集骨者，让一名死了的玩家重获能力')), calc: (c) => c.many(c.perf((f) => !!f.boneCollect)) },
  { id: 'bishop', cat: 'roles', badge: B('GiHolySymbol', () => t('代天行罚'), () => t('当主教，说书人提名的人被处决了')), calc: (c) => c.many(c.perf((f) => !!f.bishopExec)) },
  { id: 'thief', cat: 'roles', badge: B('GiRobber', () => t('釜底抽薪'), () => t('当窃贼，一次提名因为你偷的票没过半')), calc: (c) => c.many(c.perf((f) => !!f.thiefSteal)) },
  { id: 'bureaucrat', cat: 'roles', badge: B('GiStamper', () => t('一锤定音'), () => t('当官员，靠你多给的票处决了一个人')), calc: (c) => c.many(c.perf((f) => !!f.bureaucratExec)) },
  { id: 'barista', cat: 'roles', badge: B('GiCoffeeBeans', () => t('双倍浓缩'), () => t('当咖啡师，让一名玩家的能力生效两次')), calc: (c) => c.many(c.perf((f) => !!f.baristaTwice)) },

  // ——— 游戏中途换角色、换阵营 ———
  { id: 'reborn', cat: 'change', badge: B('GiTransform', () => t('改头换面'), () => t('游戏中途换了角色')), calc: (c) => c.many(c.perf((f) => (f.roleChanges ?? 0) > 0)) },
  { id: 'thrice', cat: 'change', rare: true, badge: B('GiCycle', () => t('三生三世'), () => t('一局里至少换了两次角色')), calc: (c) => c.many(c.perf((f) => (f.roleChanges ?? 0) >= 2)) },
  { id: 'shapeshifter', cat: 'change', rare: true, badge: B('GiMirrorMirror', () => t('变幻莫测'), () => t('一局里至少换了三次角色')), calc: (c) => c.many(c.perf((f) => (f.roleChanges ?? 0) >= 3)) },
  { id: 'crowned', cat: 'change', badge: B('GiCrown', () => t('黄袍加身'), () => t('游戏中途变成了恶魔')), calc: (c) => c.many(c.perf((f) => !!f.becameDemon)) },
  { id: 'heir', cat: 'change', rare: true, badge: B('GiFamilyTree', () => t('后继有人'), () => t('当恶魔时恶魔换成了别人，邪恶最后还是赢了')), calc: (c) => c.many(c.perf((f, p) => !!f.passedDemon && p.evil && p.win)) },
  { id: 'redeemed', cat: 'change', badge: B('GiSun', () => t('弃暗投明'), () => t('游戏中途变成了善良')), calc: (c) => c.many(c.perf((f) => f.turned === 'good')) },
  { id: 'fallen', cat: 'change', badge: B('GiBatWing', () => t('误入歧途'), () => t('游戏中途变成了邪恶')), calc: (c) => c.many(c.perf((f) => f.turned === 'evil')) },
  { id: 'turncoat', cat: 'change', badge: B('GiSwitchWeapon', () => t('反戈一击'), () => t('游戏中途换了阵营，还赢了')), calc: (c) => c.many(c.perf((f, p) => !!f.turned && p.win)) },

  // ——— 表现 ———
  {
    id: 'demonHunter', cat: 'play', repeat: true, calc: (c) => c.tier(c.s.perf.votedDemon), badge: [
      T(1, 'GiBowArrow', () => t('猎魔人'), () => t('投票处决了恶魔')),
      T(5, 'GiAllSeeingEye', () => t('火眼金睛'), () => t('投票处决恶魔 5 次')),
      T(10, 'GiWingedSword', () => t('降妖除魔'), () => t('投票处决恶魔 10 次')),
      T(25, 'GiHolyGrail', () => t('屠魔英雄'), () => t('投票处决恶魔 25 次')),
    ],
  },
  { id: 'betrayal', cat: 'play', rare: true, badge: B('GiBackstab', () => t('大义灭亲'), () => t('自己是邪恶，却投票处决了恶魔')), calc: (c) => c.many(c.perf((f, p) => p.evil && f.votedDemon > 0)) },
  { id: 'ghostVote', cat: 'play', badge: B('GiGhostAlly', () => t('亡灵之票'), () => t('死了以后用死人票投出了恶魔')), calc: (c) => c.many(c.sum((f) => f.deadVoteDemon ?? 0)) },
  { id: 'keyVote', cat: 'play', badge: B('GiKey', () => t('关键一票'), () => t('你这一票刚好够处决')), calc: (c) => c.many(c.sum((f) => f.keyVote ?? 0)) },
  { id: 'jinx', cat: 'play', badge: B('GiMilkCarton', () => t('毒奶'), () => t('一局里投了至少 5 次票，一次都没处决成')), calc: (c) => c.many(c.perf((f) => f.votes >= 5 && f.votedOut === 0)) },
  { id: 'deadRevenge', cat: 'play', rare: true, badge: B('GiDrippingBlade', () => t('死后复仇'), () => t('死了以后用死人票，处决了以前提名过你的人')), calc: (c) => c.many(c.perf((f) => !!f.deadRevenge)) },
  { id: 'sharpshooter', cat: 'play', badge: B('GiBullseye', () => t('弹无虚发'), () => t('一局里投了至少 3 次票，每一票都处决了人')), calc: (c) => c.many(c.perf((f) => f.votes >= 3 && f.votedOut >= f.votes)) },
  { id: 'evilOnlyVotes', cat: 'play', badge: B('GiBinoculars', () => t('明察秋毫'), () => t('你是善良，一局里投了至少 3 次票，投的全是邪恶')), calc: (c) => c.many(c.perf((f, p) => !p.evil && f.votes >= 3 && !!f.evilOnlyVotes)) },
  { id: 'selfVote', cat: 'play', badge: B('GiWolfTrap', () => t('自投罗网'), () => t('投票处决了自己')), calc: (c) => c.many(c.sum((f) => f.selfVote ?? 0)) },
  { id: 'selfSacrifice', cat: 'play', badge: B('GiGuillotine', () => t('引颈就戮'), () => t('提名了自己，并被处决')), calc: (c) => c.many(c.sum((f) => f.selfNomExecuted ?? 0)) },
  { id: 'nomExecuted', cat: 'play', badge: B('GiPointing', () => t('一呼百应'), () => t('你提名的人一共被处决了 10 次')), calc: (c) => c.once(c.sum((f) => f.nomExecuted ?? 0), 10) },
  { id: 'oneShot', cat: 'play', rare: true, badge: B('GiTargetArrows', () => t('不鸣则已'), () => t('整局只提名了一次，就处决了恶魔')), calc: (c) => c.many(c.perf((f) => f.nominations === 1 && (f.calledDemon ?? 0) >= 1)) },
  { id: 'clutch', cat: 'play', badge: B('GiAlarmClock', () => t('绝杀'), () => t('只剩 4 人以内时，你提名的恶魔被处决了')), calc: (c) => c.many(c.sum((f) => f.clutchDemon ?? 0)) },
  { id: 'calledDemon', cat: 'play', badge: B('GiSyringe', () => t('一针见血'), () => t('你提名的恶魔被处决了')), calc: (c) => c.many(c.sum((f) => f.calledDemon ?? 0)) },
  { id: 'insight', cat: 'play', rare: true, badge: B('GiEyeTarget', () => t('慧眼识人'), () => t('你是善良，一局里你提名的人有至少 2 个邪恶被处决')), calc: (c) => c.many(c.perf((f, p) => !p.evil && (f.enemyNomExecuted ?? 0) >= 2)) },
  { id: 'framer', cat: 'play', rare: true, badge: B('GiDualityMask', () => t('颠倒黑白'), () => t('你是邪恶，一局里你提名的人有至少 2 个善良被处决')), calc: (c) => c.many(c.perf((f, p) => p.evil && (f.enemyNomExecuted ?? 0) >= 2)) },
  { id: 'soloNom', cat: 'play', badge: B('GiOpenPalm', () => t('孤掌难鸣'), () => t('你提名了人，结果只有你自己投了票')), calc: (c) => c.many(c.sum((f) => f.soloNoms ?? 0)) },
  { id: 'faceOff', cat: 'play', badge: B('GiCrossedPistols', () => t('针锋相对'), () => t('同一天里你提名了他，他也提名了你')), calc: (c) => c.many(c.perf((f) => !!f.faceOff)) },
  { id: 'swiftJustice', cat: 'play', rare: true, badge: B('GiExecutionerHood', () => t('首日斩首'), () => t('你在善良阵营，第一天就处决了恶魔')), calc: (c) => c.many(c.perf((f, p) => !p.evil && !!f.demonDay1)) },
  { id: 'friendlyFire', cat: 'play', badge: B('GiUnfriendlyFire', () => t('误伤友军'), () => t('自己是善良，投票处决了善良的人')), calc: (c) => c.many(c.sum((f, p) => (p.evil ? 0 : f.votedTeammate ?? 0))) },
  { id: 'nominator', cat: 'play', badge: B('GiMegaphone', () => t('积极分子'), () => t('一共发起 30 次提名')), calc: (c) => c.once(c.s.perf.nominations, 30) },
  { id: 'vanguard', cat: 'play', badge: B('GiFlyingFlag', () => t('急先锋'), () => t('一局里每天第一个提名的都是你（至少 3 天）')), calc: (c) => c.many(c.perf((f) => (f.firstNoms ?? 0) >= 3 && f.firstNoms === f.nomDays)) },
  { id: 'nomSpree', cat: 'play', badge: B('GiHammerDrop', () => t('提名狂魔'), () => t('一局里提名至少 4 次')), calc: (c) => c.many(c.perf((f) => f.nominations >= 4)) },
  { id: 'handRaiser', cat: 'play', badge: B('GiHand', () => t('举手狂人'), () => t('一局里投了至少 8 次票')), calc: (c) => c.many(c.perf((f) => f.votes >= 8)) },
  { id: 'fence', cat: 'play', badge: B('GiWoodenFence', () => t('墙头草'), () => t('一局里每次提名你都举了手（至少 5 次）')), calc: (c) => c.many(c.perf((f) => f.votes >= 5 && f.votes >= (f.nomsTotal ?? Infinity))) },
  { id: 'abstainer', cat: 'play', badge: B('GiCancel', () => t('冷眼旁观'), () => t('一整局一票都没投')), calc: (c) => c.many(c.perf((f) => f.days >= 2 && f.votes === 0)) },
  { id: 'target', cat: 'play', badge: B('GiHumanTarget', () => t('众矢之的'), () => t('一局里被提名至少 3 次')), calc: (c) => c.many(c.perf((f) => f.nominated >= 3)) },
  { id: 'dodge', cat: 'play', badge: B('GiLifeBuoy', () => t('死里逃生'), () => t('一局里被提名过，还活到了最后')), calc: (c) => c.many(c.perf((f) => f.nominated > 0 && !f.death)) },
  { id: 'ironWall', cat: 'play', rare: true, badge: B('GiStoneWall', () => t('铜墙铁壁'), () => t('一局里被提名至少 3 次，还活到了最后')), calc: (c) => c.many(c.perf((f) => f.nominated >= 3 && !f.death)) },
  { id: 'closeCall', cat: 'play', rare: true, badge: B('GiCrackedShield', () => t('九死一生'), () => t('一局里上了两次处决台，都没死')), calc: (c) => c.many(c.perf((f) => (f.blockSaved ?? 0) >= 2)) },
  { id: 'blockSaved', cat: 'play', badge: B('GiHealingShield', () => t('刀下留人'), () => t('上了处决台，却没被处决')), calc: (c) => c.many(c.sum((f) => f.blockSaved ?? 0)) },
  { id: 'oneShort', cat: 'play', badge: B('GiRazorBlade', () => t('一票之差'), () => t('差一票就够处决你，你没被处决')), calc: (c) => c.many(c.sum((f) => f.oneShort ?? 0)) },
  { id: 'zeroNom', cat: 'play', badge: B('GiSheep', () => t('人畜无害'), () => t('被人提名，结果一票都没有')), calc: (c) => c.many(c.sum((f) => f.zeroNoms ?? 0)) },
  { id: 'spotlight', cat: 'play', rare: true, badge: B('GiSurroundedEye', () => t('万众瞩目'), () => t('同一晚被至少 3 个人选中')), calc: (c) => c.many(c.perf((f) => (f.chosenBy ?? 0) >= 3)) },
  { id: 'mutualPick', cat: 'play', badge: B('GiTelepathy', () => t('心有灵犀'), () => t('夜里你选了一个人，同一晚他也选了你')), calc: (c) => c.many(c.perf((f) => !!f.mutualPick)) },
  { id: 'ticketKept', cat: 'play', badge: B('GiHastyGrave', () => t('带进棺材'), () => t('死后又有至少 3 次提名，你的死人票却一直没用')), calc: (c) => c.many(c.perf((f) => !!f.ticketKept)) },
  { id: 'bystander', cat: 'play', badge: B('GiPopcorn', () => t('吃瓜群众'), () => t('一整局没提名、没被提名，活到了最后')), calc: (c) => c.many(c.perf((f) => f.days >= 2 && f.nominations === 0 && f.nominated === 0 && !f.death)) },
  { id: 'soldOut', cat: 'play', badge: B('GiPayMoney', () => t('被队友卖了'), () => t('你是邪恶，投票处决你的人里有至少 2 个邪恶队友')), calc: (c) => c.many(c.perf((f) => !!f.soldOut)) },
  { id: 'tearfulCut', cat: 'play', badge: B('GiSwordBreak', () => t('挥泪斩马谡'), () => t('你是邪恶，投票处决了自己的队友，邪恶最后赢了')), calc: (c) => c.many(c.perf((f, p) => !!f.votedMinion && p.evil && p.win)) },
  { id: 'teamSacrifice', cat: 'play', badge: B('GiCampfire', () => t('队友祭天'), () => t('你是善良，被处决时投你的大多是善良的人')), calc: (c) => c.many(c.perf((f) => !!f.executedByTeam)) },
  { id: 'unanimousOut', cat: 'play', rare: true, badge: B('GiBootKick', () => t('全票打飞'), () => t('被全票处决，连你自己和有死人票的人都投了')), calc: (c) => c.many(c.perf((f) => !!f.unanimousOut)) },
  { id: 'firstBlood', cat: 'play', badge: B('GiBattleAxe', () => t('第一刀'), () => t('第一天就被处决')), calc: (c) => c.many(c.perf((f) => f.death === 'executed' && f.deathDay === 1)) },
  { id: 'demonDown1', cat: 'play', rare: true, badge: B('GiBrokenSkull', () => t('出师未捷'), () => t('当恶魔第一天就被处决')), calc: (c) => c.many(c.perf((f, p) => p.team === 'demon' && p.evil && f.death === 'executed' && f.deathDay === 1)) },
  { id: 'goldenCicada', cat: 'play', rare: true, badge: B('GiCloak', () => t('金蝉脱壳'), () => t('当恶魔被处决了，邪恶还是赢了')), calc: (c) => c.many(c.perf((f, p) => p.team === 'demon' && f.death === 'executed' && p.win)) },
  { id: 'invisible', cat: 'play', badge: B('GiInvisible', () => t('隐身大师'), () => t('当恶魔赢，整局没被提名过')), calc: (c) => c.many(c.perf((f, p) => p.team === 'demon' && p.win && f.nominated === 0)) },
  { id: 'disguise', cat: 'play', badge: B('GiDominoMask', () => t('完美伪装'), () => t('当爪牙赢，整局没被提名过')), calc: (c) => c.many(c.perf((f, p) => p.team === 'minion' && p.win && f.nominated === 0)) },
  { id: 'dodgedDemon', cat: 'play', rare: true, badge: B('GiDodging', () => t('命不该绝'), () => t('夜里被恶魔选中，却活过了这一晚')), calc: (c) => c.many(c.perf((f) => (f.dodgedDemon ?? 0) > 0)) },
  { id: 'nineLives', cat: 'play', rare: true, badge: B('GiCat', () => t('九命猫'), () => t('一局里被恶魔选中两次，两次都活了下来')), calc: (c) => c.many(c.perf((f) => (f.dodgedDemon ?? 0) >= 2)) },
  { id: 'revive', cat: 'play', rare: true, badge: B('GiSprout', () => t('起死回生'), () => t('死了又被救活')), calc: (c) => c.many(c.perf((f) => (f.revived ?? 0) > 0)) },
  { id: 'martyr', cat: 'play', badge: B('GiAngelWings', () => t('虽死犹荣'), () => t('自己死了，但阵营赢了，一共 5 次')), calc: (c) => c.once(c.perf((f, p) => !!f.death && p.win), 5) },
  { id: 'survivor', cat: 'play', badge: B('GiHeartBeats', () => t('幸存者'), () => t('活到最后 10 次')), calc: (c) => c.once(c.s.perf.death.alive, 10) },
  { id: 'loneHero', cat: 'play', badge: B('GiKnightBanner', () => t('孤胆英雄'), () => t('游戏结束时善良阵营只剩你还活着，并且赢了')), calc: (c) => c.many(c.perf((f, p) => !!f.soleGood && p.win)) },
  { id: 'finalThree', cat: 'play', badge: B('GiDiceSixFacesThree', () => t('最后三人'), () => t('活到只剩 3 人的决战，并且赢了')), calc: (c) => c.many(c.perf((f, p) => f.aliveEnd !== undefined && f.aliveEnd <= FINAL && !f.death && p.win)) },

  // ——— 一局的长短、一天玩几局 ———
  { id: 'quickWin', cat: 'length', badge: B('GiStopwatch', () => t('速战速决'), () => t('只打了两天就赢了一局')), calc: (c) => c.many(c.perf((f, p) => p.win && f.days > 0 && f.days <= 2)) },
  { id: 'longGame', cat: 'length', badge: B('GiHourglass', () => t('持久战'), () => t('有一局打到了第 6 天')), calc: (c) => c.many(c.perf((f) => f.days >= LONG), LONG, c.maxOf(c.plays.map((p) => p.perf?.days ?? 0))) },
  { id: 'blitz', cat: 'length', badge: B('GiFastArrow', () => t('闪电战'), () => t('一局 30 分钟内打完')), calc: (c) => c.many(c.perf((f) => (f.minutes ?? 0) > 0 && (f.minutes ?? 0) <= 30)) },
  { id: 'epic', cat: 'length', badge: B('GiMountains', () => t('史诗之战'), () => t('一局打了至少 3 小时')), calc: (c) => c.many(c.perf((f) => (f.minutes ?? 0) >= EPIC_MINUTES)) },
  { id: 'bigTable', cat: 'length', badge: B('GiRoundTable', () => t('座无虚席'), () => t('玩一局 15 人以上的大局')), calc: (c) => c.many(c.count((p) => p.playerCount >= BIG_TABLE), BIG_TABLE, c.maxOf(c.plays.map((p) => p.playerCount))) },
  {
    id: 'hours', cat: 'length', calc: (c) => c.tier(Math.floor(c.s.perf.minutes / 60)), badge: [
      T(10, 'GiCandleLight', () => t('挑灯夜战'), () => t('累计玩满 10 小时')),
      T(24, 'GiCoffeeCup', () => t('通宵达旦'), () => t('累计玩满 24 小时')),
      T(50, 'GiRingingBell', () => t('钟楼常驻'), () => t('累计玩满 50 小时')),
      T(100, 'GiSandsOfTime', () => t('钟楼之魂'), () => t('累计玩满 100 小时')),
    ],
  },
  { id: 'marathonDay', cat: 'length', badge: B('GiClockwork', () => t('连轴转'), () => t('一天里玩 5 局')), calc: (c) => c.once(c.maxOf([...c.byDay.values()].map((ps) => ps.length)), 5) },
  { id: 'dayStreak', cat: 'length', badge: B('GiCalendar', () => t('钟楼打卡'), () => t('连续 7 天每天都玩了')), calc: (c) => c.once(c.dayStreak, 7) },
  { id: 'earlyBird', cat: 'length', badge: B('GiRooster', () => t('早鸟'), () => t('一局在上午 6 点到 12 点之间结束')), calc: (c) => c.many(c.count((p) => { const h = p.endedAt > 0 ? localTime(p.endedAt).h : -1; return h >= 6 && h < 12 })) },
  { id: 'nightOwl', cat: 'length', badge: B('GiBat', () => t('夜猫子'), () => t('一局在凌晨 0 点到 5 点之间结束')), calc: (c) => c.many(c.count((p) => p.endedAt > 0 && localTime(p.endedAt).h < 5)) },

  // ——— MVP ———
  {
    id: 'peerMvp', cat: 'mvp', repeat: true, calc: (c) => c.tier(c.s.peerMvp.mvp), badge: [
      T(1, 'GiThumbUp', () => t('脱颖而出'), () => t('被同桌玩家投票评为本局 MVP')),
      T(3, 'GiPartyPopper', () => t('人气之星'), () => t('被同桌玩家评为 MVP 3 次')),
      T(5, 'GiStarStruck', () => t('众望所归'), () => t('被同桌玩家评为 MVP 5 次')),
      T(10, 'GiAncientColumns', () => t('名人堂'), () => t('被同桌玩家评为 MVP 10 次')),
    ],
  },
  {
    // 投给你的 MVP 票加起来（没当选的那几局的票也算）
    id: 'peerVotes', cat: 'mvp', calc: (c) => c.tier(c.s.peerMvp.votes), badge: [
      T(10, 'GiVote', () => t('小有名气'), () => t('累计得到 10 张 MVP 票')),
      T(25, 'GiLoveLetter', () => t('人见人爱'), () => t('累计得到 25 张 MVP 票')),
      T(50, 'GiStarsStack', () => t('人气爆棚'), () => t('累计得到 50 张 MVP 票')),
      T(100, 'GiCrownedHeart', () => t('万人迷'), () => t('累计得到 100 张 MVP 票')),
    ],
  },
  { id: 'peerGoodMvp', cat: 'mvp', badge: B('GiGuardedTower', () => t('中流砥柱'), () => t('在善良阵营被同桌玩家评为 MVP')), calc: (c) => c.many(c.count((p) => !!p.peerMvp && !p.evil)) },
  { id: 'peerBothSides', cat: 'mvp', badge: B('GiYinYang', () => t('八面玲珑'), () => t('在善良、邪恶阵营都被同桌玩家评为过 MVP')), calc: (c) => c.once(c.count((p) => !!p.peerMvp && !p.evil) > 0 && c.count((p) => !!p.peerMvp && p.evil) > 0 ? 1 : 0, 1) },
  { id: 'unanimous', cat: 'mvp', rare: true, badge: B('GiLaurelCrown', () => t('一致好评'), () => t('投 MVP 的人全都投了你（至少 5 票）')), calc: (c) => c.many(c.count((p) => !!p.peerMvp && (p.peerVoters ?? 0) >= 5 && p.peerVotes === p.peerVoters)) },
  { id: 'peerLoseMvp', cat: 'mvp', badge: B('GiBrokenRibbon', () => t('虽败犹荣'), () => t('输了，但被同桌玩家评为 MVP')), calc: (c) => c.many(c.count((p) => !!p.peerMvp && !p.win)) },
  { id: 'peerEvilMvp', cat: 'mvp', badge: B('GiClapperboard', () => t('影帝'), () => t('在邪恶阵营被同桌玩家评为 MVP')), calc: (c) => c.many(c.count((p) => !!p.peerMvp && p.evil)) },
  { id: 'peerDeadMvp', cat: 'mvp', badge: B('GiSparkSpirit', () => t('英魂不散'), () => t('中途死了，还是被同桌玩家评为 MVP')), calc: (c) => c.many(c.perf((f, p) => !!f.death && !!p.peerMvp)) },
  { id: 'peerRepeat', cat: 'mvp', badge: B('GiLaurels', () => t('蝉联'), () => t('连着两局被同桌玩家评为 MVP')), calc: (c) => c.many(c.plays.filter((p, i) => !!p.peerMvp && !!c.plays[i + 1]?.peerMvp).length) },
  { id: 'peerThree', cat: 'mvp', rare: true, badge: B('GiPodiumWinner', () => t('三连冠'), () => t('连着三局被同桌玩家评为 MVP')), calc: (c) => c.many(c.plays.filter((p, i) => !!p.peerMvp && !!c.plays[i + 1]?.peerMvp && !!c.plays[i + 2]?.peerMvp).length) },
  // AI 复盘评的 MVP 少一点，以玩家评选为主
  {
    id: 'mvp', cat: 'mvp', repeat: true, calc: (c) => c.tier(c.s.mvp.win + c.s.mvp.lose + c.s.mvp.mvp), badge: [
      T(1, 'GiRobotAntennas', () => t('AI 点赞'), () => t('被 AI 复盘评为 MVP')),
      T(3, 'GiMicrochip', () => t('AI 偏爱'), () => t('被 AI 复盘评为 MVP 3 次')),
      T(5, 'GiCircuitry', () => t('AI 钦点'), () => t('被 AI 复盘评为 MVP 5 次')),
      T(10, 'GiArtificialIntelligence', () => t('AI 封神'), () => t('被 AI 复盘评为 MVP 10 次')),
    ],
  },
  { id: 'doubleMvp', cat: 'mvp', badge: B('GiGems', () => t('双料 MVP'), () => t('同一局里 AI 复盘和同桌玩家都评你为 MVP')), calc: (c) => c.many(c.count((p) => !!p.peerMvp && (p.mvp?.length ?? 0) > 0)) },

  // ——— 一起玩的人 ———
  { id: 'mates10', cat: 'mates', badge: B('GiThreeFriends', () => t('广交朋友'), () => t('和 10 个不同的人一起玩过（要对方也登录）')), calc: (c) => c.once(c.s.mates.length, 10) },
  { id: 'partner', cat: 'mates', badge: B('GiShakingHands', () => t('老搭档'), () => t('和同一个人一起玩 10 局')), calc: (c) => c.once(c.maxOf(c.s.mates.map((m) => m.games)), 10) },
  { id: 'nemesis', cat: 'mates', rare: true, badge: B('GiCrossedSwords', () => t('宿敌'), () => t('和同一个人对立 10 局')), calc: (c) => c.once(c.maxOf(c.s.mates.map((m) => m.against.games)), 10) },
  { id: 'rivals', cat: 'mates', badge: B('GiAngryEyes', () => t('相爱相杀'), () => t('和同一个人连着 3 局在对立阵营（要对方也登录）')), calc: (c) => c.once(c.rivalRun, 3) },
  { id: 'allies', cat: 'mates', badge: B('GiChainedHeart', () => t('生死之交'), () => t('和同一个人连着 3 局同阵营，都赢了（要对方也登录）')), calc: (c) => c.once(c.allyRun, 3) },
  { id: 'sharedWin', cat: 'mates', badge: B('GiCanoe', () => t('同舟共济'), () => t('和另一个人坐同一个座位，赢了一局')), calc: (c) => c.many(c.count((p) => !!p.shared && p.win)) },
  { id: 'evilPact', cat: 'mates', rare: true, badge: B('GiLinkedRings', () => t('黑暗同盟'), () => t('和同一个人一起当邪恶赢 3 局')), calc: (c) => c.once(c.maxOf(c.s.mates.map((m) => m.evilWins)), 3) },

  // ——— 说书人 ———
  {
    id: 'host', cat: 'host', calc: (c) => c.tier(c.h?.finished ?? 0), badge: [
      T(1, 'GiQuill', () => t('说书人'), () => t('带完一局')),
      T(10, 'GiCrystalWand', () => t('资深说书人'), () => t('带完 10 局')),
      T(50, 'GiWizardStaff', () => t('说书宗师'), () => t('带完 50 局')),
      T(100, 'GiCastle', () => t('传奇说书人'), () => t('带完 100 局')),
    ],
  },
  { id: 'hostBig', cat: 'host', badge: B('GiTheater', () => t('大场面'), () => t('带一局 15 人以上的大局')), calc: (c) => c.many(c.h?.bigGames ?? 0, BIG_TABLE, c.h?.maxPlayers ?? 0) },
  { id: 'hostLong', cat: 'host', badge: B('GiNightSleep', () => t('漫漫长夜'), () => t('带的一局打到了第 6 天')), calc: (c) => c.many(c.h?.longGames ?? 0, LONG, c.h?.maxDays ?? 0) },
  { id: 'hostClose', cat: 'host', badge: B('GiScales', () => t('势均力敌'), () => t('带的一局打到只剩 3 人才分胜负')), calc: (c) => c.many(c.h?.closeGames ?? 0) },
  { id: 'hostBalance', cat: 'host', badge: B('GiLifeInTheBalance', () => t('平衡大师'), () => t('带的局里善良、邪恶各赢 5 局')), calc: (c) => c.once(Math.min(c.h?.goodWins ?? 0, c.h?.evilWins ?? 0), 5) },
  { id: 'hostEpic', cat: 'host', badge: B('GiEagleHead', () => t('熬鹰'), () => t('带的一局打了至少 3 小时')), calc: (c) => c.many(c.h?.epicGames ?? 0) },
  { id: 'hostBlood', cat: 'host', badge: B('GiBlood', () => t('血流成河'), () => t('带的一局有一晚死了至少 4 个人')), calc: (c) => c.many(c.h?.bloodGames ?? 0) },
  { id: 'hostCalm', cat: 'host', badge: B('GiDove', () => t('平安无事'), () => t('带的一局有至少两个平安夜')), calc: (c) => c.many(c.h?.calmGames ?? 0) },
  { id: 'hostSwaps', cat: 'host', badge: B('GiChameleonGlyph', () => t('百变魔典'), () => t('带的一局至少有 5 个人中途换了角色')), calc: (c) => c.many(c.h?.swapGames ?? 0) },
  { id: 'hostMainScript', cat: 'host', badge: B('GiBlackBook', () => t('本命剧本'), () => t('同一个剧本带 20 次')), calc: (c) => c.once(c.maxOf((c.h?.scripts ?? []).map((x) => x.games)), 20) },
  { id: 'hostScripts', cat: 'host', badge: B('GiOpenTreasureChest', () => t('百宝箱'), () => t('带完 5 个不同的剧本')), calc: (c) => c.once(c.h?.scripts.length ?? 0, 5) },
  {
    id: 'hostLikes', cat: 'host', calc: (c) => c.tier(c.h?.likes ?? 0), badge: [
      T(10, 'GiCheerful', () => t('小有口碑'), () => t('带的局一共收到玩家 10 个赞')),
      T(25, 'GiStarMedal', () => t('有口皆碑'), () => t('带的局一共收到玩家 25 个赞')),
      T(50, 'GiDiamondTrophy', () => t('金牌说书人'), () => t('带的局一共收到玩家 50 个赞')),
      T(100, 'GiFireworkRocket', () => t('金字招牌'), () => t('带的局一共收到玩家 100 个赞')),
    ],
  },
  { id: 'hostPraised', cat: 'host', rare: true, badge: B('GiWaves', () => t('好评如潮'), () => t('带的一局收到至少 5 个赞，一个踩都没有')), calc: (c) => c.many(c.h?.praised ?? 0) },
  { id: 'hostAllLikes', cat: 'host', rare: true, badge: B('GiStarFormation', () => t('众星捧月'), () => t('带的一局全桌都点了赞（至少 5 人）')), calc: (c) => c.many(c.h?.allLikes ?? 0) },
  { id: 'hostMixed', cat: 'host', badge: B('GiConversation', () => t('众口难调'), () => t('带的一局赞和踩都至少有 2 个')), calc: (c) => c.many(c.h?.mixed ?? 0) },
  { id: 'innocentGod', cat: 'host', rare: true, badge: B('GiAngelOutfit', () => t('无辜的上帝'), () => t('带的一局没有无神论者，你被处决了，邪恶赢了')), calc: (c) => c.many(c.h?.innocentGod ?? 0) },
  { id: 'hostFiasco', cat: 'host', rare: true, badge: B('GiThunderStruck', () => t('失败的上帝'), () => t('带的一局挂上了传奇角色“失败的上帝”')), calc: (c) => c.many(c.h?.fiasco ?? 0) },
]

const DEFS = new Map(ACHIEVEMENTS.map((d) => [d.id, d]))

/** 成就的徽章（图标、名字、说明）：分级的是每一级 */
export const BADGES: Record<string, BadgeInfo | readonly TierBadge[]> = Object.fromEntries(ACHIEVEMENTS.map((d) => [d.id, d.badge]))

/** 这局新达成的成就发给说书人（成就统计）时只要编号、第几级、怎么变的 */
export const toNotes = (list: (Achievement & { change: AchievementNote['change'] })[]): AchievementNote[] =>
  list.filter((a) => BADGES[a.id]).map((a) => ({ id: a.id, level: a.level, change: a.change, ...(a.times ? { times: a.times } : {}) }))

/** 稀有成就：手挑的，或者分级的到了最高一级 */
export function isRare(id: string, level: number): boolean {
  const d = DEFS.get(id)
  if (!d) return false
  return !!d.rare || (Array.isArray(d.badge) && d.badge.length >= 2 && level === d.badge.length)
}

function makeData(s: PlayStats, h: HostedStats | null, plays: PlayRecord[]): Data {
  const count = (f: (p: PlayRecord) => boolean) => plays.filter(f).length
  const byDay = new Map<string, PlayRecord[]>()
  for (const p of plays) if (p.endedAt > 0) { const d = localTime(p.endedAt).day; byDay.set(String(d), [...(byDay.get(String(d)) ?? []), p]) }
  // 从旧到新数连败、连败后翻身、连着当恶魔
  let losing = 0, worstStreak = 0, comebacks = 0, demonPairs = 0
  let lastDemon = false
  for (const p of [...plays].reverse()) {
    if (p.win) { if (losing >= 3) comebacks += 1; losing = 0 } else { losing += 1; worstStreak = Math.max(worstStreak, losing) }
    const demon = p.team === 'demon' && p.evil
    if (demon && lastDemon) demonPairs += 1
    lastDemon = demon
  }
  // 连着几天：按本地日期算第几天
  const days = [...new Set(plays.filter((p) => p.endedAt > 0).map((p) => localTime(p.endedAt).day))].sort((a, b) => a - b)
  let dayStreak = days.length ? 1 : 0
  for (let i = 1, run = 1; i < days.length; i++) { run = days[i] === days[i - 1] + 1 ? run + 1 : 1; dayStreak = Math.max(dayStreak, run) }
  // 和同一个人连着几局（只看一起玩的局）
  const rival = new Map<string, number>(), ally = new Map<string, number>()
  let rivalRun = 0, allyRun = 0
  for (const p of [...plays].reverse()) {
    for (const m of p.mates ?? []) {
      const r = m.evil !== p.evil ? (rival.get(m.id) ?? 0) + 1 : 0
      const a = m.evil === p.evil && p.win ? (ally.get(m.id) ?? 0) + 1 : 0
      rival.set(m.id, r); ally.set(m.id, a)
      rivalRun = Math.max(rivalRun, r); allyRun = Math.max(allyRun, a)
    }
  }
  return {
    s, h, plays, count, byDay, worstStreak, comebacks, demonPairs, dayStreak, rivalRun, allyRun,
    perf: (f) => count((p) => !!p.perf && f(p.perf, p)),
    sum: (f) => plays.reduce((n, p) => n + (p.perf ? f(p.perf, p) : 0), 0),
    maxOf: (xs) => Math.max(0, ...xs),
    teamWin: (k) => s.byTeam[k].wins,
    isRole: (zh) => count((p) => isRoleName(p.role, zh)),
  }
}

type Kind = 'once' | 'many' | 'tier'

function makeCalc(d: AchievementDef, data: Data, onKind?: (k: Kind) => void): Calc {
  const once = (have: number, need: number): Achievement => {
    onKind?.('once')
    return { id: d.id, level: have >= need ? 1 : 0, levels: 1, have: Math.min(have, need), need, done: have >= need }
  }
  return {
    ...data,
    once,
    many: (n, need = 1, have = n) => {
      const a = once(have, need)
      onKind?.('many')
      return { ...a, ...(n >= 1 && have >= need ? { times: n } : {}) }
    },
    tier: (value) => {
      onKind?.('tier')
      const needs = Array.isArray(d.badge) ? d.badge.map((b) => b.need) : [1]
      const level = needs.filter((n) => value >= n).length
      const need = needs[Math.min(level, needs.length - 1)]
      return { id: d.id, level, levels: needs.length, have: Math.min(value, need), need, done: level > 0, ...(d.repeat && level > 0 && value >= 1 ? { times: value } : {}) }
    },
  }
}

/** 所有成就现在的进度（按 ACHIEVEMENTS 的顺序）。plays 从新到旧 */
export function achievements(s: PlayStats, h: HostedStats | null, plays: PlayRecord[] = []): Achievement[] {
  const data = makeData(s, h, plays)
  return ACHIEVEMENTS.map((d) => d.calc(makeCalc(d, data)))
}

/** 成就是哪一种：只能一次、能多次、分级（成就一览文档用） */
export function achievementKind(d: AchievementDef): Kind {
  let kind: Kind = 'once'
  d.calc(makeCalc(d, makeData(playStats([]), hostedStats([]), []), (k) => { if (kind !== 'tier') kind = k }))
  return kind
}

/** 这局怎么达成的：new 第一次达成、up 升了级（换了名字）、again 能多次达成的又一次 */
export type AchievementChange = 'new' | 'up' | 'again'

/** 这一局达成的成就：只算到这一局为止，去掉这局算一遍、加上这局算一遍，比较等级和次数。结算页和战绩里点开一局用 */
export function gameAchievements(plays: PlayRecord[], hosted: HostedGame[], gameId: string): (Achievement & { change: AchievementChange })[] {
  // 战绩是新的在前：只看这一局和更早的（战绩里点开以前的一局，算的是那时新达成的）
  const at = plays.findIndex((p) => p.gameId === gameId)
  if (at < 0) return []
  const upto = plays.slice(at)
  const others = upto.slice(1)
  const endedAt = plays[at].endedAt
  const hostedThen = hosted.filter((g) => g.savedAt <= endedAt)
  const h = hostedThen.length ? hostedStats(hostedThen) : null
  return newlyDone(achievements(playStats(others), h, others), achievements(playStats(upto), h, upto))
}

/** 加上这一局前后比一比：新达成、升级、又达成一次的 */
function newlyDone(before: Achievement[], after: Achievement[]): (Achievement & { change: AchievementChange })[] {
  const was = new Map(before.map((a) => [a.id, a]))
  return after.flatMap((a): (Achievement & { change: AchievementChange })[] => {
    const b = was.get(a.id)
    if (!a.done) return []
    if (!b?.done) return [{ ...a, change: 'new' }]
    if (a.level > b.level) return [{ ...a, change: 'up' }]
    return (a.times ?? 0) > (b.times ?? 0) ? [{ ...a, change: 'again' }] : []
  })
}

/**
 * 说书人带的这一局新达成的说书人成就（说书人结算页用）。这局的摘要在本机现算（还没同步上去也行，赞踩也是最新的），
 * 别的局用账号里同步上来的，只算这局之前的
 */
export function hostGameAchievements(hosted: HostedGame[], game: HostedGame): (Achievement & { change: AchievementChange })[] {
  const others = hosted.filter((g) => g.id !== game.id && g.savedAt <= game.savedAt)
  const host = new Set(ACHIEVEMENTS.filter((d) => d.cat === 'host').map((d) => d.id))
  const calc = (list: HostedGame[]) => achievements(playStats([]), list.length ? hostedStats(list) : null).filter((a) => host.has(a.id))
  return newlyDone(calc(others), calc([...others, game]))
}
