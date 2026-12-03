// 读剧本 JSON，对应 iPad 版 Helpers.swift 里的 loadGameData
import type { Character, Jinx, Reminder } from './types'
import { makeReminder } from './types'
import {
  demonCharacter, demonInfo, evilCharacter, evilReminder, fabledCharactersGlobal, fabledRemindersGlobal,
  goodCharacter, goodReminder, minionCharacter, minionInfo, travelerCharactersGlobal, travelerRemindersGlobal,
} from './builtins'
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

/** 善良、邪恶、爪牙、恶魔这几个说书人用的通用角色和标记，英文模式换成英文名字 */
function translated<T extends Character | Reminder>(x: T): T {
  if ('name' in x) return { ...x, name: t(x.name), ability: t(x.ability) }
  return { ...x, from: t(x.from), effect: t(x.effect) }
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
  minionInfo.order = expanded ? officialMinionInfo : 4.5
  demonInfo.order = expanded ? officialDemonInfo : 7.5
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
      minionInfo.order = typeof item.minionInfo === 'number' ? item.minionInfo : expanded ? officialMinionInfo : 4.5
      demonInfo.order = typeof item.demonInfo === 'number' ? item.demonInfo : expanded ? officialDemonInfo : 4.5
      const statusList = Array.isArray(item.status) ? (item.status as Record<string, string>[]) : []
      for (const status of statusList) {
        const name = status.name ?? ''
        const description = status.skill ?? ''
        if (name && description) jinxList.push({ name, imageURL: '', type: 0, description })
      }
    } else if (id.includes('_meta')) {
      jinxList.push({
        name: typeof item.name === 'string' ? item.name : '',
        imageURL: imageURLString(item.image),
        type: 1,
        description: typeof item.ability === 'string' ? item.ability : '',
      })
    } else {
      const team = item.team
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
      if (team === 'fabled') fabled.push(character)
      else if (team === 'traveler') { travelers.push(character); playableCharacters.push(character) }
      else playableCharacters.push(character)
      characters.push(character)
      const reminders = Array.isArray(item.reminders) ? (item.reminders as unknown[]).filter((x): x is string => typeof x === 'string') : []
      const remindersGlobal = Array.isArray(item.remindersGlobal) ? (item.remindersGlobal as unknown[]).filter((x): x is string => typeof x === 'string') : []
      allReminders.push(...reminders.map((e) => makeReminder(name, e, team2Int(team), false)))
      allReminders.push(...remindersGlobal.map((e) => makeReminder(name, e, team2Int(team), true)))
    }
  }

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

  return { characters, playableCharacters, travelers, fabled, allReminders, jinxList, playName, playAuthor, alertMessage }
}
