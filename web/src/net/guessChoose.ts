// 按能力原文猜“让他选”的默认设置：只是预先勾好，说书人可以改。规则是对着一千多个中文剧本、两千多条夜里要选的能力归纳的，
// 改规则时拿真实的能力原文写进 guessChoose.test.ts
import { ANY_COUNT, CHOOSE_TEAMS, type ChooseSettings } from './choose'

const DIGITS: Record<string, number> = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, a: 1, an: 1, another: 1 } // i18n-ignore 匹配能力文字
const toNumber = (s: string) => DIGITS[s.toLowerCase()] ?? (Number(s) || 1)
const N = '[一两二三四五六1-6]' // i18n-ignore 匹配能力文字

/** 认不出来时的默认：选一名玩家 */
const NONE: ChooseSettings = { count: 1, roles: 0, roleTeams: undefined, fewer: false, oneEach: false, notSelf: false, aliveOnly: false, deadOnly: false, notLast: false, notUsed: false, canSkip: false, withNote: false }

/** 一处“选择……”：前面的话（谁、什么时候、要还是可以）和后面选的东西 */
interface Pick { before: string; object: string; after: string }

/** 选的东西要像这样开头才是让他选；“选择的玩家”“选中了恶魔”“选择过的”说的是已经选好的 */
const OBJECT = new RegExp(`^(?:出|并获得|并变成|并|欺骗|标记)?(?:[（(]?除|至多|最多|至少|不超过|不多于|任意|若干|多名|等[同于]|与|和|同一|每|其|另|在场|存活|死亡|[左右]|顺|(?:自己|你)?是否|是[或/]否|[“"]|${N}|\\d|[0-9]~|某|你的左|你的阵营|一)`) // i18n-ignore 匹配能力文字

/** 把能力拆成一处处“选择……”。括号里的话（与上个夜晚不同）跟着选的东西走 */
function picksOf(text: string): Pick[] {
  const out: Pick[] = []
  // 方括号里是配置说明（[+1外来者]），不看
  for (const sentence of text.replace(/[[【][^\]】]*[\]】]/g, '').split(/[。；;]|\n/)) { // i18n-ignore 匹配能力文字
    for (const m of sentence.matchAll(/选择|选定|选出|挑选|选/g)) { // i18n-ignore 匹配能力文字
      const start = m.index + m[0].length
      if (m[0] === '选' && /[择定出中]/.test(sentence[start] ?? '')) continue // i18n-ignore 匹配能力文字
      const rest = sentence.slice(start).trim()
      // “可以选择座位形成三角形的三名玩家”“可以选择交换两名玩家的角色”：开头不像，后面写了几名也算；“让……”“杀死……”是动作
      const loose = /[要以]$/.test(sentence.slice(0, m.index)) && !/^(?:让|当晚|额外得知|得知|杀死|查看|使用|变|成为|复活)/.test(rest) && new RegExp(`^[^：:，,]*(?:${N}[名个](?!说书人)|数量[^：:，,]*玩家)`).test(rest) // i18n-ignore 匹配能力文字
      if (!OBJECT.test(rest) && !loose) continue
      // 选的东西到冒号、逗号为止；后面接着“并猜测他的角色”“和一个角色”的也算
      const object = rest.match(/^(?:[（(][^）)]*[）)]|[^：:，,（(])+(?:[，,]?\s*(?:然后|并且|并|和|与|以及)?(?:分别)?(?:由你)?(?:猜测|选择|指定|编造|写下|提供|给出|提交)[^：:，,]*|，?(?:和|与|以及)一?[个名种][^：:，,]*)*/)?.[0] ?? '' // i18n-ignore 匹配能力文字
      out.push({ before: sentence.slice(0, m.index), object, after: rest.slice(object.length) })
    }
  }
  return out
}

/** 是不是他自己在夜里选：白天公开选的、别人（恶魔、被选的人）选的往后排 */
function fit(p: Pick, firstNight: boolean, isReminder: boolean): number {
  const near = p.before.split(/[，,：:]/).pop() ?? '' // i18n-ignore 匹配能力文字
  let score = 0
  // 首夜和之后分开：“每个夜晚*”“在夜晚时*”首夜不算，“首个夜晚”之后不算
  const first = /首个夜晚|首夜|第一个夜晚|第一夜/.test(p.before) // i18n-ignore 匹配能力文字
  const later = /夜晚[时里]?\*|晚\*|第[二三四五][个]?夜?晚/.test(p.before) // i18n-ignore 匹配能力文字
  if (first !== firstNight && (first || later)) score -= 8
  if (first && firstNight) score += 2
  // 白天选的、公开选的
  if (/白天|公开|拜访/.test(near) || (/白天/.test(p.before) && !/夜|晚/.test(p.before))) score -= 5 // i18n-ignore 匹配能力文字
  // 谁在选：提示里写的是角色名，不看
  if (!isReminder) {
    const who = near.match(/(你们?|他们?|她|恶魔|爪牙|镇民|外来者|玩家|说书人)[^你他她]*$/)?.[1] // i18n-ignore 匹配能力文字
    if (who && !who.startsWith('你')) score -= 4 // i18n-ignore 匹配能力文字
    if (/(如果|若|当|被)[^，,]*$/.test(near) && !/[要可]/.test(near)) score -= 4 // i18n-ignore 匹配能力文字
  }
  // 又一次、额外的、改为的是补充，先看主要的那一处
  if (/额外|再次?$|改为/.test(near) || /^如果|^若/.test(p.before.trim()) && /额外|改为/.test(p.before)) score -= 3 // i18n-ignore 匹配能力文字
  return score
}

const KIND: [RegExp, string][] = [[/镇民/, 'townsfolk'], [/外来者/, 'outsider'], [/爪牙/, 'minion'], [/恶魔/, 'demon']] // i18n-ignore 匹配能力文字

/** 能选哪些种类的角色：善良、邪恶、写明的种类、“非恶魔”；都能选是 undefined */
function teamsOf(text: string): string[] | undefined {
  const set = new Set<string>()
  const not = text.match(/(?:非|除)(镇民|外来者|爪牙|恶魔)/)?.[1] // i18n-ignore 匹配能力文字
  const plain = text.replace(/(?:非|除)(?:镇民|外来者|爪牙|恶魔)/g, '') // i18n-ignore 匹配能力文字
  if (/善良|好人/.test(plain)) set.add('townsfolk').add('outsider') // i18n-ignore 匹配能力文字
  if (/邪恶/.test(plain)) { if (/恶魔|爪牙/.test(plain)) { /* “邪恶的恶魔”写明了种类 */ } else set.add('minion').add('demon') } // i18n-ignore 匹配能力文字
  for (const [re, team] of KIND) if (re.test(plain)) set.add(team)
  const list = CHOOSE_TEAMS.filter((x) => (set.size ? set.has(x) : true) && !(not && KIND.some(([re, team]) => team === x && re.test(not))))
  return list.length === CHOOSE_TEAMS.length ? undefined : list
}

interface Parsed { count: number; roles: number; fewer: boolean; oneEach: boolean; roleTeams?: string[]; note: boolean; player: string }

/** 选的是什么：几名玩家、几个角色；“左或右”“一个数字”“是否……”这类选不出来，让他打字 */
function parse(object: string, after: string): Parsed {
  // 括号里的限制（与上个夜晚不同、除你以外）不参与数人数、认角色
  const main = object.replace(/[（(][^）)]*[）)]/g, '') // i18n-ignore 匹配能力文字
  let count = 0
  let roles = 0
  let fewer = false
  let note = false
  let player = ''
  const teams: string[] = []
  // 选角色：“一个善良角色”“四个不同的角色”“一名镇民角色”“一个外来者”；“一个角色类型”“他的角色”不算
  const roleRe = new RegExp(`(${N}|任意数?量?)[个名位种]((?:(?!玩家|${N}[名个位])[^，,；]){0,20}?)(角色(?!类型|能力|名)|(?:镇民|外来者|爪牙|恶魔)(?!角色|玩家|的))`, 'g') // i18n-ignore 匹配能力文字
  let rest = main.replace(roleRe, (all, n: string, middle: string, tail: string) => {
    // “一名爪牙”“一个与恶魔邻近的……”说的是玩家
    if (tail !== '角色' && (!/个/.test(all) || /[与和]/.test(middle))) return all // i18n-ignore 匹配能力文字
    roles += /任意/.test(n) ? 4 : toNumber(n) // i18n-ignore 匹配能力文字
    if (/任意/.test(n)) fewer = true // i18n-ignore 匹配能力文字
    teams.push(middle + tail)
    return ' '
  })
  // “一个善良角色或爪牙角色”：两种都能选；“一名玩家或一个角色”：二选一没法在手机上设，选玩家，角色让他打字
  if (roles === 1) teams.push(main.match(/或([^，,和与]{2,8}角色)/)?.[1] ?? '') // i18n-ignore 匹配能力文字
  if (roles && /玩家(?:或|\/)/.test(main)) { roles = 0; note = true } // i18n-ignore 匹配能力文字
  // “至多五个角色”“一或两名角色”“等同于夜晚数量的角色”
  if (roles > 1 && new RegExp(`(?:至多|最多|不超过)\\s*${N}\\s*[个名]|${N}\\s*[至到~或-]\\s*${N}\\s*[个名]`).test(main)) fewer = true // i18n-ignore 匹配能力文字
  if (!roles && /数量的[^，玩]{0,6}角色/.test(main)) { roles = 4; fewer = true; teams.push(main); rest = '' } // i18n-ignore 匹配能力文字
  // “镇民、外来者、爪牙、恶魔角色各一个”
  const each = !roles && /各[^，,]{0,4}一[个名种]/.test(main) && !/玩家/.test(main) ? KIND.filter(([re]) => re.test(main)).length : 0 // i18n-ignore 匹配能力文字
  if (each > 1) { roles = each; teams.push(main); rest = '' }
  // “每个角色类型各一个”
  if (roles < 2 && /每[种个]角色类型[^，]*各?一个(?:角色)?/.test(main)) { roles = 4; rest = '' } // i18n-ignore 匹配能力文字
  // “一名玩家和角色”
  if (!roles && /玩家(?:和|与)(?:一个)?角色$/.test(main.trim())) roles = 1 // i18n-ignore 匹配能力文字
  // 化妆师：“选择并变成不在场的角色”
  if (!roles && /^并?(?:变成|成为)?(?:一?个?不?在场)的?角色/.test(main)) { roles = 1; teams.push(main); rest = '' } // i18n-ignore 匹配能力文字
  // 选玩家
  const any = /任意|若干|不超过|不多于|多名|数量|等[同于]|相[同等]|几名|一半|[a-zX]位?名/.test(rest) // i18n-ignore 匹配能力文字
  const range = rest.match(new RegExp(`(${N})\\s*[名个]?\\s*[至到~或-]\\s*(${N})\\s*[名个位]`)) // i18n-ignore 匹配能力文字
  const num = rest.match(new RegExp(`(至多|最多|至少)?\\s*(${N})\\s*[名个位组]`)) // i18n-ignore 匹配能力文字
  const isPlayer = /玩家|[名位]/.test(rest) && !/^\s*(?:和|与)?\s*[一]?[种项条]/.test(rest) // i18n-ignore 匹配能力文字
  if (isPlayer) {
    if (range) { count = toNumber(range[2]); fewer = true }
    else if (num && !(any && !num[1])) {
      count = toNumber(num[2])
      // 至少三名：最多几个没写，能选到全部，少选由说书人判断
      if (num[1] === '至少') { count = ANY_COUNT; fewer = true } // i18n-ignore 匹配能力文字
      else if (num[1]) fewer = count > 1
    } else if (any || /任意/.test(main)) { count = ANY_COUNT; fewer = true } // i18n-ignore 匹配能力文字
    else count = 1
    player = object
    if (/一组三人/.test(rest)) count = 3 // i18n-ignore 匹配能力文字
    // “与你邻近的两名存活玩家之一”
    if (new RegExp(`${N}名[^，]*(?:之一|中的?一[名个])`).test(rest)) { count = 1; fewer = false } // i18n-ignore 匹配能力文字
  }
  // 猜他的角色：一人猜一个
  const guess = object.match(/猜测?[^，,]*/)?.[0] ?? '' // i18n-ignore 匹配能力文字
  if (/角色(?!类型)/.test(guess) && !roles) { // i18n-ignore 匹配能力文字
    roles = count > 1 && count !== ANY_COUNT ? Math.min(4, count) : 1 // i18n-ignore 匹配能力文字
    teams.push(guess)
    if (count === ANY_COUNT) note = true
  } else if (guess && !roles) note = true
  // “选择一名玩家：他变成由你选择的邪恶恶魔”：还要选变成什么
  const become = after.match(/(?:变成|成为)[^。，]{0,6}你们?所?选择的([^。，,]{0,8}?(?:角色|恶魔|爪牙|镇民|外来者))/) // i18n-ignore 匹配能力文字
  if (become && count && !roles) { roles = 1; teams.push(become[1]) }
  // 角色以外还要说点什么：阵营、类型、行动、数字、编一条信息
  if (/[一1][种项条]|[一1]个[^，,玩]{0,8}(?:角色类型|阵营|数字|行动|法令|属性|声明|信息|事件|关键词|请求|预言|天数|咒语|方向|能力|效果|短语|名称)|(?:和|与|或)(?:角色类型|阵营|属性|数字|法令|行动|提供信息)|编造|写下|提出|给出|提交|提供|提问/.test(main + (/^\s*(?:猜测|编造)/.test(after) ? after : '')) && !/每[种个]角色类型/.test(main)) note = true // i18n-ignore 匹配能力文字
  if (!count && !roles) note = true
  // “四个不同类型的角色”（萨满）、“每个角色类型各一个”、“一个镇民、一个外来者、一个爪牙和一个恶魔”
  const kinds = teams.map((x) => KIND.findIndex(([re]) => re.test(x)))
  const oneEach = roles > 1 && (each > 1 || /不同(?:的)?(?:角色)?类型|类型(?:各|均|都|互|彼此)*不(?:相)?同|类型[^，,]*各?一个/.test(object) || (roles === kinds.length && !kinds.includes(-1) && new Set(kinds).size === roles)) // i18n-ignore 匹配能力文字
  return { count, roles, fewer, oneEach, roleTeams: roles ? teamsOf(teams.join('，')) : undefined, note, player }
}

/** 英文能力：choose a player / up to three players / any number of players / a good character */
function parseEnglish(ability: string, reminder: string): ChooseSettings {
  const clause = ability.split(/[:;.]/).find((x) => /choose/i.test(x)) ?? ''
  const skip = /\bmay\b|once per game/i.test(clause) || /once per game/i.test(ability.slice(0, ability.indexOf(clause) + clause.length).split('.').pop() ?? '')
  // Hatter、Engineer 只挑角色；Organ Grinder、Wizard 这类“choose if / choose to”只问他
  const which = clause.match(/choose (?:which|new) (minions?|demons?)(?:[^,]*?(?:&|or|and)[^,]*?(minions?|demons?))?/i)
  if (which) {
    const many = /which minions/i.test(clause)
    return { ...NONE, count: 0, roles: many ? 4 : 1, fewer: many, roleTeams: CHOOSE_TEAMS.filter((x) => new RegExp(x, 'i').test(which[0])), canSkip: skip }
  }
  if (/choose (?:if|whether|to)\b/i.test(clause)) return { ...NONE, count: 0, canSkip: skip, withNote: true }
  const role = clause.match(/\b(an?|one|two|three|four|[2-4]) (?:different )?(?:(good|evil|townsfolk|outsider|minion|demon) )?characters?\b/i)
  const guess = /guess (?:their|a) character/i.test(clause)
  const become = ability.match(/(?:they|you) become an? (?:evil |good )?(demon|minion|townsfolk|outsider)(?: character)? of your choice/i)
  // a Townsfolk, Outsider, Minion & Demon character
  const list = clause.match(/(?:(?:an? |1 )?(?:townsfolk|outsider|minion|demon)(?:,? ?(?:&|and) ?|, )){1,3}(?:an? |1 )?(?:townsfolk|outsider|minion|demon)(?= characters?\b)/i)?.[0]
  if (list) {
    const teams = CHOOSE_TEAMS.filter((x) => new RegExp(x, 'i').test(list))
    return { ...NONE, count: /player/i.test(clause) ? 1 : 0, roles: teams.length, oneEach: true, roleTeams: teams.length === CHOOSE_TEAMS.length ? undefined : teams, canSkip: skip }
  }
  const roles = role ? toNumber(role[1]) : guess || become ? 1 : 0
  const team = (role?.[2] ?? become?.[1])?.toLowerCase()
  const roleTeams = !roles || !team ? undefined : team === 'good' ? ['townsfolk', 'outsider'] : team === 'evil' ? ['minion', 'demon'] : [team]
  const players = (x: string) => x.match(/\b(up to |at least )?(an?|another|one|two|three|four|five|[1-6]) (?:(?:other|alive|living|dead|neighbou?ring|different|good|evil) )*(?:player|minion|townsfolk|outsider)s?\b(?! character)/i)
  const any = /any number of (?:\w+ )?players/i.test(clause)
  const found = any ? null : players(clause) ?? (/player/i.test(clause) || !roles ? players(reminder) : null)
  const count = any ? ANY_COUNT : found ? (/at least/i.test(found[1] ?? '') ? ANY_COUNT : toNumber(found[2])) : roles && !/player/i.test(clause) ? 0 : 1
  const dead = count > 0 && /\bdead player/i.test(clause)
  return {
    count, roles, roleTeams,
    fewer: any || (!!found?.[1] && count > 1),
    oneEach: roles > 1 && /different (?:character )?types?|of (?:each|a different) (?:character )?type/i.test(clause),
    notSelf: count > 0 && /not yourself|other than yourself|\bother (?:alive |living |dead )?players?\b|another player/i.test(clause),
    aliveOnly: count > 0 && !dead && /\balive\b|\bliving\b/i.test(clause),
    deadOnly: dead,
    notLast: count > 0 && /different (?:to|from) last night/i.test(clause),
    notUsed: count > 0 && /not (?:previously )?chosen before|different (?:to|from) (?:previous|before)/i.test(clause),
    canSkip: skip,
    withNote: false,
  }
}

/**
 * 能力里没有要选的人和角色，只是“你可以选择杀死自己”“你可以查看魔典”：问他发不发动（打字回答，可以不发动）。
 * “选择让恶魔变成你选择的恶魔角色”（工程师）、“选择变成新的爪牙和恶魔角色”（帽匠）是选一个角色
 */
function askToUse(ability: string, firstNight: boolean): ChooseSettings | null {
  for (const sentence of ability.replace(/[[【][^\]】]*[\]】]/g, '').split(/[。；;]|\n/)) { // i18n-ignore 匹配能力文字
    const m = sentence.match(/^(.*?)(?:你|恶魔|爪牙|玩家)[^：:]{0,16}?可以(.*)$/) // i18n-ignore 匹配能力文字
    if (!m) continue
    // 白天用的、随时能用的不是夜里问；首夜和之后分开
    const before = sentence.slice(0, sentence.length - m[2].length)
    const near = (before.split(/[，,]/).pop() ?? '') + m[2].slice(0, 8) // i18n-ignore 匹配能力文字
    if (/[每首个]个?白天|在白天时/.test(before) || /公开|私下|拜访|随时|下个白天/.test(near) || !/夜|晚/.test(before + m[2].slice(0, 12))) continue // i18n-ignore 匹配能力文字
    if (firstNight ? /夜晚[时里]?\*/.test(before) : /首个夜晚|首夜/.test(before)) continue // i18n-ignore 匹配能力文字
    const wanted = [...m[2].matchAll(/(?:你选择的|他选择的|变成新的|更换)([^。，,]{0,8}(?:角色|种类))/g)].map((x) => x[1]) // i18n-ignore 匹配能力文字
    // 工程师给所有爪牙各挑一个：可以选几个
    const many = /所有爪牙变成/.test(m[2]) && wanted.length > 1 // i18n-ignore 匹配能力文字
    return wanted.length ? { ...NONE, count: 0, roles: many ? 4 : 1, fewer: many, roleTeams: teamsOf(wanted.join('，')), canSkip: true } : { ...NONE, count: 0, canSkip: true, withNote: true }
  }
  return null
}

/**
 * 看能力原文猜“让他选”的默认设置。firstNight 是现在的夜晚顺序是不是首夜（痢蛭首夜选存活的、之后选谁都行）。
 * “你要选择”是必须选，“你可以选择”才能不发动
 */
export function guessChoose(ability: string, reminder: string, firstNight = false): ChooseSettings {
  // 卡扎力首夜决定谁是什么爪牙：选几名玩家，再按顺序选几个爪牙角色
  if (firstNight && /由你决定谁是什么爪牙|you choose which players are which minions/i.test(ability)) return { ...NONE, count: 4, roles: 4, roleTeams: ['minion'], fewer: true } // i18n-ignore 匹配能力文字
  if (!/选/.test(ability) && /choose/i.test(ability)) return parseEnglish(ability, reminder) // i18n-ignore 匹配能力文字
  // “你要猜测四名玩家的角色”“你要宣布四个角色”没写“选”，意思一样
  const asPick = (text: string) => text.replace(/(一[个名](?:善良|邪恶|镇民|外来者|爪牙|恶魔|在场|不在场)的?)身份/g, '$1角色').replace(/一对(?=[^，。：:]{0,8}玩家)/g, '两名').replace(new RegExp(`([要以])猜测(${N}名[^，。：:,]{0,8}玩家)的角色`, 'g'), '$1选择$2并猜测他们的角色').replace(new RegExp(`([要以])(?:宣布|指定|说出|写下|猜测)(?=${N}[个名种])`, 'g'), '$1选择') // i18n-ignore 匹配能力文字
  const rank = (text: string, isReminder: boolean) => picksOf(asPick(text))
    .map((p) => ({ p, got: parse(p.object, p.after), score: fit(p, firstNight, isReminder), isReminder }))
    // 选得出人或角色的优先，“是否……”“左或右”这类打字的往后
    .map((x) => ({ ...x, score: x.score - (x.got.count || x.got.roles ? 0 : 1.5) }))
    .sort((a, b) => b.score - a.score)
  const own = rank(ability, false)
  // 能力里没写选什么（疯子、学来的能力），看夜晚提示
  const ask = own.length && own[0].score > -7 ? null : askToUse(ability, firstNight)
  if (ask) return ask
  const best = own[0] ?? rank(reminder, true)[0]
  if (!best) {
    const en = !/[一-鿿]/.test(ability + reminder) // i18n-ignore 认是不是中文
    return en ? parseEnglish(ability, reminder) : NONE
  }
  const { p, got } = best
  const { count, roles, player } = got
  const near = p.before.split(/[：:]/).pop() ?? '' // i18n-ignore 匹配能力文字
  // 离“选”最近的是“要”还是“可以”；都没写的，每局限一次算可以不用
  const must = near.lastIndexOf('要') // i18n-ignore 匹配能力文字
  const may = Math.max(near.lastIndexOf('可以'), near.lastIndexOf('可选')) // i18n-ignore 匹配能力文字
  const canSkip = may > must || (must < 0 && /限一次/.test(best.isReminder ? ability : p.before)) // i18n-ignore 匹配能力文字
  // 提示里补的限制：“不能是上一夜选过的”
  const diff = player + (/(?:不能是上一夜|与上一夜不同|与上个夜晚不同)/.exec(reminder)?.[0] ?? '') // i18n-ignore 匹配能力文字
  const notUsed = count > 0 && /与[^）)]{0,6}之前|[之以]前[^）)]{0,4}(?:不同|未)|未[^，,]{0,6}选择?过|与前/.test(player) // i18n-ignore 匹配能力文字
  const deadOnly = count > 0 && /死亡(?:的)?(?:一名)?(?:非旅行者)?(?:玩家|镇民|外来者|爪牙)/.test(player) && !/(?:存活|未死亡)/.test(player) // i18n-ignore 匹配能力文字
  return {
    count, roles, roleTeams: got.roleTeams,
    fewer: got.fewer,
    oneEach: got.oneEach,
    notSelf: count > 0 && /除(?:了)?(?:你|自己|自身)|(?:你|自身)以外|其他(?!恶魔|邪恶)|其它|另一名|不能(?:是|选择?)(?:你|自己)|(?:与|和)你(?:相邻|邻近|邻座)/.test(player), // i18n-ignore 匹配能力文字
    aliveOnly: count > 0 && !deadOnly && /存活/.test(player), // i18n-ignore 匹配能力文字
    deadOnly,
    notLast: count > 0 && !notUsed && /上(?:个|一)?[夜晚][^）)，,]{0,6}不同|不同于上|昨[天夜晚][^）)，,]{0,4}不同|上[次一个][^）)，,]{0,4}不同|不能是上一夜/.test(diff), // i18n-ignore 匹配能力文字
    notUsed,
    canSkip,
    withNote: got.note,
  }
}
