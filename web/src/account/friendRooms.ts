// 好友在的房间：主网站首页“我是玩家”那一块里列出来
import { useEffect, useState } from 'react'
import { fetchFriends, useAccount } from '../net/account'
import type { FriendInfo } from '../net/protocol'
import { t } from '../i18n'

export interface FriendRoom { code: string; host: FriendInfo[]; players: FriendInfo[]; /** 说书人在前 */ people: FriendInfo[]; names: string }

/** 好友现在在的房间，按房间合在一起，最近有人进出的放前面。没登录是空的；回到前台时重新取 */
export function useFriendRooms(): FriendRoom[] {
  const token = useAccount((s) => s.token)
  const [list, setList] = useState<FriendInfo[]>([])
  useEffect(() => {
    if (!token) { setList([]); return }
    let alive = true
    const load = () => { fetchFriends().then((l) => { if (alive) setList(l) }).catch(() => {}) }
    load()
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    // 停在这页等朋友开房间：前台时每 20 秒再看一次
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load() }, 20_000)
    return () => { alive = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [token])
  const rooms = new Map<string, { host: FriendInfo[]; players: FriendInfo[]; at: number }>()
  for (const f of list) {
    if (!f.room) continue
    const r = rooms.get(f.room.code) ?? { host: [], players: [], at: 0 }
    ;(f.room.role === 'host' ? r.host : r.players).push(f)
    r.at = Math.max(r.at, f.room.at)
    rooms.set(f.room.code, r)
  }
  return [...rooms.entries()].sort((a, b) => b[1].at - a[1].at).slice(0, 5).map(([code, { host, players }]) => {
    const people = [...host, ...players]
    return { code, host, players, people, names: people.map((f) => f.name).join(t('、')) }
  })
}
