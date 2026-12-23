// 标签和死活：标签菜单的移除、倒置，全局标签，点号码死亡、复活，撤销，中途加人、减人
module.exports = async ({ page, tap, tour, plus, board }) => {
  await tap(page.locator('[data-tour="setup.buttons"] button'), { wait: 1200 })
  for (const n of board) await tap(n, { wait: 250 })
  await tap('玩家开抽', { button: true, exact: false, wait: 1200 })
  await tap('一键随机发', { button: true, wait: 1500 })
  await tap('开始游戏', { button: true, wait: 1500 })
  // 座位：1共情者 2洗衣妇 3投毒者 4僧侣 5小恶魔 6占卜师 7管家 8送葬者
  const tag = async (seat, word) => { await tap(plus(seat - 1), { wait: 700 }); await tap(word, { wait: 700 }) }
  // 卡片上的标签：点它的字
  const chip = (text) => page.getByText(text, { exact: true })
  await tag(6, '中毒')
  await tag(2, '镇民')
  await tag(4, '主人')
  // 标签菜单：倒置、恢复生效、移除，再撤销移除
  await tap(chip('中毒'), { wait: 700 }); await tap('倒置（暂不生效）', { button: true, wait: 700 })
  await tap(chip('中毒'), { wait: 700 }); await tap('恢复生效', { button: true, wait: 700 })
  await tap(chip('镇民'), { wait: 700 }); await tap('移除', { button: true, wait: 700 })
  await tap('撤销', { button: true, wait: 700 })
  await tap(chip('主人'), { wait: 700 }); await tap('移除', { button: true, wait: 700 })
  // 全局标签：加上、倒置、移除
  await tap('全局标记', { button: true, exact: false, zone: [100, 240], wait: 900 })
  await tap('保护', { wait: 700 })
  await tap(chip('保护'), { wait: 700 }); await tap('倒置（暂不生效）', { button: true, wait: 700 })
  await tap(chip('保护'), { wait: 700 }); await tap('移除', { button: true, wait: 700 })
  await tap('撤销', { button: true, wait: 700 })
  // 点号码，在弹框里选：1号死亡、撤销；再死亡、复活
  const life = async (label) => { await tap(tour('card.number'), { wait: 500 }); await tap(label, { button: true, wait: 900 }) }
  await life('1号死亡')
  await tap('撤销', { button: true, wait: 700 })
  await life('1号死亡')
  await life('1号复活')
  // 中途加一个人、再减掉，再加一个人
  const step = (k) => tour('gear.players').locator('button').nth(k)
  await tap(tour('menu.gear'), { wait: 900 })
  await tap(step(1), { wait: 700 })
  await tap(step(0), { wait: 700 })
  await tap(step(1), { wait: 700 })
}
