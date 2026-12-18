// 读剧本 JSON，对应 iPad 版 Helpers.swift 里的 loadGameData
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

export function team2Int(team: string): number {
  switch (team) {
    case 'townsfolk': return 0
    case 'outsider': return 1
    case 'minion': return 2
    case 'demon': return 3
    case 'traveler': return 4
    default: return 5
  }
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

/** 英文模式下，剧本里没写的旅行者、传奇角色从英文官方角色库补（中文模式用 iPad 版带来的中文那份） */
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

export function loadGameData(rawJSON: Record<string, unknown>[]): LoadedScript {
  // 只写 id 的官方角色（英文官方剧本）先补全
  const { items: playJSON, expanded } = expandOfficialRoles(rawJSON)
  const characters: Character[] = []
  const playableCharacters: Character[] = []
  const travelers: Character[] = []
  const fabled: Character[] = []
  const allReminders: Reminder[] = []
  const jinxList: Jinx[] = []
  let playName = ''
  let playAuthor = ''
  let alertMessage = ''
  let writtenMinion = 0
  let writtenDemon = 0
  // 写在角色身上的相克（官方剧本工具的写法 jinxes: [{ id, reason }]），等角色都读完再对名字
  const roleJinxes: { from: string; id: string; reason: string }[] = []
  minionInfo.characterName = t('所有爪牙')
  minionInfo.reminder = t('如果有七名或更多玩家，唤醒所有爪牙：展示“他是恶魔”信息标记。指向恶魔。')
  demonInfo.characterName = t('恶魔')
  demonInfo.reminder = t('如果有七名或更多玩家，唤醒恶魔：展示“他们是你的爪牙”信息标记。指向所有爪牙。 展示“这些角色不在场”信息标记。展示三个不在场的善良角色。')

  for (const item of playJSON) {
    const id = item.id
    if (typeof id !== 'string') continue
    if (id === '_meta') {
      playName = (typeof item.name === 'string' && item.name) || t('无名剧本')
      playAuthor = (typeof item.author === 'string' && item.author) || t('无名作者')
      writtenMinion = num(item.minionInfo)
      writtenDemon = num(item.demonInfo)
      jinxList.push(...scriptRules(item))
    } else if (id.includes('_meta')) {
      jinxList.push({
        name: typeof item.name === 'string' ? item.name : '',
        imageURL: imageURLString(item.image),
        type: 1,
        description: typeof item.ability === 'string' ? item.ability : '',
      })
    } else {
      // 旅行者有 traveler、traveller 两种拼法
      const team = item.team === 'traveller' ? 'traveler' : item.team
      if (typeof team !== 'string') { alertMessage = t('ID: {id} 角色阵营缺失', { id }); continue }
      if (team.includes('jinx')) {
        const name = typeof item.name === 'string' ? item.name : ''
        const description = typeof item.ability === 'string' ? item.ability : ''
        if (name && description) jinxList.push({ name, imageURL: imageURLString(item.image), type: 1, description })
      }
      if (typeof item.name !== 'string') { alertMessage = t('ID: {id} 角色名称缺失', { id }); continue }
      if (typeof item.ability !== 'string') { alertMessage = t('ID: {id} 角色能力缺失', { id }); continue }
      const name = item.name
      const character: Character = {
        id,
        name,
        ability: item.ability,
        firstNightOrder: num(item.firstNight),
        otherNightOrder: num(item.otherNight),
        firstNightReminder: typeof item.firstNightReminder === 'string' ? item.firstNightReminder : '',
        otherNightReminder: typeof item.otherNightReminder === 'string' ? item.otherNightReminder : '',
        // Swift 的 as? Bool 会把 JSON 里的 1 也当成 true
        setup: item.setup === true || item.setup === 1,
        team,
        imageURL: imageURLString(item.image),
      }
      // 相克规则不是角色，不进角色列表（它带的标记还要）。有的剧本拿它写要在夜里做的事（写了夜晚顺序），那种还留在夜晚顺序里
      const ruleOnly = team.includes('jinx') && !character.firstNightOrder && !character.otherNightOrder
      if (ruleOnly) { /* 已经放进 jinxList */ }
      else if (team === 'fabled') fabled.push(character)
      else if (team === 'traveler') { travelers.push(character); playableCharacters.push(character) }
      else playableCharacters.push(character)
      if (!ruleOnly) characters.push(character)
      const reminders = Array.isArray(item.reminders) ? (item.reminders as unknown[]).filter((x): x is string => typeof x === 'string') : []
      const remindersGlobal = Array.isArray(item.remindersGlobal) ? (item.remindersGlobal as unknown[]).filter((x): x is string => typeof x === 'string') : []
      allReminders.push(...reminders.map((e) => makeReminder(name, e, team2Int(team), false)))
      allReminders.push(...remindersGlobal.map((e) => makeReminder(name, e, team2Int(team), true)))
      for (const j of Array.isArray(item.jinxes) ? (item.jinxes as Record<string, unknown>[]) : []) {
        if (j && typeof j === 'object' && typeof j.id === 'string' && typeof j.reason === 'string' && j.reason.trim()) roleJinxes.push({ from: name, id: j.id, reason: j.reason.trim() })
      }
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
  const infoOrder: [number, number] = [writtenMinion || minionDefault, writtenDemon || demonDefault]
  setInfoOrder(infoOrder)

  characters.push(...[goodCharacter, evilCharacter, minionCharacter, demonCharacter].map(translated))
  const characterNames = new Set(characters.map((c) => c.name))
  const fabledNames = new Set(fabled.map((c) => c.name))
  const travelerExtras = globalExtras('traveler')
  const fabledExtras = globalExtras('fabled')
  const extraTravelers = travelerExtras.characters.filter((c) => !characterNames.has(c.name))
  playableCharacters.push(...extraTravelers)
  characters.push(...extraTravelers)
  characters.push(...fabledExtras.characters.filter((c) => !fabledNames.has(c.name)))
  allReminders.push(translated(goodReminder), translated(evilReminder), ...travelerExtras.reminders, ...fabledExtras.reminders)

  return { characters, playableCharacters, travelers, fabled, allReminders, jinxList, playName, playAuthor, infoOrder, alertMessage }
}
