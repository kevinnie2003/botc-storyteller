// 草稿和剧本 JSON 互相转换。写出来的 JSON 照 botc-script-sheet 的约定（docs/script-json.md）：
// 首夜“所有爪牙”2000、“恶魔”3000，前后的角色 1010、2010、3010 这样往后排，其他夜晚 100、200……；
// 相克写两遍（角色身上的 jinxes 和单独一项 team 是 a jinxed 的），特殊规则写在 _meta.status。测试在 convert.test.ts
import { t } from '../i18n'
import { firstNightZones, infoOrderOf, otherNightSpots, type CatalogRole } from '../game/roleCatalog'
import { MAKER_TEAMS, nightSteps, uniqueId, type Draft, type DraftJinx, type DraftRole, type MakerTeam } from './draft'

type Item = Record<string, unknown>
const isObj = (v: unknown): v is Item => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const num = (v: unknown) => { const n = typeof v === 'string' && v.trim() ? Number(v) : typeof v === 'number' ? v : 0; return Number.isFinite(n) ? n : 0 }
const strings = (v: unknown) => (Array.isArray(v) ? v : []).map(str).filter(Boolean)
const teamOf = (v: unknown): MakerTeam | null => { const team = str(v).toLowerCase().replace('traveller', 'traveler'); return (MAKER_TEAMS as readonly string[]).includes(team) ? team as MakerTeam : null }
const imageOf = (v: unknown) => (Array.isArray(v) ? v : [v]).map(str).find(Boolean) ?? ''

/** 草稿写成剧本 JSON */
export function draftToScript(d: Draft): Item[] {
  const first: Map<string, number> = new Map()
  // 段落里一个一个往后排；一段最多 99 个
  const zoneBase = [1000, 2000, 3000]
  const counter = [0, 0, 0]
  let zone = 0
  for (const step of nightSteps(d.roles, true)) {
    if (step.kind === 'role') first.set(step.role.key, zoneBase[zone] + 10 * ++counter[zone])
    else zone = step.kind === 'minion' ? 1 : 2
  }
  const other = new Map(nightSteps(d.roles, false).flatMap((s, i) => (s.kind === 'role' ? [[s.role.key, 100 * (i + 1)] as const] : [])))
  const idOf = new Map(d.roles.map((r) => [r.name.trim(), r.id]))
  const jinxes = d.jinxes.filter((j) => idOf.has(j.a) && idOf.has(j.b) && j.text.trim())

  const meta: Item = { id: '_meta', name: d.name.trim(), author: d.author.trim() }
  if (d.logo) meta.logo = d.logo
  const rules = d.rules.filter((r) => r.text.trim())
  if (rules.length) meta.status = rules.map((r) => ({ name: r.name.trim(), skill: r.text.trim() }))
  meta.minionInfo = 2000
  meta.demonInfo = 3000

  const roles = [...d.roles].sort((a, b) => MAKER_TEAMS.indexOf(a.team) - MAKER_TEAMS.indexOf(b.team)).map((r) => {
    const item: Item = { id: r.id, name: r.name.trim(), team: r.team, ability: r.ability.trim() }
    if (r.image) item.image = r.image
    if (r.englishName?.trim()) item.englishName = r.englishName.trim()
    if (r.custom) item.edition = 'custom'
    item.firstNight = first.get(r.key) ?? 0
    item.otherNight = other.get(r.key) ?? 0
    if (item.firstNight && r.firstNightReminder.trim()) item.firstNightReminder = r.firstNightReminder.trim()
    if (item.otherNight && r.otherNightReminder.trim()) item.otherNightReminder = r.otherNightReminder.trim()
    if (r.reminders.length) item.reminders = r.reminders
    if (r.remindersGlobal.length) item.remindersGlobal = r.remindersGlobal
    if (r.setup) item.setup = true
    const mine = jinxes.filter((j) => j.a === r.name.trim())
    if (mine.length) item.jinxes = mine.map((j) => ({ id: idOf.get(j.b), reason: j.text.trim() }))
    return item
  })
  const jinxItems = jinxes.map((j, i) => ({ id: `jinx_${i + 1}`, name: `${j.a} & ${j.b}`, team: 'a jinxed', ability: j.text.trim() }))
  return [meta, ...roles, ...jinxItems]
}

/** 剧本 JSON（官方角色只写 id 的要先用 expandOfficialRoles 补全）读成草稿 */
export function scriptToDraft(items: unknown[], base: Draft): Draft {
  const meta = items.find((x): x is Item => isObj(x) && x.id === '_meta') ?? {}
  const roleItems = items.filter((x): x is Item => isObj(x) && x.id !== '_meta' && !!teamOf(x.team) && !!str(x.name))
  const info = infoOrderOf(items)
  const firsts = roleItems.filter((x) => num(x.firstNight) > 0)
  const fz = firstNightZones(firsts.map((x) => num(x.firstNight)), info)
  const others = roleItems.filter((x) => num(x.otherNight) > 0)
  const oz = otherNightSpots(others.map((x) => num(x.otherNight)))
  const ids: string[] = []
  const roles: DraftRole[] = roleItems.map((x, i) => {
    const id = uniqueId(str(x.id) || 'custom', ids)
    ids.push(id)
    const fi = firsts.indexOf(x), oi = others.indexOf(x)
    return {
      key: `r${i}${Math.random().toString(36).slice(2, 6)}`, id, name: str(x.name), team: teamOf(x.team)!, ability: str(x.ability), image: imageOf(x.image),
      reminders: strings(x.reminders), remindersGlobal: strings(x.remindersGlobal),
      firstNightReminder: str(x.firstNightReminder), otherNightReminder: str(x.otherNightReminder), setup: x.setup === true,
      firstAt: fi >= 0 ? fz[fi] : null, otherAt: oi >= 0 ? oz[oi] : null, custom: str(x.edition) === 'custom',
      ...(str(x.englishName ?? x.name_en) ? { englishName: str(x.englishName ?? x.name_en) } : {}),
    }
  })
  const rules = [...(Array.isArray(meta.status) ? meta.status : []), ...(Array.isArray(meta.state) ? meta.state : [])].filter(isObj)
    .map((r) => ({ name: str(r.name ?? r.stateName), text: str(r.skill ?? r.stateDescription ?? r.stateDesc) })).filter((r) => r.text)
  // 私货规则：官方剧本工具写在 _meta.bootlegger 里，是一串原文（和 game/loadScript.ts 的 scriptRules 一样读）
  for (const text of strings(meta.bootlegger)) if (text.trim() && !rules.some((r) => r.text === text.trim())) rules.push({ name: t('私货商人'), text: text.trim() })
  const jinxes: DraftJinx[] = []
  const has = (a: string, b: string) => jinxes.some((j) => (j.a === a && j.b === b) || (j.a === b && j.b === a))
  for (const x of items) {
    if (!isObj(x) || !str(x.team).includes('jinx')) continue
    const [a, b] = str(x.name).split(/\s*[&＆]\s*/)
    if (a && b && str(x.ability) && !has(a, b)) jinxes.push({ a, b, text: str(x.ability) })
  }
  for (const x of roleItems) {
    for (const j of Array.isArray(x.jinxes) ? x.jinxes.filter(isObj) : []) {
      const other = roleItems.find((y) => str(y.id) === str(j.id))
      if (other && str(j.reason) && !has(str(x.name), str(other.name))) jinxes.push({ a: str(x.name), b: str(other.name), text: str(j.reason) })
    }
  }
  return { ...base, name: str(meta.name) || base.name, author: str(meta.author) || base.author, logo: imageOf(meta.logo) || base.logo, roles, rules, jinxes }
}

/** 从角色总表挑一个角色。位置用总表里的；ids 是草稿里已经用了的 id */
export function roleFromCatalog(c: CatalogRole, ids: Iterable<string>, image: string): DraftRole {
  return {
    key: Math.random().toString(36).slice(2, 8), id: uniqueId(c.id || 'custom', ids), name: c.name, team: teamOf(c.team) ?? 'townsfolk', ability: c.ability, image,
    reminders: c.reminders ?? [], remindersGlobal: c.remindersGlobal ?? [], firstNightReminder: c.firstNightReminder ?? '', otherNightReminder: c.otherNightReminder ?? '',
    setup: !!c.setup, firstAt: c.first ?? null, otherAt: c.other ?? null, custom: false,
  }
}

/** 一局里的角色（说书人存档、玩家手机收到的剧本）写回剧本 JSON 的样子，好画剧本图 */
export function charactersToScript(chars: { id: string; name: string; team: string; ability: string; imageURL: string; firstNightOrder: number; otherNightOrder: number }[],
  rules: { name: string; type: number; description: string }[], infoOrder: [number, number] | undefined, name: string, author = ''): Item[] {
  const meta: Item = { id: '_meta', name, author }
  if (infoOrder) { meta.minionInfo = infoOrder[0]; meta.demonInfo = infoOrder[1] }
  const status = rules.filter((r) => r.type === 0 && r.description.trim()).map((r) => ({ name: r.name, skill: r.description }))
  if (status.length) meta.status = status
  const seen = new Set<string>()
  const roles = chars.filter((c) => c.name.trim() && !seen.has(c.name) && seen.add(c.name)).map((c) => ({
    id: c.id || c.name, name: c.name, team: c.team, ability: c.ability, image: c.imageURL, firstNight: c.firstNightOrder, otherNight: c.otherNightOrder,
  }))
  const jinxes = rules.filter((r) => r.type !== 0 && r.description.trim()).map((r, i) => ({ id: `jinx_${i + 1}`, name: r.name, team: 'a jinxed', ability: r.description }))
  return [meta, ...roles, ...jinxes]
}
