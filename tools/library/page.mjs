// 开一个无头 Chrome 的页面，能 import 网页里要用 canvas 的代码（web/src/game/shrinkIcons.ts、shrinkLogo.ts）
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
let browser, vite, page

export async function webPage() {
  if (page) return page
  const web = path.join(here, '../../web')
  const { createServer } = await import(pathToFileURL(path.join(web, 'node_modules/vite/dist/node/index.js')).href)
  const { chromium } = createRequire(path.join(here, '../readme-images/'))('playwright-core')
  vite = await (await createServer({ root: web, logLevel: 'error', server: { port: 5199 } })).listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  page = await browser.newPage()
  // 只要这个网址下能 import，不用打开说书人页
  await page.goto(`${vite.resolvedUrls.local[0]}privacy.html`)
  return page
}

export async function closePage() {
  await browser?.close()
  await vite?.close()
}
