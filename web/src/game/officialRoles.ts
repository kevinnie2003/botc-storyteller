// 英文官方角色库：官方 Script Tool 导出的剧本里，官方角色只写 id（"washerwoman" 或 {"id": "washerwoman"}），
// 名字、能力、夜晚顺序、提醒标记都从 officialRoles.en.json 补上（scripts/build-official-roles.mjs 生成）。
// 中文剧本每个角色本来就带全套数据，不受影响。
import data from './officialRoles.en.json'

export interface OfficialRole {
  id: string
  name: string
  team: string
  edition: string
  ability: string
  firstNight: number
  otherNight: number
  firstNightReminder: string
  otherNightReminder: string
  reminders: string[]
  remindersGlobal: string[]
  setup: boolean
  image: string
}

export const officialRoles = data.roles as OfficialRole[]
/** 夜晚顺序里“所有爪牙”“恶魔”两项的位置（和库里角色的 firstNight 同一套编号） */
export const officialMinionInfo = data.minionInfo
export const officialDemonInfo = data.demonInfo

/** id 只认字母：官方是 "fortuneteller"，有的工具写 "fortune_teller"、"Fortune Teller" */
export const normalizeRoleId = (id: string) => id.toLowerCase().replace(/[^a-z]/g, '')

const byId = new Map(officialRoles.map((r) => [normalizeRoleId(r.id), r]))

export function officialRole(id: unknown): OfficialRole | undefined {
  return typeof id === 'string' ? byId.get(normalizeRoleId(id)) : undefined
}

/**
 * 把剧本条目里只有 id 的官方角色补全。返回新数组和有没有补过（补过的话夜晚顺序用库里那一套编号）。
 * 条目里自己写了的字段优先（自制改版的官方角色照它写的来）
 */
export function expandOfficialRoles(items: unknown[]): { items: Record<string, unknown>[]; expanded: boolean } {
  let expanded = false
  const out: Record<string, unknown>[] = []
  for (const raw of items) {
    const item: Record<string, unknown> | null = typeof raw === 'string' ? { id: raw }
      : raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : null
    if (!item) continue
    const id = item.id
    const role = typeof id === 'string' && id !== '_meta' && (typeof item.ability !== 'string' || typeof item.team !== 'string') ? officialRole(id) : undefined
    if (role) {
      expanded = true
      const filled: Record<string, unknown> = { ...role }
      for (const [k, v] of Object.entries(item)) if (v !== undefined && v !== null && v !== '') filled[k] = v
      out.push(filled)
    } else out.push(item)
  }
  return { items: out, expanded }
}
