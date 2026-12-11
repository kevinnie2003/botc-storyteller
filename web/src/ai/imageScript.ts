// 图片生成剧本的规则（不连网、不碰界面）。AI 只照图抄：角色名、能力、夜晚顺序；
// 图标、夜晚提示、提醒标记从剧本库里同名的角色补（net/library.ts 取），库里没有的再让 AI 写一次。
import type { LibraryEntry } from '../game/scriptLibrary'
import type { ScriptItem } from './scriptTools'

export const TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'fabled', 'traveler']
/** 图上夜晚顺序里的两格信息，AI 照这两个名字写 */
const MINION_INFO = '爪牙信息', DEMON_INFO = '恶魔信息' // i18n-ignore 和提示词里写的一样

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const texts = (v: unknown) => list(v).map(str).filter(Boolean)
const isObj = (v: unknown): v is ScriptItem => v !== null && typeof v === 'object' && !Array.isArray(v)

/** 只比字，不比标点、空格（图上的标点全角半角常常不一样）。* 要算：“每个夜晚*”是另一个意思 */
export const plain = (s: string) => s.toLowerCase().replace(/＊/g, '*').replace(/[\s，。、；：,.;:！!？?（）()“”\x22\x27‘’「」『』[\]【】《》·~～…—-]/g, '')

/** 两段能力有多像（0 到 1）：相邻两个字的重合 */
export function alike(a: string, b: string): number {
  const x = plain(a), y = plain(b)
  if (x === y) return 1
  if (x.length < 2 || y.length < 2) return 0
  const pairs = (s: string) => { const m = new Map<string, number>(); for (let i = 0; i < s.length - 1; i++) { const p = s.slice(i, i + 2); m.set(p, (m.get(p) ?? 0) + 1) } return m }
  const p = pairs(x), q = pairs(y)
  let same = 0
  for (const [k, n] of p) same += Math.min(n, q.get(k) ?? 0)
  return (2 * same) / (x.length + y.length - 2)
}

/** AI 照图抄下来的 */
export interface ReadScript {
  name: string
  author: string
  roles: { name: string; team: string; ability: string }[]
  /** 夜晚顺序，写角色名 */
  first: string[]
  other: string[]
  rules: { name: string; skill: string }[]
  jinxes: { name: string; ability: string }[]
  notes: string[]
}

/** 整理 AI 的回复；没有读出角色是 null */
export function parseRead(raw: unknown): ReadScript | null {
  if (!isObj(raw)) return null
  const seen = new Set<string>()
  const roles = list(raw.roles).filter(isObj).flatMap((r) => {
    const name = str(r.name), team = str(r.team)
    if (!name || seen.has(name)) return []
    seen.add(name)
    return [{ name, team: team === 'traveller' ? 'traveler' : TEAMS.includes(team) ? team : 'townsfolk', ability: str(r.ability) }]
  })
  if (!roles.length) return null
  return {
    name: str(raw.name), author: str(raw.author), roles, first: texts(raw.first), other: texts(raw.other),
    rules: list(raw.rules).filter(isObj).map((r) => ({ name: str(r.name), skill: str(r.skill) })).filter((r) => r.name || r.skill),
    jinxes: list(raw.jinxes).filter(isObj).map((j) => ({ name: `${str(j.a)} & ${str(j.b)}`, ability: str(j.text) })).filter((j) => j.ability && j.name.length > 4),
    notes: texts(raw.notes).slice(0, 5),
  }
}

/** 边写边看：角色名单（"names"）写完了就拿来对剧本库，还没写完是 null */
export function partialNames(text: string): string[] | null {
  const m = /"names"\s*:\s*(\[[^\]]*\])/.exec(text)
  if (!m) return null
  try { return texts(JSON.parse(m[1])) } catch { return null }
}

export interface LibraryMatch { entry: LibraryEntry; /** 图上有、库里那份没有的 */ extra: string[]; /** 库里那份有、图上没有的 */ missing: string[] }

/** 剧本库里是不是已经有这个剧本：角色名单八成以上对得上的里最像的一份（容得下读错、漏读几个） */
export function matchLibrary(names: string[], library: LibraryEntry[]): LibraryMatch | null {
  const mine = new Set(names)
  if (mine.size < 5) return null
  let best: LibraryEntry | null = null, score = 0.8
  for (const e of library) {
    const all = new Set(e.roles)
    let same = 0
    for (const n of all) if (mine.has(n)) same++
    const s = same / (all.size + mine.size - same)
    if (s > score || (s === score && !best)) { best = e; score = s }
  }
  if (!best) return null
  const theirs = new Set(best.roles)
  return { entry: best, extra: [...mine].filter((n) => !theirs.has(n)), missing: [...theirs].filter((n) => !mine.has(n)) }
}

const TRUSTED = ['official', 'starter', 'prize']
/** 要这些角色的资料，读哪几份剧本：每次挑还缺的角色最多的（一样多时先用官方、新手、比赛优选的），一般两三份就够 */
export function scriptsFor(names: string[], library: LibraryEntry[], max: number): LibraryEntry[] {
  const left = new Set(names)
  const out: LibraryEntry[] = []
  while (left.size && out.length < max) {
    let best: LibraryEntry | null = null, score = 0
    for (const e of library) {
      if (out.includes(e)) continue
      let n = 0
      for (const r of new Set(e.roles)) if (left.has(r)) n++
      const trusted = TRUSTED.findIndex((t) => e.tags.includes(t))
      if (n && trusted >= 0) n += 0.5 - trusted * 0.1
      if (n > score) { best = e; score = n }
    }
    if (!best) break
    out.push(best)
    for (const r of best.roles) left.delete(r)
  }
  return out
}

/** 库里各个剧本写的这个角色：角色名 → 几种写法 */
export type KnownRoles = Map<string, ScriptItem[]>
export function addKnown(known: KnownRoles, items: unknown[]) {
  for (const it of items) {
    if (!isObj(it) || it.id === '_meta' || !str(it.name) || !str(it.ability)) continue
    const key = str(it.name)
    known.set(key, [...(known.get(key) ?? []), it])
  }
}
/** 同名的里能力最像的一份 */
export function closest(known: KnownRoles, name: string, ability: string): { item: ScriptItem; score: number } | null {
  let best: { item: ScriptItem; score: number } | null = null
  for (const item of known.get(name) ?? []) {
    const score = alike(str(item.ability), ability)
    if (!best || score > best.score) best = { item, score }
  }
  return best
}

/** 像到这个程度就算同一个角色（能力改过几个字），提示和标记照用；再低就是别人同名的另一个角色 */
const SAME_ROLE = 0.6
/** 只差几个字，可能是读错了；差得更多就是作者重写过，不提示 */
const MAYBE_MISREAD = 0.85

export interface Filled {
  items: ScriptItem[]
  /** 和库里的写法差几个字的：条目 id → 库里写的能力。可能是读错了，也可能是作者改过，让说书人看一眼 */
  differ: Record<string, string>
  /** 没有一字不差的可以对照，要说书人对着图看一眼的（不含 differ 里的） */
  check: string[]
  /** 库里没有、要 AI 补提示和标记的角色（条目 id） */
  unknown: string[]
}

/** 拼成剧本 JSON：能力照图，其余从库里补 */
export function buildScript(read: ReadScript, known: KnownRoles): Filled {
  const differ: Record<string, string> = {}, check: string[] = [], unknown: string[] = []
  const firstOrder = firstNightNumbers(read.first), otherOrder = new Map(read.other.map((n, i) => [n, (i + 1) * 100]))
  const roles = read.roles.map((r, i): ScriptItem => {
    const id = `pic_${i + 1}`
    const c = closest(known, r.name, r.ability)
    const same = c && (c.score >= SAME_ROLE || !r.ability) ? c.item : null
    const libraryText = same ? str(same.ability) : ''
    if (!same) unknown.push(id)
    // 只差标点的用库里的（图上的标点容易读错）；差了字的留图上的，标出来
    const ability = same && (!r.ability || plain(libraryText) === plain(r.ability)) ? libraryText : r.ability
    if (same && ability !== libraryText && c!.score >= MAYBE_MISREAD) differ[id] = libraryText
    else if (!same || !r.ability || ability !== libraryText) check.push(id)
    return {
      id, name: r.name, team: r.team, ability, edition: 'custom',
      image: c ? c.item.image ?? '' : '',
      setup: same ? same.setup === true : /[[【]/.test(ability),
      reminders: same ? texts(same.reminders) : [], remindersGlobal: same ? texts(same.remindersGlobal) : [],
      firstNight: firstOrder.get(r.name) ?? 0, otherNight: otherOrder.get(r.name) ?? 0,
      firstNightReminder: same ? str(same.firstNightReminder) : '', otherNightReminder: same ? str(same.otherNightReminder) : '',
    }
  })
  return {
    items: [
      { id: '_meta', logo: '', name: read.name, author: read.author, status: read.rules },
      ...roles,
      ...read.jinxes.map((j, i) => ({ id: `pic_jinx_${i + 1}`, name: j.name, team: 'a jinxed', ability: j.ability })),
    ],
    differ, check, unknown,
  }
}

/** 首夜的编号：没写爪牙、恶魔信息排第几时这个 app 放在 2000、3000（game/nightOrder.ts 的 defaultInfoOrder），角色按图上的先后排在它们前后 */
function firstNightNumbers(order: string[]): Map<string, number> {
  const out = new Map<string, number>()
  const m = order.indexOf(MINION_INFO), d = order.indexOf(DEMON_INFO)
  let at = m < 0 && d < 0 ? 3000 : 1000
  for (const n of order) {
    if (n === MINION_INFO) { at = 2000; continue }
    if (n === DEMON_INFO) { at = 3000; continue }
    at += 10
    out.set(n, at)
  }
  return out
}

/** 把 AI 补写的提示和标记填进去（按名字对），返回还没填上的 id */
export function fillWritten(items: ScriptItem[], unknown: string[], raw: unknown): string[] {
  const byName = new Map((isObj(raw) ? list(raw.roles) : []).filter(isObj).map((r) => [str(r.name), r]))
  return unknown.filter((id) => {
    const item = items.find((it) => it.id === id)
    const w = item && byName.get(str(item.name))
    if (!item || !w) return !!item
    item.setup = w.setup === true || item.setup === true
    item.reminders = texts(w.reminders)
    item.remindersGlobal = texts(w.remindersGlobal)
    item.firstNightReminder = str(w.firstNightReminder)
    item.otherNightReminder = str(w.otherNightReminder)
    item.officialId = str(w.officialId)
    return false
  })
}
