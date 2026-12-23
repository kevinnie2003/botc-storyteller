// 夜里唤醒谁，小镇就滑到谁的座位（2026-12-23 用户要的：以前只有夜晚顺序跟着滚，后几号的卡片被面板挡着，加标记要自己找）
import { useEffect, type RefObject } from 'react'
import { useGame } from '../game/store'

/**
 * 座位要不要滑、滑到哪：已经整个看得见就不动（返回 null），看不见就滑到中间，左右邻座也看得到。
 * top 是座位在能滚的内容里的位置，view 是现在滚到哪，cover 是底下被面板圆角盖住的高度
 */
export function followTo(seat: { top: number; height: number }, view: { top: number; height: number; full: number }, cover = 8): number | null {
  const room = view.height - cover
  if (seat.top >= view.top && seat.top + seat.height <= view.top + room) return null
  // 标记多、比能看的地方还高的卡片：对齐顶上，号码和角色名要看得到
  const to = seat.height >= room ? seat.top - 4 : seat.top - (room - seat.height) / 2
  return Math.max(0, Math.min(to, view.full - view.height))
}

/** 放在小镇能滚的那一层上；座位要标 data-seat。off：新手教程自己管滚动 */
export function useFollowAwake(box: RefObject<HTMLElement | null>, off = false) {
  const awake = useGame((s) => (s.gameState === 1 || s.gameState === 3 ? s.currentlyAwakePlayerIndex : -1))
  useEffect(() => {
    const el = box.current
    if (off || awake < 0 || !el) return
    const seat = el.querySelector<HTMLElement>(`[data-seat="${awake}"]`)
    if (!seat) return
    const a = el.getBoundingClientRect(), b = seat.getBoundingClientRect()
    const to = followTo({ top: b.top - a.top + el.scrollTop, height: b.height }, { top: el.scrollTop, height: el.clientHeight, full: el.scrollHeight })
    if (to !== null) el.scrollTo({ top: to, behavior: 'smooth' })
  }, [awake, box, off])
}
