/**
 * 私信、群聊打到一半的字按人、按群分开记：正给 3号写着，点了 1号 的“回复”，写到一半的不能跟到 1号 那里（以前会发错人，2026-12-22），
 * 回到 3号 时还在。换了一局就不要了
 */
import { useState } from 'react'
import { game, useGame } from '../game/store'
import { openWhisper } from '../net/host'

const drafts = new Map<string, string>()
const seatKey = (seat: number) => `seat${seat}`

export function useDraft(who: string): [string, (v: string) => void] {
  const key = `${useGame((s) => s.gameID)}|${who}`
  const [text, setText] = useState(() => drafts.get(key) ?? '')
  return [text, (v) => { setText(v); if (v) drafts.set(key, v); else drafts.delete(key) }]
}
export const useSeatDraft = (seat: number) => useDraft(seatKey(seat))

/** 打开和这个座位的私信，先写好这句话，改完再发 */
export function writeTo(seat: number, text: string) {
  drafts.set(`${game().gameID}|${seatKey(seat)}`, text)
  openWhisper(seat)
}
