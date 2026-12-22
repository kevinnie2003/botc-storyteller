// 一整局要点的界面，按顺序写。只用看得见的文字、按钮名和 data-tour，重写界面时这些不改，脚本就照样能跑。
module.exports = async ({ page, tap, tour, plus, board }) => {
  // ——— 配版：说书人选 8 张牌，玩家开抽，一键随机发 ———
  await tap(page.locator('[data-tour="setup.buttons"] button'), { wait: 1200 })
  for (const n of board) await tap(n, { wait: 250 })
  await tap('玩家开抽', { button: true, exact: false, wait: 1200 })
  await tap('一键随机发', { button: true, wait: 1500 })
  await tap('开始游戏', { button: true, wait: 1500 })

  // ——— 第一夜 ———
  // 座位（一键随机发的种子固定）：1共情者 2洗衣妇 3投毒者 4僧侣 5小恶魔 6占卜师 7管家 8送葬者
  const tag = async (seat, word, then) => { await tap(plus(seat - 1), { wait: 700 }); await tap(word, { wait: 700 }); if (then) await tap(then, { button: true, exact: false, wait: 700 }) }
  await tag(6, '中毒')
  await tag(1, '干扰项')
  await tag(4, '主人')
  await tag(1, '镇民')
  await tag(8, '错误')
  for (let k = 0; k < 6; k++) await tap(tour('order.next'), { wait: 400 })
  await tap(tour('menu.sun'), { wait: 900 })
  // 7号管家还没唤醒，确认框会提醒
  await tap('仍然天亮', { button: true, last: true, wait: 1200 })

  // ——— 第一天：提名投票 ———
  // 投票面板在屏幕下半，座位号按钮只点下半屏的
  const seatBtn = (n, wait = 500) => tap(String(n), { minY: 330, wait })
  await seatBtn(2); await seatBtn(7, 900)
  for (const n of [8, 1, 2, 4, 6]) await seatBtn(n, 300)
  await tap('记下 5 票', { button: true, wait: 900 })
  await tap('处决 7号', { button: true, wait: 900 })
  // 管家死了：他放的“主人”问保留还是移除，默认移除
  await tap('确定', { button: true, wait: 900 })
  await tap(tour('vote.night'), { wait: 900 })
  await tap('入夜', { button: true, last: true, wait: 1200 })

  // ——— 第二夜：投毒者换人，恶魔杀 2号 ———
  await tag(1, '中毒', '移到')
  await tag(2, '死亡', '确定')
  for (let k = 0; k < 5; k++) await tap(tour('order.next'), { wait: 400 })
  await tap(tour('menu.sun'), { wait: 900 })
  await tap('天亮，2号 死亡', { button: true, wait: 1200 })

  // ——— 第二天：3号提名小恶魔，处决，善良胜利 ———
  await seatBtn(3); await seatBtn(5, 900)
  for (const n of [6, 8, 1]) await seatBtn(n, 300)
  await tap('记下 3 票', { button: true, wait: 900 })
  await tap('处决 5号', { button: true, wait: 900 })

  // ——— 白天顺手做的：换角色、传奇角色、记事本、记录 ———
  await tap('僧侣', { wait: 900 })
  await tap('知道了', { button: true, wait: 700 })
  await tap(tour('card.icon'), { wait: 900 })
  await tap('士兵', { button: true, wait: 900 })
  // 白天下面是投票面板，小镇列表只在上半屏
  await tap(tour('globalTags'), { zone: [110, 250], wait: 900 })
  await tap('善良', { wait: 900 })
  // 记事本写一句
  await tap(tour('menu.notepad'), { wait: 900 })
  await page.locator('.plain-textarea').first().click()
  await page.keyboard.insertText('你是占卜师')
  await page.waitForTimeout(400)
  await tap('关闭', { button: true, wait: 900 })
  // 记录：说书人记一句，再只看 3号
  await tap(tour('menu.log'), { wait: 900 })
  await page.locator('.plain-textarea').last().click()
  await page.keyboard.insertText('3号说自己是厨师')
  await page.waitForTimeout(400)
  await tap('记下', { button: true, wait: 700 })
  await tap('只看 3号', { button: true, wait: 700 })
  await tap('关闭', { button: true, wait: 900 })

  // ——— 结束游戏：善良胜利 ———
  await tap(tour('menu.gear'), { wait: 900 })
  await tap(tour('gear.end'), { wait: 900 })
  await tap('结束游戏', { button: true, last: true, wait: 900 })
  await tap('善良阵营胜利', { button: true, wait: 2500 })
}
