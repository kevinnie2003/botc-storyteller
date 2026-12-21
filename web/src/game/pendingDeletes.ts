// 删掉了、还没告诉云端的存档（2026-12-21）：没网时删一局，这台设备上没了，云端还在，下次同步又会下载回来。
// 先在这台设备上记一份名单，同步之前先补删。按账号记，换了账号不会删到别人的
const KEY = 'PendingGameDeletes'

/** 账号 id → 这一局的 id → 什么时候删的 */
type Pending = Record<string, Record<string, number>>

function read(): Pending {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Pending | null
    return v && typeof v === 'object' ? v : {}
  } catch { return {} }
}
function write(all: Pending) {
  const left = Object.fromEntries(Object.entries(all).filter(([, games]) => Object.keys(games).length))
  try { if (Object.keys(left).length) localStorage.setItem(KEY, JSON.stringify(left)); else localStorage.removeItem(KEY) } catch { /* 存不了就算了 */ }
}

export const pendingDeletes = (user: string): Record<string, number> => (user ? read()[user] ?? {} : {})

export function addPendingDelete(user: string, id: string, at = Date.now()) {
  if (!user) return
  const all = read()
  write({ ...all, [user]: { ...all[user], [id]: at } })
}

export function dropPendingDelete(user: string, id: string) {
  const all = read()
  if (all[user]?.[id] === undefined) return
  const { [id]: _, ...rest } = all[user]
  write({ ...all, [user]: rest })
}
