// 把 docs/icon/ 里的 SVG 导出成网站要用的 PNG：
//   storyteller.svg → web/public/grimoire/icon.png（1024）、icon-512.png、icon-192.png、favicon.png（64），以及 README 用的圆角 docs/images/icon.png
//   online.svg      → web/public/online/ 下同样的一套
//   maker.svg       → web/public/maker/ 下同样的一套（先用魔典的图标换了底色，图标以后统一重做，2026-12-20）
// 用法：node icons.mjs
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

const root = process.env.ROOT || resolve('../..')
// 直接把 SVG 内容嵌进页面，不依赖从磁盘加载
const svg = (name) => 'data:image/svg+xml;base64,' + readFileSync(resolve(root, 'docs/icon', name)).toString('base64')
const jobs = [
  ['storyteller.svg', 'web/public/grimoire'],
  ['online.svg', 'web/public/online'],
  ['maker.svg', 'web/public/maker'],
]
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const shot = async (src, size, out, radius = 0) => {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
  await page.setContent(`<html><body style="margin:0;background:transparent"><img src="${src}" style="width:${size}px;height:${size}px;display:block;border-radius:${radius}px"></body></html>`)
  await page.waitForTimeout(400)
  await page.screenshot({ path: resolve(root, out), omitBackground: radius > 0 })
  await page.close()
  console.log('ok', out)
}
for (const [name, dir] of jobs) {
  await shot(svg(name), 1024, `${dir}/icon.png`)
  await shot(svg(name), 512, `${dir}/icon-512.png`)
  await shot(svg(name), 192, `${dir}/icon-192.png`)
  await shot(svg(name), 64, `${dir}/favicon.png`)
}
// README 顶上的图标：圆角（大约 22.5%），四角透明
await shot(svg('storyteller.svg'), 512, 'docs/images/icon.png', 115)
await browser.close()
