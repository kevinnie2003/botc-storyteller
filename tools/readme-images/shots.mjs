import { chromium } from 'playwright-core'
import WebSocket from 'ws'
const B = process.env.WEB || 'http://localhost:5190'
// README_LANG=en 拍英文版：浏览器语言设成 en-US，界面自动变英文，剧本用只写 id 的英文暗流涌动，截图存在 shots-en/
const EN = process.env.README_LANG === 'en'
const D = EN ? 'shots-en/' : 'shots/'
// 对局里用到的文字。酒鬼不发牌（酒鬼是“是酒鬼”标记），板子里放管家当外来者
const L = EN ? {
  script: '/demo-trouble-brewing-en.json',
  board: ['Washerwoman', 'Fortune Teller', 'Empath', 'Poisoner', 'Butler', 'Imp', 'Undertaker', 'Monk'],
  bluffs: ['Chef', 'Slayer', 'Mayor'],
  marks: [[2, 'Washerwoman', 'Townsfolk'], [6, 'Washerwoman', 'Wrong'], [1, 'Poisoner', 'Poisoned'], [7, 'Fortune Teller', 'Red Herring']],
  names: ['Alex', 'Sam', 'Ben', 'Dana', 'Leo', 'Jay', 'Mia', 'Tom'],
  choose: 'Fortune Teller: choose 2 players',
  notepad: 'You are the Washerwoman ',
  notes: 'Day 1\n#3 claims Washerwoman, says #5 or #7 is the Chef\n#6 claims Fortune Teller, checked #1 and #3, no Demon\nKeep an eye on #2',
  says: {
    d1: [[0, 'I am the Washerwoman, #3 or #7 is the Empath'], [1, 'I am the Fortune Teller, checked #3 and #6 last night, no Demon'], [2, 'I am the Empath, both my neighbours are good']],
    d2: [[4, 'I am the Butler, I picked #6 as my master']],
    d3: [[6, 'I am the Undertaker, yesterday we executed the Butler'], [1, 'I am the Fortune Teller, checked #6 and #7 last night, one is the Demon']],
  },
} : {
  script: '/demo-trouble-brewing.json',
  board: ['洗衣妇', '占卜师', '共情者', '投毒者', '管家', '小恶魔', '送葬者', '僧侣'],
  bluffs: ['厨师', '猎手', '镇长'],
  marks: [[2, '洗衣妇', '镇民'], [6, '洗衣妇', '错误'], [1, '投毒者', '中毒'], [7, '占卜师', '红鲱鱼']],
  names: ['阿明', '小红', '老王', '大刘', '小周', '阿杰', '小雨', '老陈'],
  choose: '占卜师：请选择 2 名玩家',
  notepad: '你是 洗衣妇 ',
  notes: '第一天\n3号 自称洗衣妇，说 5号或7号是厨师\n6号 跳了占卜师，昨晚查 1、3 没有恶魔\n要盯一下 2号',
  says: {
    d1: [[0, '我是洗衣妇，3号或7号是共情者'], [1, '我是占卜师，昨晚查了 3号和6号，没有恶魔'], [2, '我是共情者，我两边都是好人']],
    d2: [[4, '我是管家，昨晚选了 6号当主人']],
    d3: [[6, '我是送葬者，昨天被处决的是管家'], [1, '我是占卜师，昨晚查了 6号和7号，有恶魔']],
  },
}
// 界面文字按中文写，英文版去网页的英文字典里查（拿到字典之前先原样返回）
let dict = {}
const T = (zh) => (EN ? dict[zh] ?? zh : zh)
// 截图前等角色图标都下载好（图标从网上加载，刚开局时还没到，截出来是空的圆）
// 只看屏幕里的图：剧本列表下面懒加载的图标在屏幕外，不滚过去永远不会加载，也不在截图里
const unloaded = () => [...document.images].filter((i) => {
  const r = i.getBoundingClientRect()
  const onScreen = r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
  return onScreen && !(i.complete && i.naturalWidth > 0)
}).map((i) => i.src.split('/').pop())
const waitIcons = (p) => p.waitForFunction(`(${unloaded})().length === 0`, null, { timeout: 20000 })
  .catch(async () => console.log('  （有图标没加载出来）', (await p.evaluate(`(${unloaded})()`)).join(' ')))
const snap = async (p, opts) => { await waitIcons(p); await p.waitForTimeout(300); return p.screenshot(opts) }
const step = async (name, fn) => { try { await fn(); console.log('ok', name) } catch (e) { console.log('FAIL', name, e.message.split('\n')[0]) } }
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = async (w, h) => {
  const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: EN ? 'en-US' : 'zh-CN' })
  await c.addInitScript(() => { try { localStorage.setItem('RoomFirstHint', '1'); localStorage.setItem('RoomPushHint', Notification.permission) } catch {} })
  const p = await c.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message)); return p
}
const st = await ctx(1180, 820)
await st.goto(B + '/')
await st.waitForTimeout(1500)
if (EN) dict = await st.evaluate(async () => ({ ...(await import('/src/i18n/index.ts')).englishDictionary }))
// 开始页：iPad 和手机各一张
await snap(st, { path: D + 'ipad-start.png' })
{
  const ph = await ctx(390, 844)
  await ph.goto(B + '/'); await ph.waitForTimeout(1500)
  await snap(ph, { path: D + 'phone-start.png' })
  await ph.context().close()
}
const setup = await st.evaluate(async (L) => {
  const nav = await import('/src/nav.ts')
  const json = await (await fetch(L.script)).json()
  nav.useNav.setState({ playJSON: json, loadLast: false, viewNumber: 1, demo: false })
  await new Promise((r) => setTimeout(r, 1500))
  const a = await import('/src/game/actions.ts')
  const { useGame } = await import('/src/game/store.ts')
  for (let k = 0; k < 20 && useGame.getState().playerCount < 8; k++) a.addPlayer()
  // 一个正常的 8 人板子：5 镇民、1 外来者、1 爪牙、1 恶魔
  const board = L.board
  const s0 = useGame.getState()
  const byName = (n) => s0.playableCharacters.find((c) => c.name === n)
  useGame.getState().set({
    playersAssignedCharacters: board.map(byName),
    notPresentedGoodCharacters: L.bluffs.map(byName),
  })
  a.startGame()
  await new Promise((r) => setTimeout(r, 800))
  // 首夜过后会有的标记：洗衣妇的“镇民”“错误”、投毒者的“中毒”、占卜师的“红鲱鱼”
  const s = useGame.getState()
  const find = (from, word) => s.allReminders.find((r) => r.from === from && r.effect.includes(word)) ?? { from, effect: word, team: 0, isGlobal: false, playerId: -1, isReversed: false }
  const states = s.playersStates.map((x) => [...x])
  for (const [seat, from, word] of L.marks) {
    states[seat] = [...states[seat], { ...find(from, word), playerId: seat }]
  }
  s.set({ playersStates: states })
  const h = await import('/src/net/host.ts')
  await h.openRoom()
  await new Promise((r) => setTimeout(r, 1500))
  return { code: h.useHost.getState().code, chars: useGame.getState().playersAssignedCharacters.map((c) => c.name + '/' + c.team) }
}, L)
console.log(JSON.stringify(setup))
const { code, chars } = setup
const names = L.names
const seatA = 1 // 占卜师
const seatB = chars.findIndex((c) => c.endsWith('/demon'))
const bots = []
for (let s = 0; s < 8; s++) {
  if (s === seatA || s === seatB) continue
  const ws = new WebSocket(`ws://localhost:8787/rooms/${code}/ws`)
  await new Promise((r) => ws.on('open', r))
  ws.send(JSON.stringify({ type: 'hello' })); ws.send(JSON.stringify({ type: 'claim', seat: s, name: names[s] }))
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'inbox') for (const x of m.messages) if (!x.readAt && x.kind !== 'choose' && x.kind !== 'ask') ws.send(JSON.stringify({ type: 'ack', id: x.id })) })
  bots.push(ws)
}
const join = async (seat) => {
  const p = await ctx(390, 844)
  await p.goto(`${B}/online/?room=${code}`)
  await p.getByPlaceholder(T('大家都认得的名字')).fill(names[seat])
  await p.locator('button', { hasText: new RegExp(`^${seat + 1}`) }).first().click()
  await p.waitForTimeout(800)
  return p
}
const pA = await join(seatA)
const pB = await join(seatB)
await st.evaluate(async () => {
  const h = await import('/src/net/host.ts'); const { useGame } = await import('/src/game/store.ts')
  const s = useGame.getState()
  h.sendRoles(s.playersAssignedCharacters.map((c, seat) => ({ seat, role: h.roleInfo(c), actual: c.name })))
})
await pA.waitForTimeout(3000)
for (const p of [pA, pB]) await p.getByText(T('记住了')).click().catch(() => {})
// ——— 夜里 ———
await step('night role', async () => {
  const btn = pA.getByText(T('长按查看我的角色')).first(); const box = await btn.boundingBox()
  await pA.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await pA.mouse.down(); await pA.waitForTimeout(2500)
  await snap(pA, { path: D + 'p-role.png' }); await pA.mouse.up()
})
await step('ipad night', async () => { await st.getByText(T('第一晚'), { exact: true }).first().click().catch(() => {}); await st.waitForTimeout(800); await snap(st, { path: D + 'ipad-night.png' }) })
await step('demon draft', async () => {
  await st.getByText(T('发到手机…')).nth(1).click(); await st.waitForTimeout(1000); await snap(st, { path: D + 'ipad-draft.png' })
  await st.getByText(T('发送'), { exact: true }).last().click(); await st.waitForTimeout(800)
})
await step('player info', async () => { await pB.waitForTimeout(500); await snap(pB, { path: D + 'p-info.png' }); await pB.getByText(T('知道了')).click() })
await step('player choose', async () => {
  await st.evaluate(async ([seat, text]) => { const h = await import('/src/net/host.ts'); h.sendChoose(seat, 2, text) }, [seatA, L.choose])
  await pA.waitForTimeout(800)
  await pA.locator('button', { hasText: /^3/ }).first().click(); await pA.locator('button', { hasText: /^6/ }).first().click()
  await snap(pA, { path: D + 'p-choose.png' })
  await pA.getByText(new RegExp('^' + T('确认'))).click(); await pA.waitForTimeout(500)
})
await step('phone night', async () => {
  await st.setViewportSize({ width: 390, height: 844 }); await st.waitForTimeout(1500); await snap(st, { path: D + 'phone-night.png' })
  await st.setViewportSize({ width: 1180, height: 820 }); await st.waitForTimeout(800)
})
// ——— 天亮 ———
await step('go day', async () => {
  await st.evaluate(async () => {
    const a = await import('/src/game/actions.ts'); a.goDay()
    await new Promise((r) => setTimeout(r, 500))
    const { useGame } = await import('/src/game/store.ts')
    const { settings } = await import('/src/settings/store.ts'); const t = await import('/src/town/timer.ts')
    settings().set('countdownSeconds', 300); t.timerState.previousTimerElapsed = 0; t.timerState.timerTimeStart = Date.now() - 74000; t.timerState.timerStopped = false
    t.timerState.gameStartTime = Date.now() - 1000 * 60 * 31; t.timerState.dayTimeStart = Date.now() - 1000 * 260; t.bumpTimer()
  })
  await st.waitForTimeout(1500)
})
await step('ipad day', async () => { await snap(st, { path: D + 'ipad-day.png' }) })
await step('ipad room', async () => {
  await st.evaluate(async () => { const h = await import('/src/net/host.ts'); h.useHost.setState({ showPanel: true }) })
  await st.waitForTimeout(1200)
  // 截图里显示线上的玩家页网址，不显示本机开发服务器的地址
  await st.evaluate(() => { const local = `${location.origin}/`; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.nodeValue.includes(local)) n.nodeValue = n.nodeValue.replace(local, 'https://kevinnie2003.github.io/botc-storyteller/') })
  await snap(st, { path: D + 'ipad-room.png' })
  await st.evaluate(async () => { const h = await import('/src/net/host.ts'); h.useHost.setState({ showPanel: false }) })
})
await step('phone day', async () => {
  await st.setViewportSize({ width: 390, height: 844 }); await st.waitForTimeout(1500); await snap(st, { path: D + 'phone-day.png' })
  await st.evaluate(async () => { const { setGame } = await import('/src/game/store.ts'); setGame({ showNotepad: true }) })
  await st.waitForTimeout(800)
  // 记事本的大字是可编辑的 div（不是 textarea，免得 iPhone 弹联系人）
  await st.evaluate((text) => { const el = document.querySelector('.plain-textarea'); el.focus(); document.execCommand('insertText', false, text); el.blur() }, L.notepad)
  await st.waitForTimeout(500); await snap(st, { path: D + 'phone-notepad.png' })
  await st.evaluate(async () => { const { setGame } = await import('/src/game/store.ts'); setGame({ showNotepad: false }) })
  await st.setViewportSize({ width: 1180, height: 820 }); await st.waitForTimeout(800)
})
await step('player day locked', async () => {
  await pA.locator(`[aria-label="${T('锁住身份')}"]`).click(); await pA.waitForTimeout(1500); await snap(pA, { path: D + 'p-day-locked.png' })
})
await step('player notes', async () => {
  await pB.getByText(T('笔记'), { exact: true }).click(); await pB.waitForTimeout(500)
  await pB.locator('.plain-textarea').fill(L.notes)
  await pB.waitForTimeout(300); await snap(pB, { path: D + 'p-notes.png' })
  await pB.locator(`[aria-label="${T('关闭')}"]`).click()
})
await step('player script', async () => {
  await pB.locator(`[aria-label="${T('全部角色')}"]`).click(); await pB.waitForTimeout(1500); await snap(pB, { path: D + 'p-script.png' })
  await pB.getByRole('button', { name: new RegExp(`${T('关闭')}|${T('完成')}`) }).first().click().catch(() => {})
})
await step('play out the game', async () => {
  await st.evaluate(async (says) => {
    const a = await import('/src/game/actions.ts'); const { useGame } = await import('/src/game/store.ts')
    const { makeLog } = await import('/src/game/log.ts'); const { team2Int } = await import('/src/game/loadScript.ts')
    const g = () => useGame.getState()
    const ch = (i) => g().playersAssignedCharacters[i]
    const add = (log) => g().set({ allLogs: [...g().allLogs, makeLog(log)] })
    const say = (seat, text) => add({ message: text, messager: seat + 1, type: 3, characterName: ch(seat).name, playerCharacters: [ch(seat).name], playerTeams: [team2Int(ch(seat).team)] })
    const nominate = (from, to, voters) => {
      const who = (i) => ({ n: i + 1, c: ch(i).name, t: team2Int(ch(i).team) })
      add({ message: '', messager: from + 1, type: 4, characterName: ch(from).name, playerNumbers: [from + 1, to + 1], playerCharacters: [ch(from).name, ch(to).name], playerTeams: [who(from).t, who(to).t] })
      add({ message: '', messager: from + 1, type: 5, characterName: ch(from).name, playerNumbers: voters.map((v) => v + 1), playerCharacters: voters.map((v) => ch(v).name), playerTeams: voters.map((v) => who(v).t) })
    }
    const wait = () => new Promise((r) => setTimeout(r, 120))
    // 第 1 天
    for (const [seat, text] of says.d1) say(seat, text)
    nominate(2, 7, [0, 1, 2, 3, 5]); await wait(); a.toggleAlive(7); await wait()
    // 第 2 夜：恶魔杀了洗衣妇
    a.goNight(); await wait(); a.toggleAlive(0); await wait(); a.goDay(); await wait()
    for (const [seat, text] of says.d2) say(seat, text)
    nominate(1, 4, [1, 2, 3, 5, 6]); await wait(); a.toggleAlive(4); await wait()
    // 第 3 夜：恶魔杀了共情者
    a.goNight(); await wait(); a.toggleAlive(2); await wait(); a.goDay(); await wait()
    // 投毒者前一晚毒的是别人，占卜师这次拿到真信息；白天处决恶魔，善良获胜（大部分对局都是这样在白天结束）
    for (const [seat, text] of says.d3) say(seat, text)
    nominate(1, 5, [0, 1, 6]); await wait(); a.toggleAlive(5); await wait()
  }, L.says)
  await st.waitForTimeout(800)
})
await step('end game', async () => {
  await st.evaluate(async () => { const e = await import('/src/online/endGame.ts'); e.confirmEndGame() })
  await st.waitForTimeout(500); await st.locator('button', { hasText: new RegExp(`^${T('结束游戏')}$`) }).last().click(); await st.waitForTimeout(500)
  await st.getByText(T('善良阵营胜利'), { exact: true }).click()
  // 时间线滚到最后，看得到最后几天和“游戏结束”
  const toEnd = (pg) => pg.evaluate(() => { for (const el of document.querySelectorAll('div')) { const o = getComputedStyle(el).overflowY; if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight + 20) el.scrollTop = el.scrollHeight } })
  // 2号占卜师赢了（有礼炮），6号小恶魔输了
  await pA.waitForTimeout(900); await toEnd(pA); await pA.waitForTimeout(500); await snap(pA, { path: D + 'p-win.png' })
  await toEnd(pB); await pB.waitForTimeout(300); await snap(pB, { path: D + 'p-lose.png' })
  await st.waitForTimeout(800); await toEnd(st); await st.waitForTimeout(300); await snap(st, { path: D + 'ipad-review.png' })
})
bots.forEach((b) => b.close())
await st.evaluate(async () => { const h = await import('/src/net/host.ts'); h.closeRoom() })
await browser.close()
