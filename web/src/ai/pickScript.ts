// AI 选剧本的规则：整个剧本库有上千份，全发给 AI 太贵，所以分两步。
// 1. 说书人写了想玩什么样的，先让 AI 换成条件（要哪些角色、不要哪些、哪一类）；没写就跳过
// 2. 在网页里按条件从全部剧本里挑出二十来份，把角色名单发给 AI，让它选三份、写理由
// 界面和请求在 LibraryPick.tsx，提示词在 prompts.ts，测试在 pickScript.test.ts
import { SCRIPT_SETS, setOf, type ScriptSet } from '../game/librarySets'
import { hasTag, LIBRARY_TAGS, type LibraryEntry } from '../game/scriptLibrary'

/** 说书人的话换成的条件 */
export interface Wants {
  /** 一定要有的角色（说书人点了名的） */
  must: string[]
  /** 一定不要的角色 */
  avoid: string[]
  /** 有了更合适的、有了不太合适的 */
  like: string[]
  dislike: string[]
  /** 特点（scriptLibrary.ts 的 LIBRARY_TAGS） */
  tags: string[]
  /** 用了哪一套角色（librarySets.ts 的 SCRIPT_SETS） */
  sets: string[]
}

const list = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean))] : [])

/** AI 的回答里只留库里真有的角色、认得的分类 */
export function parseWants(raw: unknown, library: LibraryEntry[]): Wants {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const known = new Set(library.flatMap((e) => e.roles))
  const roles = (v: unknown) => list(v).filter((r) => known.has(r))
  const must = roles(o.must)
  return {
    must, avoid: roles(o.avoid).filter((r) => !must.includes(r)), like: roles(o.like), dislike: roles(o.dislike),
    tags: list(o.tags).filter((x) => LIBRARY_TAGS.includes(x)), sets: list(o.sets).filter((x) => (SCRIPT_SETS as readonly string[]).includes(x)),
  }
}

/**
 * 从全部剧本里挑 n 份给 AI 看。点名要的、不要的最要紧，再是分类，再是合不合适的角色；差不多的随机，每次不一样。
 * 没有完全对得上的也给最接近的，让 AI 说清楚差在哪。skip 是最近用过、刚选过的
 */
export function shortlist(library: LibraryEntry[], wants: Wants | null, skip: ReadonlySet<string>, n: number, random: () => number = Math.random): LibraryEntry[] {
  const pool = library.filter((e) => !skip.has(e.id) && e.roles.length >= 10)
  const score = (e: LibraryEntry) => {
    let s = random() * 6
    if (hasTag(e, 'fun') && !wants?.tags.includes('fun')) s -= 12 // 特别玩法的规则和平常不一样，没说要就少给
    if (!wants || !Object.values(wants).some((v) => v.length)) return s + (hasTag(e, 'prize') || hasTag(e, 'official') ? 2 : 0) + Math.min(e.plays ?? 0, 5) * 0.3
    const has = new Set(e.roles)
    const hits = (roles: string[]) => roles.filter((r) => has.has(r)).length
    s += (hits(wants.must) - hits(wants.avoid)) * 100
    s += wants.tags.filter((x) => hasTag(e, x)).length * 30
    // 新手局最稳妥的是官方剧本（暗流涌动），一定让 AI 看到
    if (wants.tags.includes('starter') && hasTag(e, 'official')) s += 40
    if (wants.sets.includes(setOf(e))) s += 30
    // 角色多的剧本碰上的也多，按比例算
    return s + ((hits(wants.like) - hits(wants.dislike)) / e.roles.length) * 60
  }
  return pool.map((e) => [e, score(e)] as const).sort((a, b) => b[1] - a[1]).slice(0, n).map(([e]) => e)
}

export interface Pick { id: string; why: string }
/** AI 选的几份。编号不对的、重复的去掉 */
export function parsePicks(raw: unknown, shown: LibraryEntry[]): Pick[] {
  const picks = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).picks : null
  const out: Pick[] = []
  for (const p of Array.isArray(picks) ? picks : []) {
    if (!p || typeof p !== 'object') continue
    const e = shown[Number((p as Record<string, unknown>).n) - 1], why = (p as Record<string, unknown>).why
    if (e && !out.some((x) => x.id === e.id)) out.push({ id: e.id, why: typeof why === 'string' ? why.trim() : '' })
  }
  return out.slice(0, 3)
}

/** 不是官方的角色，AI 多半不认识：从剧本里取能力，一起发过去。同一个角色只写一次 */
export function customAbilities(scripts: unknown[][], official: (name: string) => boolean): string[] {
  const seen = new Map<string, string>()
  for (const items of scripts) for (const x of items) {
    const r = x as { name?: unknown; team?: unknown; ability?: unknown } | null
    if (!r || typeof r !== 'object' || typeof r.name !== 'string' || typeof r.ability !== 'string' || !r.ability.trim()) continue
    if (['townsfolk', 'outsider', 'minion', 'demon'].includes(String(r.team)) && !official(r.name) && !seen.has(r.name)) seen.set(r.name, r.ability.replace(/\s+/g, ' ').trim().slice(0, 160))
  }
  return [...seen].map(([name, ability]) => `${name}：${ability}`)
}

const SET_TEXT: Record<ScriptSet, string> = { official: '官方角色', lanterns: '华灯初上', storm: '山雨欲来', stars: '万象星启', odyssey: '奥德赛', cluster: '群星', partial: '部分原创', custom: '全原创' } // i18n-ignore 发给 AI 的
const TAG_TEXT: Record<string, string> = { official: '官方剧本', starter: '适合新手', prize: '比赛优选', small: '小型局', festival: '节日主题', fun: '特别玩法', brawl: '剧本大乱斗' } // i18n-ignore 发给 AI 的
/** 一份剧本发给 AI 的写法：编号、名字、哪一类、四类角色 */
export function entryText(e: LibraryEntry, n: number): string {
  let from = 0
  const teams = ['镇民', '外来者', '爪牙', '恶魔'].map((label, i) => { const roles = e.roles.slice(from, from += e.counts[i]); return `${label}：${roles.join('、')}` }) // i18n-ignore 发给 AI 的
  return `${n}. ${e.name}（${[SET_TEXT[setOf(e)], ...LIBRARY_TAGS.filter((x) => hasTag(e, x)).map((x) => TAG_TEXT[x])].join('，')}）\n${teams.join('；')}`
}
