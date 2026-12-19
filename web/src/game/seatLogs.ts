// 座位死活、标签移除和倒置时写进记录的那一条。记录的格式是存档、复盘、战绩都在读的数据，不能改
import type { Character, GameLogEntry, Reminder } from './types'
import { team2Int } from './loadScript'
import { makeLog } from './log'

/** 标签在哪：'global' 全局标签，数字是座位 */
export type ReminderTarget = 'global' | number

/** 某个座位死了（type 6）或复活了（type 12） */
export function aliveLog(index: number, character: Character, nowAlive: boolean): GameLogEntry {
  return makeLog({
    message: '', messager: index + 1, source: '说书人', type: nowAlive ? 12 : 6, characterName: character.name, // i18n-ignore 记录的字段是数据
    playerNumbers: [index + 1], playerCharacters: [character.name], playerTeams: [team2Int(character.team)],
  })
}

/**
 * 移除（座位 14、全局 17）或倒置（座位 15、全局 18）一个标签。
 * 座位上的记座位号和这个座位的角色；全局的 messager 是 -10，号码记放标签的座位
 */
export function tagLog(op: 'remove' | 'reverse', target: ReminderTarget, tag: Reminder, character?: Character): GameLogEntry {
  if (target === 'global') {
    return makeLog({
      message: tag.effect, messager: -10, source: tag.from, type: op === 'remove' ? 17 : 18, characterName: '全局', // i18n-ignore 同上
      playerNumbers: [tag.playerId], playerCharacters: [tag.from], playerTeams: [tag.team],
    })
  }
  const name = character?.name ?? ''
  return makeLog({
    message: tag.effect, messager: target + 1, source: tag.from, type: op === 'remove' ? 14 : 15, characterName: name,
    playerNumbers: [target + 1], playerCharacters: [name, tag.from], playerTeams: [team2Int(character?.team ?? ''), tag.team],
  })
}

/** 死活变了以后谁有死人票：复活的拿回来；被流放死的旅行者（noVote）没有 */
export function deathVotesAfterToggle(deathVotes: boolean[], index: number, nowAlive: boolean, noVote: boolean): boolean[] {
  if (index >= deathVotes.length) return deathVotes
  const out = [...deathVotes]
  if (nowAlive) out[index] = true
  else if (noVote) out[index] = false
  return out
}
