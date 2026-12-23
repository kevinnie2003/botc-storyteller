// 角色大全的数据：先取常见的角色（不到 100 KB），搜的时候再取全部的（五百多 KB，大多是只出现过一次的原创角色）。
// 官方的旅行者、传奇角色剧本里常常不写，用魔典自带的那一份补上；英文界面最前面是英文官方角色
import { create } from 'zustand'
import { fabledCharactersGlobal, fabledRemindersGlobal, travelerCharactersGlobal } from '../game/builtins'
import type { CatalogRole, RoleCatalog } from '../game/roleCatalog'
import { roleSet } from '../game/librarySets'
import { dashed, type LibraryEntry } from '../game/scriptLibrary'
import { fetchCommonRoles, fetchLibrary, fetchRoleCatalog } from '../net/library'
import { isEnglish } from '../i18n'

interface RolesState {
  roles: CatalogRole[]
  jinxes: RoleCatalog['jinxes']
  /** 现在手上是哪一份 */
  have: '' | 'common' | 'all'
  loading: boolean
  error: string
  scripts: LibraryEntry[] | null
  scriptsError: string
}
export const useRoles = create<RolesState>(() => ({ roles: [], jinxes: [], have: '', loading: false, error: '', scripts: null, scriptsError: '' }))

export const roleKey = (r: { team: string; name: string }) => `${r.team}:${r.name}`

const builtinFabled = new Set(fabledCharactersGlobal.map((c) => c.name))
const builtins = (): CatalogRole[] => [...travelerCharactersGlobal, ...fabledCharactersGlobal].map((c) => {
  const reminders = fabledRemindersGlobal.filter((r) => r.from === c.name).map((r) => r.effect)
  return { name: c.name, team: c.team, ability: c.ability, image: c.imageURL, uses: 0, ...(reminders.length ? { reminders } : {}) }
})

/** 总表里没有的官方旅行者、传奇角色补在后面；有的留总表那份（知道几份剧本用过） */
export function withBuiltins(roles: CatalogRole[], extra = builtins()): CatalogRole[] {
  const has = new Set(roles.map(roleKey))
  return [...roles, ...extra.filter((r) => !has.has(roleKey(r)))]
}

/** 没在搜时列哪些：剧本作者常把“可选规则”这类说明写成传奇角色，传奇角色只列官方的，别的搜得到 */
export const listed = (r: CatalogRole) => (r.team !== 'fabled' && r.team !== 'loric') || builtinFabled.has(r.name) || (isEnglish && r.uses === 0)

let running: Promise<void> | null = null
/** all：要全部的角色 */
export function loadRoles(all = false): Promise<void> {
  const s = useRoles.getState()
  if (s.have === 'all' || (s.have === 'common' && !all)) return Promise.resolve()
  if (running) return running.then(() => (all && !useRoles.getState().error ? loadRoles(true) : undefined))
  useRoles.setState({ loading: true, error: '' })
  running = (async () => {
    try {
      const [catalog, english] = await Promise.all([all ? fetchRoleCatalog() : fetchCommonRoles(), isEnglish ? import('../game/officialCatalog').then((m) => m.englishOfficial()) : []])
      useRoles.setState({ roles: [...english, ...withBuiltins(catalog.roles)], jinxes: catalog.jinxes, have: all ? 'all' : 'common', loading: false })
    } catch (e) { useRoles.setState({ loading: false, error: (e as Error).message }) }
    running = null
  })()
  return running
}

let fetching = false
/** 剧本库的目录：看一个角色时列出用到它的剧本 */
export async function loadScripts() {
  if (fetching || useRoles.getState().scripts) return
  fetching = true
  useRoles.setState({ scriptsError: '' })
  try { useRoles.setState({ scripts: await fetchLibrary() }) } catch (e) { useRoles.setState({ scriptsError: (e as Error).message }) }
  fetching = false
}

const norm = (s: string) => dashed(s.normalize('NFKC').toLowerCase())
/** 搜名字和能力，名字对上的排前面：一样的、开头的、中间有的 */
export function searchRoles(roles: CatalogRole[], query: string, team: string, set: string): CatalogRole[] {
  const words = norm(query).split(/\s+/).filter(Boolean)
  const rank = (r: CatalogRole) => {
    const name = norm(r.name)
    return Math.max(...words.map((w) => (name === w ? 0 : name.startsWith(w) ? 1 : name.includes(w) ? 2 : norm(r.ability).includes(w) ? 3 : 9)))
  }
  const list = roles.filter((r) => (!team || r.team === team || (team === 'fabled' && r.team === 'loric')) && (!set || roleSet(r.name) === set))
  if (!words.length) return list
  return list.map((r) => [r, rank(r)] as const).filter(([, n]) => n < 9).sort((a, b) => a[1] - b[1]).map(([r]) => r)
}

/** 圆点、短横线写得不一样的也算同一个 */
export const sameName = (a: string, b: string) => a === b || dashed(a) === dashed(b)
/** 按名字找，同名的取用得最多的那个（总表已经按用得多少排好） */
export const findRole = (roles: CatalogRole[], name: string, team?: string) =>
  roles.find((r) => sameName(r.name, name) && r.team === team) ?? roles.find((r) => sameName(r.name, name))

/** 和这个角色有关的相克：另一个角色的名字、规则、几份剧本写过，写得多的在前 */
export const jinxesOf = (jinxes: RoleCatalog['jinxes'], name: string) =>
  jinxes.flatMap((j) => (sameName(j.a, name) ? [{ name: j.b, text: j.text, uses: j.uses }] : sameName(j.b, name) ? [{ name: j.a, text: j.text, uses: j.uses }] : [])).sort((a, b) => b.uses - a.uses)
