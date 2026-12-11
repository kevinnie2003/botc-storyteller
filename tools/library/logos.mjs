// 把剧本大全里写的 logo 网址下载下来，裁掉空边、缩小，存到 test-assets/剧本logo/（不提交），import.mjs 导入时带上。
// 很多图床的图会失效，所以存一份。下过的不再下，--retry 重试以前没下到的
//   node tools/library/logos.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { closePage, webPage } from './page.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '../../test-assets/剧本JSON'), out = path.join(here, '../../test-assets/剧本logo')
export const logoFile = (url) => path.join(out, `${createHash('sha1').update(url).digest('hex').slice(0, 16)}.webp`)
export const logoOf = (raw) => { const l = [raw.find?.((x) => x?.id === '_meta')?.logo].flat()[0]; return typeof l === 'string' && /^https?:\/\//.test(l.trim()) ? l.trim() : '' }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(out, { recursive: true })
  const failedFile = path.join(out, '没下到.json')
  const failed = fs.existsSync(failedFile) && !process.argv.includes('--retry') ? JSON.parse(fs.readFileSync(failedFile, 'utf8')) : {}
  const urls = new Set()
  for (const f of fs.readdirSync(root, { recursive: true }).filter((x) => x.endsWith('.json'))) {
    try { const u = logoOf(JSON.parse(fs.readFileSync(path.join(root, f), 'utf8').replace(/^﻿/, ''))); if (u) urls.add(u) } catch { /* 坏文件 */ }
  }
  const todo = [...urls].filter((u) => !fs.existsSync(logoFile(u)) && !failed[u])
  console.log(`${urls.size} 个网址，要下 ${todo.length} 个`)
  const page = await webPage()
  const one = async (url) => {
    for (let i = 0; i < 2; i++) {
      try {
        const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36', Accept: 'image/*,*/*' }, signal: AbortSignal.timeout(30_000) })
        if (res.status === 404 || res.status === 403 || res.status === 410) return `${res.status}`
        const type = res.headers.get('content-type') ?? '', buf = Buffer.from(await res.arrayBuffer())
        if (!res.ok || !/^image\//.test(type) || buf.length > 20_000_000) { if (i) return `${res.status} ${type}`; continue }
        const small = await page.evaluate(async (u) => (await import('/src/game/shrinkLogo.ts')).shrinkLogo(u), `data:${type.split(';')[0]};base64,${buf.toString('base64')}`)
        if (!small) return '读不出来'
        fs.writeFileSync(logoFile(url), Buffer.from(small.split(',')[1], 'base64'))
        return ''
      } catch (e) { if (i) return String(e.cause?.code ?? e.name) }
    }
    return '下不到'
  }
  let next = 0
  await Promise.all(Array.from({ length: 8 }, async () => { while (next < todo.length) { const u = todo[next++]; const why = await one(u); if (why) failed[u] = why } }))
  await closePage()
  fs.writeFileSync(failedFile, JSON.stringify(failed, null, 1))
  const why = {}; for (const w of Object.values(failed)) why[w] = (why[w] ?? 0) + 1
  const files = fs.readdirSync(out).filter((f) => f.endsWith('.webp'))
  console.log(`有 ${files.length} 个，共 ${(files.reduce((n, f) => n + fs.statSync(path.join(out, f)).size, 0) / 1e6).toFixed(1)} MB；没下到`, why)
}
