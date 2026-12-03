// 生成英文官方角色库 src/game/officialRoles.en.json：
// 英文剧本 JSON 里官方角色只写 id（比如 "washerwoman"），名字、能力、夜晚顺序、提醒标记从这里补。
// 数据来自 The Pandemonium Institute 给社区工具作者公开的文件（botc-release 仓库的 resources/data，
// 按 Community Created Content Policy 使用，非商用，界面上要显示 CCC 标志）。
// 用法：node scripts/build-official-roles.mjs            从 release.botc.app 下载
//       node scripts/build-official-roles.mjs <目录>     用目录里已经下好的 roles.json、nightsheet.json
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'https://release.botc.app/resources'
const dir = process.argv[2]
async function load(name) {
  if (dir) return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))
  const res = await fetch(`${BASE}/data/${name}`)
  if (!res.ok) throw new Error(`${name}: ${res.status}`)
  return res.json()
}

const roles = await load('roles.json')
const night = await load('nightsheet.json')

// 图片：镇民、外来者用善良版（_g），爪牙、恶魔用邪恶版（_e），旅行者、传奇用普通版
const art = (r) => {
  const ed = r.team === 'loric' ? 'loric' : r.team === 'fabled' ? 'fabled' : r.edition
  const suffix = r.team === 'townsfolk' || r.team === 'outsider' ? '_g' : r.team === 'minion' || r.team === 'demon' ? '_e' : ''
  return `${BASE}/characters/${ed}/${r.id}${suffix}.webp`
}

// 夜晚提示里的 *加粗* 去掉星号，:reminder:（官方 app 里是“放标记”的小图标）去掉
const clean = (s) => (s ?? '').replace(/:reminder:/g, '').replace(/\*([^*]+)\*/g, '$1').replace(/\s{2,}/g, ' ').trim()

const order = (list, id) => { const i = list.indexOf(id); return i < 0 ? 0 : i }

const out = roles.map((r) => ({
  id: r.id,
  name: r.name,
  // 奇遇角色（loric）和传奇角色一样，只有说书人用
  team: r.team === 'traveller' ? 'traveler' : r.team === 'loric' ? 'fabled' : r.team,
  edition: r.edition,
  ability: r.ability,
  firstNight: order(night.firstNight, r.id),
  otherNight: order(night.otherNight, r.id),
  firstNightReminder: clean(r.firstNightReminder),
  otherNightReminder: clean(r.otherNightReminder),
  reminders: r.reminders ?? [],
  remindersGlobal: r.remindersGlobal ?? [],
  setup: !!r.setup,
  image: art(r),
}))

// 个别角色官方没给图（比如几个传奇角色），换成通用的阵营图
const generic = { townsfolk: 'townsfolk_g', outsider: 'outsider_g', minion: 'minion_e', demon: 'demon_e', traveler: 'traveller', fabled: 'fabled' }
await Promise.all(out.map(async (r) => {
  const res = await fetch(r.image, { method: 'HEAD' }).catch(() => null)
  if (res && res.status === 404) r.image = `${BASE}/characters/generic/${generic[r.team] ?? 'custom'}.webp`
}))

const file = {
  // 夜晚顺序里“所有爪牙”“恶魔”两项的位置
  minionInfo: order(night.firstNight, 'minioninfo'),
  demonInfo: order(night.firstNight, 'demoninfo'),
  roles: out,
}
const target = path.resolve(import.meta.dirname, '../src/game/officialRoles.en.json')
fs.writeFileSync(target, JSON.stringify(file, null, 1) + '\n')
console.log(`写好 ${out.length} 个角色 → ${path.relative(process.cwd(), target)}`)
