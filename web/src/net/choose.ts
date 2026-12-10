// 让玩家在手机上选：选几个人、几个角色，说书人那边怎么写结果。说书人、玩家两边共用
import type { RoomMessage } from './protocol'
import { t } from '../i18n'

/** 说书人发“让他选”时的设置。notLast（不能选上一晚选过的）只在说书人这边，发的时候换成 notSeats */
export type ChooseSettings = Pick<RoomMessage, 'count' | 'roles' | 'roleTeams' | 'notSelf' | 'aliveOnly' | 'deadOnly' | 'canSkip' | 'withNote'> & { notLast?: boolean }

export const CHOOSE_TEAMS = ['townsfolk', 'outsider', 'minion', 'demon'] as const

export const chooseTeamLabel = (team: string): string =>
  ({ townsfolk: t('镇民'), outsider: t('外来者'), minion: t('爪牙'), demon: t('恶魔') } as Record<string, string>)[team] ?? team

/** 人和角色都不选：只让他打字回答（以前的“要他发动”），比如失忆者猜能力、巫师许愿 */
export const isTextChoose = (m: Pick<RoomMessage, 'count' | 'roles'>) => (m.count ?? 1) === 0 && !m.roles

/** 要选什么：“1 名玩家、1 个角色”；只打字回答的是空字符串 */
export function chooseWhat(m: Pick<RoomMessage, 'count' | 'roles'>): string {
  const count = m.count ?? 1
  const roles = m.roles ?? 0
  const players = count ? t('{n} 名玩家', { n: count }) : ''
  const chars = roles ? t('{n} 个角色', { n: roles }) : ''
  return players && chars ? t('{a}、{b}', { a: players, b: chars }) : players || chars
}

/** 选的结果：“3号、小恶魔”，附带的话写在后面；点了不发动写“这次不发动”；只打字回答的就是他写的话 */
export function chooseResult(m: Pick<RoomMessage, 'picks' | 'rolePicks' | 'skipped' | 'reply'>): string {
  if (m.skipped) return t('这次不发动')
  const parts = [...(m.picks ?? []).map((p) => t('{n}号', { n: p + 1 })), ...(m.rolePicks ?? [])]
  if (!parts.length && m.reply) return m.reply
  const picked = parts.join(t('、')) || t('没有人')
  return m.reply ? t('{picked}，附言：{note}', { picked, note: m.reply }) : picked
}

/** 说书人这边一条选人回来后的状态：“选了 3号、小恶魔”“回复：…”“这次不发动” */
export function chooseStatus(m: RoomMessage): string {
  if (m.skipped) return t('这次不发动')
  return isTextChoose(m) ? t('回复：{reply}', { reply: m.reply ?? '' }) : t('选了 {picks}', { picks: chooseResult(m) })
}

/** 看文字里写的“两名玩家”之类，猜要选几个人（英文写 two players 之类）；没写数目就是 undefined */
function guessCount(text: string): number | undefined {
  if (/三名|3名|\bthree\b|\b3 (alive |dead )?players\b/i.test(text)) return 3 // i18n-ignore 匹配剧本文字
  if (/两名|2名|二名|\btwo\b|\b2 (alive |dead )?players\b/i.test(text)) return 2 // i18n-ignore 匹配剧本文字
  if (/一名|1名|\b(a|an|one) (alive |dead |living )?player\b/i.test(text)) return 1 // i18n-ignore 匹配剧本文字
  return undefined
}

/**
 * 看能力原文猜“让他选”的默认设置：选几个人、几个角色、能选哪种角色、能不能选自己、能不能不发动。
 * 只是预先勾好，说书人可以改。只看带“选”的那一句（到冒号、句号为止），免得“得知他的角色”也算成选角色
 */
export function guessChoose(ability: string, reminder: string): ChooseSettings {
  const clause = ability.split(/[。：:；;.]/).find((x) => /选|choose/i.test(x)) ?? '' // i18n-ignore 匹配能力文字
  // “一个角色”“一个外来者角色”“猜测他的角色”才算选角色；理发师“交换角色”不算
  const roles = /个(?:\S{0,2}|(?:善良|邪恶|镇民|外来者|爪牙|恶魔)\S{0,2})角色|猜测?(?:他的?|其|[该这那]名?玩家的?)角色|\b(an?|one) (good |evil |townsfolk |outsider |minion |demon )?character\b|guess (their|a) character/i.test(clause) ? 1 : 0 // i18n-ignore 匹配能力文字
  const players = /玩家|player/i.test(clause) // i18n-ignore 匹配能力文字
  // 能力里写了几名就按能力（珀平时选一名，提示里的“三名”是上次没选时），没写才看提示
  const count = roles && !players ? 0 : guessCount(clause) ?? guessCount(reminder) ?? 1
  const roleTeams = !roles ? undefined
    : /善良|\bgood\b/i.test(clause) ? ['townsfolk', 'outsider'] // i18n-ignore 匹配能力文字
    : /邪恶|\bevil\b/i.test(clause) ? ['minion', 'demon'] // i18n-ignore 匹配能力文字
    : /镇民|townsfolk/i.test(clause) ? ['townsfolk'] // i18n-ignore 匹配能力文字
    : /外来者|outsider/i.test(clause) ? ['outsider'] // i18n-ignore 匹配能力文字
    : undefined
  const deadOnly = count > 0 && /死亡的玩家|\bdead player/i.test(clause) // i18n-ignore 匹配能力文字
  return {
    count, roles, roleTeams,
    notSelf: count > 0 && /除你以外|除你及|除了你|不能是你|not yourself|other than yourself/i.test(ability), // i18n-ignore 匹配能力文字
    aliveOnly: count > 0 && !deadOnly && /存活|alive|living/i.test(clause), // i18n-ignore 匹配能力文字
    deadOnly,
    // 只看能力（提示里只认中文“不能是上一夜”）：恐惧之灵的提示“如果和上一晚不同就宣布”不是限制
    notLast: count > 0 && (/与上个夜晚不同|与上一夜不同|different to last night|different from last night/i.test(ability) || /不能是上一夜/.test(reminder)), // i18n-ignore 匹配能力文字
    canSkip: /可以|\bmay\b|once per game/i.test(clause), // i18n-ignore 匹配能力文字
    withNote: false,
  }
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * 官方角色（按官方 id）选好人以后放在被选的人身上的标记，用官方英文标记名。英文官方剧本的夜晚提示不写放什么标记，所以列全：
 * all 是每个被选的人都放，one 是其中一人放（旅店老板的醉酒，说书人挑放谁），order 按玩家点的顺序一人一个（鹰身女妖第一个疯狂、第二个“2nd”），
 * first 是首夜换成这几个（痢蛭首夜是中毒）。
 * 只看得出“如果……”才放的（比如舞蛇人选中恶魔才中毒）不列，说书人自己判断
 */
const OFFICIAL_MARKS: Record<string, { all?: string[]; one?: string[]; order?: string[]; first?: string[] }> = {
  sailor: { all: ['Drunk'] }, preacher: { all: ['No Ability'] }, innkeeper: { all: ['Safe'], one: ['Drunk'] }, monk: { all: ['Safe'] },
  acrobat: { all: ['Chosen'] }, exorcist: { all: ['Chosen'] }, lycanthrope: { all: ['Dead'] }, professor: { all: ['Alive'] },
  butler: { all: ['Master'] }, ogre: { all: ['Friend'] }, lunatic: { all: ['Chosen'] },
  godfather: { all: ['Dead'] }, poisoner: { all: ['Poisoned'] }, devilsadvocate: { all: ['Survives Execution'] }, harpy: { order: ['Mad', '2nd'] },
  witch: { all: ['Cursed'] }, cerenovus: { all: ['Mad'] }, fearmonger: { all: ['Fear'] }, assassin: { all: ['Dead'] }, widow: { all: ['Poisoned'] },
  pukka: { all: ['Poisoned'] }, nodashii: { all: ['Dead'] }, imp: { all: ['Dead'] }, shabaloth: { all: ['Dead'] }, kazali: { all: ['Dead'] },
  po: { all: ['Dead'] }, zombuul: { all: ['Dead'] }, vigormortis: { all: ['Dead'] }, vortox: { all: ['Dead'] }, fanggu: { all: ['Dead'] },
  lordoftyphon: { all: ['Dead'] }, lleech: { all: ['Dead'], first: ['Poisoned'] }, alhadikhia: { order: ['1', '2', '3'] },
  thief: { all: ['Negative Vote'] }, bureaucrat: { all: ['3 Votes'] }, bonecollector: { all: ['Has Ability'] },
}

/** 放标记：effect 放在每个被选的人身上；pick 是只放在第几个点的人身上（按顺序的）；one 是只放在其中一人身上，说书人挑 */
export interface Mark { effect: string; pick?: number; one?: boolean }

/**
 * 选好人以后，能直接给他们放上哪些标记。官方角色先按 OFFICIAL_MARKS（标记名对得上才算，中文剧本的标记是中文的就对不上）；
 * 对不上就看中文夜晚提示里“标记那名玩家中毒”这种写法。“标记赌徒死亡”这种放在自己身上的不算
 */
export function guessMarks(role: { id?: string; name: string }, reminder: string, effects: string[], firstNight = false): Mark[] {
  const has = (e: string) => effects.includes(e)
  const spec = OFFICIAL_MARKS[(role.id ?? '').toLowerCase().replace(/[^a-z]/g, '')] ?? OFFICIAL_MARKS[role.name.toLowerCase().replace(/[^a-z]/g, '')]
  if (spec) {
    const all = (firstNight && spec.first) || spec.all || []
    const marks: Mark[] = [
      ...all.filter(has).map((effect) => ({ effect })),
      ...(spec.one ?? []).filter(has).map((effect) => ({ effect, one: true })),
      ...(spec.order ?? []).flatMap((effect, pick) => (has(effect) ? [{ effect, pick }] : [])),
    ]
    if (marks.length) return marks
  }
  // 只看最后一次“选择……玩家”之后的：沙巴洛斯前面那句“标记那名玩家被复活”说的是上一晚选的人
  const picks = [...reminder.matchAll(/选择[^。，,]{0,6}玩家/g)].pop() // i18n-ignore 匹配夜晚提示
  const start = picks?.index !== undefined ? reminder.lastIndexOf('。', picks.index) + 1 : 0
  const text = reminder.slice(start)
  return effects.filter((e, i) => {
    // “是学徒”这种是在说他是什么角色，不是放在被选的人身上的
    if (!e.trim() || effects.indexOf(e) !== i || e.startsWith('是')) return false // i18n-ignore 标记文字
    const x = escapeRe(e.trim())
    return new RegExp(`(那名|这名|这两名|这些|两名|该|选中的|被选择的)玩家[^。，,；;]{0,4}?${x}|其中一人${x}`).test(text) // i18n-ignore 匹配夜晚提示
  }).map((effect) => (new RegExp(`其中一人${escapeRe(effect.trim())}`).test(text) ? { effect, one: true } : { effect })) // i18n-ignore 匹配夜晚提示
}

/**
 * 剧本没写标记、夜晚提示也认不出来时（比如“让他攻击一名玩家”），从能力原文认“选择一名玩家：他死亡/中毒/醉酒”。
 * 分句看：写了“首个夜晚”的只在首夜算，“每个夜晚*”首夜不算（痢蛭首夜中毒、之后死亡）。“如果……”的不认，说书人自己判断。
 * 返回标记名，中文能力用中文名，英文能力用官方英文名
 */
export function abilityMarks(ability: string, firstNight = false): string[] {
  const found: string[] = []
  for (const clause of ability.split(/[。；;]|\.(?:\s|$)/)) {
    const first = /首个夜晚|首夜|first night/i.test(clause) // i18n-ignore 匹配能力文字
    if (first !== firstNight && (first || /每个夜晚\*|each night\*/i.test(clause))) continue // i18n-ignore 匹配能力文字
    const zh = clause.match(/选择[^：:]{0,12}玩家[：:]他们?[^。，,：:]{0,10}?(死亡|中毒|醉酒)/) // i18n-ignore 匹配能力文字
    const en = clause.match(/choose[^:]{0,20}players?:\s*(?:they|that player)\s+(?:dies?|(?:is|are)\s+(poisoned|drunk))/i) // i18n-ignore 匹配能力文字
    const effect = zh ? zh[1] : en ? (en[1] ? (en[1].toLowerCase() === 'drunk' ? 'Drunk' : 'Poisoned') : 'Dead') : ''
    if (effect && !found.includes(effect)) found.push(effect)
  }
  return found
}
