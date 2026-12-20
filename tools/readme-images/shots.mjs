import { chromium } from 'playwright-core'
import { useAppleLikeFonts } from './appleFonts.mjs'
import WebSocket from 'ws'
import { readFileSync, existsSync } from 'node:fs'
const B = process.env.WEB || 'http://localhost:5190'
// README_LANG=en 拍英文版：浏览器语言设成 en-US，localStorage 的 Language 设成 en（界面默认中文，不跟系统），剧本用只写 id 的英文暗流涌动，截图存在 shots-en/
const EN = process.env.README_LANG === 'en'
const D = EN ? 'shots-en/' : 'shots/'
// 对局里用到的文字。酒鬼不发牌（酒鬼是“是酒鬼”标记），板子里放管家当外来者
const L = EN ? {
  script: '/grimoire/demo-trouble-brewing-en.json',
  board: ['Washerwoman', 'Fortune Teller', 'Empath', 'Poisoner', 'Butler', 'Imp', 'Undertaker', 'Monk'],
  bluffs: ['Chef', 'Slayer', 'Mayor'],
  marks: [[2, 'Washerwoman', 'Townsfolk'], [6, 'Washerwoman', 'Wrong'], [1, 'Poisoner', 'Poisoned'], [7, 'Fortune Teller', 'Red Herring']],
  names: ['Alex', 'Sam', 'Ben', 'Dana', 'Leo', 'Jay', 'Mia', 'Tom'],
  choose: 'Fortune Teller: choose 2 players',
  notepad: 'You are the Washerwoman ',
  // 私信截图：邪恶阵营的群（4号投毒者、6号小恶魔）、一条没读的私信、旁观的人、私信窗口里拼的话
  group: 'Evil team', groupSay: [[3, 'Who do we kill tonight?'], [5, 'Not #2 yet, they might be the Monk']],
  whisper: 'I missed that, could you show me again?', spectator: 'Kim', chatTail: 'one is the Demon',
  notes: 'Day 1\n#1 claims Washerwoman, says #3 or #7 is the Empath\n#2 claims Fortune Teller, checked #3 and #6, no Demon\n#3 claims Empath, both neighbours good\nKeep an eye on #5',
  // 笔记圆盘：座位、报的身份、像善良还是邪恶、备注
  circle: [[0, 'Washerwoman', 'good', 'Says #3 or #7 is the Empath'], [1, 'Fortune Teller', 'unsure', 'Checked #3 and #6, no Demon'], [2, 'Empath', 'good', ''], [4, '', 'evil', 'Keep an eye on them']],
  // 梦殒春宵（只在 choose.jpg 的麻脸巫婆那台手机上用）：英文官方剧本只写 id
  sv: {
    json: [{ id: '_meta', name: 'Sects & Violets', author: 'The Pandemonium Institute' }, ...'clockmaker dreamer snakecharmer mathematician flowergirl towncrier oracle savant seamstress philosopher artist juggler sage mutant sweetheart barber klutz eviltwin witch cerenovus pithag fanggu vigormortis nodashii vortox'.split(' ')],
    board: ['Clockmaker', 'Dreamer', 'Snake Charmer', 'Mathematician', 'Flowergirl', 'Barber', 'Pit-Hag', 'Vortox'], bluffs: ['Oracle', 'Savant', 'Sage'], pick: 'Fang Gu',
  },
  says: {
    d1: [[0, 'I am the Washerwoman, #3 or #7 is the Empath'], [1, 'I am the Fortune Teller, checked #3 and #6 last night, no Demon'], [2, 'I am the Empath, both my neighbours are good']],
    d2: [[4, 'I am the Butler, I picked #6 as my master']],
    d3: [[6, 'I am the Undertaker, yesterday we executed the Butler'], [1, 'I am the Fortune Teller, checked #6 and #7 last night, one is the Demon']],
    // 占卜师（2号）每晚收到的信息：第一晚是说书人从手机发的，第二、三晚直接写进记录（“看表现”那张图的时间线里有）
    ft: ['No', 'No', 'Yes'], to: 'To #2: ',
  },
} : {
  script: '/grimoire/demo-trouble-brewing.json',
  board: ['洗衣妇', '占卜师', '共情者', '投毒者', '管家', '小恶魔', '送葬者', '僧侣'],
  bluffs: ['厨师', '猎手', '镇长'],
  marks: [[2, '洗衣妇', '镇民'], [6, '洗衣妇', '错误'], [1, '投毒者', '中毒'], [7, '占卜师', '红鲱鱼']],
  names: ['阿明', '小红', '老王', '大刘', '小周', '阿杰', '小雨', '老陈'],
  choose: '占卜师：请选择 2 名玩家',
  notepad: '你是 洗衣妇 ',
  group: '邪恶阵营', groupSay: [[3, '今晚刀谁？'], [5, '先别动 2号，可能是僧侣']],
  whisper: '刚才没看清，能再给我看一下吗？', spectator: '小林', chatTail: '其中有恶魔',
  notes: '第一天\n1号 自称洗衣妇，说 3号或7号是共情者\n2号 跳了占卜师，昨晚查 3、6 没有恶魔\n3号 自称共情者，两边都是好人\n要盯一下 5号',
  circle: [[0, '洗衣妇', 'good', '说 3号或7号是共情者'], [1, '占卜师', 'unsure', '昨晚查 3、6 没有恶魔'], [2, '共情者', 'good', ''], [4, '', 'evil', '要盯一下']],
  // 中文的梦殒春宵剧本不在仓库里（是别人整理的），从本机读，路径可以用 SV_SCRIPT 改；没有这个文件就不拍麻脸巫婆那张
  sv: {
    file: process.env.SV_SCRIPT || `${process.env.HOME}/Library/Mobile Documents/com~apple~CloudDocs/血染钟楼剧本JSON/官方已发行剧本/#梦殒春宵.json`,
    board: ['钟表匠', '筑梦师', '舞蛇人', '数学家', '卖花女孩', '理发师', '麻脸巫婆', '涡流'], bluffs: ['神谕者', '博学者', '贤者'], pick: '方古',
  },
  says: {
    d1: [[0, '我是洗衣妇，3号或7号是共情者'], [1, '我是占卜师，昨晚查了 3号和6号，没有恶魔'], [2, '我是共情者，我两边都是好人']],
    d2: [[4, '我是管家，昨晚选了 6号当主人']],
    d3: [[6, '我是送葬者，昨天被处决的是管家'], [1, '我是占卜师，昨晚查了 6号和7号，有恶魔']],
    ft: ['没有', '没有', '有'], to: '发给2号：',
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
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: 'chrome', headless: true })
const ctx = async (w, h) => {
  const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: EN ? 'en-US' : 'zh-CN' })
  await useAppleLikeFonts(c)
  await c.addInitScript((en) => { try { localStorage.setItem('RoomFirstHint', '1'); localStorage.setItem('RoomIntroSeen', '1'); Object.defineProperty(Notification, 'permission', { get: () => 'granted' }); if (en) localStorage.setItem('Language', 'en') } catch {} }, EN)
  const p = await c.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message)); return p
}
const st = await ctx(1180, 820)
// 开始页的剧本封面：本地中转的剧本库是空的，从线上剧本库取三份官方剧本的目录信息（只读），记成最近用过、收藏
{
  const shelf = ['0n1p4e4l3x5o', '6l730a4r6z4j', '2f3d2i6p732r']
  const list = await fetch(process.env.LIBRARY_URL || 'https://storyteller-relay.storytellerplus.workers.dev/library').then((r) => r.json()).then((j) => j.list).catch(() => [])
  const entries = list.filter((e) => shelf.includes(e.id))
  if (entries.length) await st.context().addInitScript(([entries, ids, count]) => {
    localStorage.setItem('LibraryShelfCache', JSON.stringify({ at: Date.now(), count, entries }))
    localStorage.setItem('LibraryRecent', JSON.stringify([ids[0]]))
    localStorage.setItem('LibraryFavorites', JSON.stringify([ids[1], ids[2]]))
  }, [entries, shelf, list.length])
  else console.log('  （没取到线上剧本库，开始页的封面是空的）')
}
await st.goto(B + '/grimoire/')
await st.waitForTimeout(1500)
if (EN) dict = await st.evaluate(async () => ({ ...(await import('/src/i18n/english.ts')).default }))
// 开始页：说书人页（iPad）和玩家联机页（手机）各一张
await snap(st, { path: D + 'ipad-start.png' })
await st.setViewportSize({ width: 390, height: 844 }); await st.waitForTimeout(1200)
await snap(st, { path: D + 'phone-start.png' })
await st.setViewportSize({ width: 1180, height: 820 }); await st.waitForTimeout(800)
{
  const ph = await ctx(390, 844)
  await ph.goto(B + '/online/'); await ph.waitForTimeout(1500)
  await snap(ph, { path: D + 'p-start.png' })
  // ONLY_START=1 只重拍两个首页（改了名字、首页这类只影响首页的改动）
  if (process.env.ONLY_START) { await browser.close(); process.exit(0) }
  await ph.context().close()
}
// 排一个 8 人板子开局：剧本 JSON、发的牌、恶魔伪装、首夜过后会有的标记
const setupBoard = (page, game) => page.evaluate(async (L) => {
  const nav = await import('/src/nav.ts')
  const json = L.json ?? await (await fetch(L.script)).json()
  nav.useNav.setState({ playJSON: json, loadLast: false, viewNumber: 1, demo: false })
  await new Promise((r) => setTimeout(r, 1500))
  const a = await import('/src/game/actions.ts')
  const { useGame } = await import('/src/game/store.ts')
  for (let k = 0; k < 20 && useGame.getState().playerCount < 8; k++) a.addPlayer()
  const s0 = useGame.getState()
  const byName = (n) => s0.playableCharacters.find((c) => c.name === n)
  useGame.getState().set({
    playersAssignedCharacters: L.board.map(byName),
    notPresentedGoodCharacters: L.bluffs.map(byName),
  })
  a.startGame()
  await new Promise((r) => setTimeout(r, 800))
  const s = useGame.getState()
  const find = (from, word) => s.allReminders.find((r) => r.from === from && r.effect.includes(word)) ?? { from, effect: word, team: 0, isGlobal: false, playerId: -1, isReversed: false }
  const states = s.playersStates.map((x) => [...x])
  for (const [seat, from, word] of L.marks ?? []) {
    states[seat] = [...states[seat], { ...find(from, word), playerId: seat }]
  }
  s.set({ playersStates: states })
  return useGame.getState().playersAssignedCharacters.map((c) => c.name + '/' + c.team)
}, game)
const openRoom = (page) => page.evaluate(async () => {
  const h = await import('/src/net/host.ts')
  await h.openRoom()
  await new Promise((r) => setTimeout(r, 1500))
  return h.useHost.getState().code
})
// 暗流涌动：一个正常的 8 人板子，5 镇民、1 外来者、1 爪牙、1 恶魔；首夜过后的标记有洗衣妇的“镇民”“错误”、投毒者的“中毒”、占卜师的“红鲱鱼”
const tb = { script: L.script, board: L.board, bluffs: L.bluffs, marks: L.marks }
const setup = { chars: await setupBoard(st, tb) }
setup.code = await openRoom(st)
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
      // 投毒者让他选时选 6号（夜晚顺序那一行就会出现“给 6号 加上‘中毒’”）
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
  // 开始游戏后身份自动锁住，先点锁解开
  const unlock = pA.locator(`[aria-label="${T('解锁身份')}"]`)
  if (await unlock.count()) { await unlock.click(); await pA.waitForTimeout(400) }
  const btn = pA.getByText(T('长按查看我的角色')).first(); await btn.waitFor({ state: 'visible' }); const box = await btn.boundingBox()
  await pA.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await pA.mouse.down(); await pA.waitForTimeout(2500)
  await snap(pA, { path: D + 'p-role.png' }); await pA.mouse.up()
})
await step('ipad night', async () => { await st.getByText(T('第一晚'), { exact: true }).first().click().catch(() => {}); await st.waitForTimeout(800); await snap(st, { path: D + 'ipad-night.png' }) })
await step('demon draft', async () => {
  await st.setViewportSize({ width: 390, height: 844 }); await st.waitForTimeout(1500)
  await st.getByText(T('发到手机…')).nth(1).click(); await st.waitForTimeout(1000); await snap(st, { path: D + 'phone-draft.png' })
  await st.getByText(T('发送'), { exact: true }).last().click(); await st.waitForTimeout(800)
  await st.setViewportSize({ width: 1180, height: 820 }); await st.waitForTimeout(800)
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
// “让他选”面板底下的按钮：“发给 2号”
const sendTo = (seat) => T('发给 {n}号').replace('{n}', String(seat + 1))
// 让他选：占卜师那一行点“让他选”，面板按能力预先选好 2 名玩家，发到 2号 手机上
await step('choose sheet', async () => {
  await st.setViewportSize({ width: 390, height: 844 }); await st.waitForTimeout(1500)
  await (await rowButton(L.board[1], T('让他选'))).click(); await st.waitForTimeout(800)
  await snap(st, { path: D + 'phone-choose.png' })
  await st.getByText(sendTo(seatA), { exact: true }).last().click(); await st.waitForTimeout(800)
  await st.setViewportSize({ width: 1180, height: 820 }); await st.waitForTimeout(800)
})
await step('player choose', async () => {
  await pA.waitForTimeout(800)
  await pA.locator('button', { hasText: /^3/ }).first().click(); await pA.locator('button', { hasText: /^6/ }).first().click()
  await snap(pA, { path: D + 'p-choose.png' })
  await pA.getByText(new RegExp('^' + T('确认'))).click(); await pA.waitForTimeout(500)
})
// 说书人把占卜师的结果发到 2号 手机上（2号 被下了毒，3号、6号 报“没有”）
await step('fortune teller info', async () => {
  await st.evaluate(async (text) => { (await import('/src/net/host.ts')).sendText(1, text) }, L.says.ft[0])
  await pA.waitForTimeout(1500); await pA.getByText(T('知道了')).click().catch(() => {})
})
// 投毒者（机器人）选了 6号：说书人手机上夜晚顺序那一行出现“给 6号 加上‘中毒’”
await step('poisoner pick', async () => {
  await (await rowButton(L.board[3], T('让他选'))).click(); await st.waitForTimeout(800)
  await st.getByText(sendTo(seatPoisoner), { exact: true }).last().click(); await st.waitForTimeout(1500)
  await st.setViewportSize({ width: 390, height: 844 }); await st.waitForTimeout(1500)
  const mark = T('给 {seats} 加上“{effect}”').replace('{seats}', T('{n}号').replace('{n}', String(seatB + 1))).replace('{effect}', L.marks[2][2])
  await st.getByText(mark, { exact: true }).first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await st.waitForTimeout(600); await snap(st, { path: D + 'phone-mark.png' })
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
  await st.getByText(T('点一下关闭'), { exact: true }).click(); await st.waitForTimeout(300)
  await st.evaluate(async () => { const h = await import('/src/net/host.ts'); h.closeWhisper(); h.closeWhisperList() })
  await st.setViewportSize({ width: 1180, height: 820 }); await st.waitForTimeout(800)
})
// ——— 天亮 ———
const goDay = (page) => page.evaluate(async () => {
    const a = await import('/src/game/actions.ts'); a.goDay()
    await new Promise((r) => setTimeout(r, 500))
    const { useGame } = await import('/src/game/store.ts')
    const { settings } = await import('/src/settings/store.ts'); const t = await import('/src/town/timer.ts')
    settings().set('countdownSeconds', 300); t.timerState.previousTimerElapsed = 0; t.timerState.timerTimeStart = Date.now() - 74000; t.timerState.timerStopped = false
    t.timerState.gameStartTime = Date.now() - 1000 * 60 * 31; t.timerState.dayTimeStart = Date.now() - 1000 * 260; t.bumpTimer()
})
await step('go day', async () => { await goDay(st); await st.waitForTimeout(1500) })
await step('ipad day', async () => { await snap(st, { path: D + 'ipad-day.png' }) })
// 手机说书：开着房间的这一局（座位下面有昵称、底栏是“私信”），卡片、圆桌、名册三种摆法，底下的流程面板收起来露出整个小镇
await step('phone layouts', async () => {
  await st.setViewportSize({ width: 390, height: 844 }); await st.waitForTimeout(1500)
  for (const layout of ['cards', 'ring', 'ledger']) {
    await st.evaluate(async (layout) => {
      const { settings } = await import('/src/settings/store.ts'); settings().set('seatLayout', layout)
      ;(await import('/src/mobile/uiStore.ts')).setMobileUI({ sheetExpanded: false })
      ;(await import('/src/ui/Toasts.tsx')).clearToasts()
    }, layout)
    await st.waitForTimeout(1200); await snap(st, { path: D + `phone-${layout}.png` })
  }
  await st.evaluate(async () => { const { settings } = await import('/src/settings/store.ts'); settings().set('seatLayout', 'cards') })
  await st.setViewportSize({ width: 1180, height: 820 }); await st.waitForTimeout(800)
})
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
await step('player day locked', async () => {
  // 先关掉“天亮了”的提示卡
  for (const pg of [pA, pB]) await pg.getByText(T('知道了'), { exact: true }).click({ timeout: 3000 }).catch(() => {})
  const lock = pA.locator(`[aria-label="${T('锁住身份')}"]`)
  if (await lock.count()) await lock.click()
  await pA.waitForTimeout(1500); await snap(pA, { path: D + 'p-day-locked.png' })
})
await step('player notes', async () => {
  // 圆盘：几个座位标了报的身份、像善良还是邪恶（存在手机上，按房间号存）
  await pB.evaluate(async ([code, circle]) => {
    const { usePlayer } = await import('/src/net/player.ts')
    const chars = usePlayer.getState().script?.characters ?? []
    const seats = {}
    for (const [seat, role, side, note] of circle) {
      const c = chars.find((x) => x.name === role)
      seats[seat] = { ...(c ? { role: c.name, icon: c.imageURL, team: c.team } : {}), side, note }
    }
    localStorage.setItem('RoomSeatNotes', JSON.stringify({ code, seats }))
    localStorage.setItem('RoomNotesTab', 'circle')
  }, [code, L.circle])
  await pB.getByRole('button', { name: T('笔记'), exact: true }).click(); await pB.waitForTimeout(800)
  await snap(pB, { path: D + 'p-notes-circle.png' })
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
    // 占卜师（2号）夜里选了两个人、说书人发回结果
    const check = (seats, answer) => {
      add({ message: '', messager: 2, type: 3, characterName: ch(1).name, playerCharacters: [ch(1).name], playerTeams: [0], playerNumbers: seats })
      add({ message: says.to + answer, messager: 21, type: 3, characterName: '', playerCharacters: [], playerTeams: [5], sentTo: 2, sentKind: 'text' })
    }
    // 第 1 天
    for (const [seat, text] of says.d1) say(seat, text)
    nominate(2, 7, [0, 1, 2, 3, 5]); await wait(); a.toggleAlive(7); await wait()
    // 第 2 夜：恶魔杀了洗衣妇
    a.goNight(); await wait(); check([5, 7], says.ft[1]); a.toggleAlive(0); await wait(); a.goDay(); await wait()
    for (const [seat, text] of says.d2) say(seat, text)
    nominate(1, 4, [1, 2, 3, 5, 6]); await wait(); a.toggleAlive(4); await wait()
    // 第 3 夜：恶魔杀了共情者
    a.goNight(); await wait(); check([6, 7], says.ft[2]); a.toggleAlive(2); await wait(); a.goDay(); await wait()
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
  // 6号小恶魔输了：也投了票、点了赞，停在最上面露出“失败”
  await pB.evaluate(async () => { (await import('/src/net/player.ts')).voteMvp(1) })
  await pB.locator(`[aria-label="${T('点赞')}"]`).click(); await pB.waitForTimeout(800)
  await pB.evaluate(() => document.querySelectorAll('.scroll-hidden').forEach((el) => { el.scrollTop = 0 }))
  await pB.waitForTimeout(400); await snap(pB, { path: D + 'p-lose.png' })
  // 说书人的结算页：玩家评选 MVP 的进度、玩家评价、全场表现
  // 往下滑到“全场表现”的生命线图
  await st.waitForTimeout(1200)
  await st.setViewportSize({ width: 390, height: 844 }); await st.waitForTimeout(1500)
  // 手机上停在最上面：玩家评选 MVP、玩家评价，往下是全场表现
  await st.waitForTimeout(500); await snap(st, { path: D + 'phone-review.png' })
  await st.setViewportSize({ width: 1180, height: 820 }); await st.waitForTimeout(800)
})
// ——— 看表现：6号 手机上的全场表现（每人一条生命线），玩家页默认展开自己那一行，下面是他每一天做了什么 ———
await step('perf everyone', async () => {
  const tab = pB.getByRole('button', { name: T('全场表现'), exact: true }).first()
  await tab.click(); await pB.waitForTimeout(600)
  await tab.evaluate((el) => { el.scrollIntoView({ block: 'start' }); el.closest('.scroll-hidden').scrollTop -= 16 })
  await pB.waitForTimeout(500); await snap(pB, { path: D + 'p-perf-all.png' })
})
// ——— 查战绩：2号 登录了账号，这局是第 50 局 ———
// 拍图时没法真的用 Google 登录，账号接口（中转的 /me…）由脚本拦下来，喂一份造好的 49 局战绩加上这一局
await step('stats', async () => {
  const info = await pA.evaluate(async () => {
    const { usePlayer } = await import('/src/net/player.ts')
    const g = usePlayer.getState().final?.game ?? {}
    return { gameID: g.gameID, playName: g.playName, chars: (g.playersAssignedCharacters ?? []).map((c) => ({ name: c.name, team: c.team, imageURL: c.imageURL })) }
  })
  const me = { id: 'readme-me', username: L.names[1], createdAt: Date.now() - 1000 * 86400 * 200, avatar: 'crystalball' }
  const plays = statsPlays(info, me)
  // 好友：一起玩过的人自动加上，其中一个正在别的房间里
  const day = 86400 * 1000
  const friends = [
    { id: 'readme-f1', name: L.names[0], avatar: 'laundry', since: Date.now() - 120 * day, room: { code: 'K7QP', role: 'player', at: Date.now() - 600000 } },
    { id: 'readme-f2', name: L.names[5], avatar: 'raven', since: Date.now() - 90 * day },
    { id: 'readme-f3', name: L.names[2], avatar: 'tophat', since: Date.now() - 30 * day },
  ]
  await pA.context().route((url) => url.port === '8787' && url.pathname.startsWith('/me'), (route) => {
    const path = new URL(route.request().url()).pathname
    const body = path === '/me' ? me : path === '/me/plays' ? plays : path === '/me/hosted' ? [] : path === '/me/friends' ? friends : null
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
  // 看表现：2号 的“我的表现”（每晚选了谁、收到什么、白天提名投票）
  await pA.getByRole('button', { name: T('我的表现'), exact: true }).first().evaluate((el) => { el.scrollIntoView({ block: 'start' }); el.closest('.scroll-hidden').scrollTop -= 16 })
  await pA.waitForTimeout(500); await snap(pA, { path: D + 'p-perf-mine.png' })
})
bots.forEach((b) => b.close())
await st.evaluate(async () => { const h = await import('/src/net/host.ts'); h.closeRoom() })

// ——— 配版（手机）：选牌页上选好这一局的 8 张，底下是“玩家盲选”“玩家开抽” ———
await step('phone setup', async () => {
  const ph = await ctx(390, 844)
  await ph.goto(B + '/grimoire/'); await ph.waitForTimeout(1500)
  await ph.evaluate(async (L) => {
    const nav = await import('/src/nav.ts')
    const json = await (await fetch(L.script)).json()
    nav.useNav.setState({ playJSON: json, loadLast: false, viewNumber: 1, demo: false })
    await new Promise((r) => setTimeout(r, 1500))
    const a = await import('/src/game/actions.ts'); const { useGame, setGame } = await import('/src/game/store.ts')
    for (let k = 0; k < 20 && useGame.getState().playerCount < 8; k++) a.addPlayer()
    setGame({ showSetup: true })
    await new Promise((r) => setTimeout(r, 1200))
    const f = await import('/src/setup/flowState.ts')
    const deck = f.useSetupFlow.getState().deck
    f.setFlow({ picked: deck.map((c) => L.board.includes(c.name)) })
  }, { script: L.script, board: L.board })
  await ph.getByText(T('撤销'), { exact: true }).first().waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {})
  await ph.waitForTimeout(800); await snap(ph, { path: D + 'phone-setup.png' })
  await ph.context().close()
})

// ——— 夜里选人和角色：梦殒春宵的麻脸巫婆（暗流涌动里没有人夜里选角色），第二夜 ———
await step('pit-hag', async () => {
  const sv = { ...L.sv }
  if (sv.file) {
    if (!existsSync(sv.file)) throw new Error(`没有梦殒春宵剧本：${sv.file}（用 SV_SCRIPT 指定）`)
    sv.json = JSON.parse(readFileSync(sv.file, 'utf8'))
  }
  const host = await ctx(1180, 820)
  await host.goto(B + '/grimoire/'); await host.waitForTimeout(1500)
  await setupBoard(host, sv)
  await host.evaluate(async () => { const a = await import('/src/game/actions.ts'); a.goDay(); await new Promise((r) => setTimeout(r, 300)); a.goNight() })
  const room = await openRoom(host)
  const hag = 6 // 7号 麻脸巫婆
  const ws = []
  for (let seat = 0; seat < 8; seat++) {
    if (seat === hag) continue
    const w = new WebSocket(`ws://localhost:8787/rooms/${room}/ws`)
    await new Promise((r) => w.on('open', r))
    w.send(JSON.stringify({ type: 'hello' })); w.send(JSON.stringify({ type: 'claim', seat, name: names[seat] }))
    ws.push(w)
  }
  const p = await ctx(390, 844)
  await p.goto(`${B}/online/?room=${room}`)
  await p.locator(`[data-placeholder="${T('大家都认得的名字')}"]`).fill(names[hag])
  await p.locator('button', { hasText: new RegExp(`^${hag + 1}`) }).first().click()
  await p.waitForTimeout(1200)
  // 和夜晚顺序里点“让他选”一样：按能力预先选好（一名玩家、一个角色），说明默认空着
  await host.evaluate(async (seat) => {
    const h = await import('/src/net/host.ts')
    const { guessChoose } = await import('/src/net/guessChoose.ts')
    const { useGame } = await import('/src/game/store.ts')
    const c = useGame.getState().playersAssignedCharacters[seat]
    const o = guessChoose(c.ability, '')
    h.sendChoose(seat, o, '')
  }, hag)
  await p.waitForTimeout(1500)
  // 点完座位页面会自己平滑滚到“选角色”，等它滚完再选、再往下滑，不然会被拉回镇民那一组
  await p.locator('button', { hasText: /^3/ }).first().click(); await p.waitForTimeout(1200)
  await p.locator('button', { hasText: new RegExp(`^${sv.pick}$`) }).first().click(); await p.waitForTimeout(600)
  // 滑到选中的方古：看得到外来者、爪牙、恶魔几组，底下的按钮写着“确认 3号、方古”
  await p.locator('button', { hasText: new RegExp(`^${sv.pick}$`) }).first().evaluate((el) => el.scrollIntoView({ block: 'end' }))
  await p.waitForTimeout(400); await snap(p, { path: D + 'p-choose-role.png' })
  ws.forEach((w) => w.close())
  await host.evaluate(async () => { (await import('/src/net/host.ts')).closeRoom() })
  await p.context().close(); await host.context().close()
})
await browser.close()
