// 读剧本 JSON
import type { Character, Jinx, Reminder } from './types'
import { makeReminder } from './types'
import {
  demonCharacter, demonInfo, evilCharacter, evilReminder, fabledCharactersGlobal, fabledRemindersGlobal,
  goodCharacter, goodReminder, minionCharacter, minionInfo, travelerCharactersGlobal, travelerRemindersGlobal,
} from './builtins'
import { defaultInfoOrder, setInfoOrder } from './nightOrder'
import { expandOfficialRoles, officialDemonInfo, officialMinionInfo, officialRoles } from './officialRoles'
import { isEnglish, t } from '../i18n'

/** 剧本 JSON 里的 image 可以是链接，也可以是链接数组，数组时取第一个非空的 */
export function imageURLString(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    for (const item of value) if (typeof item === 'string' && item) return item
  }
  return ''
}

const TEAM_NUMBER: Record<string, number> = { townsfolk: 0, outsider: 1, minion: 2, demon: 3, traveler: 4 }
/** 标签记的是角色类型的编号：镇民 0 到旅行者 4，传奇角色和别的都是 5 */
export function team2Int(team: string): number {
  return TEAM_NUMBER[team] ?? 5
}

const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)) ? Number(v) : 0)

export interface LoadedScript {
  characters: Character[]
  playableCharacters: Character[]
  travelers: Character[]
  fabled: Character[]
  allReminders: Reminder[]
  jinxList: Jinx[]
  playName: string
  playAuthor: string
  /** “所有爪牙”“恶魔”在首夜顺序里的位置 */
  infoOrder: [number, number]
  alertMessage: string
}

/** 英文模式下，剧本里没写的旅行者、传奇角色从英文官方角色库补（中文模式用内置的中文那份） */
function globalExtras(team: 'traveler' | 'fabled'): { characters: Character[]; reminders: Reminder[] } {
  if (!isEnglish) {
    return team === 'traveler'
      ? { characters: travelerCharactersGlobal, reminders: travelerRemindersGlobal }
      : { characters: fabledCharactersGlobal, reminders: fabledRemindersGlobal }
  }
  const roles = officialRoles.filter((r) => r.team === team)
  return {
    characters: roles.map((r) => ({
      id: r.id, name: r.name, ability: r.ability, firstNightOrder: r.firstNight, otherNightOrder: r.otherNight,
      firstNightReminder: r.firstNightReminder, otherNightReminder: r.otherNightReminder, setup: r.setup, team: r.team, imageURL: r.image,
    })),
    reminders: roles.flatMap((r) => [
      ...r.reminders.map((e) => makeReminder(r.name, e, team2Int(team), false)),
      ...r.remindersGlobal.map((e) => makeReminder(r.name, e, team2Int(team), true)),
    ]),
  }
}

/**
 * 打开以前的存档时，补上后来才加进内置列表的传奇角色和它们的标记（比如失败的上帝），不然进行中的局选不到。
 * 只在存档里已经有这一种语言的内置传奇角色时补，免得中文的局在英文界面打开，又混进一整套英文的
 */
export function withNewFabled(characters: Character[], allReminders: Reminder[]): { characters: Character[]; allReminders: Reminder[] } {
  const extras = globalExtras('fabled')
  const names = new Set(characters.map((c) => c.name))
  if (!extras.characters.some((c) => names.has(c.name))) return { characters, allReminders }
  const added = extras.characters.filter((c) => !names.has(c.name))
  if (added.length === 0) return { characters, allReminders }
  const addedNames = new Set(added.map((c) => c.name))
  return {
    characters: [...characters, ...added],
    allReminders: [...allReminders, ...extras.reminders.filter((r) => addedNames.has(r.from))],
  }
}

/** 打开以前的存档时，把奇遇角色（loric）归到传奇角色：以前读剧本时把它们放在了发给玩家的角色里，哪里都不显示 */
export function loricAsFabled(d: { characters: Character[]; playableCharacters: Character[]; fabled: Character[] }): { characters: Character[]; playableCharacters: Character[]; fabled: Character[] } {
  const { characters, playableCharacters, fabled } = d
  const isLoric = (c: Character) => c.team === 'loric'
  if (![...characters, ...playableCharacters].some(isLoric)) return { characters, playableCharacters, fabled }
  const asFabled = (c: Character): Character => (isLoric(c) ? { ...c, team: 'fabled' } : c)
  return {
    characters: characters.map(asFabled),
    playableCharacters: playableCharacters.filter((c) => !isLoric(c)),
    fabled: [...fabled, ...playableCharacters.filter(isLoric).map(asFabled)],
  }
}

/** 夜晚顺序里的“所有爪牙”“恶魔”两行按现在的界面语言写。读剧本、读存档都要：builtins 里写的是中文 */
export function translateInfoRows() {
  minionInfo.characterName = t('所有爪牙')
  minionInfo.reminder = t('如果有七名或更多玩家，唤醒所有爪牙：展示“他是恶魔”信息标记。指向恶魔。')
  demonInfo.characterName = t('恶魔')
  demonInfo.reminder = t('如果有七名或更多玩家，唤醒恶魔：展示“他们是你的爪牙”信息标记。指向所有爪牙。 展示“这些角色不在场”信息标记。展示三个不在场的善良角色。')
}

/** 善良、邪恶、爪牙、恶魔这几个说书人用的通用角色和标记，英文模式换成英文名字 */
function translated<T extends Character | Reminder>(x: T): T {
  if ('name' in x) return { ...x, name: t(x.name), ability: t(x.ability) }
  return { ...x, from: t(x.from), effect: t(x.effect) }
}

/**
 * 剧本自己写的特殊规则（“负伤”“天气事件”，或者醉酒、疯狂的解释），都在 _meta 里，几种写法：
 * state [{stateName, stateDescription}]、status [{name, skill}]、bootlegger ["私货规则原文"]
 */
export function scriptRules(meta: Record<string, unknown>): Jinx[] {
  const out: Jinx[] = []
  const add = (name: unknown, text: unknown) => {
    const description = typeof text === 'string' ? text.replace(/<br\s*\/?>/gi, '\n').trim() : ''
    const title = (typeof name === 'string' && name.trim()) || t('特殊规则')
    if (description && !out.some((r) => r.name === title && r.description === description)) out.push({ name: title, imageURL: '', type: 0, description })
  }
  for (const key of ['status', 'state']) {
    for (const x of Array.isArray(meta[key]) ? (meta[key] as Record<string, unknown>[]) : []) {
      if (x && typeof x === 'object') add(x.name ?? x.stateName, x.skill ?? x.stateDescription ?? x.stateDesc)
    }
  }
  for (const x of Array.isArray(meta.bootlegger) ? (meta.bootlegger as unknown[]) : []) add(t('私货商人'), x)
  return out
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** 剧本里一个角色读成 Character；缺阵营、名字、能力的给出原因 */
function readCharacter(item: Record<string, unknown>, id: string): Character | string {
  // 旅行者有 traveler、traveller 两种拼法；奇遇角色（loric）和传奇角色一样，只有说书人用
  const team = item.team === 'traveller' ? 'traveler' : item.team === 'loric' ? 'fabled' : item.team
  if (typeof team !== 'string') return t('角色 {id} 没写阵营（team）', { id })
  if (typeof item.name !== 'string') return t('角色 {id} 没写名字（name）', { id })
  if (typeof item.ability !== 'string') return t('角色 {id} 没写能力（ability）', { id })
  return {
    id,
    name: item.name,
    ability: item.ability,
    firstNightOrder: num(item.firstNight),
    otherNightOrder: num(item.otherNight),
    firstNightReminder: str(item.firstNightReminder),
    otherNightReminder: str(item.otherNightReminder),
    // JSON 里写 1 也当成 true
    setup: item.setup === true || item.setup === 1,
    team,
    imageURL: imageURLString(item.image),
  }
}

/** 相克写成一个“角色”（team 带 jinx）：名字是两个角色，能力是规则 */
function jinxEntry(item: Record<string, unknown>): Jinx | null {
  const name = str(item.name)
  const description = str(item.ability)
  return name && description ? { name, imageURL: imageURLString(item.image), type: 1, description } : null
}

export function loadGameData(rawJSON: Record<string, unknown>[]): LoadedScript {
  // 只写 id 的官方角色（英文官方剧本）先补全
  const { items: playJSON, expanded } = expandOfficialRoles(rawJSON)
  const out: LoadedScript = {
    characters: [], playableCharacters: [], travelers: [], fabled: [], allReminders: [], jinxList: [],
    playName: '', playAuthor: '', infoOrder: [0, 0], alertMessage: '',
  }
  const { characters, playableCharacters, travelers, fabled, allReminders, jinxList } = out
  let written: [number, number] = [0, 0]
  // 写在角色身上的相克（官方剧本工具的写法 jinxes: [{ id, reason }]），等角色都读完再对名字
  const roleJinxes: { from: string; id: string; reason: string }[] = []
  translateInfoRows()

  for (const item of playJSON) {
    const id = item.id
    if (typeof id !== 'string') continue
    if (id === '_meta') {
      out.playName = str(item.name) || t('无名剧本')
      out.playAuthor = str(item.author) || t('无名作者')
      written = [num(item.minionInfo), num(item.demonInfo)]
      jinxList.push(...scriptRules(item))
      continue
    }
    if (id.includes('_meta')) {
      jinxList.push({ name: str(item.name), imageURL: imageURLString(item.image), type: 1, description: str(item.ability) })
      continue
    }
    const isJinx = typeof item.team === 'string' && item.team.includes('jinx')
    if (isJinx) { const j = jinxEntry(item); if (j) jinxList.push(j) }
    const c = readCharacter(item, id)
    if (typeof c === 'string') { out.alertMessage = c; continue }
    // 相克规则不是角色，不进角色列表（它带的标记还要）。有的剧本拿它写要在夜里做的事（写了夜晚顺序），那种还留在夜晚顺序里
    if (!isJinx || c.firstNightOrder || c.otherNightOrder) {
      if (c.team === 'fabled') fabled.push(c)
      else {
        if (c.team === 'traveler') travelers.push(c)
        playableCharacters.push(c)
      }
      characters.push(c)
    }
    const team = team2Int(c.team)
    allReminders.push(...strings(item.reminders).map((e) => makeReminder(c.name, e, team, false)))
    allReminders.push(...strings(item.remindersGlobal).map((e) => makeReminder(c.name, e, team, true)))
    for (const j of Array.isArray(item.jinxes) ? (item.jinxes as Record<string, unknown>[]) : []) {
      if (j && typeof j === 'object' && typeof j.id === 'string' && typeof j.reason === 'string' && j.reason.trim()) roleJinxes.push({ from: c.name, id: j.id, reason: j.reason.trim() })
    }
  }

  // 同一条相克剧本里常常两种写法都有（单独一条 + 写在角色身上），只留一条
  const pairKey = (a: string, b: string) => [a, b].sort().join('&')
  const pairs = new Set(jinxList.filter((j) => j.type === 1).map((j) => { const [a, b = ''] = j.name.split(/\s*[&＆]\s*/); return pairKey(a.trim(), b.trim()) }))
  for (const j of roleJinxes) {
    const other = characters.find((c) => c.id === j.id)
    if (!other || pairs.has(pairKey(j.from, other.name)) || jinxList.some((x) => x.description === j.reason)) continue
    pairs.add(pairKey(j.from, other.name))
    jinxList.push({ name: `${j.from} & ${other.name}`, imageURL: '', type: 1, description: j.reason })
  }

  const [minionDefault, demonDefault] = expanded ? [officialMinionInfo, officialDemonInfo] : defaultInfoOrder(characters)
  out.infoOrder = [written[0] || minionDefault, written[1] || demonDefault]
  setInfoOrder(out.infoOrder)

  // 说书人用的通用角色、剧本里没写的旅行者和传奇角色
  characters.push(...[goodCharacter, evilCharacter, minionCharacter, demonCharacter].map(translated))
  const have = new Set(characters.map((c) => c.name))
  const haveFabled = new Set(fabled.map((c) => c.name))
  const moreTravelers = globalExtras('traveler')
  const moreFabled = globalExtras('fabled')
  const addedTravelers = moreTravelers.characters.filter((c) => !have.has(c.name))
  playableCharacters.push(...addedTravelers)
  characters.push(...addedTravelers, ...moreFabled.characters.filter((c) => !haveFabled.has(c.name)))
  // 剧本里已经写了标记的角色不再补官方的：同一枚标记有两份的话，换人时就不问“移到”了
  const marked = new Set(allReminders.map((r) => r.from))
  allReminders.push(translated(goodReminder), translated(evilReminder), ...[...moreTravelers.reminders, ...moreFabled.reminders].filter((r) => !marked.has(r.from)))
  return out
}
