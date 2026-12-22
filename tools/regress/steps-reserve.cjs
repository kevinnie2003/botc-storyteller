// 玩家开抽时提前给座位定角色：1号定共情者再抽，3号定占卜师，其余随机发
module.exports = async ({ page, tap, board }) => {
  await tap(page.locator('[data-tour="setup.buttons"] button'), { wait: 1200 })
  for (const n of board) await tap(n, { wait: 250 })
  await tap('玩家开抽', { button: true, exact: false, wait: 1200 })
  const press = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up(); await page.waitForTimeout(900) }
  const pressSeat = async (n) => {
    const b = await page.locator('[data-tour="deal.seats"]').getByText(`${n}号`, { exact: true }).boundingBox()
    await press(b.x + b.width / 2, b.y + b.height / 2)
  }
  // 第 n 张牌（从 0 数），先滚到看得见
  const pressCard = async (n) => {
    const cell = page.locator('[data-tour="deal.cards"] > div > div').nth(n)
    await cell.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(300)
    const b = await cell.boundingBox()
    await press(b.x + b.width / 2, b.y + b.height / 2)
  }
  await pressSeat(1)
  await tap('共情者', { wait: 600 })
  await tap('确认', { button: true, last: true, wait: 900 })
  await pressCard(4)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/faceup.png` })
  await tap('下一位', { button: true, exact: false, wait: 900 })
  await pressSeat(3)
  await tap('占卜师', { wait: 600 })
  await tap('确认', { button: true, last: true, wait: 900 })
  await tap('其余随机发', { button: true, wait: 1500 })
}
