// 剧本工坊的草稿：作者正在做的一份剧本。和剧本 JSON 互相转换在 convert.ts，存在本机在 store.ts。
// 夜晚顺序不单独存一串：每个角色记一个位置（firstAt / otherAt），排的时候按它排，拖动时改成前后两个的中间

export const MAKER_TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveler', 'fabled', 'loric'] as const
export type MakerTeam = (typeof MAKER_TEAMS)[number]

export interface DraftRole {
  /** 草稿里的编号（换名字也不变） */
  key: string
  /** 剧本 JSON 里的 id */
  id: string
  name: string
  team: MakerTeam
  ability: string
  /** 图标：网址或嵌着的图（data:） */
  image: string
  reminders: string[]
  remindersGlobal: string[]
  firstNightReminder: string
  otherNightReminder: string
  /** 影响配版（能力里有方括号的那种） */
  setup: boolean
  /** 首夜的位置（roleCatalog.ts 的段落坐标：0 到 1 在“所有爪牙”之前，1 到 2 在“所有爪牙”和“恶魔”之间，2 到 3 在之后）；首夜不唤醒的是 null */
  firstAt: number | null
  /** 其他夜晚的位置（0 到 1）；不唤醒的是 null */
  otherAt: number | null
  /** 自己写的（不是从角色总表挑的） */
  custom: boolean
  /** 剧本里写着的英文名（englishName），剧本图上写在角色名旁边 */
  englishName?: string
  /** 名字删空时，删之前的名字：再起名时好找回写着他的相克 */
  lastName?: string
}

export interface DraftRule { name: string; text: string }
/** 相克：两个角色的名字和规则 */
export interface DraftJinx { a: string; b: string; text: string }

/** 相克里写着这个名字的是哪几条、哪一边 */
export type JinxSides = { index: number; side: 'a' | 'b' }[]
export const jinxSides = (jinxes: DraftJinx[], name: string): JinxSides =>
  (name ? jinxes.flatMap((j, index) => (['a', 'b'] as const).flatMap((side) => (j[side] === name ? [{ index, side }] : []))) : [])

/** 这几处换成新名字。名字正好删空时不动，等打上新的再换 */
export function renameInJinxes(jinxes: DraftJinx[], sides: JinxSides, name: string): DraftJinx[] {
  if (!name.trim() || !sides.length) return jinxes
  return jinxes.map((j, index) => sides.reduce((x, s) => (s.index === index ? { ...x, [s.side]: name.trim() } : x), j))
}

export interface Draft {
  id: string
  name: string
  author: string
  /** logo：网址或嵌着的图 */
  logo: string
  roles: DraftRole[]
  /** 特殊规则（剧本 JSON 的 _meta.status） */
  rules: DraftRule[]
  jinxes: DraftJinx[]
  /**
   * 剧本图：配色（ClassicSheet.tsx 的 SHEET_THEMES）、标题样式（sheetTitle.tsx 的 TITLE_STYLES，1 起的编号，不写按剧本名挑）、支持人数。
   * font 是以前的标题字体（宋体、楷体、黑体），2026-12-20 换成九种标题样式后不再用，旧草稿里留着
   */
  sheet: { theme: string; font: string; title?: number; players?: string }
  createdAt: number
  updatedAt: number
}

/** 首夜里“所有爪牙”“恶魔”的位置 */
export const MINION_AT = 1
export const DEMON_AT = 2

const rid = () => Math.random().toString(36).slice(2, 8)

export function newDraft(): Draft {
  const now = Date.now()
  return { id: `d${now.toString(36)}${rid()}`, name: '', author: '', logo: '', roles: [], rules: [], jinxes: [], sheet: { theme: 'olive', font: 'serif' }, createdAt: now, updatedAt: now }
}

export function blankRole(team: MakerTeam, taken: Iterable<string>): DraftRole {
  return { key: rid(), id: uniqueId('custom', taken), name: '', team, ability: '', image: '', reminders: [], remindersGlobal: [], firstNightReminder: '', otherNightReminder: '', setup: false, firstAt: null, otherAt: null, custom: true }
}

/** 剧本里不重复的 id：重了就在后面加数字 */
export function uniqueId(base: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const clean = base.trim().replace(/\s+/g, '_') || 'custom'
  if (!used.has(clean) && clean !== 'custom') return clean
  for (let n = 2; ; n++) if (!used.has(`${clean}_${n}`)) return `${clean}_${n}`
}

/** 同一类型里按什么顺序列：镇民、外来者、爪牙、恶魔、旅行者、传奇角色、奇遇角色 */
export const teamRank = (team: string) => { const i = (MAKER_TEAMS as readonly string[]).indexOf(team); return i < 0 ? 99 : i }

/** 一项夜晚顺序：角色，或者“所有爪牙”“恶魔”这两步 */
export type NightStep = { kind: 'role'; role: DraftRole; at: number } | { kind: 'minion' | 'demon'; at: number }

export function nightSteps(roles: DraftRole[], first: boolean): NightStep[] {
  const steps: NightStep[] = roles.flatMap((role) => {
    const at = first ? role.firstAt : role.otherAt
    return at === null ? [] : [{ kind: 'role' as const, role, at }]
  })
  if (first) steps.push({ kind: 'minion', at: MINION_AT }, { kind: 'demon', at: DEMON_AT })
  return steps.sort((a, b) => a.at - b.at || (a.kind === 'role' ? 1 : -1))
}

/**
 * 把一个角色移到夜晚顺序第 index 项的位置（index 是移走它以后的顺序）。
 * 位置取前后两项的中间；首夜“所有爪牙”“恶魔”两步不动。
 * 前后两项的位置一样时（从角色库加进来的，几份剧本取的中位数会碰上）中间放不下，把位置一样的这几个连同它一起排开，别的角色不动
 */
export function moveInNight(roles: DraftRole[], key: string, index: number, first: boolean): DraftRole[] {
  const rest = nightSteps(roles.filter((r) => r.key !== key), first)
  const lo = 0, hi = first ? 3 : 1
  const before = index > 0 ? rest[index - 1]?.at ?? hi : lo
  const after = rest[index]?.at ?? hi
  const field = first ? 'firstAt' : 'otherAt'
  const at = (before + after) / 2
  if (at !== before && at !== after) return roles.map((r) => (r.key === key ? { ...r, [field]: at } : r))
  // 位置一样的一段：[from, to)，固定的那两步不算在里面，从它后面排起
  let from = index, to = index
  while (from > 0 && rest[from - 1].at === before && rest[from - 1].kind === 'role') from--
  while (to < rest.length && rest[to].at === after && rest[to].kind === 'role') to++
  const low = rest[from - 1]?.at ?? lo
  const high = Math.max(rest[to]?.at ?? hi, before + 1e-3)
  const keys = rest.slice(from, to).flatMap((s) => (s.kind === 'role' ? [s.role.key] : []))
  keys.splice(index - from, 0, key)
  const put = new Map(keys.map((k, i) => [k, low + ((high - low) * (i + 1)) / (keys.length + 1)]))
  return roles.map((r) => (put.has(r.key) ? { ...r, [field]: put.get(r.key)! } : r))
}

/** 新加一个要唤醒的角色时放哪：首夜放在最后，其他夜晚也放在最后 */
export function endOfNight(roles: DraftRole[], first: boolean): number {
  const ats = roles.flatMap((r) => { const at = first ? r.firstAt : r.otherAt; return at === null ? [] : [at] })
  const hi = first ? 3 : 1
  const last = Math.max(first ? DEMON_AT : 0, ...ats)
  return (last + hi) / 2
}

/** 剧本里有哪些问题（开局、导出前提醒，不拦着） */
export function draftProblems(d: Draft): string[] {
  const out: string[] = []
  const count = (team: string) => d.roles.filter((r) => r.team === team).length
  if (!d.name.trim()) out.push('name')
  if (!count('demon')) out.push('demon')
  if (count('townsfolk') + count('outsider') + count('minion') + count('demon') < 5) out.push('few')
  if (d.roles.some((r) => !r.name.trim() || !r.ability.trim())) out.push('blank')
  const names = d.roles.map((r) => r.name.trim()).filter(Boolean)
  if (new Set(names).size !== names.length) out.push('dup')
  return out
}
