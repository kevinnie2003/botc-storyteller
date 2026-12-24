// 把剧本大全（test-assets/剧本JSON/，不提交）导入剧本库。已经有的（角色、能力一模一样）中转只更新特点，可以重复跑。
//   node tools/library/import.mjs --dry                           只看会导入什么
//   node tools/library/import.mjs http://localhost:8787 <口令文件>   本地（口令文件里是 relay/.dev.vars 的 ADMIN_TOKEN）
//   node tools/library/import.mjs https://storyteller-relay.storytellerplus.workers.dev relay/.admin-token   线上，先问用户
//   后面加 --only=剧本名,剧本名                                     只导入这几份
//   后面加 --prune                                                库里已经换了新版、改了名字或作者的换成现在的（编号不变，收藏、开过几局都留着），剧本大全里没有了的删掉（上传的不动；加 --dry 只列出来）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanScript, MAX_SCRIPT, scriptKey } from '../../web/src/game/scriptLibrary.ts'
import { logoFile, logoOf } from './logos.mjs'
import { closePage, webPage } from './page.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '../../test-assets/剧本JSON')
const [base, tokenFile] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const dry = process.argv.includes('--dry')
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',')

/** 不是剧本：角色合集。旧版/ 里是后来有了新版、换下来的 */
const SKIP = /角色大全|^旧版\//

/** 不导入的旧版（2026-12-10 用户定的：角色名单相同、只有能力文字不同的、只改了一两个角色的只留最新版；改得多的、分不出新旧的都留着） */
const OLD = new Set([
  '674#三神谜题-华稽.json', // 有 1.11 版
  '#邙山走阴7.5-痴愚.json', // 有 7.5.1
  '#奥法集会-Ember.json', // 有 v1.2.0
  '#逐底竞争-Evin Donohoe.json', // 汀西维尔里那份的能力文字和集石百科现在的一样
  '#觅影寻踪v6.1.0-Narninian&Zaba.json', // 装错了，里面是《大权在握》
  // 2026-12-10 用户定的：只改了一两个角色或者能力文字的，留新版
  '#一杯苦酒-提线政客.json', // 有 671# 那份，游歌者的写法和奥德赛定版一样
  '#超越世界线-灰烬.json', // 有 667# 那份
  '775#万圣访客-熊猫能能&性感.json', // 有 2026-12 群里的
  '#倒果为因-果染.json', // 有刘中奇&果染那份
  '创世纪v4.json', // 有 v5
  '#宿脑谜团-OJ.json', // 博物馆的图和汀西维尔那份一样
  '#张冠李戴.json', // 有 196# 那份，多了村夫
  '#心理博弈X-Habby.json', // 有 XI
  '#心理博弈v9.0.0-Habby.json', // 有 XI
  '#暗潮之下-摸鱼学徒.json', // 有时新那份
  '法不责众V3.3.json', // 有 1142# 那份
  '1111#诺毒蔓延-思绪云骞.json', // 有 2026-12 群里的
  '#确有神临-张顺风.json', // 有 2026-10-30 的
  '#美愿成真-海雾（待补充）.json', // 有 851# 那份
  '#身份危机-Richard Black.json', // 有 2026-12 群里的
  '#银河漫步.json', // 有 v2.2.0
  '颠倒黑白.json', // 有最终版
  '颠倒黑白 (1) (1).json', // 有最终版
  // 改得多一些，用户点名只留新版的（横行霸道、一出好戏、短兵相接、初出茅庐、钓蛮任性两份都留）
  '#瞒天过海v8.json', // 有 v9
  '#三神谜题-华稽.json', // 有 1.11 版
  '#心理博弈v8.0.0.json', // 有 XI
  '#夜行者-段时.json', // 有 v2
  // 对着 B 站钟楼剧本博物馆最新的图定的
  '#前因后果-一顆蘋果&果染.json', // 2025-05-29 酒鬼换成酒保
  '#果皇登基-刘中奇.json', // 2025-04-29 换了三个角色，叫果帝登基
  '#恶魔学院v2.2-会飞的小熊.json', // 669# 那份和 V2.4.4 的图一样
  '塞下风声.json', // 2026-11-24 换了三个角色
  '大时代-洛清.json', // 2026-11-19 改了从夯到拉
  '1139#森中狍-狍子.json', // 漏了帕克和红唇女郎
  '#恶魔谜城v7.json', // 有 v9
  '#王车易位-认出无害（苏州染社群）.json', // 另一份和图一样
  '#骑士对决-太一.json', // 就是《圆桌骑士团》
  // 网盘里不是剧本的
  '1016#扎克伯格-小灰灰（无立场）.json', // 只有一个角色
])

/** 剧本里写错、写着旧版本号的名字 */
const NAMES = { 混归故里: '魂归故里', 果皇登基: '果帝登基', '恶魔学院V2.0': '恶魔学院',
  腥锋血羽: '腥风血羽', 暗渡陈仓: '暗度陈仓', 冥灯望园: '冥灯墓园', 梅伊阁诗人: '梅姨阁诗人', 探灵鬼录: '探灵诡录', '魔法祭奠(重制版)': '魔法祭典', 汀西维尓革命: '汀西维尔革命', 交换人生最新版: '交换人生', 飞跃疯人院: '飞越疯人院', 窥夜之境: '窥夜之镜', '魔法祭奠重制版The Wizards Meet Rework': '魔法祭典', 恶魔迷城: '恶魔谜城', '疯 哑 急': '疯哑急' }

/** 有什么特点，按文件夹认（web/src/game/scriptLibrary.ts 的 LIBRARY_TAGS），可以有几个。用了哪一套角色不用管，网页自己认 */
const TAGS = [
  ['official', /^官方已发行剧本\//],
  ['prize', /角色竞赛优胜|^BOTC世界杯|大赛\/|^城市赛|^角色主题竞赛|火乐杯/],
  ['starter', /快速上手剧本|博物馆推荐/],
  ['small', /^脏镇|^汀西维尔|\/汀西维尔\//],
  ['festival', /^节日/],
  ['fun', /^特别的玩法\//],
  ['brawl', /^(BWG|三神谜题)|880#夜行者/],
]
const tagsOf = (rel) => TAGS.filter(([, re]) => re.test(rel)).map(([tag]) => tag)

/** 不用的 logo，写 test-assets/剧本logo/ 里的文件名：放错的（拿别的剧本改的，忘了换）、占位图、图上没有剧本名的 */
const BAD_LOGO = new Set([
  '5aa1d62e00bff400', // 探灵鬼录：是双生超新星的
  'b53021b5ae97de82', // 狂乱之宴：写着“自定义剧本”
  'a58d926e6f86efcf', '2cf4d3143c95edf8', // 好几个剧本共用的图标，没有剧本名
  '43a14edee334cc48', '1f322fbc54fbb663', '1bb749f534321744', 'd5e620350cb87d8c', // 寰宇尽头、诡异花园、精选细挑、亡使复初升：专辑封面、风景图、真人照片、卡牌图
  '95072f511d2d2aa8', // 帽子戏法：写的是作者名
  '2518ff81a52292dd', 'a56af01c4166dceb', '777c52ff77191f21', 'a8d88013a74592ab', '556f77958aefca99', // 蛊灵精怪、放飞理想、厄海翻波、厄里斯的种子、圆桌骑士团：只有图没有字
])
/** 别的剧本也写了它，其实只是这一个剧本的 */
const ONLY_LOGO = { fcb930124c9e25f7: '诡丽呈现', '4698430e76e7298d': '暗流涌动', e61c6e8ab5e4cdca: '海妖之怒', '628212be0a02426b': '众生可弈' }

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
  if (SKIP.test(rel)) { notes.push(`不导入：${rel}`); continue }
  if (OLD.has(path.basename(rel))) { notes.push(`旧版：${rel}`); continue }
  let raw
  try { raw = JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8').replace(/^﻿/, '')) } catch { notes.push(`读不了：${rel}`); continue }
  const meta = raw.find?.((x) => x?.id === '_meta') ?? {}
  const file = fromFile(rel)
  let renamed = false
  const written = String(meta.author ?? '').replace('【作者】', '').trim()
  let name = String(meta.name ?? '').replace(/[\u200B-\u200F\uFEFF]/g, '').replace(/^#/, '').trim()
  // 名字后面带着“-作者”的去掉
  for (const who of [written, file.author]) if (who && name.toLowerCase().endsWith(`-${who.toLowerCase()}`)) name = name.slice(0, -who.length - 1).trim()
  name = NAMES[name] ?? name
  // 没写名字、写的是工具默认的名字，或者和文件名一个字都对不上（拿别的剧本改的忘了改名）：用文件名
  const a = hanzi(name), b = hanzi(file.name)
  if (!name || name === 'New Edition' || (b.size > 1 && a.size > 1 && ![...a].some((c) => b.has(c)))) {
    if (name && name !== 'New Edition') notes.push(`改名：${name} → ${file.name}（${rel}）`)
    renamed = !!name && name !== 'New Edition'
    name = file.name
  }
  const author = written || file.author || (tagsOf(rel).includes('official') ? 'The Pandemonium Institute' : '')
  const items = cleanScript(await shrink(raw), name, author)
  if (JSON.stringify(items).length > MAX_SCRIPT) { notes.push(`太大：${rel}`); continue }
  const key = scriptKey(items) || rel
  const tags = tagsOf(rel)
  if (seen.has(key)) {
    const first = seen.get(key)
    first.tags = [...new Set([...first.tags, ...tags])]
    // 内容一样的另一份文件名和剧本名对得上：那一份才是对的
    if (first.renamed && !renamed) { first.name = name; first.author = author; first.items = items; first.logo = await logoFor(raw, name); first.renamed = false }
    else if (!first.logo) first.logo = await logoFor(raw, name)
    continue
  }
  const s = { name, author, tags, items, logo: await logoFor(raw, name), renamed }
  seen.set(key, s)
  scripts.push(s)
}
await closePage()
const count = {}
for (const s of scripts) for (const tag of s.tags.length ? s.tags : ['没有特点']) count[tag] = (count[tag] ?? 0) + 1
console.log(`${files.length} 个文件，${scripts.length} 个不一样的剧本`, count)
for (const n of notes) console.log(n)
if (!base) process.exit(0)

const api = base.replace(/\/$/, '')
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/** 传奇角色、特殊规则、相克、夜晚顺序（scriptKey 只比玩家的角色和能力，不比这些） */
const extras = (items) => items.filter((x) => x?.id !== '_meta').map((x) => (x?.name ? `${x.name}:${String(x.ability ?? '').replace(/\s/g, '')}:${Number(x.firstNight) || 0}:${Number(x.otherNight) || 0}${(x.jinxes ?? []).map((j) => `:${j.id}=${j.reason}`).sort().join('')}` : JSON.stringify(x))).sort().join('\n')
/** 库里有、和剧本大全里不一样的（换了新版，或者名字、作者改了）。对得上现在哪一份的换内容（记下编号 s.id，导入时带上），对不上的才删：删了收藏、开过几局就没了 */
async function stale() {
  const { list } = await (await fetch(`${api}/library`)).json()
  const out = [], changed = [], lost = [], kept = new Set()
  const mine = list.filter((e) => !e.uploaded)
  for (let i = 0; i < mine.length; i += 10) {
    await Promise.all(mine.slice(i, i + 10).map(async (e) => {
      const res = await fetch(`${api}/library/${e.id}`)
      if (!res.ok) throw new Error(`读不了 ${e.name}：${res.status}`)
      const items = await res.json()
      const now = seen.get(scriptKey(items))
      if (!now) { lost.push(e); return }
      kept.add(now)
      if (extras(now.items) !== extras(items) || !same([e.name, e.author ?? ''], [now.name, now.author])) { now.id = e.id; changed.push([e, now]) }
    }))
  }
  // 角色、能力变了的：名字和作者一样、现在库里还没有的那一份；作者写法变了的认名字，换了版本号的认去掉版本号的名字，都只有一份时才算
  const free = scripts.filter((s) => !kept.has(s))
  const bare = (name) => name.replace(/\s*v?\d+(\.\d+)*$/i, '') // 去掉末尾的版本号
  const only1 = (xs) => (xs.length === 1 ? xs[0] : undefined)
  for (const sameAs of [(s, e) => s.name === e.name && s.author === (e.author ?? ''), (s, e) => s.name === e.name, (s, e) => bare(s.name) === bare(e.name) && s.author === (e.author ?? '')]) {
    for (const e of [...lost]) {
      const now = only1(free.filter((s) => !s.id && sameAs(s, e)))
      if (!now || lost.filter((x) => sameAs(now, x)).length !== 1) continue
      now.id = e.id; changed.push([e, now]); lost.splice(lost.indexOf(e), 1)
    }
  }
  for (const [e, now] of changed) console.log(`换内容：${e.name} / ${e.author}${e.name === now.name && (e.author ?? '') === now.author ? '' : ` → ${now.name} / ${now.author}`}`)
  if (changed.length) console.log(`要换内容 ${changed.length} 份`)
  for (const e of lost) out.push([e, '剧本大全里没有了'])
  if (out.length > mine.length / 4) throw new Error(`要删 ${out.length} 份，太多了，先查一下是不是剧本大全没读全`)
  return out
}
const old = process.argv.includes('--prune') ? await stale() : []
for (const [e, why] of old) console.log(`删掉：${e.name} / ${e.author}，${why}，开过 ${e.plays ?? 0} 局`)
if (old.length) console.log(`要删 ${old.length} 份`)
if (dry) process.exit(0)

const token = fs.readFileSync(tokenFile, 'utf8').trim().replace(/^ADMIN_TOKEN=/, '')
for (const [e] of old) {
  const res = await fetch(`${api}/admin/library/${e.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) { console.error(`没删掉 ${e.name}：${res.status}`); process.exit(1) }
}
let added = 0, existed = 0, changed = 0, failed = 0
const chosen = only ? scripts.filter((s) => only.includes(s.name)) : scripts
if (only) console.log('只导入：', chosen.map((s) => `${s.name}（${s.author}，${s.tags.join('、')}${s.logo ? '，有 logo' : ''}）`))
for (let i = 0; i < chosen.length; i += 20) {
  const part = chosen.slice(i, i + 20).map(({ renamed: _, ...s }) => s)
  const res = await fetch(`${api}/admin/library`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ scripts: part }),
  })
  if (!res.ok) { console.error(`第 ${i + 1} 份开始的一批没有导入：${res.status} ${await res.text()}`); process.exit(1) }
  ;(await res.json()).forEach((r, j) => { if (r.error) { failed++; console.log(`没有导入 ${part[j].name}：${r.error}`) } else if (r.exists) existed++; else if (part[j].id) changed++; else added++ })
}
console.log(`导入 ${added} 份，换了内容的 ${changed} 份，已经有的 ${existed} 份，失败 ${failed} 份`)
