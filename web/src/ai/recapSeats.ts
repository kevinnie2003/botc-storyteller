// 复盘长图上每个阶段各座位当时拿的是什么角色、是哪边：中途换过角色、换过阵营的局，前面几夜不能写成最后的角色。
// 纯函数，测试在 recap.test.ts。换角色、换阵营照战绩时间线（net/timeline.ts）认的
import { tidyGame } from '../game/tidyLogs'
import type { GameSaveData } from '../game/types'
import { alignment } from '../net/playMetrics'
import { timelineOf, type Phase } from '../net/timeline'

const TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveler']

export interface SeatCard {
  name: string
  team: string
  imageURL: string
  /** 这一夜里换的角色：换之前叫什么 */
  was?: string
  evil: boolean
}

export interface RecapSeats {
  /** 最后的样子（封面、玩家点评、MVP） */
  last: SeatCard[]
  /** 第几夜、第几天；记录里没有的给最后的样子 */
  at: (night: boolean, n: number) => SeatCard[]
}

/** 夜里换了的写“旧的→新的”；白天按天亮时算（说出灵言师的关键词，当晚才变邪恶） */
export function recapSeats(game: GameSaveData): RecapSeats {
  const evilTeam = (team: string) => team === 'minion' || team === 'demon'
  const held = game.playersAssignedCharacters
  const { phases: timeline, start } = timelineOf(game)
  const phases: Phase[] = []
  const byName = new Map([...held, ...(game.playableCharacters ?? []), ...(game.characters ?? []), ...(game.travelers ?? [])].map((c) => [c.name, c]))
  /** 每个座位拿过的牌，第一张是开局的 */
  const first: ({ name: string; team?: number } | undefined)[] = held.map(() => undefined)
  /** 每个座位拿过的牌的名字；挂过的阵营标记（开局前的 phase 是 -1） */
  const had = held.map(() => new Set<string>()), marks: { phase: number; evil: boolean }[][] = held.map(() => [])
  let phase = -1
  for (const e of tidyGame(game).logs) {
    if (e.type === 9 || e.type === 10 || e.type === 11) {
      const night = e.type !== 10
      // 时间线把最后几个没发生什么事的阶段去掉了，这里补上
      phases.push(timeline[++phase] ?? { night, n: phases.filter((p) => p.night === night).length + 1, seats: [] })
      continue
    }
    const i = e.messager - 1
    if (!held[i]) continue
    const name = e.type === 0 ? String(e.playerCharacters?.[0] ?? '') : ''
    if (name) had[i].add(name)
    if (name && phase < 0) first[i] = { name, team: e.playerTeams?.[0] }
    const side = e.type === 1 ? alignment(e.message) : null
    if (side) marks[i].push({ phase, evil: side === 'evil' })
  }
  const states = new Map<string, SeatCard[]>()
  const last: SeatCard[] = held.map((c) => ({ name: c.name, team: c.team, imageURL: c.imageURL, evil: evilTeam(c.team) }))
  held.forEach((c, i) => {
    const changes = phases.map((p) => p.seats[i]?.findLast((e) => e.k === 'role'))
    const left = () => changes.some(Boolean)
    const cardOf = (name: string, team?: number): SeatCard => {
      const known = byName.get(name)
      return { name, team: (team === undefined ? known?.team : TEAMS[team]) ?? c.team, imageURL: known?.imageURL ?? '', evil: false }
    }
    // 没换过、换完了的用座位上现在那张（酒鬼这类已经换成真实身份的）
    let card = left() && first[i] ? cardOf(first[i].name, first[i].team) : last[i]
    // 手上的牌不是真实身份（疯子拿恶魔牌、提线木偶拿好人牌，调用前 withTrueRoles 换好了）：时间线只认手上那张，这里按真实身份和阵营标记算
    const hidden = !left() && had[i].size > 0 && !had[i].has(c.name)
    const marked = (k: number) => marks[i].findLast((m) => m.phase === k)?.evil
    let evil = hidden ? marked(-1) ?? evilTeam(c.team) : start[i] ? start[i] === 'evil' : evilTeam(card.team)
    phases.forEach((p, k) => {
      const before = card, wasEvil = evil, change = changes[k]
      if (hidden) evil = marked(k) ?? evil
      else for (const e of p.seats[i] ?? []) {
        if (e.k === 'turned') evil = e.side === 'evil'
        else if (e.k === 'role' && e.side) evil = e.side === 'evil'
      }
      if (change?.k === 'role') {
        changes[k] = undefined
        card = left() ? cardOf(change.card, change.team) : last[i]
      }
      const key = `${p.night}${p.n}`
      if (!states.has(key)) states.set(key, [])
      states.get(key)![i] = p.night ? { ...card, evil, ...(before.name !== card.name && before.name && !(change?.k === 'role' && change.enter) ? { was: before.name } : {}) }
        : change?.k === 'role' && change.enter ? { ...card, evil } : { ...before, evil: wasEvil }
    })
    last[i] = { ...last[i], evil }
  })
  return { last, at: (night, n) => states.get(`${night}${n}`) ?? last }
}

/** 长图要用到的图标：现在的角色，加上中途换掉的 */
export const recapIconURLs = (game: GameSaveData): string[] => {
  const names = new Set(game.allLogs.flatMap((e) => (e.type === 0 ? e.playerCharacters ?? [] : [])))
  const old = [...(game.playableCharacters ?? []), ...(game.characters ?? []), ...(game.travelers ?? [])].filter((c) => names.has(c.name))
  return [...new Set([...game.playersAssignedCharacters, ...old].map((c) => c.imageURL).filter(Boolean))]
}
