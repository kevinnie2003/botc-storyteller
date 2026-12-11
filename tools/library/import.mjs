// 把剧本大全（test-assets/剧本JSON/，不提交）导入剧本库。已经有的（角色、能力一模一样）中转会跳过，可以重复跑。
//   node tools/library/import.mjs --dry                           只看会导入什么
//   node tools/library/import.mjs http://localhost:8787 <口令文件>   本地（口令文件里是 relay/.dev.vars 的 ADMIN_TOKEN）
//   node tools/library/import.mjs https://storyteller-relay.storytellerplus.workers.dev relay/.admin-token   线上，先问用户
//   后面加 --only=剧本名,剧本名                                     只导入这几份
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanScript, guessTag, MAX_SCRIPT, scriptKey, scriptSummary } from '../../web/src/game/scriptLibrary.ts'
import { logoFile, logoOf } from './logos.mjs'
import { closePage, webPage } from './page.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '../../test-assets/剧本JSON')
const [base, tokenFile] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const dry = process.argv.includes('--dry')
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',')

/** 不是剧本：角色合集 */
const SKIP = /角色大全/

/** 不导入的旧版（2026-12-10 用户定的：角色名单相同、只有能力文字不同的只留最新版；同名但角色不同的都留着） */
const OLD = new Set([
  '674#三神谜题-华稽.json', // 有 1.11 版
  '#邙山走阴7.5-痴愚.json', // 有 7.5.1
  '#奥法集会-Ember.json', // 有 v1.2.0
  '#逐底竞争-Evin Donohoe.json', // 汀西维尔里那份的能力文字和集石百科现在的一样
  '#觅影寻踪v6.1.0-Narninian&Zaba.json', // 装错了，里面是《大权在握》
])

/** 按文件夹分类（web/src/game/scriptLibrary.ts 的 LIBRARY_TAGS） */
function tagOf(rel) {
  if (/^官方已发行剧本\//.test(rel)) return 'official'
  if (/角色竞赛优胜|^BOTC世界杯|大赛\/|^城市赛|^角色主题竞赛|火乐杯/.test(rel)) return 'prize'
  if (/快速上手/.test(rel)) return 'starter'
  if (/^脏镇|汀西维尔/.test(rel)) return 'small'
  if (/^特别的玩法\/|^节日/.test(rel)) return 'fun'
  if (/^全原创角色剧本\//.test(rel)) return 'custom'
  if (/^(BWG|三神谜题)/.test(rel)) return 'brawl'
  if (/^部分原创角色剧本\//.test(rel)) return 'partial'
  if (/^(万象星启|山雨欲来)/.test(rel)) return 'fresh'
  if (/^海外/.test(rel)) return 'overseas'
  return 'folk'
}

/** 不用的 logo，写 test-assets/剧本logo/ 里的文件名：放错的（拿别的剧本改的，忘了换）、占位图、图上没有剧本名的 */
const BAD_LOGO = new Set([
  '5aa1d62e00bff400', // 探灵鬼录：是双生超新星的
  'b53021b5ae97de82', // 狂乱之宴：写着“自定义剧本”
  'a58d926e6f86efcf', '2cf4d3143c95edf8', // 好几个剧本共用的图标，没有剧本名
  '43a14edee334cc48', '1f322fbc54fbb663', '1bb749f534321744', 'd5e620350cb87d8c', // 寰宇尽头、诡异花园、精选细挑、亡使复初升：专辑封面、风景图、真人照片、卡牌图
  '95072f511d2d2aa8', // 帽子戏法：写的是作者名
  '2518ff81a52292dd', 'a56af01c4166dceb', '777c52ff77191f21', 'a8d88013a74592ab', '556f77958aefca99', // 蛊灵精怪、放飞理想、厄海翻波、厄里斯的种子、圆桌骑士团：只有图没有字
])
/** 很多剧本都写了它，其实只是这一个剧本的 */
const ONLY_LOGO = { fcb930124c9e25f7: '诡丽呈现' }

/** 同一份放在几个文件夹里时，这些分类让给别的 */
const WEAK = ['folk', 'partial', 'fresh', 'brawl', 'overseas']

/** 文件名一般是“编号#剧本名v1.2-作者” */
function fromFile(rel) {
  const base = path.basename(rel, '.json').replace(/[​-‏﻿]/g, '').replace(/ copy$/, '').replace(/^\d*#/, '').trim()
  const i = base.lastIndexOf('-')
  return i > 0 ? { name: base.slice(0, i).trim(), author: base.slice(i + 1).trim() } : { name: base, author: '' }
}

const hanzi = (s) => new Set(s.match(/[一-鿿]/g) ?? [])
/** 直接嵌着的大图标（一张常有十万字）先缩小：用网页导入剧本时的那段代码（web/src/game/shrinkIcons.ts），它要用浏览器的 canvas，开一个无头 Chrome 跑 */
async function shrink(items) {
  if (!items.some?.((x) => [x?.image].flat().some((u) => typeof u === 'string' && u.startsWith('data:') && u.length > 10_000))) return items
  return (await webPage()).evaluate(async (list) => (await import('/src/game/shrinkIcons.ts')).shrinkIcons(list), items)
}

/** logo：剧本里直接嵌着的缩小，写网址的用 logos.mjs 下好的那份 */
async function logoFor(raw, name) {
  const own = [raw.find((x) => x?.id === '_meta')?.logo].flat()[0]
  if (typeof own === 'string' && own.startsWith('data:')) return (await webPage()).evaluate(async (u) => (await import('/src/game/shrinkLogo.ts')).shrinkLogo(u), own)
  const url = logoOf(raw)
  if (!url || !fs.existsSync(logoFile(url))) return ''
  const id = path.basename(logoFile(url), '.webp')
  if (BAD_LOGO.has(id) || (ONLY_LOGO[id] && !name.includes(ONLY_LOGO[id]))) return ''
  return `data:image/webp;base64,${fs.readFileSync(logoFile(url)).toString('base64')}`
}

const scripts = [], seen = new Map(), notes = []
const files = fs.readdirSync(root, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.json')).sort()
for (const rel of files) {
  if (SKIP.test(rel)) { notes.push(`不是剧本：${rel}`); continue }
  if (OLD.has(path.basename(rel))) { notes.push(`旧版：${rel}`); continue }
  let raw
  try { raw = JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8').replace(/^﻿/, '')) } catch { notes.push(`读不了：${rel}`); continue }
  const meta = raw.find?.((x) => x?.id === '_meta') ?? {}
  const file = fromFile(rel)
  let renamed = false
  let name = String(meta.name ?? '').replace(/^#/, '').trim()
  if (name === '混归故里') name = '魂归故里' // 剧本里打错了字，文件名是对的
  // 没写名字、写的是工具默认的名字，或者和文件名一个字都对不上（拿别的剧本改的忘了改名）：用文件名
  const a = hanzi(name), b = hanzi(file.name)
  if (!name || name === 'New Edition' || (b.size > 1 && a.size > 1 && ![...a].some((c) => b.has(c)))) {
    if (name && name !== 'New Edition') notes.push(`改名：${name} → ${file.name}（${rel}）`)
    renamed = !!name && name !== 'New Edition'
    name = file.name
  }
  const author = String(meta.author ?? '').trim() || file.author || (tagOf(rel) === 'official' ? 'The Pandemonium Institute' : '')
  const items = cleanScript(await shrink(raw), name, author)
  if (JSON.stringify(items).length > MAX_SCRIPT) { notes.push(`太大：${rel}`); continue }
  const key = scriptKey(items) || rel
  const tag = tagOf(rel)
  if (seen.has(key)) {
    const first = seen.get(key)
    if (WEAK.includes(first.tag) && (first.tag === 'folk' || !WEAK.includes(tag))) first.tag = tag
    // 内容一样的另一份文件名和剧本名对得上：那一份才是对的
    if (first.renamed && !renamed) { first.name = name; first.author = author; first.items = items; first.logo = await logoFor(raw, name); first.renamed = false }
    else if (!first.logo) first.logo = await logoFor(raw, name)
    continue
  }
  const s = { name, author, tag, items, logo: await logoFor(raw, name), renamed, loose: !rel.includes('/') || rel.startsWith('待整理') }
  seen.set(key, s)
  scripts.push(s)
}
await closePage()
// 没放进文件夹的、“待整理”的：和上传剧本一样按角色猜
const rolesOf = new Map(scripts.map((s) => [s, scriptSummary(s.items).roles]))
for (const s of scripts) if (s.tag === 'folk' && s.loose) s.tag = guessTag(rolesOf.get(s), scripts.filter((o) => o !== s).map((o) => ({ roles: rolesOf.get(o) })))
const count = {}
for (const s of scripts) count[s.tag] = (count[s.tag] ?? 0) + 1
console.log(`${files.length} 个文件，${scripts.length} 个不一样的剧本`, count)
for (const n of notes) console.log(n)
if (dry || !base) process.exit(0)

const token = fs.readFileSync(tokenFile, 'utf8').trim().replace(/^ADMIN_TOKEN=/, '')
let added = 0, existed = 0, failed = 0
const chosen = only ? scripts.filter((s) => only.includes(s.name)) : scripts
if (only) console.log('只导入：', chosen.map((s) => `${s.name}（${s.author}，${s.tag}${s.logo ? '，有 logo' : ''}）`))
for (let i = 0; i < chosen.length; i += 20) {
  const part = chosen.slice(i, i + 20).map(({ renamed: _, loose: __, ...s }) => s)
  const res = await fetch(`${base.replace(/\/$/, '')}/admin/library`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ scripts: part }),
  })
  if (!res.ok) { console.error(`第 ${i + 1} 份开始的一批没有导入：${res.status} ${await res.text()}`); process.exit(1) }
  ;(await res.json()).forEach((r, j) => { if (r.error) { failed++; console.log(`没有导入 ${part[j].name}：${r.error}`) } else if (r.exists) existed++; else added++ })
}
console.log(`导入 ${added} 份，已经有的 ${existed} 份，失败 ${failed} 份`)
