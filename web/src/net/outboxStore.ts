// 玩家还没确认送到的私信、群聊、回复、选人，在这个标签页里也存一份（2026-12-21）：
// 以前只放在内存里，页面自己刷新（下载失败、发了新版）时“发送中”的就丢了。
// 按房间和座位口令认，换了房间、换了座位就不要了；关掉标签页就没了，不留在手机上
import type { ClientMessage } from './protocol'

const KEY = 'RoomOutbox'
interface Saved { code: string; token: string; items: [string, ClientMessage][] }

export function saveOutbox(code: string, token: string, outbox: Map<string, ClientMessage>) {
  try {
    if (!outbox.size || !code || !token) { sessionStorage.removeItem(KEY); return }
    sessionStorage.setItem(KEY, JSON.stringify({ code, token, items: [...outbox] } satisfies Saved))
  } catch { /* 存不下就只留在内存里，和以前一样 */ }
}

export function loadOutbox(code: string, token: string): [string, ClientMessage][] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Saved | null
    return saved && token && saved.code === code && saved.token === token && Array.isArray(saved.items) ? saved.items : []
  } catch { return [] }
}
