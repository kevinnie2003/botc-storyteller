// 房间里的群聊一有新消息就记进这一局的存档（game/groupChat.ts），说书人复盘和 AI 复盘时能看。不发给玩家
import { game, setGame } from '../game/store'
import { mergeGroups } from '../game/groupChat'
import { hostRoomAuth, useHost } from '../net/host'

/** 消息的时刻是中转的钟，整局记录是这台设备的钟。差得多（设备的钟不准）就换成这台设备的，不然会标错是第几夜、第几天。
 * 切到后台再回来，房间信息会晚到，算出来的偏小，所以取见过的最大的 */
let ahead = -Infinity

useHost.subscribe((s, prev) => {
  if (s.room !== prev.room && s.room?.serverTime) {
    ahead = Math.max(ahead, s.room.serverTime - Date.now())
  }
  if (s.groups === prev.groups || !s.groups.length || !hostRoomAuth()) return
  const g = game()
  const offset = Number.isFinite(ahead) && Math.abs(ahead) > 5000 ? ahead : 0
  const groups = offset ? s.groups.map((x) => ({ ...x, messages: x.messages.map((m) => ({ ...m, at: m.at - offset })) })) : s.groups
  const next = mergeGroups(g.groupChats, groups, g.gameWinner && g.endedAt ? g.endedAt : Infinity)
  if (next !== g.groupChats) setGame({ groupChats: next })
})
