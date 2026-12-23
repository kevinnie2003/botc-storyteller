// 逐个访问剧本库里角色图标的网址，打不开的记进 relay/src/deadIcons.json，角色总表（web/src/game/roleCatalog.ts）挑图标时跳过。
// 图床会陆续失效，加了一批剧本以后重跑一次，再部署中转：
//   node tools/library/icons.mjs [http://localhost:8787]      不写就读线上的剧本库（只读）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const api = process.argv[2] ?? 'https://api.tridentbotc.com'
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../relay/src/deadIcons.json')
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36'

/** 同时跑 n 个 */
async function pool(list, n, run) {
  const todo = [...list]
  await Promise.all(Array.from({ length: n }, async () => { while (todo.length) await run(todo.shift()) }))
}
/** 看开头几个字节是不是图片：有的图床失效了也回 200，给的是网页 */
const isImage = (b) => {
  const head = Buffer.from(b.subarray(0, 300)), s = head.toString('latin1')
  return s.startsWith('\x89PNG') || s.startsWith('\xff\xd8\xff') || s.startsWith('GIF8') || (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') || s.slice(4, 12) === 'ftypavif' || s.startsWith('BM') || /<svg|<\?xml/i.test(s)
}
async function once(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'image/*,*/*' }, signal: AbortSignal.timeout(12_000) })
    if (!res.ok) { await res.body?.cancel(); return `${res.status}` }
    const reader = res.body.getReader(), { value } = await reader.read()
    await reader.cancel()
    return value && isImage(value) ? '' : `不是图片 ${res.headers.get('content-type')}`
  } catch (e) { return String(e.cause?.code ?? e.name) }
}

const { list } = await (await fetch(`${api}/library`)).json()
const urls = new Set()
await pool(list.map((x) => x.id), 8, async (id) => {
  const got = await (await fetch(`${api}/library/${id}`)).json()
  for (const x of got.items ?? got) for (const u of [x?.image].flat()) if (typeof u === 'string' && /^https?:\/\//i.test(u)) urls.add(u)
})
const byHost = new Map()
for (const u of urls) { let h = ''; try { h = new URL(u).host } catch { /* 网址写坏了 */ } byHost.set(h, [...(byHost.get(h) ?? []), u]) }
console.log(`${list.length} 份剧本，${urls.size} 个网址，${byHost.size} 个图床`)
const dead = {}
// 每家图床最多同时 8 个，免得被当成攻击；没打开的隔一会儿再试一次
await Promise.all([...byHost].map(async ([, us]) => {
  const bad = []
  await pool(us, 8, async (u) => { const why = await once(u); if (why) bad.push([u, why]) })
  // 整家都连不上的不用挨个重试
  const down = us.length > 20 && bad.length === us.length
  await pool(bad, 4, async ([u, why]) => { const again = /^4(04|10|03)$/.test(why) || down ? why : await once(u); if (again) dead[u] = again })
}))
const n = {}
for (const [u, why] of Object.entries(dead)) { const k = `${u.split('/')[2]} ${why}`; n[k] = (n[k] ?? 0) + 1 }
console.log(`打不开的 ${Object.keys(dead).length} 个`)
for (const [k, c] of Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(' ', c, k)
fs.writeFileSync(out, `${JSON.stringify(Object.keys(dead).sort(), null, 0)}\n`)
console.log(`写进 ${out}，${Math.round(fs.statSync(out).size / 1024)} KB`)
