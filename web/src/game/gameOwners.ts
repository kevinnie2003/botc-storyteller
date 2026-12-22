// 这台设备上的每一局是哪个账号的（2026-12-22）：同一台设备退出 A 账号再登录 B，A 带的局以前会不问就传进 B 的账号。
// 同步过、登录着存过的局记下账号；换了账号登录时，只属于别的账号的局先不传，问一次要不要传到这个账号。
// 没记过是谁的（没登录时带的、这个功能上线前的）照旧传到登录的账号
const OWNERS = 'GameOwners'
/** 问过、选了不上传的，按账号记 */
const HELD = 'HeldGames'

function read(key: string): Record<string, string[]> {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, string[]> | null
    return v && typeof v === 'object' ? v : {}
  } catch { return {} }
}
function write(key: string, all: Record<string, string[]>) {
  try { localStorage.setItem(key, JSON.stringify(all)) } catch { /* 存不了就算了 */ }
}

/** 这些局是这个账号的（可以同时是几个账号的）。onlyNew：已经记着是谁的就不动 */
export function noteOwner(user: string, ids: string[], onlyNew = false) {
  if (!user) return
  const all = read(OWNERS)
  let changed = false
  for (const id of ids) {
    const now = all[id] ?? []
    if (now.includes(user) || (onlyNew && now.length)) continue
    all[id] = [...now, user]
    changed = true
  }
  if (changed) write(OWNERS, all)
}

/** 这几局里只属于别的账号的 */
export function othersGames(user: string, ids: string[]): Set<string> {
  if (!user) return new Set()
  const all = read(OWNERS)
  return new Set(ids.filter((id) => all[id]?.length && !all[id].includes(user)))
}

export const heldGames = (user: string): string[] => read(HELD)[user] ?? []
export function holdGames(user: string, ids: string[]) {
  if (user) write(HELD, { ...read(HELD), [user]: [...new Set([...heldGames(user), ...ids])] })
}

/** 本机已经没有的局不用再记 */
export function pruneOwners(ids: string[]) {
  const here = new Set(ids), all = read(OWNERS), left = Object.entries(all).filter(([id]) => here.has(id))
  if (left.length !== Object.keys(all).length) write(OWNERS, Object.fromEntries(left))
  const held = read(HELD)
  if (Object.values(held).some((l) => l.some((id) => !here.has(id)))) {
    write(HELD, Object.fromEntries(Object.entries(held).map(([u, l]): [string, string[]] => [u, l.filter((id) => here.has(id))]).filter(([, l]) => l.length)))
  }
}
