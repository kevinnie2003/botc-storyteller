/** 不到一小时写分秒（23:05），超过一小时写 1:02:05。说书人页和玩家页的计时都用它 */
export function clockText(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(total / 3600)
  const ms = `${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`
  return h > 0 ? `${h}:${ms}` : ms
}
