// 回归测试：用浏览器真的点界面走一整局，最后把存档（去掉时间、编号这些每次都不一样的）写成 JSON。
// 重写代码前先跑一次存成基准，改完再跑一次，两份应该一模一样：
//   cd web && npx vite --port 5190 --strictPort      （另开一个干净的开发服务器）
//   node tools/regress/flow.cjs base.json            （改之前）
//   node tools/regress/flow.cjs after.json && diff base.json after.json
// FLOW=setup 跑配版的另一条路，FLOW=reserve 跑提前定角色（steps-setup.cjs），FLOW=tags 点标签菜单、全局标签、死活、撤销、加减人。SHOTS=<目录> 每一步截一张图，改界面时拿来对比。
// 随机数固定了种子，所以“一键随机发”每次发的都一样。需要 playwright（tools/readme-images 里装过的那份就行）。
const { chromium, devices } = require('playwright')
const fs = require('fs')
const path = require('path')

const OUT = process.argv[2] || 'regress.json'
const WEB = process.env.WEB || 'http://localhost:5190'
const SHOTS = process.env.SHOTS // 设了就在每一步之后截图到这个目录
const BOARD = ['小恶魔', '投毒者', '管家', '洗衣妇', '占卜师', '共情者', '送葬者', '僧侣']

let page
let stepNo = 0

/** 屏幕上真的看得见的第 n 个匹配（滚动容器收起来的、display:none 的不算） */
async function visible(loc, n = 0, last = false, minY = -1e9) {
  const vis = await loc.evaluateAll((es, minY) => es.map((e) => {
    const r = e.getBoundingClientRect()
    if (!r.width || !r.height || r.top < minY) return false
    for (let x = e.parentElement; x; x = x.parentElement) {
      const cs = getComputedStyle(x)
      if (cs.display === 'none' || cs.visibility === 'hidden') return false
      if (/(auto|scroll|hidden)/.test(cs.overflowY) && x.clientHeight < 4) return false
    }
    // 在最上面（没被弹出页盖住）的排前面
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return hit && (e.contains(hit) || hit.contains(e)) ? 2 : 1
  }), minY)
  const top = vis.map((v, i) => (v === 2 ? i : -1)).filter((i) => i >= 0)
  const ok = top.length ? top : vis.map((v, i) => (v ? i : -1)).filter((i) => i >= 0)
  if (ok.length === 0) throw new Error('看不见')
  return loc.nth(last ? ok[ok.length - 1] : ok[n] ?? ok[0])
}

/** 点一下：先滚到能点的地方（顶栏、底栏不挡） */
async function tap(what, opts = {}) {
  const loc = typeof what === 'string'
    ? (opts.button ? page.getByRole('button', { name: what, exact: opts.exact ?? true }) : page.getByText(what, { exact: opts.exact ?? true }))
    : what
  await loc.first().waitFor({ state: 'attached', timeout: 6000 })
  const el = await visible(loc, opts.nth ?? 0, opts.last, opts.minY)
  for (let k = 0; k < 12; k++) {
    const bb = await el.boundingBox()
    const [top, bottom] = opts.zone ?? [opts.minY ?? opts.top ?? 90, opts.bottom ?? (opts.minY != null ? 500 : 560)]
    if (bb && bb.y > top && bb.y + bb.height < bottom) break
    const at = opts.zone || opts.minY != null ? (top + bottom) / 2 : 330
    await page.mouse.move(195, at); await page.mouse.wheel(0, bb ? bb.y - at : 200); await page.waitForTimeout(200)
  }
  await el.click({ timeout: 4000 })
  await page.waitForTimeout(opts.wait ?? 500)
  stepNo++
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${String(stepNo).padStart(3, '0')}.png`) })
}
const tour = (name) => page.locator(`[data-tour="${name}"]`)
const plus = (seat) => page.getByRole('button', { name: '加标记' }).nth(seat)

/** 存档里每次都不一样的值去掉：时间、编号 */
function normalize(v) {
  if (Array.isArray(v)) return v.map(normalize)
  if (v && typeof v === 'object') {
    const o = {}
    for (const k of Object.keys(v).sort()) {
      if (/^(timestamp|startedAt|endedAt|savedAt|gameID|id|uuid|at|time)$/.test(k)) continue
      o[k] = normalize(v[k])
    }
    return o
  }
  return v
}

;(async () => {
  const browser = await chromium.launch()
  // IPAD=1 用 iPad 横屏的大小（只拿来截图看排版，点击位置按手机写的流程不一定对得上）
  const ctx = await browser.newContext(process.env.IPAD ? { viewport: { width: 1180, height: 820 }, hasTouch: true, deviceScaleFactor: 1 } : { ...devices['iPhone 14 Pro'], deviceScaleFactor: 1 })
  await ctx.addInitScript(() => {
    let s = 12345
    Math.random = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648 }
    if (!sessionStorage.getItem('regress')) {
      sessionStorage.setItem('regress', '1')
      localStorage.clear()
      localStorage.setItem('settings.defaultPlayerCount', '8')
      localStorage.setItem('tutorial.seen', 'true')
      localStorage.setItem('settings.confirmDeath', 'false')
    }
  })
  page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(WEB + '/grimoire/?stay'); await page.waitForTimeout(1500)
  await page.evaluate(async () => {
    const nav = await import('/src/nav.ts')
    const json = await (await fetch('/grimoire/demo-trouble-brewing.json')).json()
    nav.useNav.setState({ playJSON: json, loadLast: false, viewNumber: 1, demo: false })
  })
  await page.waitForTimeout(2000)

  const steps = require(process.env.FLOW ? `./steps-${process.env.FLOW}.cjs` : './steps.cjs')
  try {
    await steps({ page, tap, tour, plus, board: BOARD })
  } catch (e) {
    await page.screenshot({ path: OUT.replace(/\.json$/, '') + '-fail.png' })
    console.log('FAIL at step', stepNo, e.message.split('\n')[0])
    await browser.close(); process.exit(1)
  }
  if (process.env.PROBE) {
    const btns = await page.evaluate(() => [...document.querySelectorAll('button,[role=button]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight }).map((e) => (e.getAttribute('aria-label') || e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30) + (e.dataset.tour ? '#' + e.dataset.tour : '')).filter(Boolean))
    console.log(btns.join(' | '))
    await page.screenshot({ path: process.env.PROBE })
  }
  const save = await page.evaluate(async () => (await import('/src/game/persistence.ts')).makeSaveData())
  fs.writeFileSync(OUT, JSON.stringify({ errors, save: normalize(save) }, null, 1))
  console.log('ok', stepNo, 'steps,', errors.length, 'page errors →', OUT)
  await browser.close()
})()
