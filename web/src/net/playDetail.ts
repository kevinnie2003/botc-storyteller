// 战绩里每一局存的复盘（纯函数）：中转记战绩时把结束游戏传上来的 FinalInfo 精简一下存进玩家账号。
// 只留结算页的时间线（ai/ReviewTimeline）和 AI 复盘长图（ai/RecapStory、ai/RecapPoster）用得到的：
// 剧本名、各座位的角色和死活、整局记录、AI 复盘。剧本全部角色的能力、提示标记这些不留，画出来和结算页一模一样。
// 测试在 relay/test/account.test.ts
import type { FinalInfo, TalkLine } from './protocol'
import { realRoles } from './playMetrics'

/** 战绩里记的角色图标：网址，或者剧本里直接嵌着的小图（1 万字以内；再大的不记，战绩列表一次全下载会很慢） */
export function playIcon(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  if (/^https?:\/\//.test(v)) return v.length <= 500 ? v : undefined
  return v.length <= 10_000 && /^data:image\/(png|jpeg|webp|gif);base64,/.test(v) ? v : undefined
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {})
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

const nums = (v: unknown): number[] => list(v).map((n) => (typeof n === 'number' && Number.isFinite(n) ? n : 0))

/** 角色只留名字、阵营、图标（时间线和长图上显示的） */
function slimCharacter(v: unknown) {
  const c = obj(v)
  return { id: c.id ?? '', name: c.name ?? '', team: c.team ?? '', imageURL: c.imageURL ?? '' }
}

/** 记录只留时间线要的字段，不要录音地址、时间戳 */
function slimLog(v: unknown) {
  const e = obj(v)
  return {
    id: e.id ?? '', type: e.type ?? 0, message: e.message ?? '', messager: e.messager ?? 0, characterName: e.characterName ?? '',
    logText: e.logText ?? '', playerNumbers: list(e.playerNumbers), playerCharacters: list(e.playerCharacters), playerTeams: list(e.playerTeams),
    ...(e.exile ? { exile: true } : {}),
    // 投票时活着几个、一共几个、谁用了死人票（复盘长图写差几票、画死人票）
    ...(e.type === 5 ? { ...(typeof e.alive === 'number' ? { alive: e.alive } : {}), ...(typeof e.players === 'number' ? { players: e.players } : {}), ...(list(e.ghosts).length ? { ghosts: nums(e.ghosts) } : {}) } : {}),
    // 标记是哪个角色放的（僧侣、占卜师这些角色专属成就认它）
    ...(e.type === 1 && e.source ? { source: e.source } : {}),
    // 说书人发给了谁、发的是什么（时间线列出每个人收到的信息）
    ...(e.type === 3 && typeof e.sentTo === 'number' ? { sentTo: e.sentTo, sentKind: e.sentKind } : {}),
  }
}

/** 录音转的文字：只留该有的字段，最多 3000 段 */
function slimTalk(v: unknown): TalkLine[] {
  return list(v).slice(-3000).flatMap((x) => {
    const l = obj(x)
    if (typeof l.at !== 'number' || typeof l.text !== 'string' || !l.text) return []
    const p = obj(l.private)
    return [{
      at: l.at, phase: String(l.phase ?? '').slice(0, 20), text: l.text.slice(0, 4000),
      ...(typeof p.seat === 'number' ? { private: { seat: p.seat, name: String(p.name ?? '').slice(0, 40), ...(list(p.with).length ? { with: nums(p.with).slice(0, 30) } : {}) } } : {}),
    }]
  })
}

/** 中途换掉的角色（现在没人拿着了）：复盘长图前面几夜要画它的图标 */
function goneCards(g: Obj) {
  const had = new Set(list(g.allLogs).flatMap((e) => (obj(e).type === 0 ? list(obj(e).playerCharacters) : [])))
  for (const c of list(g.playersAssignedCharacters)) had.delete(obj(c).name)
  return [...list(g.playableCharacters), ...list(g.characters), ...list(g.travelers)].map(slimCharacter)
    .filter((c) => had.has(c.name) && had.delete(c.name))
}

export function slimFinal(final: FinalInfo): FinalInfo {
  const g = obj(final.game), gone = goneCards(g)
  return {
    winner: final.winner,
    results: final.results,
    roles: realRoles(final.game, final.roles),
    recap: final.recap ?? null,
    // 玩家评选 MVP、座位昵称（战绩里点开一局显示谁当选）
    ...(final.mvp ? { mvp: { counts: nums(final.mvp.counts), winners: nums(final.mvp.winners) } } : {}),
    ...(final.names ? { names: list(final.names).map((n) => String(n ?? '').slice(0, 40)) } : {}),
    // 录下来转成的文字（公聊、私聊）：战绩里点开一局的“录音”分页
    ...(final.talk?.length ? { talk: slimTalk(final.talk) } : {}),
    game: {
      playName: g.playName ?? '', gameID: g.gameID ?? '', winner: g.winner ?? '', aliveCount: g.aliveCount ?? 0,
      playersIsAlive: list(g.playersIsAlive),
      playersAssignedCharacters: list(g.playersAssignedCharacters).map(slimCharacter),
      ...(gone.length ? { playableCharacters: gone } : {}),
      allLogs: list(g.allLogs).map(slimLog),
    },
  }
}
