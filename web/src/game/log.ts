// 整局记录的文字。logText 按写记录时的界面语言生成，存进存档
import type { GameLogEntry, SentKind } from './types'
import { uuid } from './uuid'
import { t } from '../i18n'

export interface LogParams {
  message: string
  messager: number
  source?: string
  type?: number
  characterName?: string
  audioURL?: string
  playerNumbers?: number[]
  playerCharacters?: string[]
  playerTeams?: number[]
  /** 提名时被提名的是旅行者（见 GameLogEntry.exile） */
  exile?: boolean
  /** 提名时选好被提名者的时刻（见 GameLogEntry.at） */
  at?: number
  /** 投票时的情况（见 GameLogEntry） */
  alive?: number
  players?: number
  ghosts?: number[]
  sentTo?: number
  sentKind?: SentKind
}

function toText(p: Required<Omit<LogParams, 'audioURL' | 'at' | 'alive' | 'players' | 'ghosts' | 'sentTo' | 'sentKind'>>): string {
  const { message, messager, type, characterName, playerNumbers: n, playerCharacters: c } = p
  // 标签来源前面的座位号（全局标签、开局标签有）
  const from = (k: number) => `${n[k] >= 0 ? `${n[k] + 1} ` : ''}`
  if (type === 4 && p.exile) return t('{n}号玩家 {name} 要流放 {m} 号玩家 {target}', { n: messager, name: characterName, m: n[1], target: c[1] })
  switch (type) {
    case 0: return t('{n}号玩家 获得角色 {role}', { n: messager, role: c[0] })
    case 1: return t('{n}号玩家 {name} 获得标记 {tag}，来源为：{from}', { n: messager, name: c[0], tag: message, from: `${from(0)}${c[1]}` })
    case 2:
      // 分隔线 ==== 留着：复盘时间线和给 AI 的记录靠它去掉分隔行
      if (messager < 0) return `============
${t('{name} 被唤醒了', { name: characterName })}
============
${message}`
      return `============
${t('{n}号玩家 {name} 被唤醒了', { n: messager, name: characterName })}
============
${message}`
    case 3: return t('{n}号玩家：{text}', { n: messager, text: message })
    case 4: return t('{n}号玩家 {name} 提名了 {m} 号玩家 {target}', { n: messager, name: characterName, m: n[1], target: c[1] })
    case 5: return message
    case 6: return t('{n}号玩家 {name} 死亡', { n: messager, name: characterName })
    case 7: return t('{n}号玩家 加入游戏', { n: messager })
    // 分隔线 ---- 同上
    case 8: return `------------${t('游戏开始了')}------------`
    case 9: return `------------${t('第一晚开始了')}------------`
    case 10: return `------------${t('白天开始了')}------------`
    case 11: return `------------${t('晚上开始了')}------------`
    case 12: return t('{n}号玩家 {name} 复活', { n: messager, name: characterName })
    case 13: return t('恶魔得知伪装：{role}', { role: c[0] })
    case 14: return t('{n}号玩家 {name} 失去标记 {tag}，来源为：{from}', { n: messager, name: c[0], tag: message, from: c[1] })
    case 15: return t('{n}号玩家 {name} 倒置标记 {tag}，来源为：{from}', { n: messager, name: c[0], tag: message, from: c[1] })
    case 16: return t('添加全局标记：{tag}，来源为：{from}', { tag: message, from: `${from(0)}${c[0]}` })
    case 17: return t('去除全局标记：{tag}，来源为：{from}', { tag: message, from: `${from(0)}${c[0]}` })
    case 18: return t('全局标记倒置：{tag}，来源为：{from}', { tag: message, from: `${from(0)}${c[0]}` })
    default: return ''
  }
}

export function makeLog(p: LogParams): GameLogEntry {
  const full = {
    message: p.message,
    messager: p.messager,
    source: p.source ?? '',
    type: p.type ?? 0,
    characterName: p.characterName ?? '',
    playerNumbers: p.playerNumbers ?? [],
    playerCharacters: p.playerCharacters ?? [],
    playerTeams: p.playerTeams ?? [],
  }
  return {
    ...full,
    ...(p.exile ? { exile: true } : null),
    ...(p.at ? { at: p.at } : null),
    ...(p.alive !== undefined ? { alive: p.alive } : null),
    ...(p.players !== undefined ? { players: p.players } : null),
    ...(p.ghosts?.length ? { ghosts: p.ghosts } : null),
    ...(p.sentTo ? { sentTo: p.sentTo, sentKind: p.sentKind } : null),
    id: uuid(),
    timestamp: Date.now(),
    audioURL: p.audioURL ?? '',
    logText: toText({ ...full, exile: p.exile ?? false }),
  }
}
