// 角色总表：剧本工坊（src/maker/）挑角色用。从剧本库所有剧本里汇总出来，同名同类型的角色只留一个（能力取用得最多的写法）。
// 中转（relay/src/library.ts 的 /library/roles）算好存着，剧本库变了再重算。测试在 roleCatalog.test.ts
// 网页和中转共用，只能引用不碰界面的文件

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

/** 相克写成一项（team 带 jinx，名字“甲 & 乙”） */
function jinxOf(x: Item): [string, string, string] | null {
  const [a, b] = str(x.name).split(/\s*[&＆]\s*/)
  const text = str(x.ability)
  return a && b && text ? [a, b, text] : null
}

/** 汇总。scripts 的 items 要先用 officialRoles 的 expandOfficialRoles 补全只写 id 的角色 */
export function buildRoleCatalog(scripts: { id: string; items: unknown[] }[]): RoleCatalog {
  type Seen = { item: Item; image: string; first?: number; other?: number }
  const byRole = new Map<string, Seen[]>()
  const jinx = new Map<string, { a: string; b: string; texts: string[] }>()
  const addJinx = (a: string, b: string, text: string) => {
    const k = [a, b].sort().join('\n')
    const j = jinx.get(k) ?? { a, b, texts: [] }
    j.texts.push(text)
    jinx.set(k, j)
  }
  for (const { id, items } of scripts) {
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
      const k = `${team}\n${name}`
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
  for (const seen of byRole.values()) {
    const pick = most(seen, (s) => str(s.item.ability).replace(/\s/g, ''))!
    const x = pick.item
    const same = seen.filter((s) => str(s.item.ability).replace(/\s/g, '') === str(x.ability).replace(/\s/g, ''))
    // 首夜唤不唤醒、排在哪，按用这个写法的剧本里多数的来
    const firstAt = same.flatMap((s) => (s.first === undefined ? [] : [s.first]))
    const otherAt = same.flatMap((s) => (s.other === undefined ? [] : [s.other]))
    const image = seen.find((s) => s.image.startsWith('http'))?.image || pick.image || seen.find((s) => s.image)?.image || ''
    const reminders = strings(x.reminders), remindersGlobal = strings(x.remindersGlobal)
    const r: CatalogRole = { name: str(x.name), team: str(x.team), ability: str(x.ability), uses: seen.length }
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
  const jinxes = [...jinx.values()].map((j) => {
    const text = most(j.texts, (s) => s.replace(/\s/g, ''))!
    return { a: j.a, b: j.b, text, uses: j.texts.length }
  }).sort((a, b) => b.uses - a.uses)
  return { roles, jinxes }
}
