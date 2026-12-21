// App 的图标和启动图，和网站用同一个源文件 docs/icon/h-site.svg（全站只有这一个图标）。
// 用法：node app/scripts/icons.mjs（用 tools/readme-images 装好的 playwright-core 和本机的 Chrome 画）
// iOS：AppIcon 1024（不能透明）、启动图 2732 见方；安卓：各尺寸的 ic_launcher、圆形、自适应图标的前景、启动图
import { resolve } from 'node:path'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'

const root = resolve(import.meta.dirname, '..', '..')
const require = createRequire(resolve(root, 'tools/readme-images/package.json'))
const { chromium } = require('playwright-core')

const source = readFileSync(resolve(root, 'docs/icon/h-site.svg'), 'utf8')
const BG = '<rect width="1024" height="1024" fill="url(#bg)"/>'
if (!source.includes(BG)) throw new Error('h-site.svg 里没有找到铺满的底色')
// 安卓自适应图标：前景只放表盘（透明底），系统只保证中间 66/108 看得见，所以缩小；底色单独给（values/ic_launcher_background.xml）
const foreground = source.replace(BG, '<g transform="translate(512 512) scale(.62) translate(-512 -512)">').replace(/<\/svg>\s*$/, '</g></svg>')
const data = (svg) => 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')

/** 页面的底色（web/src/theme.css 的 --mainbg），启动图用它，和网页一打开的颜色接得上 */
const LIGHT = '#efe8e6'

const browser = await chromium.launch({ channel: 'chrome', headless: true })
async function shot(html, w, h, out, transparent = false) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
  await page.setContent(`<html><body style="margin:0;width:${w}px;height:${h}px;overflow:hidden;background:${transparent ? 'transparent' : LIGHT}">${html}</body></html>`)
  await page.waitForTimeout(300)
  await page.screenshot({ path: out, omitBackground: transparent })
  await page.close()
  console.log('ok', out.replace(root + '/', ''))
}
const img = (svg, size, radius = 0) => `<img src="${data(svg)}" style="width:${size}px;height:${size}px;display:block;border-radius:${radius}">`
/** 启动图：底色上一个圆角图标，和网页加载时 index.html 里的 logo 一样大小比例 */
const splash = (w, h) => `<div style="width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center">${img(source, Math.round(Math.min(w, h) * 0.22), '22.5%')}</div>`

// iOS
const ios = resolve(root, 'app/ios/App/App/Assets.xcassets')
await shot(img(source, 1024), 1024, 1024, resolve(ios, 'AppIcon.appiconset/AppIcon-512@2x.png'))
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  // 2732 见方，手机上按比例铺满、裁掉两边，图标要按短边算：这里按 1290 宽的手机屏幕定大小
  await shot(`<div style="width:2732px;height:2732px;display:flex;align-items:center;justify-content:center">${img(source, 300, '22.5%')}</div>`, 2732, 2732, resolve(ios, 'Splash.imageset', f))
}

// 安卓
const res = resolve(root, 'app/android/app/src/main/res')
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
for (const [d, k] of Object.entries(dens)) {
  const dir = resolve(res, `mipmap-${d}`)
  await shot(img(source, 48 * k, '18%'), 48 * k, 48 * k, resolve(dir, 'ic_launcher.png'), true)
  await shot(img(source, 48 * k, '50%'), 48 * k, 48 * k, resolve(dir, 'ic_launcher_round.png'), true)
  await shot(img(foreground, 108 * k), 108 * k, 108 * k, resolve(dir, 'ic_launcher_foreground.png'), true)
}
for (const dir of readdirSync(res).filter((d) => d.startsWith('drawable'))) {
  const file = resolve(res, dir, 'splash.png')
  if (!existsSync(file)) continue
  // 照原来那张的大小重画（PNG 头里第 16 字节起是宽和高）
  const head = readFileSync(file)
  const w = head.readUInt32BE(16)
  const h = head.readUInt32BE(20)
  await shot(splash(w, h), w, h, file)
}
await browser.close()
