/**
 * 人数对应的默认配置 [镇民, 外来者, 爪牙, 恶魔]（和说书人那边 builtins.ts 的 teamCounts 一样，那个文件大，玩家页不引用）。
 * 7 人起每多 1 人先加外来者，满 3 人换成多 1 个爪牙；超过 15 人按 15 人算（多的应该是旅行者）
 */
export function defaultSetup(players: number): number[] | null {
  if (players < 5) return null
  if (players === 5) return [3, 0, 1, 1]
  if (players === 6) return [3, 1, 1, 1]
  const n = Math.min(players, 15)
  const minions = Math.floor((n - 7) / 3) + 1, outsiders = (n - 7) % 3
  return [n - 1 - minions - outsiders, outsiders, minions, 1]
}
