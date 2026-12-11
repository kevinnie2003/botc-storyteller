// 整局记录“只看一个座位”：哪些记录和这个座位有关。座位从 0 数；记录里的座位号从 1 数，21 是说书人
import type { GameLogEntry } from './types'
import { sentInfo } from '../net/timeline'

/** 第几天、第几夜这类分段标题：筛选时照样留着，看得出是哪一晚 */
export const isPhaseHead = (e: GameLogEntry) => e.type >= 8 && e.type <= 11

/** 和 seat 有关的记录在 logs 里的下标（分段标题都留着，空着的分段去掉） */
export function logsOfSeat(logs: GameLogEntry[], seat: number): Set<number> {
  const n = seat + 1
  const keep = new Set<number>()
  for (let i = 0; i < logs.length; i++) {
    const e = logs[i]
    const nums = e.playerNumbers ?? []
    let hit = false
    switch (e.type) {
      // 获得角色、被唤醒、移除和倒置标签：messager 是他
      case 0: case 2: case 14: case 15:
        hit = e.messager === n
        break
      // 加标签：加在他身上，或者是他的角色放的（记录里放的人的座位从 0 数）
      case 1:
        hit = e.messager === n || nums[0] === seat
        break
      // 发言：他说的，或者说书人发给他的
      case 3:
        hit = e.messager === n || sentInfo(e)?.seat === n
        break
      // 提名：他提名、被提名，或者他在紧接着的那次投票里举了手（不然只看得到投票，不知道投的是谁）
      case 4: {
        const vote = logs[i + 1]
        hit = nums.slice(0, 2).includes(n) || (vote?.type === 5 && (vote.playerNumbers ?? []).includes(n))
        break
      }
      // 投票：他投了票，或者紧挨着的那次提名和他有关
      case 5:
        hit = nums.includes(n) || (i > 0 && logs[i - 1].type === 4 && keep.has(i - 1))
        break
      // 死亡、复活、进入游戏
      case 6: case 7: case 12:
        hit = nums[0] === n
        break
    }
    if (hit || isPhaseHead(e)) keep.add(i)
  }
  // 分段标题后面直到下一个标题都没有他的记录，就不显示这个标题
  const heads = [...keep].filter((i) => isPhaseHead(logs[i]))
  heads.forEach((h, k) => {
    const next = heads[k + 1] ?? logs.length
    let any = false
    for (const i of keep) if (i > h && i < next) { any = true; break }
    if (!any) keep.delete(h)
  })
  return keep
}
