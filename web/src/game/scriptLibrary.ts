// 剧本库：目录里一条写什么、上传的剧本留哪些字段、怎么搜。网页、中转（relay/src/library.ts）、导入脚本（tools/library/import.mjs）共用，
// 导入脚本直接用 Node 跑这个文件，所以不能引用别的文件。测试在 scriptLibrary.test.ts

/** 剧本库目录里的一条（不含角色能力，点开再取整份） */
export interface LibraryEntry {
  id: string
  name: string
  author: string
  /** 角色名（镇民、外来者、爪牙、恶魔的顺序），搜角色用 */
  roles: string[]
  /** 镇民、外来者、爪牙、恶魔各几个 */
  counts: [number, number, number, number]
  /** 恶魔的图标网址，和 roles 最后几个恶魔一一对应，最多 4 个；没有的是空字符串（封面上写字代替）。
   * 直接嵌在剧本里的图，中转给的目录里写 EMBEDDED，要用时从 /library/<id>/icon/<第几个> 取 */
  demonIcons: string[]
  /** 有什么特点（LIBRARY_TAGS），可以有几个，也可以没有。用了哪一套角色不存，从角色名单现算（librarySets.ts） */
  tags: string[]
  /** 是大家上传的（不写是谁），剧本大全导入的没有这一项 */
  uploaded?: true
  /** 剧本的 logo：网址，或者 EMBEDDED（从 /library/<id>/logo 取）；没有就不写 */
  logo?: string
  /** 上传的时间（毫秒） */
  at: number
  /** 大家用它玩完了几局（结束游戏时记），没有不写 */
  plays?: number
  /** 大家打的分，没人打不写 */
  rating?: ScriptRating
}
/** 剧本的评分：平均几星（留两位小数）、几个人打的 */
export interface ScriptRating { avg: number; n: number }
/** 我的：上传的编号、每份打了几星、玩过所以能打分的编号 */
export interface MyLibrary { ids: string[]; ratings: Record<string, number>; played: string[] }

/** 特点，按显示顺序：官方剧本、新手、比赛优选、小型局、节日主题、特别玩法、剧本大乱斗。导入剧本大全时按文件夹分 */
export const LIBRARY_TAGS: readonly string[] = ['official', 'starter', 'prize', 'small', 'festival', 'fun', 'brawl']
/** 上传时能选的（官方、比赛优选这些不给选，免得乱标；小型局按角色数量自动认） */
export const UPLOAD_TAGS: readonly string[] = ['starter', 'festival', 'fun']
/** 只留认得的，去掉重复。中转存成逗号隔开的一串 */
export const cleanTags = (raw: unknown, allowed = LIBRARY_TAGS): string[] => {
  const given = Array.isArray(raw) ? raw : String(raw ?? '').split(',')
  return allowed.filter((t) => given.includes(t))
}
/** 有没有这个特点。大家上传（user）看是不是上传的；小型局除了标了的，五六人本那样角色少的也算 */
export function hasTag(e: Pick<LibraryEntry, 'tags' | 'uploaded' | 'counts'>, tag: string): boolean {
  if (tag === 'user') return !!e.uploaded
  if (e.tags.includes(tag)) return true
  const [townsfolk, , , demons] = e.counts
  return tag === 'small' && townsfolk >= 5 && townsfolk <= 10 && demons > 0 && e.counts.reduce((a, b) => a + b, 0) <= 18
}

export const EMBEDDED = '@'

const PLAYER_TEAMS = ['townsfolk', 'outsider', 'minion', 'demon']
/** 一份剧本整理后最大多少字（嵌着的小图一张最多 1 万字） */
export const MAX_SCRIPT = 600_000
const MAX_ITEMS = 260
export const MAX_NAME = 40
export const MAX_AUTHOR = 60
/** 存下来的 logo 最大多少字（data: 网址） */
export const MAX_LOGO = 100_000
/** 反馈剧本时选的：作者要下架、署名不对、内容写错了、别的 */
export const FEEDBACK_KINDS = ['remove', 'credit', 'content', 'other'] as const
export const MAX_FEEDBACK_TEXT = 500
export const MAX_FEEDBACK_CONTACT = 60

type Item = Record<string, unknown>
const isObj = (v: unknown): v is Item => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const order = (v: unknown) => { const n = typeof v === 'string' && v.trim() ? Number(v) : typeof v === 'number' ? v : 0; return Number.isFinite(n) ? n : 0 }
const strings = (v: unknown, max: number) => (Array.isArray(v) ? v : []).slice(0, 40).map((x) => str(x, max)).filter(Boolean)

/** 图标只留网址和 1 万字以内嵌着的小图 */
function icon(v: unknown): string {
  const url = (Array.isArray(v) ? v : [v]).find((x): x is string => typeof x === 'string' && !!x.trim())?.trim() ?? ''
  if (/^https?:\/\//i.test(url)) return url.length <= 600 ? url : ''
  return /^data:image\//i.test(url) && url.length <= 10_000 ? url : ''
}

/** 去掉空的字段 */
const compact = (o: Item): Item => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== 0 && v !== false && v !== undefined && !(Array.isArray(v) && !v.length)))

function rules(v: unknown): Item[] {
  return (Array.isArray(v) ? v : []).filter(isObj).slice(0, 40).flatMap((x) => {
    const name = str(x.name ?? x.stateName, 60), text = str(x.skill ?? x.stateDescription ?? x.stateDesc, 1500)
    return text ? [{ name, skill: text }] : []
  })
}

/** 写在角色身上的相克（jinxes: [{ id, reason }]），只留另一个角色也在剧本里的 */
function roleJinxes(v: unknown, ids: ReadonlySet<string>): Item[] {
  return (Array.isArray(v) ? v : []).filter(isObj).slice(0, 40).flatMap((j) => {
    const id = str(j.id, 80), reason = str(j.reason, 1000)
    return reason && ids.has(id) ? [{ id, reason }] : []
  })
}

/** 整理剧本：只留网页用得到的字段，文字截到合理的长度。name、author 是最后定下的剧本名、作者 */
export function cleanScript(raw: unknown, name: string, author: string): unknown[] {
  const items = Array.isArray(raw) ? raw : []
  const meta = items.find((x): x is Item => isObj(x) && x.id === '_meta') ?? {}
  const status = [...rules(meta.status), ...rules(meta.state)]
  const ids = new Set(items.map((x) => str(isObj(x) ? x.id : x, 80)))
  const out: unknown[] = [compact({
    id: '_meta', name: str(name, MAX_NAME), author: str(author, MAX_AUTHOR), status, bootlegger: strings(meta.bootlegger, 600),
    minionInfo: order(meta.minionInfo), demonInfo: order(meta.demonInfo),
  })]
  for (const x of items.slice(0, MAX_ITEMS)) {
    // 英文官方剧本里官方角色只写 id
    if (typeof x === 'string') { if (x.trim()) out.push(str(x, 60)); continue }
    if (!isObj(x) || typeof x.id !== 'string' || x.id === '_meta') continue
    out.push({
      ...compact({
        id: str(x.id, 80), name: str(x.name, 60), team: str(x.team, 30), ability: str(x.ability, 1000), image: icon(x.image),
        firstNight: order(x.firstNight), otherNight: order(x.otherNight),
        firstNightReminder: str(x.firstNightReminder, 800), otherNightReminder: str(x.otherNightReminder, 800),
        reminders: strings(x.reminders, 60), remindersGlobal: strings(x.remindersGlobal, 60), setup: x.setup === true || x.setup === 1,
        jinxes: roleJinxes(x.jinxes, ids),
      }),
    })
  }
  return out
}

/** 目录里的角色名和数量。items 要先用 officialRoles 的 expandOfficialRoles 补全只写 id 的角色 */
export function scriptSummary(items: unknown[]): Pick<LibraryEntry, 'roles' | 'counts' | 'demonIcons'> {
  const demonIcons: string[] = []
  const teams: string[][] = PLAYER_TEAMS.map(() => [])
  for (const x of items) {
    if (!isObj(x) || typeof x.name !== 'string') continue
    const i = PLAYER_TEAMS.indexOf(String(x.team))
    if (i >= 0) teams[i].push(x.name)
    if (i === 3 && demonIcons.length < 4) demonIcons.push(icon(x.image))
  }
  return { roles: teams.flat(), counts: teams.map((t) => t.length) as [number, number, number, number], demonIcons }
}

/** 角色、能力一模一样就是同一个剧本（不管剧本名、图标、顺序）：比这段文字 */
export function scriptKey(items: unknown[]): string {
  return items.flatMap((x) => (isObj(x) && PLAYER_TEAMS.includes(String(x.team)) ? [`${x.name}:${String(x.ability ?? '').replace(/\s/g, '')}`] : [])).sort().join('\n')
}

/** 名字中间的圆点、短横线各写各的（“诺·达鲺”“诺-达鲺”），比较名字前换成一样的 */
export const dashed = (name: string): string => name.replace(/[·•・‧‐–—－]/g, '-')
const norm = (s: string) => dashed(s.normalize('NFKC').toLowerCase())

/** 搜剧本名、作者、角色名，空格隔开的几个词要都有。剧本名对上的排前面，其次作者，再是角色 */
export function searchLibrary(list: LibraryEntry[], query: string): LibraryEntry[] {
  const words = norm(query).split(/\s+/).filter(Boolean)
  if (!words.length) return list
  const ranked: [LibraryEntry, number][] = []
  for (const e of list) {
    const name = norm(e.name), author = norm(e.author)
    let rank = 0
    for (const w of words) {
      const r = name === w ? 0 : name.startsWith(w) ? 1 : name.includes(w) ? 2 : author.includes(w) ? 3 : e.roles.some((x) => norm(x) === w) ? 4 : e.roles.some((x) => norm(x).includes(w)) ? 5 : -1
      if (r < 0) { rank = -1; break }
      rank = Math.max(rank, r)
    }
    if (rank >= 0) ranked.push([e, rank])
  }
  return ranked.sort((a, b) => a[1] - b[1]).map(([e]) => e)
}

/** 搜的词里对上的角色名（封面下面写出来，免得不知道为什么搜出来） */
export function matchedRoles(e: LibraryEntry, query: string): string[] {
  const words = norm(query).split(/\s+/).filter(Boolean).filter((w) => !norm(e.name).includes(w) && !norm(e.author).includes(w))
  return [...new Set(words.flatMap((w) => e.roles.filter((r) => norm(r) === w).concat(e.roles.filter((r) => norm(r).includes(w))).slice(0, 1)))]
}
