// 小镇的全部状态。字段名和存档里的一样，不要改。
// 各个界面直接读写这里；需要组合逻辑的操作放在 game/actions.ts。
import { create } from 'zustand'
import type { Character, EndSummary, GameLogEntry, Jinx, Reminder } from './types'
import { defaultCharacter } from './types'
import { noDraft, type VoteDraft } from './voting'
import type { TranscriptLine } from './transcript'
import type { GroupInfo } from '../net/protocol'

export interface GameState {
  // 剧本
  playName: string
  playAuthor: string
  characters: Character[]
  playableCharacters: Character[]
  travelers: Character[]
  fabled: Character[]
  jinxList: Jinx[]
  /** “所有爪牙”“恶魔”在首夜顺序里的位置（夜晚顺序用的是 builtins 的 minionInfo、demonInfo，这里留着存档） */
  infoOrder: [number, number]
  allReminders: Reminder[]

  // 座位
  playerCount: number
  aliveCount: number
  playersAssignedCharacters: Character[]
  playersIsAlive: boolean[]
  playersHasDeathVote: boolean[]
  playersStates: Reminder[][]
  globalStates: Reminder[]
  notPresentedGoodCharacters: Character[]
  selectedFabledCharacters: Character[]

  // 进程：0 配版 1 第一夜 2 白天 3 夜晚
  gameState: number
  firstNightOrder: boolean
  currentlyAwakePlayerIndex: number
  votingPhase: number
  nominationPhase: number
  /** 白天正在进行的一次提名。记下了的从整局记录里算（game/voting.ts） */
  voteDraft: VoteDraft
  allLogs: GameLogEntry[]
  gameID: string
  /** 结束游戏时选的胜利方：good / evil，没结束是空（结束后不能撤销） */
  gameWinner: string
  /** 开始游戏、结束游戏的时刻（毫秒，0 是还没有）：存进存档，打开以前的局时计时按它们算 */
  startedAt: number
  endedAt: number
  /** 联机的结算（玩家评选 MVP、成就统计），中转发来后存下（net/host.ts 的 keepEndSummary） */
  endSummary?: EndSummary
  /** 白天公聊的录音转出来的文字（online/recorder.ts），存进存档 */
  transcript: TranscriptLine[]
  /** 群聊的文字，只给说书人看（game/groupChat.ts） */
  groupChats: GroupInfo[]

  // 弹出的面板
  selectNewCharacter: boolean
  /** 选恶魔伪装的页面 */
  showBluffs: boolean
  currentSelectedPlayerID: number
  selectNewReminder: boolean
  currentSelectedPlayerIDForReminder: number
  selectedReminderIndex: number
  showMenu: boolean
  showSetup: boolean
  showNotepad: boolean
  showConversation: boolean
  showAllCharacterInfos: boolean
  showFabledCharactersSelection: boolean
  showSettings: boolean
  showArchive: boolean
  showAIAdvisor: boolean
  showAIPostDraw: boolean
  /** 结束游戏后的复盘页 */
  showEndReview: boolean
  showExitConfirmation: boolean
  aiSetupNotes: string
  predefinedTags: string[]
  alertMessage: string

  set: (partial: Partial<GameState> | ((s: GameState) => Partial<GameState>)) => void
}

export const initialGameState: Omit<GameState, 'set'> = {
  playName: '',
  playAuthor: '',
  characters: [],
  playableCharacters: [],
  travelers: [],
  fabled: [],
  jinxList: [],
  infoOrder: [4.5, 7.5],
  allReminders: [],
  playerCount: 0,
  aliveCount: 0,
  playersAssignedCharacters: [],
  playersIsAlive: [],
  playersHasDeathVote: [],
  playersStates: [],
  globalStates: [],
  notPresentedGoodCharacters: [defaultCharacter, defaultCharacter, defaultCharacter],
  selectedFabledCharacters: [],
  gameState: 0,
  firstNightOrder: true,
  currentlyAwakePlayerIndex: -666,
  votingPhase: 2,
  nominationPhase: 0,
  voteDraft: noDraft,
  allLogs: [],
  gameID: '',
  gameWinner: '',
  startedAt: 0,
  endedAt: 0,
  // 要写出来：进小镇时 setGame 是合并，不写的话上一局的结算（赞踩、MVP）会带进新的一局
  endSummary: undefined,
  transcript: [],
  groupChats: [],
  selectNewCharacter: false,
  showBluffs: false,
  currentSelectedPlayerID: 0,
  selectNewReminder: false,
  currentSelectedPlayerIDForReminder: 0,
  selectedReminderIndex: 0,
  showMenu: false,
  showSetup: false,
  showNotepad: false,
  showConversation: false,
  showAllCharacterInfos: false,
  showFabledCharactersSelection: false,
  showSettings: false,
  showArchive: false,
  showAIAdvisor: false,
  showAIPostDraw: false,
  showEndReview: false,
  showExitConfirmation: false,
  aiSetupNotes: '',
  predefinedTags: [],
  alertMessage: '',
}

export const useGame = create<GameState>((set) => ({
  ...initialGameState,
  set: (partial) => set(partial as never),
}))

/** 在组件外读写状态 */
export const game = () => useGame.getState()
export const setGame = (partial: Partial<GameState> | ((s: GameState) => Partial<GameState>)) => useGame.getState().set(partial)
