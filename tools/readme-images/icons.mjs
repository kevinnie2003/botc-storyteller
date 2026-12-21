// 把 docs/icon/h-site.svg 导出成网站要用的 PNG，全站只有这一个图标（2026-12-21 换成投票选的银月钟面金红）：
//   web/public/icon-192.png、icon-512.png（manifest、页面左上角、通知、分享图）、icon-maskable-512.png（安卓，图案缩小一圈，裁成圆的也不缺边）、
//   apple-touch-icon.png（180，iPhone 主屏幕）、favicon.png（64），以及 README 用的圆角 docs/images/icon.png
// 用法：node icons.mjs
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

const root = process.env.ROOT || resolve('../..')
const source = readFileSync(resolve(root, 'docs/icon/h-site.svg'), 'utf8')
// 安卓会把图标裁成圆的、圆角的，只保证中间八成看得见：底色铺满，表盘缩小
const BG = '<rect width="1024" height="1024" fill="url(#bg)"/>'
if (!source.includes(BG)) throw new Error('h-site.svg 里没有找到铺满的底色，maskable 图标要重新对一下')
const maskable = source.replace(BG, `${BG}<g transform="translate(512 512) scale(.9) translate(-512 -512)">`).replace(/<\/svg>\s*$/, '</g></svg>')
// 直接把 SVG 内容嵌进页面，不依赖从磁盘加载
const data = (svg) => 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const shot = async (svg, size, out, radius = 0) => {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
  await page.setContent(`<html><body style="margin:0;background:transparent"><img src="${data(svg)}" style="width:${size}px;height:${size}px;display:block;border-radius:${radius}px"></body></html>`)
  await page.waitForTimeout(400)
  await page.screenshot({ path: resolve(root, out), omitBackground: radius > 0 })
  await page.close()
  console.log('ok', out)
}
await shot(source, 512, 'web/public/icon-512.png')
await shot(source, 192, 'web/public/icon-192.png')
await shot(source, 180, 'web/public/apple-touch-icon.png')
await shot(source, 64, 'web/public/favicon.png')
await shot(maskable, 512, 'web/public/icon-maskable-512.png')
// README 顶上的图标：圆角（大约 22.5%），四角透明
await shot(source, 512, 'docs/images/icon.png', 115)
await browser.close()
