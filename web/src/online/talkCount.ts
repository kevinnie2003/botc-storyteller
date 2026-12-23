// 录音录了几段、转好几段、失败几段（2026-12-23 用户要的，录音条上写出来）：说书人（recorder.ts）和玩家（player/talkRecorder.ts）共用。
// 传到房间的由中转数（TalkStat，刷新页面也在），还在手机上的、没开房间时自己转的由这台手机数
import type { TalkStat } from '../net/protocol'

export interface TalkCount {
  /** 录好的段数（正在录的这一段还不算） */
  total: number
  /** 转出文字的 */
  done: number
  /** 正在传、正在转的 */
  waiting: number
  /** 转过了，没听到说话 */
  empty: number
  /** 没有文字的：网络不通没发出去，或者转不出来 */
  failed: number
  /** waiting 里还在这台手机上的，这时候不能关页面 */
  sending: number
}

/** 这台手机自己数的。ids 是正在往房间传的几段的编号：中转收到了、回音还没到的那一会儿两边都数着它，按编号扣掉一次 */
export interface LocalTalk { busy: number; ids?: string[]; done?: number; empty?: number; failed?: number }

export function countTalk(stat: TalkStat | null | undefined, mine: LocalTalk): TalkCount {
  const s = stat ?? { got: 0, done: 0, empty: 0, lost: 0 }
  const { done = 0, empty = 0, failed = 0 } = mine
  const sending = Math.max(0, mine.busy - (mine.ids ?? []).filter((id) => gotTalk(stat, id)).length)
  return {
    total: sending + done + empty + failed + s.got,
    done: done + s.done,
    waiting: sending + Math.max(0, s.got - s.done - s.empty - s.lost),
    empty: empty + s.empty,
    failed: failed + s.lost,
    sending,
  }
}

/** 中转收到这一段了没有：回音没送到时看它，收到了就不用再传、也不算失败 */
export const gotTalk = (stat: TalkStat | null | undefined, id: string) => !!stat?.ids?.includes(id)

/** 传完一段时中转回的数：路上可能已经收到更新的，旧的不要 */
export const newerStat = (cur: TalkStat | null, next: TalkStat | undefined): TalkStat | null =>
  next && (!cur || next.got > cur.got) ? next : cur
