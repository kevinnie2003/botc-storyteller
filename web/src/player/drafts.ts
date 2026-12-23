// 玩家页写到一半的字：私信、每个群、旁观聊天各记各的（2026-12-22）。说书人一发来新东西，开着的页面会自动关掉，以前写到一半的就没了；
// 群没了自动换到另一个群时，写给那个群的也不会跟过来、发错人。只在内存里，换了房间就不要了
import { useState } from 'react'
import { usePlayer } from '../net/player'

const drafts = new Map<string, string>()

/** who：'whisper' 私信、'watch' 旁观聊天、群的编号 */
export function useDraft(who: string): [string, (v: string) => void] {
  const key = `${usePlayer((s) => s.code)}|${who}`
  const [, redraw] = useState(0)
  return [drafts.get(key) ?? '', (v) => { if (v) drafts.set(key, v); else drafts.delete(key); redraw((n) => n + 1) }]
}
