// 拍主网站这一半的 README 截图：首页、剧本库、剧本工坊、社区、新手规则和教程、“我的”。对局里的截图在 shots.mjs。
// 剧本库、角色总表从线上剧本库取（只读，fake.mjs 的 liveLibrary），账号、社区喂假数据（fakeAccount），不碰站长后台。
// ONLY=home,maker 只拍这几组
import { chromium } from 'playwright-core'
import { useAppleLikeFonts } from './appleFonts.mjs'
import { EN, me, statsPlays, fakeAccount, liveLibrary } from './fake.mjs'

const B = process.env.WEB || 'http://localhost:5190'
const D = EN ? 'shots-en/' : 'shots/'
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean)
const SCRIPT = EN ? '/grimoire/demo-trouble-brewing-en.json' : '/grimoire/demo-trouble-brewing.json'
// 剧本库里拿来拍的剧本都用过客的（没有版权问题）：点开看的《死有对证》、剧本工坊里改的《逆流而下》，
// 首页、剧本库的最近用过和收藏是《军团征兵》《天外来客》《血染阿瓦隆》
const OPEN = '0n3s410f6538'
const MAKER = '0d091x3f5619'
const SHELF = ['701d5k564u0h', '5q6t0b0n0q3s', '1k4r2x0k6g2a']
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1'

let dict = {}
const T = (zh) => (EN ? dict[zh] ?? zh : zh)
const unloaded = () => [...document.images].filter((i) => {
  const r = i.getBoundingClientRect()
  const onScreen = r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
  return onScreen && !(i.complete && i.naturalWidth > 0)
}).map((i) => i.src.split('/').pop())
const waitIcons = (p) => p.waitForFunction(`(${unloaded})().length === 0`, null, { timeout: 20000 })
  .catch(async () => console.log('  （有图没加载出来）', (await p.evaluate(`(${unloaded})()`)).join(' ')))
const snap = async (p, name, opts = {}) => { await waitIcons(p); await p.waitForTimeout(400); return p.screenshot({ path: D + name, ...opts }) }
const step = async (name, fn) => {
  if (ONLY.length && !ONLY.includes(name)) return
  try { await fn(); console.log('ok', name) } catch (e) { console.log('FAIL', name, e.message.split('\n')[0]) }
}

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: 'chrome', headless: true })
// 剧本封面、最近用过和收藏：从线上目录取三份官方剧本
const catalog = await fetch(`${process.env.LIBRARY_URL || 'https://api.tridentbotc.com'}/library`).then((r) => r.json()).then((j) => j.list).catch(() => [])
const shelf = catalog.filter((e) => SHELF.includes(e.id))

/** 新开一个页面：w×h，login 时登录成“我”（2号 小红），iphone 时用 iPhone Safari 的 UA（加到主屏幕的步骤按它写） */
async function open(w, h, { login = false, iphone = false, plays = [], chars = [] } = {}) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: EN ? 'en-US' : 'zh-CN', ...(iphone ? { userAgent: IPHONE_UA } : {}) })
  await useAppleLikeFonts(c)
  await c.addInitScript(([en, user, shelf, ids, count]) => {
    try {
      localStorage.setItem('InstallTip', '1')
      localStorage.setItem('RoomFirstHint', '1'); localStorage.setItem('RoomIntroSeen', '1')
      if (en) localStorage.setItem('Language', 'en')
      if (user && !localStorage.getItem('AccountToken')) { localStorage.setItem('AccountToken', 'readme'); localStorage.setItem('AccountUser', JSON.stringify(user)) }
      if (shelf.length && !localStorage.getItem('LibraryShelfCache')) {
        localStorage.setItem('LibraryShelfCache', JSON.stringify({ at: Date.now(), count, entries: shelf }))
        localStorage.setItem('LibraryRecent', JSON.stringify([ids[0]]))
        localStorage.setItem('LibraryFavorites', JSON.stringify([ids[1], ids[2]]))
      }
    } catch { /* 首次打开前 */ }
  }, [EN, login ? me() : null, shelf, SHELF, catalog.length])
  await liveLibrary(c)
  await fakeAccount(c, { plays, chars })
  const p = await c.newPage()
  p.on('pageerror', (e) => console.log('pageerror', e.message))
  return p
}

// 战绩、分享的那一局都用暗流涌动的角色：先在一个页面里读出来
const boot = await open(390, 844)
await boot.goto(B + '/?stay'); await boot.waitForTimeout(1500)
if (EN) dict = await boot.evaluate(async () => ({ ...(await import('/src/i18n/english.ts')).default }))
const tb = await boot.evaluate(async (url) => {
  const { loadGameData } = await import('/src/game/loadScript.ts')
  const json = await (await fetch(url)).json()
  const s = loadGameData(json)
  const by = (id) => s.characters.find((c) => c.id === id || c.id.endsWith(id))
  // 和对局截图同一个板子：洗衣妇、占卜师、共情者、投毒者、管家、小恶魔、送葬者、僧侣
  const ids = ['washerwoman', 'fortuneteller', 'empath', 'poisoner', 'butler', 'imp', 'undertaker', 'monk']
  const chars = ids.map((id) => s.characters.find((c) => c.id.replace(/[^a-z]/g, '') === id || c.imageURL.includes(id.replace('fortuneteller', 'fortune_teller')))).filter(Boolean)
  return { playName: s.scriptName ?? '', chars: (chars.length === 8 ? chars : s.characters.slice(0, 8)).map((c) => ({ name: c.name, team: c.team, imageURL: c.imageURL })), by: !!by }
}, SCRIPT)
await boot.context().close()
const plays = statsPlays({ gameID: 'readme-game', playName: EN ? 'Trouble Brewing' : '暗流涌动', chars: tb.chars }, me())
const login = { login: true, plays, chars: tb.chars }

// ——— 首页：电脑上的主网站（顶栏：首页、剧本、剧本工坊、社区）、手机首页（夜空横幅里“我是玩家”“我是说书人”） ———
await step('home', async () => {
  const p = await open(1440, 900, login)
  await p.goto(B + '/'); await p.waitForTimeout(2500)
  await snap(p, 'home-wide.png')
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(1500)
  await snap(p, 'home-phone.png')
  // 往下滑：剧本库、我的战绩、社区
  await p.evaluate(() => { const s = [...document.querySelectorAll('.scroll-hidden, [style*="overflow"]')].find((el) => el.scrollHeight > el.clientHeight + 50); if (s) s.scrollTop = 560 })
  await p.waitForTimeout(800); await snap(p, 'home-phone-2.png')
  await p.context().close()
})

// ——— 剧本库：手机上的列表（两排分类、封面）、点开一份（logo、全部角色）、“开始说书”进来的“选剧本开局” ———
await step('library', async () => {
  const p = await open(390, 844, login)
  await p.goto(B + '/library/'); await p.waitForTimeout(3000)
  await snap(p, 'lib-list.png')
  await p.goto(B + `/library/?script=${OPEN}`); await p.waitForTimeout(3000)
  await snap(p, 'lib-script.png')
  // 往下滑到角色和能力
  await p.evaluate(() => { const s = [...document.querySelectorAll('*')].filter((el) => el.scrollHeight > el.clientHeight + 50 && getComputedStyle(el).overflowY === 'auto').pop(); if (s) s.scrollTop = 620 })
  await p.waitForTimeout(800); await snap(p, 'lib-script-2.png')
  // 首页点“开始说书”：剧本库的标题换成“选剧本开局”，上面是导入剧本、图片生成、剧本工坊
  await p.goto(B + '/'); await p.waitForTimeout(2000)
  await p.getByText(T('开始说书'), { exact: true }).first().click(); await p.waitForTimeout(2500)
  await snap(p, 'lib-start.png')
  await p.context().close()
})

// ——— 剧本工坊：宽屏两栏，左边编辑、右边剧本图；再拍两种配色、标题样式的剧本图 ———
await step('maker', async () => {
  const p = await open(1440, 900, login)
  await p.goto(B + '/maker/'); await p.waitForTimeout(2500)
  const id = await p.evaluate(async ([sid, en]) => {
    const items = await (await fetch(`http://localhost:8787/library/${sid}`)).json()
    const { addDraft, openDraft, updateDraft } = await import('/src/maker/store.ts')
    const { scriptToDraft } = await import('/src/maker/convert.ts')
    const id = addDraft((d) => scriptToDraft(items, d))
    updateDraft(id, (d) => ({ ...d, logo: `http://localhost:8787/library/${sid}/logo`, sheet: { ...d.sheet, theme: 'olive', players: en ? '7-15' : '7-15' } }))
    openDraft(id)
    return id
  }, [MAKER, EN])
  await p.waitForTimeout(4000)
  await snap(p, 'maker-wide.png')
  // 剧本图单独拍：换配色和标题样式
  // 没有 logo 时标题用九种标题样式里的一种（title 是 1 起的编号）
  const sheet = async (name, theme, title, logo) => {
    await p.evaluate(async ([id, theme, title, logo]) => {
      const { updateDraft } = await import('/src/maker/store.ts')
      updateDraft(id, (d) => ({ ...d, logo, sheet: { ...d.sheet, theme, title } }))
    }, [id, theme, title, logo])
    await p.waitForTimeout(3000)
    // 右栏的预览：缩小的剧本图外面那一层
    await p.evaluate(() => {
      const inner = [...document.querySelectorAll('div')].find((el) => el.style.transform.startsWith('scale(') && el.style.transformOrigin.startsWith('0'))
      inner?.parentElement?.setAttribute('data-readme-sheet', '1')
    })
    await waitIcons(p); await p.waitForTimeout(400)
    await p.locator('[data-readme-sheet="1"]').first().screenshot({ path: D + name })
  }
  const logo = `http://localhost:8787/library/${MAKER}/logo`
  await sheet('sheet-a.png', 'olive', undefined, logo)
  await sheet('sheet-b.png', 'navy', 2, '')
  await sheet('sheet-c.png', 'crimson', 5, '')
  await p.context().close()
})

// ——— 社区：列表（置顶、组局、分享对局、分享剧本、讨论）和组局帖子（报名、楼中楼、站长和管理员） ———
await step('community', async () => {
  const p = await open(390, 844, login)
  await p.goto(B + '/community/'); await p.waitForTimeout(2500)
  await snap(p, 'com-list.png')
  await p.goto(B + '/community/?post=meet1'); await p.waitForTimeout(2500)
  await snap(p, 'com-meet.png')
  await p.evaluate(() => { const s = [...document.querySelectorAll('*')].filter((el) => el.scrollHeight > el.clientHeight + 50 && getComputedStyle(el).overflowY === 'auto').pop(); if (s) s.scrollTop = s.scrollHeight })
  await p.waitForTimeout(800); await snap(p, 'com-meet-2.png')
  await p.setViewportSize({ width: 1440, height: 900 }); await p.goto(B + '/community/'); await p.waitForTimeout(2500)
  await snap(p, 'com-wide.png')
  await p.context().close()
})

// ——— 新手：规则页（手机上一章带小例子、电脑上左边目录）、选教程的卡片 ———
await step('learn', async () => {
  const p = await open(390, 844)
  await p.goto(B + '/rules/#vote'); await p.waitForTimeout(2500)
  await snap(p, 'rules-phone.png')
  await p.goto(B + '/'); await p.waitForTimeout(2000)
  await p.evaluate(async () => { (await import('/src/tutorial/ask.ts')).startAnyTutorial() })
  await p.waitForTimeout(1200); await snap(p, 'tut-picker.png')
  await p.setViewportSize({ width: 1440, height: 900 }); await p.goto(B + '/rules/#night'); await p.waitForTimeout(2500)
  await snap(p, 'rules-wide.png')
  await p.context().close()
})

// ——— 玩家演示房间：跟着卡片走，每一步拍一张（挑着用） ———
await step('tour', async () => {
  const p = await open(390, 844)
  await p.goto(B + '/online/?tutorial'); await p.waitForTimeout(2500)
  for (let i = 0; i < 18; i++) {
    await snap(p, `tour-${String(i).padStart(2, '0')}.png`)
    const next = p.getByRole('button', { name: new RegExp(`^(${T('下一步')}|${T('帮我做')}|${T('帮我坐下')}|${T('完成')})$`) }).last()
    if (!(await next.count())) break
    await next.click(); await p.waitForTimeout(2200)
  }
  await p.context().close()
})

// ——— “我的”：头像、战绩、好友、通知、加到主屏幕；还有加到主屏幕的教程 ———
await step('me', async () => {
  const p = await open(390, 844, { ...login, iphone: true })
  await p.goto(B + '/me/'); await p.waitForTimeout(3000)
  await snap(p, 'me-phone.png')
  await p.evaluate(() => window.dispatchEvent(new Event('open-install-tip')))
  await p.waitForTimeout(1200); await snap(p, 'install.png')
  await p.context().close()
})

await browser.close()
