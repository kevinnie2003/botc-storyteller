// 玩家开抽里的“一键随机发”：还没抽的座位一次全发好

/**
 * choices：每个座位抽了第几张牌，-1 是还没抽；care：提前给座位定好的牌（座位 -> 第几张，-1 是定了又取消）。
 * 抽过的不动，定好的照给，其他人从剩下的牌里随机。shuffle 传进来，测试时好固定
 */
export function dealRest(choices: number[], cardCount: number, care: ReadonlyMap<number, number>, shuffle: (cards: number[]) => number[]): number[] {
  const taken = new Set(choices.filter((c) => c >= 0))
  const next = [...choices]
  next.forEach((c, seat) => {
    const card = care.get(seat) ?? -1
    if (c >= 0 || card < 0 || card >= cardCount || taken.has(card)) return
    next[seat] = card
    taken.add(card)
  })
  const rest = shuffle(Array.from({ length: cardCount }, (_, i) => i).filter((i) => !taken.has(i)))
  return next.map((c) => (c >= 0 ? c : rest.pop() ?? -1))
}
