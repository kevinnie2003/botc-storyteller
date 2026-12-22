// 当前游戏的快照，交给 AI 当上下文
import type { Character, GameLogEntry, GameSaveData, Jinx, Reminder } from '../game/types'
import { useGame } from '../game/store'
import type { TranscriptLine } from '../game/transcript'
import type { GroupInfo } from '../net/protocol'

export interface AIGameContext {
  playName: string
  gameState: number
  playableCharacters: Character[]
  players: Character[]
  alive: boolean[]
  deathVote: boolean[]
  playerTags: Reminder[][]
  globalTags: Reminder[]
  bluffs: Character[]
  fabled: Character[]
  jinxes: Jinx[]
  logs: GameLogEntry[]
  allReminders: Reminder[]
  setupNotes: string
  /** 结束游戏时说书人选的胜利方：good / evil，没结束是空 */
  winner?: string
  /** 录音转出来的文字，复盘、AI 说书当参考 */
  transcript?: TranscriptLine[]
  /** 群聊的文字：只有说书人的存档里有（玩家代替生成时没有），给 AI 看 */
  groupChats?: GroupInfo[]
  /** 公聊太长、AI 放不下时，先让 AI 一段一段总结出来的要点（ai/recapTalk.ts），有它就用它代替原文 */
  talkSummary?: string
}

/** 从小镇现在的状态拼出上下文 */
export function makeAIContext(): AIGameContext {
  const s = useGame.getState()
  return {
    playName: s.playName,
    gameState: s.gameState,
    playableCharacters: s.playableCharacters,
    players: s.playersAssignedCharacters,
    alive: s.playersIsAlive,
    deathVote: s.playersHasDeathVote,
    playerTags: s.playersStates,
    globalTags: s.globalStates,
    bluffs: s.notPresentedGoodCharacters,
    fabled: s.selectedFabledCharacters,
    jinxes: s.jinxList,
    logs: s.allLogs,
    allReminders: s.allReminders,
    setupNotes: s.aiSetupNotes,
    transcript: s.transcript,
    groupChats: s.groupChats,
  }
}

/** 从存档拼出上下文（复盘用） */
export function contextFromSave(game: GameSaveData): AIGameContext {
  return {
    playName: game.playName,
    gameState: game.gameState,
    playableCharacters: game.playableCharacters,
    players: game.playersAssignedCharacters,
    alive: game.playersIsAlive,
    deathVote: game.playersHasDeathVote,
    playerTags: game.playersStates,
    globalTags: game.globalStates,
    bluffs: game.notPresentedGoodCharacters,
    fabled: game.selectedFabledCharacters,
    jinxes: game.jinxList,
    logs: game.allLogs,
    allReminders: game.allReminders,
    setupNotes: '',
    winner: game.winner ?? '',
    transcript: game.transcript,
    groupChats: game.groupChats,
  }
}
