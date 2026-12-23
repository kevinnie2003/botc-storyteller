// 配版的其他路：酒鬼要安排、添加重复角色、设置调整、玩家盲选、手动开抽；再看信息页和传奇角色
module.exports = async ({ page, tap, tour }) => {
  await tap(page.locator('[data-tour="setup.buttons"] button'), { wait: 1200 })
  for (const n of ['小恶魔', '男爵', '酒鬼', '圣徒', '洗衣妇', '占卜师']) await tap(n, { wait: 250 })
  await tap('送葬者', { wait: 250 })
  await tap('添加重复角色', { button: true, wait: 900 })
  await tap('洗衣妇', { wait: 900 })
  await tap('设置调整 2', { button: true, exact: false, wait: 900 })
  await tap('玩家盲选', { button: true, wait: 900 })
  await tap('镇民', { button: true, last: true, wait: 1200 })
  // 牌背没有字，按位置点两张
  await page.mouse.click(73, 240); await page.waitForTimeout(400)
  await page.mouse.click(322, 240); await page.waitForTimeout(400)
  await tap('选好了', { button: true, wait: 1200 })
  // 多了两张：去掉圣徒和送葬者
  await tap('圣徒', { wait: 300 }); await tap('送葬者', { wait: 300 })
  await tap('玩家开抽', { button: true, exact: false, wait: 1200 })
  await tap('1号 开始抽', { button: true, exact: false, wait: 900 })
  // 1号、2号长按一张牌抽，剩下的一键随机发
  const press = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up(); await page.waitForTimeout(600) }
  await press(135, 435)
  await tap('下一位', { button: true, exact: false, wait: 900 })
  await press(258, 435)
  await tap('下一位', { button: true, exact: false, wait: 900 })
  await tap('其余随机发', { button: true, wait: 1500 })
  await tap('开始游戏', { button: true, wait: 1500 })
  await tap(tour('mobile.info'), { wait: 1200 })
  // 恶魔伪装：打开一次，选三个，点确定
  await tap('选恶魔伪装', { button: true, wait: 900 })
  for (const n of ['厨师', '猎手', '圣徒']) await tap(n, { button: true, wait: 400 })
  await tap('确定', { button: true, last: true, wait: 900 })
  await tap('加传奇角色', { button: true, wait: 900 })
  await tap('佛教徒', { exact: false, button: true, wait: 1200 })
  // 相克和提示：有内容的分类点一遍（没内容的点不了）
  for (const k of ['座位图', '处决']) await tap(k, { button: true, exact: false, last: true, wait: 400 })
  await tap('关闭', { button: true, wait: 900 })
  // 不开房间时，爪牙信息写进记事本举给玩家看
  await tap('写进记事本', { button: true, wait: 1000 })
  await tap('关闭', { button: true, last: true, wait: 900 })
  // 计时器
  await tap('计时器', { button: true, wait: 900 })
  await tap('取消', { button: true, last: true, wait: 700 })
  // 1号换成旅行者，问阵营选邪恶
  await tap(tour('card.icon'), { wait: 900 })
  await tap('窃贼', { button: true, wait: 900 })
  await tap('邪恶', { button: true, last: true, wait: 900 })
  // 离开小镇，到主网站“我的”里的说书记录再打开这一局（魔典自己没有开始页了）
  await tap(tour('menu.exit'), { wait: 1200 })
  await tap('确定', { button: true, last: true, wait: 1500 })
  await page.goto(new URL('/me/', page.url()).href); await page.waitForTimeout(1500)
  await tap('说书记录', { wait: 1500 })
  await tap('载入这一局', { button: true, wait: 0 })
  await page.waitForURL(/\/grimoire\//); await page.waitForTimeout(2500)
}
