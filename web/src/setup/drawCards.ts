// 玩家开抽：每个座位长按一张牌就拿到那张。说书人可以提前给座位定好角色（setup/SpecialCare.tsx），
// 定好的座位不管点哪张都翻出定好的那个；没定的人点到别人定好的牌，换成一张谁都没定的给他。
// 牌面朝下，所以换的只是牌在桌上的位置，玩家看不出来

/** 提前定好的角色：座位 → 第几张牌，-1 是定了又取消（dealRest 也这样认） */
export type Reserved = ReadonlyMap<number, number>

/** 提前定角色页点了一张牌：点自己定好的那张是取消；已经被抽走、被别人定了的点不了 */
export function toggleReserve(reserved: Reserved, seat: number, card: number, taken: ReadonlySet<number>): Map<number, number> {
  const next = new Map(reserved)
  if (reserved.get(seat) === card) { next.set(seat, -1); return next }
  if (taken.has(card) || [...reserved.values()].includes(card)) return next
  next.set(seat, card)
  return next
}

/**
 * seat 长按了第 at 张牌。返回换过位置的牌和更新后的预定（牌换了位置，预定跟着牌走），
 * 这个座位拿到的是返回的 cards[at]
 */
export function drawCard<T>(cards: readonly T[], reserved: Reserved, taken: ReadonlySet<number>, seat: number, at: number): { cards: T[]; reserved: Map<number, number> } {
  const next = [...cards]
  const plan = new Map(reserved)
  const swap = (a: number, b: number) => { [next[a], next[b]] = [next[b], next[a]] }
  const holder = (card: number) => [...plan.keys()].find((s) => s !== seat && plan.get(s) === card)
  const mine = plan.get(seat) ?? -1
  if (mine >= 0) {
    // 定好的那张换到他点的位置；原来那个位置要是别人定的，别人的预定跟着那张牌挪过去
    if (!taken.has(mine)) {
      const other = holder(at)
      swap(mine, at)
      plan.set(seat, at)
      if (other !== undefined) plan.set(other, mine)
    }
  } else {
    const other = holder(at)
    if (other !== undefined) {
      const reservedCards = new Set(plan.values())
      for (let k = 1; k < next.length; k++) {
        const free = (at + k) % next.length
        if (taken.has(free) || reservedCards.has(free)) continue
        swap(free, at)
        plan.set(other, free)
        break
      }
    }
  }
  return { cards: next, reserved: plan }
}
