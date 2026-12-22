// 座位的几种整体操作，写成纯函数（输入这一局的状态，返回要改的字段），game/actions.ts 再加上撤销、弹框：
// 加一个座位、去掉最后一个座位、随机发角色、开始游戏时写进记录的那几条
import type { Character, GameLogEntry, Reminder } from './types'
import { defaultCharacter } from './types'
import { teamCounts } from './builtins'
import { team2Int } from './loadScript'
import { makeLog } from './log'
import { tagLog } from './seatLogs'

/** 座位相关的那几列 */
export interface SeatColumns {
  playerCount: number
  aliveCount: number
  gameState: number
  playersAssignedCharacters: Character[]
  playersStates: Reminder[][]
  playersIsAlive: boolean[]
  playersHasDeathVote: boolean[]
  allLogs: GameLogEntry[]
}

/** 打乱顺序（rand 可以换成固定的，测试用） */
export function shuffle<T>(list: T[], rand = Math.random): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** 最后加一个空座位（活着、有死人票）。游戏开始后加的人记一条“进入游戏” */
export function addSeat(s: SeatColumns): Partial<SeatColumns> & { joinLog?: GameLogEntry } {
  const n = s.playerCount + 1
  const joinLog = s.gameState !== 0
    ? makeLog({ message: '', messager: n, source: '说书人', type: 7, playerNumbers: [n] }) // i18n-ignore 记录的字段是数据
    : undefined
  return {
    playerCount: n,
    aliveCount: s.aliveCount + 1,
    playersAssignedCharacters: [...s.playersAssignedCharacters, defaultCharacter],
    playersStates: [...s.playersStates, []],
    playersIsAlive: [...s.playersIsAlive, true],
    playersHasDeathVote: [...s.playersHasDeathVote, true],
    allLogs: joinLog ? [...s.allLogs, joinLog] : s.allLogs,
    joinLog,
  }
}

/** 能不能去掉最后一个座位：配版时随时可以；开始后只能去掉还没发角色的（中途误加的人） */
export function canDropLastSeat(s: Pick<SeatColumns, 'playerCount' | 'gameState' | 'playersAssignedCharacters'>): boolean {
  const last = s.playersAssignedCharacters.at(-1)
  return s.playerCount > 0 && !!last && (s.gameState === 0 || last.name === '')
}

/** 去掉最后一个座位：连同他“进入游戏”的那条记录。返回改后的字段，和撤销要放回去的东西 */
export function dropLastSeat(s: SeatColumns) {
  const i = s.playersAssignedCharacters.length - 1
  const removed = {
    character: s.playersAssignedCharacters[i],
    tags: s.playersStates[i] ?? [],
    alive: s.playersIsAlive[i] ?? true,
    deathVote: s.playersHasDeathVote[i] ?? true,
    /** 那条“进入游戏”记录原来在第几条 */
    log: undefined as [number, GameLogEntry] | undefined,
  }
  let logs = s.allLogs
  if (s.gameState !== 0) {
    const at = logs.findLastIndex((l) => l.type === 7 && l.messager === i + 1)
    if (at >= 0) {
      removed.log = [at, logs[at]]
      logs = logs.filter((_, k) => k !== at)
    }
  }
  const next: Partial<SeatColumns> = {
    playerCount: Math.max(0, s.playerCount - 1),
    aliveCount: s.aliveCount - (removed.alive ? 1 : 0),
    playersAssignedCharacters: s.playersAssignedCharacters.slice(0, -1),
    playersStates: s.playersStates.slice(0, -1),
    playersIsAlive: s.playersIsAlive.slice(0, -1),
    playersHasDeathVote: s.playersHasDeathVote.slice(0, -1),
    allLogs: logs,
  }
  return { next, removed }
}

/** 把去掉的座位放回最后 */
export function restoreLastSeat(s: SeatColumns, removed: ReturnType<typeof dropLastSeat>['removed']): Partial<SeatColumns> {
  const logs = [...s.allLogs]
  if (removed.log) logs.splice(Math.min(removed.log[0], logs.length), 0, removed.log[1])
  return {
    playerCount: s.playerCount + 1,
    aliveCount: s.aliveCount + (removed.alive ? 1 : 0),
    playersAssignedCharacters: [...s.playersAssignedCharacters, removed.character],
    playersStates: [...s.playersStates, removed.tags],
    playersIsAlive: [...s.playersIsAlive, removed.alive],
    playersHasDeathVote: [...s.playersHasDeathVote, removed.deathVote],
    allLogs: logs,
  }
}

const DEAL_TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveler']

/**
 * 按人数的默认配置随机发角色：每类从剧本里随机挑（不够就重复），打乱后发给座位；
 * 再从没发出去的镇民、外来者里挑三个当恶魔伪装
 */
export function randomDeal(playable: Character[], playerCount: number, rand = Math.random): { seats: Character[]; bluffs: Character[] } {
  const counts = teamCounts[playerCount] ?? [0, 0, 0, 0, 0]
  const picked = DEAL_TEAMS.flatMap((team, k) => {
    const n = counts[k] ?? 0
    const pool = playable.filter((c) => c.team === team)
    if (pool.length === 0) return Array.from({ length: n }, () => defaultCharacter)
    if (pool.length >= n) return shuffle(pool, rand).slice(0, n)
    return Array.from({ length: n }, () => pool[Math.floor(rand() * pool.length)])
  })
  const seats = shuffle(picked, rand)
  const dealt = new Set(seats.map((c) => c.name))
  const spare = playable.filter((c) => (c.team === 'townsfolk' || c.team === 'outsider') && !dealt.has(c.name))
  return { seats, bluffs: shuffle(spare, rand).slice(0, 3) }
}

/**
 * 开始游戏时记进记录的：每个座位拿到什么角色、身上已经有的标签，恶魔的伪装，“游戏开始”“第一夜”。
 * 记录的文字是数据（中文），不翻译
 */
export function openingLogs(seats: Character[], tags: Reminder[][], bluffs: Character[]): GameLogEntry[] {
  const st = '说书人' // i18n-ignore 记录的字段是数据
  const logs: GameLogEntry[] = []
  seats.forEach((c, i) => {
    logs.push(makeLog({ message: `获得角色：${c.name}`, messager: i + 1, source: st, type: 0, playerCharacters: [c.name], playerTeams: [team2Int(c.team)] })) // i18n-ignore 同上
    for (const r of tags[i] ?? []) {
      logs.push(makeLog({
        message: r.effect, messager: i + 1, source: r.from, type: 1, characterName: c.name,
        playerNumbers: [r.playerId], playerCharacters: [c.name, r.from], playerTeams: [team2Int(c.team), r.team],
      }))
      if (r.isReversed) logs.push(tagLog('reverse', i, r, c))
    }
  })
  for (const b of bluffs) {
    if (b.name) logs.push(makeLog({ message: '', messager: 0, source: st, type: 13, playerCharacters: [b.name], playerTeams: [team2Int(b.team)] }))
  }
  logs.push(makeLog({ message: '游戏开始', messager: 0, source: st, type: 8, characterName: '' })) // i18n-ignore 同上
  logs.push(makeLog({ message: '第一夜', messager: 0, source: st, type: 9, characterName: '' })) // i18n-ignore 同上
  return logs
}
