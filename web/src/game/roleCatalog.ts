// 角色总表：剧本工坊（src/maker/）挑角色用。从剧本库所有剧本里汇总出来，同名同类型的角色只留一个（能力取用得最多的写法）。
// 中转（relay/src/library.ts 的 /library/roles）算好存着，剧本库变了再重算。测试在 roleCatalog.test.ts
// 网页和中转共用，只能引用不碰界面的文件
import { roleSet } from './librarySets'
import { dashed } from './scriptLibrary'

/** 总表里的一个角色 */
export interface CatalogRole {
  name: string
  team: string
  ability: string
  /** 图标网址；剧本里嵌着的图写 @<剧本编号>/<第几项>，从 /library/<剧本编号>/item/<第几项> 取 */
  image?: string
  reminders?: string[]
  remindersGlobal?: string[]
  /** 首夜在第几段：0 到 1 是“所有爪牙”之前，1 到 2 是“所有爪牙”和“恶魔”之间，2 到 3 是“恶魔”之后；首夜不唤醒的没有 */
  first?: number
  /** 其他夜晚的位置，0 到 1；不唤醒的没有 */
  other?: number
  firstNightReminder?: string
  otherNightReminder?: string
  setup?: true
  /** 剧本里写的 id（用得最多的） */
  id?: string
  /** 几份剧本用了它 */
  uses: number
}

/** 总表里的相克：两个角色名、规则 */
export interface CatalogJinx { a: string; b: string; text: string; uses: number }

export interface RoleCatalog { roles: CatalogRole[]; jinxes: CatalogJinx[] }

/** 至少几份剧本用过才算常见 */
const COMMON_USES = 3

/**
 * 只留官方、华灯初上这几套里的和好几份剧本用过的角色，传输时不到 100 KB（全部的有五百多 KB，大多是只出现过一次的原创角色）。
 * 角色大全先取这一份，搜的时候再取全部的
 */
export function commonCatalog({ roles, jinxes }: RoleCatalog): RoleCatalog {
  const common = roles.filter((r) => r.uses >= COMMON_USES || roleSet(r.name) !== 'custom')
  const names = new Set(common.map((r) => r.name))
  return { roles: common, jinxes: jinxes.filter((j) => names.has(j.a) || names.has(j.b)) }
}

type Item = Record<string, unknown>
const isObj = (v: unknown): v is Item => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const num = (v: unknown) => { const n = typeof v === 'string' && v.trim() ? Number(v) : typeof v === 'number' ? v : 0; return Number.isFinite(n) ? n : 0 }
const strings = (v: unknown) => (Array.isArray(v) ? v : []).map(str).filter(Boolean)
const CATALOG_TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveler', 'fabled', 'loric']
/** 只写英文的官方角色（英文官方剧本补全出来的）不收：中文的官方剧本里已经有了，英文界面直接用英文官方角色库 */
const ascii = (s: string) => /^[\x20-\x7e]+$/.test(s)

/** 剧本没写“所有爪牙”“恶魔”排第几时的默认位置（和 game/nightOrder.ts 的 defaultInfoOrder 一样） */
export function infoOrderOf(items: unknown[]): [number, number] {
  const meta = items.find((x): x is Item => isObj(x) && x.id === '_meta')
  const written: [number, number] = [num(meta?.minionInfo), num(meta?.demonInfo)]
  const orders = items.flatMap((x) => (isObj(x) && ['townsfolk', 'outsider', 'minion', 'demon'].includes(str(x.team)) && num(x.firstNight) > 0 ? [num(x.firstNight)] : [])).sort((a, b) => a - b)
  const big = (orders[Math.floor(orders.length / 2)] ?? 0) > 200
  return [written[0] || (big ? 2000 : 4.5), written[1] || (big ? 3000 : 7.5)]
}

/**
 * 首夜的位置换成和编号无关的段落坐标（见 CatalogRole.first）：剧本的编号有一两位数的、几千的，
 * 直接比没有意义，比“在所有爪牙之前还是之后、段落里排第几”才能把不同剧本的角色排到一起
 */
export function firstNightZones(orders: number[], [minion, demon]: [number, number]): number[] {
  const zone = (n: number) => (n < minion ? 0 : n < demon ? 1 : 2)
  return orders.map((n) => {
    const z = zone(n)
    const same = orders.filter((m) => zone(m) === z).sort((a, b) => a - b)
    return z + (same.indexOf(n) + 1) / (same.length + 1)
  })
}

/** 其他夜晚的位置：排第几换成 0 到 1 */
export function otherNightSpots(orders: number[]): number[] {
  const sorted = [...orders].sort((a, b) => a - b)
  return orders.map((n) => (sorted.indexOf(n) + 1) / (sorted.length + 1))
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }
const most = <T>(xs: T[], key: (x: T) => string): T | undefined => {
  // 次数一样多的取先出现的；同一种写法也取第一次出现的那个
  const n = new Map<string, { x: T; c: number }>()
  let best: { x: T; c: number } | undefined
  for (const x of xs) { const k = key(x); const e = n.get(k) ?? { x, c: 0 }; e.c++; n.set(k, e); if (!best || e.c > best.c) best = e }
  return best?.x
}

/** 剧本作者常用、但图片大片打不开的图床（2026-12-22 逐个访问过）：现在打得开的过一阵也可能失效 */
const FLAKY_HOSTS = /^https?:\/\/([^/]+\.)?(picui\.cn|helloimg\.com|imgtp\.com|merlin-botc\.com|postimg\.cc|postimage\.me)\//i

/** 相克写成一项（team 带 jinx，名字“甲 & 乙”） */
function jinxOf(x: Item): [string, string, string] | null {
  const [a, b] = str(x.name).split(/\s*[&＆]\s*/)
  const text = str(x.ability)
  return a && b && text ? [a, b, text] : null
}

/** 汇总。scripts 的 items 要先用 officialRoles 的 expandOfficialRoles 补全只写 id 的角色；dead 是打不开的图标网址（tools/library/icons.mjs 查的） */
export function buildRoleCatalog(scripts: { id: string; items: unknown[] }[], dead: ReadonlySet<string> = new Set()): RoleCatalog {
  type Seen = { item: Item; image: string; first?: number; other?: number }
  const byRole = new Map<string, Seen[]>()
  const jinx = new Map<string, { a: string; b: string; texts: string[] }>()
  // 一份剧本里同一条相克常写两遍（两种写法都写、两个角色各写一次），只算一份
  let wrote = new Set<string>()
  const addJinx = (a: string, b: string, text: string) => {
    const k = [dashed(a), dashed(b)].sort().join('\n')
    if (wrote.has(k)) return
    wrote.add(k)
    const j = jinx.get(k) ?? { a, b, texts: [] }
    j.texts.push(text)
    jinx.set(k, j)
  }
  for (const { id, items } of scripts) {
    wrote = new Set()
    const info = infoOrderOf(items)
    const roles = items.map((x, i) => [x, i] as const).filter((p): p is [Item, number] => isObj(p[0]) && CATALOG_TEAMS.includes(str(p[0].team)) && !!str(p[0].name) && !!str(p[0].ability))
    const firsts = roles.filter(([x]) => num(x.firstNight) > 0)
    const fz = firstNightZones(firsts.map(([x]) => num(x.firstNight)), info)
    const others = roles.filter(([x]) => num(x.otherNight) > 0)
    const oz = otherNightSpots(others.map(([x]) => num(x.otherNight)))
    const names = new Set<string>()
    for (const [x, i] of roles) {
      const name = str(x.name), team = str(x.team)
      if (ascii(name) || names.has(name)) continue
      names.add(name)
      const raw = str(x.image)
      const image = /^https?:\/\//i.test(raw) ? raw : raw.startsWith('data:image/') ? `@${id}/${i}` : ''
      const k = `${team}\n${dashed(name)}`
      const list = byRole.get(k) ?? []
      const fi = firsts.findIndex(([y]) => y === x), oi = others.findIndex(([y]) => y === x)
      list.push({ item: x, image, first: fi >= 0 ? fz[fi] : undefined, other: oi >= 0 ? oz[oi] : undefined })
      byRole.set(k, list)
      for (const j of Array.isArray(x.jinxes) ? x.jinxes : []) {
        if (!isObj(j)) continue
        const other = roles.find(([y]) => str(y.id) === str(j.id))?.[0]
        if (other && str(j.reason)) addJinx(name, str(other.name), str(j.reason))
      }
    }
    for (const x of items) {
      if (!isObj(x) || !str(x.team).includes('jinx')) continue
      const j = jinxOf(x)
      if (j && !ascii(j[0])) addJinx(...j)
    }
  }
  const roles: CatalogRole[] = []
  // 名字只差圆点、短横线的合成一个，用写得最多的那种；相克里的名字跟着换
  const spelled = new Map<string, string>()
  for (const seen of byRole.values()) {
    const pick = most(seen, (s) => str(s.item.ability).replace(/\s/g, ''))!
    const x = pick.item
    const same = seen.filter((s) => str(s.item.ability).replace(/\s/g, '') === str(x.ability).replace(/\s/g, ''))
    // 首夜唤不唤醒、排在哪，按用这个写法的剧本里多数的来
    const firstAt = same.flatMap((s) => (s.first === undefined ? [] : [s.first]))
    const otherAt = same.flatMap((s) => (s.other === undefined ? [] : [s.other]))
    // 图标取打得开的里面用得最多的，常失效的图床排在后面；网址都打不开就用剧本里嵌的图
    const urls = seen.map((s) => s.image).filter((u) => u.startsWith('http'))
    const open = urls.filter((u) => !dead.has(u))
    const image = most(open.filter((u) => !FLAKY_HOSTS.test(u)), (u) => u) || most(open, (u) => u) || seen.find((s) => s.image.startsWith('@'))?.image || most(urls, (u) => u) || ''
    const reminders = strings(x.reminders), remindersGlobal = strings(x.remindersGlobal)
    const r: CatalogRole = { name: str(most(seen, (s) => str(s.item.name))!.item.name), team: str(x.team), ability: str(x.ability), uses: seen.length }
    if (image) r.image = image
    if (reminders.length) r.reminders = reminders
    if (remindersGlobal.length) r.remindersGlobal = remindersGlobal
    if (firstAt.length * 2 > same.length) { r.first = Math.round(median(firstAt) * 1000) / 1000; if (str(x.firstNightReminder)) r.firstNightReminder = str(x.firstNightReminder) }
    if (otherAt.length * 2 > same.length) { r.other = Math.round(median(otherAt) * 1000) / 1000; if (str(x.otherNightReminder)) r.otherNightReminder = str(x.otherNightReminder) }
    if (x.setup === true) r.setup = true
    const id = most(seen.map((s) => str(s.item.id)).filter(Boolean), (s) => s)
    if (id) r.id = id
    roles.push(r)
  }
  roles.sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name, 'zh'))
  for (const r of roles) if (!spelled.has(dashed(r.name))) spelled.set(dashed(r.name), r.name)
  const nameOf = (name: string) => spelled.get(dashed(name)) ?? name
  // 一张打得开的图标都没有：别的类型里有同名的角色就用他的
  const opens = (r: CatalogRole) => !!r.image && !dead.has(r.image)
  const byName = new Map<string, string>()
  for (const r of roles) if (opens(r) && !byName.has(r.name)) byName.set(r.name, r.image!)
  for (const r of roles) if (!opens(r)) { const same = byName.get(r.name); if (same) r.image = same }
  const jinxes = [...jinx.values()].map((j) => {
    const text = most(j.texts, (s) => s.replace(/\s/g, ''))!
    return { a: nameOf(j.a), b: nameOf(j.b), text, uses: j.texts.length }
  }).sort((a, b) => b.uses - a.uses)
  return { roles, jinxes }
}
