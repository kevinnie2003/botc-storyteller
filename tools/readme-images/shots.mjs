import { chromium } from 'playwright-core'
import WebSocket from 'ws'
const B = process.env.WEB || 'http://localhost:5190'
// README_LANG=en 拍英文版：浏览器语言设成 en-US，localStorage 的 Language 设成 en（界面默认中文，不跟系统），剧本用只写 id 的英文暗流涌动，截图存在 shots-en/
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
  // 私信截图：邪恶阵营的群（4号投毒者、6号小恶魔）、一条没读的私信、旁观的人、私信窗口里拼的话
  group: 'Evil team', groupSay: [[3, 'Who do we kill tonight?'], [5, 'Not #2 yet, they might be the Monk']],
  whisper: 'I missed that, could you show me again?', spectator: 'Kim', saint: 'Saint', chatTail: 'one is the Demon',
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
  group: '邪恶阵营', groupSay: [[3, '今晚刀谁？'], [5, '先别动 2号，可能是僧侣']],
  whisper: '刚才没看清，能再给我看一下吗？', spectator: '小林', saint: '圣徒', chatTail: '其中有恶魔',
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

// “查战绩”用的假战绩：这一局（2号，赢了）是第 50 局，前面 49 局造好。从新到旧排，和中转给的一样。
// 这局刚好达成：局数升级到老玩家（50 局）、连胜升级到五连胜（前 4 局都赢）、火眼金睛又一次（投票处决了小恶魔）
function statsPlays(info, me) {
  const day = 86400000, now = Date.now()
  const chars = info.chars
  const others = EN ? ['Bad Moon Rising', 'Sects & Violets'] : ['黯月初升', '梦殒春宵']
  const names = L.names.filter((_, i) => i !== 1)
  // 输赢：前 4 局赢，再往前是一局输，其余的连胜不超过 3
  const old = 'WWWWL' + 'WWLWLWWWLWLLWWLWWWLWLWWLLWWWLWLWWLWLWWWLLWLW'
  const evilOf = (c) => c.team === 'minion' || c.team === 'demon'
  const at = (k) => { const d = new Date(now - k * 3 * day); d.setHours(21, 30, 0, 0); return d.getTime() }
  const base = { roomCode: 'READ', nickname: me.username }
  const plays = [{
    ...base, gameId: info.gameID, playName: info.playName, seat: 1, playerCount: chars.length, role: chars[1].name, evil: false, win: true, winner: 'good',
    endedAt: at(0), detail: true, team: chars[1].team, icon: chars[1].imageURL, alive: true,
    perf: { nominations: 2, nominated: 0, votes: 3, votedOut: 3, votedDemon: 1, days: 3, nights: 3, minutes: 34 }, mvp: [],
    mates: names.slice(0, 4).map((name, i) => ({ id: `m${i}`, name, evil: evilOf(chars[i === 0 ? 0 : i + 1]) })),
  }]
  for (let k = 1; k < 50; k++) {
    const c = chars[(k * 5) % chars.length]
    const evil = evilOf(c)
    const win = old[k - 1] === 'W'
    const death = k % 5 === 1 ? 'night' : k % 5 === 3 ? 'executed' : k % 11 === 6 ? 'day' : undefined
    plays.push({
      ...base, gameId: `old-${k}`, playName: k % 5 === 2 ? others[0] : k % 7 === 4 ? others[1] : info.playName, seat: k % 8, playerCount: 7 + (k % 6),
      role: c.name, evil, win, winner: win === evil ? 'evil' : 'good', endedAt: at(k), detail: k < 12, team: c.team, icon: c.imageURL, alive: !death,
      perf: { nominations: k % 3, nominated: k % 4 === 0 ? 1 : 0, votes: 2 + (k % 3), votedOut: 1 + (k % 2), votedDemon: k % 7 === 3 ? 1 : 0, days: 3 + (k % 3), nights: 3 + (k % 3), minutes: 50 + ((k * 7) % 40), ...(death ? { death, deathDay: 2 } : {}) },
      mvp: [2, 9, 15, 23, 31].includes(k) ? [win ? 'win' : 'lose'] : [],
      // 同桌玩家评选 MVP 是后来才有的：只有最近 19 局有，当选了 4 次
      ...(k < 20 ? { peerMvp: [3, 7, 12, 16].includes(k), peerVotes: [3, 7, 12, 16].includes(k) ? 3 + (k % 2) : k % 3 } : {}),
      mates: names.flatMap((name, i) => ((k + i) % 3 !== 0 ? [{ id: `m${i}`, name, evil: (k + i) % 4 === 0 }] : [])),
    })
  }
  return plays
}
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
  await c.addInitScript((en) => { try { localStorage.setItem('RoomFirstHint', '1'); localStorage.setItem('RoomIntroSeen', '1'); localStorage.setItem('RoomPushHint', Notification.permission); if (en) localStorage.setItem('Language', 'en') } catch {} }, EN)
  const p = await c.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message)); return p
}
const st = await ctx(1180, 820)
await st.goto(B + '/')
await st.waitForTimeout(1500)
if (EN) dict = await st.evaluate(async () => ({ ...(await import('/src/i18n/english.ts')).default }))
// 开始页：说书人页（iPad）和玩家联机页（手机）各一张
await snap(st, { path: D + 'ipad-start.png' })
{
  const ph = await ctx(390, 844)
  await ph.goto(B + '/online/'); await ph.waitForTimeout(1500)
  await snap(ph, { path: D + 'p-start.png' })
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
const bot = {} // 按座位号找机器人
const seatPoisoner = chars.findIndex((c) => c.endsWith('/minion'))
const answered = new Set()
for (let s = 0; s < 8; s++) {
  if (s === seatA || s === seatB) continue
  const ws = new WebSocket(`ws://localhost:8787/rooms/${code}/ws`)
  await new Promise((r) => ws.on('open', r))
  ws.send(JSON.stringify({ type: 'hello' })); ws.send(JSON.stringify({ type: 'claim', seat: s, name: names[s] }))
  ws.on('message', (d) => {
    const m = JSON.parse(d)
    if (m.type !== 'inbox') return
    for (const x of m.messages) {
      if (!x.readAt && x.kind !== 'choose' && x.kind !== 'ask') ws.send(JSON.stringify({ type: 'ack', id: x.id }))
      // 投毒者让他选时选 6号（夜晚顺序那一行就会出现“给 6号 放上‘中毒’”）
      if (s === seatPoisoner && x.kind === 'choose' && !x.picks && !answered.has(x.id)) { answered.add(x.id); ws.send(JSON.stringify({ type: 'respond', id: x.id, picks: [seatB] })) }
    }
  })
  bots.push(ws); bot[s] = ws
}
// 一个旁观的人（房间面板的“旁观”里有他）
{
  const ws = new WebSocket(`ws://localhost:8787/rooms/${code}/ws`)
  await new Promise((r) => ws.on('open', r))
  ws.send(JSON.stringify({ type: 'hello' })); ws.send(JSON.stringify({ type: 'watch', name: L.spectator }))
  bots.push(ws)
}
const join = async (seat) => {
  const p = await ctx(390, 844)
  await p.goto(`${B}/online/?room=${code}`)
  await p.locator(`[data-placeholder="${T('大家都认得的名字')}"]`).fill(names[seat])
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
// 夜晚顺序里某个角色那一行的按钮（比如占卜师的“让他选”）
const rowButton = async (role, label) => {
  await st.evaluate(([role, label]) => {
    document.querySelectorAll('[data-readme]').forEach((el) => el.removeAttribute('data-readme'))
    const same = (b) => b.textContent.trim() === label
    for (const b of [...document.querySelectorAll('button')].filter(same)) {
      // 往上找到这一行：包含角色名、只有这一个同名按钮
      let el = b.parentElement
      while (el && [...el.querySelectorAll('button')].filter(same).length === 1) {
        if (el.textContent.includes(role)) { b.setAttribute('data-readme', '1'); return }
        el = el.parentElement
      }
    }
  }, [role, label])
  return st.locator('[data-readme="1"]')
}
// 让他选：占卜师那一行点“让他选”，面板按能力预先选好 2 名玩家，发到 2号 手机上
await step('choose sheet', async () => {
  await (await rowButton(L.board[1], T('让他选'))).click(); await st.waitForTimeout(800)
  await snap(st, { path: D + 'ipad-choose.png' })
  await st.getByText(T('发送'), { exact: true }).last().click(); await st.waitForTimeout(800)
})
await step('player choose', async () => {
  await pA.waitForTimeout(800)
  await pA.locator('button', { hasText: /^3/ }).first().click(); await pA.locator('button', { hasText: /^6/ }).first().click()
  await snap(pA, { path: D + 'p-choose.png' })
  await pA.getByText(new RegExp('^' + T('确认'))).click(); await pA.waitForTimeout(500)
})
// 投毒者（机器人）选了 6号：说书人手机上夜晚顺序那一行出现“给 6号 放上‘中毒’”
await step('poisoner pick', async () => {
  await (await rowButton(L.board[3], T('让他选'))).click(); await st.waitForTimeout(800)
  await st.getByText(T('发送'), { exact: true }).last().click(); await st.waitForTimeout(1500)
  await st.setViewportSize({ width: 390, height: 844 }); await st.waitForTimeout(1500)
  const mark = T('给 {seats} 放上“{effect}”').replace('{seats}', T('{n}号').replace('{n}', String(seatB + 1))).replace('{effect}', L.marks[2][2])
  await st.getByText(mark, { exact: true }).first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await st.waitForTimeout(600); await snap(st, { path: D + 'phone-mark.png' })
  await st.setViewportSize({ width: 1180, height: 820 }); await st.waitForTimeout(800)
})
// 选人和角色：6号 手机上，角色按镇民、外来者、爪牙、恶魔分组
await step('player choose role', async () => {
  await st.evaluate(async (seat) => {
    const h = await import('/src/net/host.ts'); const { t } = await import('/src/i18n/index.ts'); const { chooseWhat } = await import('/src/net/choose.ts')
    const o = { count: 1, roles: 1, notSelf: true }
    h.sendChoose(seat, o, t('请选择 {what}', { what: chooseWhat(o) }))
  }, seatB)
  await pB.waitForTimeout(1200)
  await pB.locator('button', { hasText: /^3/ }).first().click()
  await pB.locator('button', { hasText: new RegExp(`^${L.saint}$`) }).first().click()
  // 外来者一组滑到中间：上面是镇民，下面是外来者（选了圣徒），底下的按钮写着“确认 3号、圣徒”
  await pB.getByText(T('外来者'), { exact: true }).last().evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await pB.waitForTimeout(400); await snap(pB, { path: D + 'p-choose-role.png' })
  await pB.getByText(new RegExp('^' + T('确认'))).click(); await pB.waitForTimeout(500)
})
await step('phone night', async () => {
  await st.setViewportSize({ width: 390, height: 844 }); await st.waitForTimeout(1500); await snap(st, { path: D + 'phone-night.png' })
  await st.setViewportSize({ width: 1180, height: 820 }); await st.waitForTimeout(800)
})
// ——— 私信（说书人手机）：私信列表带群聊、和 2号 的私信窗口用词块拼一句话、点“展示”全屏大字 ———
await step('whispers', async () => {
  // 邪恶阵营的群：4号投毒者、6号小恶魔，各说一句；5号发来一条私信还没读
  await st.evaluate(async ([seats, name]) => { const h = await import('/src/net/host.ts'); h.saveGroup('readme-evil', name, seats) }, [[seatPoisoner, seatB], L.group])
  await st.waitForTimeout(800)
  for (const [seat, text] of L.groupSay) {
    if (seat === seatB) await pB.evaluate(async (text) => { const p = await import('/src/net/player.ts'); p.sayInGroup('readme-evil', text) }, text)
    else bot[seat].send(JSON.stringify({ type: 'groupSay', group: 'readme-evil', id: `g-${seat}`, text }))
    await st.waitForTimeout(500)
  }
  bot[4].send(JSON.stringify({ type: 'whisper', id: 'w-readme', kind: 'text', text: L.whisper }))
  await st.waitForTimeout(1000)
  await st.setViewportSize({ width: 390, height: 844 }); await st.waitForTimeout(1200)
  const clear = () => st.evaluate(async () => { (await import('/src/ui/Toasts.tsx')).clearToasts() })
  await st.evaluate(async () => { (await import('/src/net/host.ts')).openWhisperList() })
  await st.waitForTimeout(1000); await clear(); await snap(st, { path: D + 'phone-whispers.png' })
  // 和 2号 的私信：上面是这一晚的往来（让他选、他选了谁），下面点词块拼一句话
  await st.evaluate(async (seat) => { (await import('/src/net/host.ts')).openWhisper(seat, true) }, seatA)
  await st.waitForTimeout(800)
  const word = (w) => st.locator('button', { hasText: new RegExp(`^${w}$`) }).last().click()
  await word(T('{n}号').replace('{n}', '3')); await word(T('{n}号').replace('{n}', '6'))
  await st.locator(`[data-placeholder^="${T('发给 {who}').split('{who}')[0]}"]`).evaluate((el, tail) => { el.focus(); document.getSelection().selectAllChildren(el); document.getSelection().collapseToEnd(); document.execCommand('insertText', false, tail); el.blur() }, L.chatTail)
  await st.waitForTimeout(500); await clear(); await snap(st, { path: D + 'phone-chat.png' })
  await st.getByText(T('展示'), { exact: true }).last().click(); await st.waitForTimeout(600)
  await snap(st, { path: D + 'phone-show.png' })
  await st.getByText(T('点一下关掉'), { exact: true }).click(); await st.waitForTimeout(300)
  await st.evaluate(async () => { const h = await import('/src/net/host.ts'); h.closeWhisper(); h.closeWhisperList() })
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
  // 手机上往下滑：玩家私信、拉群、旁观
  await st.setViewportSize({ width: 390, height: 844 }); await st.waitForTimeout(1200)
  await st.getByText(L.spectator, { exact: true }).first().evaluate((el) => { el.scrollIntoView({ block: 'end' }); el.closest('.scroll-hidden').scrollTop += 24 })
  await st.waitForTimeout(500); await snap(st, { path: D + 'phone-room.png' })
  await st.setViewportSize({ width: 1180, height: 820 }); await st.waitForTimeout(800)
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
  await pB.getByRole('button', { name: T('笔记'), exact: true }).click(); await pB.waitForTimeout(500)
  await pB.getByText(T('文字'), { exact: true }).click(); await pB.waitForTimeout(300)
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
  // 2号占卜师赢了（有礼炮）：评 MVP 投了 7号，给说书人点了赞
  await pA.waitForTimeout(1500)
  await pA.evaluate(async () => { (await import('/src/net/player.ts')).voteMvp(6) })
  await pA.locator(`[aria-label="${T('点赞')}"]`).click(); await pA.waitForTimeout(800)
  await snap(pA, { path: D + 'p-win.png' })
  // 6号小恶魔输了：也投了票、点了赞，往下滑看“我的表现”
  await pB.evaluate(async () => { (await import('/src/net/player.ts')).voteMvp(1) })
  await pB.locator(`[aria-label="${T('点赞')}"]`).click(); await pB.waitForTimeout(800)
  await pB.getByText(T('我的表现'), { exact: true }).first().evaluate((el) => el.closest('div[style*="border"]')?.scrollIntoView({ block: 'start' }))
  await pB.waitForTimeout(400); await snap(pB, { path: D + 'p-lose.png' })
  // 说书人的结算页：玩家评选 MVP 的进度、玩家评价、全场表现
  await st.waitForTimeout(1200); await snap(st, { path: D + 'ipad-review.png' })
})
// ——— 查战绩：2号 登录了账号，这局是第 50 局 ———
// 拍图时没法真的用 Google 登录，账号接口（中转的 /me…）由脚本拦下来，喂一份造好的 49 局战绩加上这一局
await step('stats', async () => {
  const info = await pA.evaluate(async () => {
    const { usePlayer } = await import('/src/net/player.ts')
    const g = usePlayer.getState().final?.game ?? {}
    return { gameID: g.gameID, playName: g.playName, chars: (g.playersAssignedCharacters ?? []).map((c) => ({ name: c.name, team: c.team, imageURL: c.imageURL })) }
  })
  const me = { id: 'readme-me', username: L.names[1], createdAt: Date.now() - 1000 * 86400 * 200 }
  const plays = statsPlays(info, me)
  await pA.context().route((url) => url.port === '8787' && url.pathname.startsWith('/me'), (route) => {
    const path = new URL(route.request().url()).pathname
    const body = path === '/me' ? me : path === '/me/plays' ? plays : path === '/me/hosted' ? [] : null
    return route.fulfill({ status: body ? 200 : 404, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body ?? {}) })
  })
  // 先登录，等中转回过“账号不对”（拍图用的口令是假的），再说这个座位记进了账号
  await pA.evaluate(async (me) => { const { useAccount } = await import('/src/net/account.ts'); useAccount.setState({ token: 'readme', user: me }) }, me)
  await pA.waitForTimeout(1500)
  await pA.evaluate(async (name) => { const { usePlayer } = await import('/src/net/player.ts'); usePlayer.setState({ accountName: name }) }, me.username)
  await pA.getByText(T('这局达成的成就'), { exact: true }).waitFor({ timeout: 10000 })
  // 账号页：上面是个人卡片和战绩，往下滑是成就和我的表现
  await pA.locator('button', { hasText: T('我的战绩') }).first().click()
  await pA.getByText(T('最长连胜'), { exact: true }).waitFor({ timeout: 10000 })
  await pA.waitForTimeout(800); await snap(pA, { path: D + 'p-stats.png' })
  // 全部成就：按类别分好的一页
  const all = T('全部 {n} 个成就').split('{n}')
  await pA.locator('button', { hasText: new RegExp(`^${all[0]}\\d+${all[1]}`) }).first().click()
  await pA.waitForTimeout(1200); await snap(pA, { path: D + 'p-badges.png' })
  await pA.getByRole('button', { name: new RegExp(`^(${T('完成')}|${T('关闭')}|${T('返回')})$`) }).last().click()
  await pA.waitForTimeout(500)
  // 结算页上这局达成的成就：等礼炮放完（30 秒），彩纸不挡字
  await pA.getByRole('button', { name: T('完成'), exact: true }).first().click()
  await pA.waitForTimeout(30000)
  await pA.getByText(T('这局达成的成就'), { exact: true }).first().evaluate((el) => { el.scrollIntoView({ block: 'start' }); el.closest('.scroll-hidden').scrollTop -= 16 })
  await pA.waitForTimeout(500); await snap(pA, { path: D + 'p-end-badges.png' })
})
bots.forEach((b) => b.close())
await st.evaluate(async () => { const h = await import('/src/net/host.ts'); h.closeRoom() })
await browser.close()
