// 存档和剧本的数据结构。字段名存在用户的存档里，不要改

import type { AchievementNote } from '../net/protocol'
import type { VoteDraft } from './voting'
import type { TranscriptLine } from './transcript'
import type { GroupInfo } from '../net/protocol'

export type Team = 'townsfolk' | 'outsider' | 'minion' | 'demon' | 'traveler' | 'fabled' | string

export interface Character {
  id: string
  name: string
  ability: string
  firstNightOrder: number
  otherNightOrder: number
  firstNightReminder: string
  otherNightReminder: string
  setup: boolean
  team: Team
  imageURL: string
}

export interface Reminder {
  from: string
  effect: string
  /** 0 镇民 1 外来者 2 爪牙 3 恶魔 4 旅行者 5 其他（说书人、传奇） */
  team: number
  isGlobal: boolean
  /** -1 还没对应到座位，-2 说书人 */
  playerId: number
  isReversed: boolean
}

export const reminderId = (r: Reminder) => `${r.playerId}-${r.from}-${r.effect}-${r.isGlobal}`

export interface Jinx {
  name: string
  imageURL: string
  /** 1 相克规则，0 游戏状态 */
  type: number
  description: string
}

export interface OrderInfo {
  order: number
  reminder: string
  playerID: number
  imageURL: string
  characterName: string
  team: string
}

export interface GameLogEntry {
  id: string
  timestamp: number
  message: string
  messager: number
  source: string
  /**
   * 0 发角色 1 加标签 2 唤醒 3 发言 4 提名 5 投票 6 死亡 7 加人 8 开始游戏 9 第一夜 10 白天 11 夜晚
   * 12 复活 13 恶魔伪装 14 失去标签 15 倒置标签 16 加全局标签 17 去全局标签 18 倒置全局标签
   */
  type: number
  characterName: string
  logText: string
  audioURL: string
  /** 发言（type 3）里是玩家用手机选了的座位（从 1 开始，按点的顺序） */
  playerNumbers: number[]
  playerCharacters: string[]
  playerTeams: number[]
  /** 提名（type 4）：被提名的是旅行者，这是流放。拿着镇民、爪牙牌但挂着“是学徒”这类标记的也算，所以不能只看 playerTeams */
  exile?: boolean
  /** 提名（type 4）：选好被提名者的时刻。提名和投票是投完票一起记的，timestamp 是投完票的时候；复盘把录音按时间排进来要用它（2026-12-21 加的，以前的没有） */
  at?: number
  /** 投票（type 5）：当时活着几个、一共几个玩家（算过半用），哪些座位（从 0 开始）用掉了死人票（撤销时还回去） */
  alive?: number
  players?: number
  ghosts?: number[]
  /** 说书人从联机发给玩家手机的（type 3，messager 21）：发给了几号（从 1 开始）、发的是什么（信息、让他选、魔典、角色） */
  sentTo?: number
  sentKind?: SentKind
}

export type SentKind = 'text' | 'choose' | 'grimoire' | 'role'

/** 联机时结束游戏后的结算（说书人复盘页的“结算”用；房间一天后就删了，所以存进存档）：座位昵称、玩家评选 MVP 的结果、这局玩家达成的成就 */
export interface EndSummary {
  names: string[]
  mvp?: { counts: number[]; winners: number[] }
  achievements?: (AchievementNote[] | null)[]
  /** 玩家给说书人点的赞、踩（匿名，只有数量） */
  rating?: { up: number; down: number }
  /** 这局在玩家战绩里的编号（同一个存档结束第二次时和 gameID 不一样，见 EndedInfo.playId）：结算页按它取玩家重算过的成就 */
  playId?: string
}

export interface GameSaveData {
  playName: string
  playAuthor: string
  gameState: number
  characters: Character[]
  playersAssignedCharacters: Character[]
  playersIsAlive: boolean[]
  playersHasDeathVote: boolean[]
  aliveCount: number
  playableCharacters: Character[]
  travelers: Character[]
  fabled: Character[]
  notPresentedGoodCharacters: Character[]
  jinxList: Jinx[]
  /** “所有爪牙”“恶魔”在首夜顺序里的位置。以前的存档没有，按角色的编号认 */
  infoOrder?: [number, number]
  allReminders: Reminder[]
  playersStates: Reminder[][]
  currentSelectedPlayerID: number
  selectNewCharacter: boolean
  currentSelectedPlayerIDForReminder: number
  selectNewReminder: boolean
  selectedReminderIndex: number
  allLogs: GameLogEntry[]
  firstNightOrder: boolean
  currentlyAwakePlayerIndex: number
  selectedFabledCharacters: Character[]
  globalStates: Reminder[]
  gameID?: string
  /** 结束游戏时说书人选的胜利方：good / evil，没结束是空 */
  winner?: string
  /** 白天正在进行的一次提名（还没记下），刷新以后接着投 */
  voteDraft?: VoteDraft
  /** 点“开始游戏”的时刻、点“结束游戏”的时刻（毫秒）。以前的存档没有，读的时候从记录里认（persistence 的 gameStartedAt、gameEndedAt） */
  startedAt?: number
  endedAt?: number
  /** 联机的结算，没开房间、以前的存档没有 */
  endSummary?: EndSummary
  /** 白天公聊的录音转出来的文字（game/transcript.ts），没录过的没有 */
  transcript?: TranscriptLine[]
  /** 群聊的文字（game/groupChat.ts）：只给说书人和 AI 复盘看，不发给玩家。没开房间、没拉过群的没有 */
  groupChats?: GroupInfo[]
}

export const defaultCharacter: Character = {
  id: ' ', name: '', ability: '', firstNightOrder: 0, otherNightOrder: 0,
  firstNightReminder: '', otherNightReminder: '', setup: false, team: '', imageURL: '',
}

export function makeCharacter(p: Partial<Character> & { id: string; name: string }): Character {
  return { ...defaultCharacter, ability: '', ...p }
}

export function makeReminder(from: string, effect: string, team = 5, isGlobal = false, playerId = -1): Reminder {
  return { from, effect, team, isGlobal, playerId, isReversed: false }
}
