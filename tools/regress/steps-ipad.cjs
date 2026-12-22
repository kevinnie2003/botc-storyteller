// iPad 上看配版几页的样子（IPAD=1 FLOW=ipad SHOTS=目录）：选牌、添加重复角色、盲选、开抽、提前定角色
module.exports = async ({ page, tap, board }) => {
  await tap(page.locator('[data-tour="setup.buttons"] button'), { wait: 1200 })
  for (const n of board) await tap(n, { wait: 250 })
  await tap('添加重复角色', { button: true, wait: 900 })
  await tap('关闭', { button: true, last: true, wait: 600 })
  await tap('玩家盲选', { button: true, wait: 900 })
  await tap('外来者', { button: true, last: true, wait: 1200 })
  await tap('选好了', { button: true, wait: 1200 })
  await tap('玩家开抽', { button: true, exact: false, wait: 1200 })
  await tap('1号 开始抽', { button: true, exact: false, wait: 900 })
  const cell = page.locator('[data-tour="deal.cards"] > div > div').nth(2)
  const b = await cell.boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up(); await page.waitForTimeout(900)
  await tap('下一位', { button: true, exact: false, wait: 900 })
}
