// 结算页“我的表现 / 全场表现”的时间线：把整局记录按第几夜、第几天摆开，每个座位每个阶段发生了什么。
// 纯数据，不翻译（显示在 online/PerfCard.tsx）。提名、处决的认法和 playMetrics.ts 的 seatPerf 一样（deathRules.ts 的 executionOf）
import { STORYTELLER_SEAT, executionOf, exileNeed, isExile, virginAfter, voteCount } from '../game/deathRules'
import { PSEUDO } from '../game/roleNames'
import { tidyGame } from '../game/tidyLogs'
import { alignment, picksOf, rolePicksOf } from './playMetrics'
import { DEMON, MINION, TRAVELER } from './roleFeats'

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {})
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number') : [])

/** 一次提名的结果：处决、流放、都没有 */
export type NomOutcome = 'executed' | 'exiled' | 'none'
export type DeathHow = 'night' | 'executed' | 'exiled' | 'day'

/** 一个座位在一个阶段里发生的事（座位号都从 1 开始） */
export type SeatEvent =
  /** 夜里用手机选了谁、选了什么角色 */
  | { k: 'pick'; seats: number[]; roles: string[] }
  /** 提名了谁（流放也在这里，exile） */
  | { k: 'nominate'; target: number; votes: number; out: NomOutcome; exile: boolean }
  /** 被谁提名 */
  | { k: 'nominated'; by: number; votes: number; out: NomOutcome; exile: boolean }
  /** 给谁投了票（dead：用的死人票） */
  | { k: 'vote'; target: number; dead: boolean; out: NomOutcome }
  /** 换了角色；side：换完以后是哪边（舞蛇人和恶魔对换这类跟着换阵营） */
  | { k: 'role'; card: string; team?: number; side?: 'good' | 'evil'; enter?: true }
  /** 被放上了一个标记（别人的角色放的） */
  | { k: 'mark'; tag: string; from: string }
  /** 转了阵营 */
  | { k: 'turned'; side: 'good' | 'evil' }
  | { k: 'death'; how: DeathHow }
  | { k: 'revived' }
  /** 说书人发到他手机上的信息（让他选、魔典、角色不算） */
  | { k: 'info'; text: string }
  /** 他在手机上打字回答的（“请发动能力”这类） */
  | { k: 'answer'; text: string }
  /** 他发给说书人的私信（ask：申请发动能力） */
  | { k: 'said'; text: string; ask?: true }

export interface Phase {
  night: boolean
  /** 第几夜、第几天 */
  n: number
  /** 每个座位（下标从 0 开始）这个阶段的事，按发生的顺序 */
  seats: SeatEvent[][]
}

/** need：过半要几票（提名时活着的人数的一半）；deadNominee：被提名时已经死了 */
interface Nom { by: number; nominee: number; votes: number; voters: number[]; dead: number[]; exile: boolean; out: NomOutcome; need: number; deadNominee: boolean }

type Side = 'good' | 'evil'

/**
 * 时间线，加上开局时每个座位是哪边（下标从 0 开始；按开局的牌和开局前挂的阵营标记）；
 * enter：每个座位从第几个阶段起在场（半路入场的旅行者是入场那个阶段，其他人是 0）
 */
export interface Timeline { phases: Phase[]; start: (Side | undefined)[]; enter: number[] }

const SENT = /^(?:发给(\d+)号：|To #(\d+): )([\s\S]*)$/ // i18n-ignore 认以前记下的文字
const NOT_INFO = /^(?:角色：|Character: |请选 |Choose |请发动能力|Use your ability|Use ability: )/ // i18n-ignore
const ANSWER = /^(?:发动能力：|Used ability: )([\s\S]+)$/ // i18n-ignore
const SAID = /^(?:私信：|Message: )([\s\S]+)$/ // i18n-ignore
const ASK = /^(?:申请发动能力|Asks to use ability)(?:：|: )?([\s\S]*)$/ // i18n-ignore

/**
 * 说书人发给某个座位的一条（记录里 messager 21 的发言）：发给几号、是不是信息、内容。
 * 新的记录看 sentTo / sentKind；以前的从“发给3号：……”的文字认（中英文都认）
 */
export function sentInfo(e: { type?: unknown; messager?: unknown; message?: unknown; sentTo?: unknown; sentKind?: unknown }): { seat: number; info: boolean; text: string } | null {
  if (e.type !== 3 || e.messager !== STORYTELLER_SEAT) return null
  const m = SENT.exec(String(e.message ?? ''))
  if (!m) return null
  const seat = typeof e.sentTo === 'number' ? e.sentTo : Number(m[1] ?? m[2])
  const text = m[3].trim()
  const info = e.sentKind ? e.sentKind === 'text' : text !== '魔典' && text !== 'Grimoire' && !NOT_INFO.test(text) // i18n-ignore
  return { seat, info, text }
}

export function gameTimeline(game: unknown): Phase[] {
  return timelineOf(game).phases
}

/**
 * 整局时间线。死亡按记录里的位置算：白天点的就是白天死的（说书人天亮后才点的昨晚死的人也是，
 * 分不出来，精神病患者这类白天杀人的也是还没提名就死），和 seatPerf 一样。记录先用 tidyLogs.ts 整理，也和它一样
 */
export function timelineOf(game: unknown): Timeline {
  const g = obj(game)
  const { logs } = tidyGame(game)
  const cards = Array.isArray(g.playersAssignedCharacters) ? g.playersAssignedCharacters : []
  const seats = Math.max(cards.length, ...logs.map((e) => (e.messager > 0 && e.messager < STORYTELLER_SEAT ? e.messager : 0)))
  const phases: Phase[] = []
  const valid = (n: number) => n >= 1 && n <= seats
  const add = (who: number, ev: SeatEvent, phase = phases.at(-1)) => { if (phase && valid(who)) phase.seats[who - 1].push(ev) }
  /** 每个阶段开始时各座位拿的牌：一个阶段里换来换去最后换回来的（比如变成戏子又变回去）不算换了角色，换了几次只写最后一次 */
  let phaseCards = new Map<number, string>()
  const tidyRoles = () => {
    const phase = phases.at(-1)
    if (!phase) return
    phase.seats.forEach((evs, i) => {
      const roles = evs.filter((e) => e.k === 'role')
      if (!roles.length) return
      const last = roles.at(-1)!
      const keep = last.k === 'role' && last.card !== phaseCards.get(i + 1) ? last : null
      // 入场那一下被后面换来换去的盖掉了：入场的记号留在最后那条上
      if (keep?.k === 'role' && roles.some((e) => e.k === 'role' && e.enter)) keep.enter = true
      phase.seats[i] = evs.filter((e) => e.k !== 'role' || e === keep)
    })
  }
  const open = (night: boolean, n: number) => {
    tidyRoles()
    flips.clear()
    phaseCards = new Map(curCard)
    phases.push({ night, n, seats: Array.from({ length: seats }, () => []) })
  }

  let started = false, day = 0, night = 0, isDay = false
  const dead = new Set<number>()
  const curCard = new Map<number, string>()
  const side = new Map<number, Side>()
  let start: (Side | undefined)[] | null = null
  /** 开局前挂着角色自己的同名标记（拿着镇民牌的双生花）：开局时没人拿着这张牌，就按那个角色定阵营（见 playMetrics.ts） */
  const secret = new Map<number, { name: string; team: number }>(), aligned = new Set<number>()
  const begin = () => {
    if (!start) {
      const held = new Set(curCard.values())
      for (const [who, r] of secret) if (!held.has(r.name)) side.set(who, r.team === MINION || r.team === DEMON ? 'evil' : 'good')
      start = Array.from({ length: seats }, (_, i) => side.get(i + 1))
    }
    started = true
  }
  /**
   * 这个阶段换角色换了阵营的（比如被麻脸巫婆变成爪牙）：之后又挂上原来那边的阵营标记，是保持阵营，不算换阵营
   */
  const flips = new Map<number, { ev: Extract<SeatEvent, { k: 'role' }>; before: Side }>()
  const traveler = new Set<number>(), travelerSet = new Set<number>()
  const enter = Array.from({ length: seats }, () => 0)
  const joined = new Set<number>()
  let today: Nom[] = [], execFrom = 0
  /** 刚发起、等着记票的提名 */
  let pending: Nom | null = null

  /** 天黑、记录完：把今天每次提名、投票写进时间线 */
  const closeDay = () => {
    if (!isDay) return
    // 处决已经死了的人（比如涡流在场时“交差”）：不会有死亡记录。上一次处决之后，得票最多的只有他一个、票数过半，就算处决了
    const round = today.slice(execFrom).filter((x) => !x.exile)
    if (round.length) {
      const top = Math.max(...round.map((x) => x.votes))
      const tops = round.filter((x) => x.votes === top)
      if (tops.length === 1 && tops[0].deadNominee && tops[0].out === 'none' && tops[0].need > 0 && top >= tops[0].need) tops[0].out = 'executed'
    }
    const phase = phases.at(-1)
    for (const x of today) {
      add(x.by, { k: 'nominate', target: x.nominee, votes: x.votes, out: x.out, exile: x.exile }, phase)
      // 提名自己只写一条“提名了自己”
      if (x.nominee !== x.by) add(x.nominee, { k: 'nominated', by: x.by, votes: x.votes, out: x.out, exile: x.exile }, phase)
      for (const v of x.voters) add(v, { k: 'vote', target: x.nominee, dead: x.dead.includes(v), out: x.out }, phase)
    }
    today = []
    execFrom = 0
    pending = null
  }

  for (const [i, e] of logs.entries()) {
    switch (e.type) {
      case 8: begin(); break
      case 7:
        // 开局后加进来的座位（多半是旅行者）：线从这个阶段才开始画，之后头一次拿到的牌是入场
        if (started && valid(e.messager)) { enter[e.messager - 1] = Math.max(0, phases.length - 1); joined.add(e.messager) }
        break
      case 9: case 11: closeDay(); begin(); isDay = false; night += 1; open(true, night); break
      case 10: closeDay(); begin(); isDay = true; day += 1; open(false, day); break
      case 0: {
        const who = e.messager
        const card = Array.isArray(e.playerCharacters) ? String(e.playerCharacters[0] ?? '') : ''
        const team = nums(e.playerTeams)[0]
        if (!card) break
        if (!started) {
          curCard.set(who, card)
          if (team === TRAVELER) traveler.add(who)
          if (!side.has(who) && team !== undefined) side.set(who, team === MINION || team === DEMON ? 'evil' : 'good')
          break
        }
        if (curCard.get(who) === card) break
        const first = !curCard.has(who)
        curCard.set(who, card)
        const ev: Extract<SeatEvent, { k: 'role' }> = { k: 'role', card, team }
        if (first && joined.has(who)) ev.enter = true
        // 半路换成旅行者是入场：之后头一次挂的阵营标记是入场定阵营，线从这个阶段才开始画
        if (team === TRAVELER && !traveler.has(who)) {
          traveler.add(who)
          travelerSet.delete(who)
          ev.enter = true
          if (valid(who) && phases.length && !joined.has(who)) enter[who - 1] = phases.length - 1
        }
        // 换成另一边的角色就跟着换阵营（旅行者不看牌）
        const before = side.get(who)
        const after: Side | undefined = team === undefined || team === TRAVELER || traveler.has(who) ? before : team === MINION || team === DEMON ? 'evil' : 'good'
        if (after) { ev.side = after; side.set(who, after) }
        if (before && after && before !== after) flips.set(who, { ev, before })
        add(who, ev)
        break
      }
      case 1: {
        const who = e.messager
        if (!valid(who)) break
        const s = alignment(e.message)
        if (!started) {
          if (s) { side.set(who, s); secret.delete(who); aligned.add(who) }
          const team = nums(e.playerTeams)[1], name = String(e.source ?? '').trim()
          if (!s && !aligned.has(who) && name && String(e.message ?? '').trim() === name && !PSEUDO.has(name) && team !== undefined && team < TRAVELER) secret.set(who, { name, team })
          break
        }
        if (s) {
          // 旅行者头一次挂阵营标记是入场时定阵营；挂上和现在一样的不算换阵营
          if (traveler.has(who) && !travelerSet.has(who)) {
            travelerSet.add(who)
            side.set(who, s)
            // 入场这个阶段里换成旅行者的那几条都是这边
            for (const x of phases.at(-1)?.seats[who - 1] ?? []) if (x.k === 'role' && x.team === TRAVELER) x.side = s
            break
          }
          const flip = flips.get(who)
          if (flip && flip.before === s) { flip.ev.side = s; side.set(who, s); flips.delete(who); break }
          if (side.get(who) !== s) add(who, { k: 'turned', side: s })
          side.set(who, s)
          break
        }
        const from = String(e.source ?? '')
        const tag = String(e.message ?? '').trim()
        // 自己的角色给自己放的（“已用能力”这类）不写
        if (tag && from && from !== curCard.get(who)) add(who, { k: 'mark', tag, from })
        break
      }
      case 3: {
        if (!started) break
        const sent = sentInfo(e)
        if (sent) { if (sent.info && sent.text) add(sent.seat, { k: 'info', text: sent.text }); break }
        const answer = ANSWER.exec(String(e.message ?? ''))?.[1]?.trim()
        if (answer && !picksOf(e).length) { add(e.messager, { k: 'answer', text: answer }); break }
        const msg = String(e.message ?? '')
        const said = SAID.exec(msg)?.[1]?.trim()
        if (said) { add(e.messager, { k: 'said', text: said }); break }
        const ask = ASK.exec(msg)
        if (ask) { add(e.messager, { k: 'said', text: ask[1].trim(), ask: true }); break }
        if (isDay) break
        const picked = picksOf(e), roles = rolePicksOf(e)
        if (!picked.length && !roles.length) break
        // 同一晚选了一样的（说书人重发了一次又选一遍）只写一条
        const same = (x: SeatEvent) => x.k === 'pick' && x.seats.join() === picked.join() && x.roles.join() === roles.join()
        if (!(phases.at(-1)?.seats[e.messager - 1] ?? []).some(same)) add(e.messager, { k: 'pick', seats: picked, roles })
        break
      }
      case 4: {
        if (!isDay) break
        const [by, nominee] = nums(e.playerNumbers)
        pending = {
          by: by ?? -1, nominee: nominee ?? STORYTELLER_SEAT, votes: 0, voters: [], dead: [], exile: isExile(e), out: 'none',
          need: isExile(e) ? 1 : Math.ceil(Math.max(0, seats - dead.size) / 2), deadNominee: nominee !== undefined && dead.has(nominee),
        }
        today.push(pending)
        break
      }
      case 5: {
        const last = pending ?? today.at(-1)
        pending = null
        if (!last) break
        last.votes = voteCount(e)
        // 按投票时活着几个算（流放是全部玩家的一半）：后来才加进来的旅行者不算在里面
        if (last.exile) last.need = exileNeed(e)
        else if (typeof e.alive === 'number') last.need = Math.ceil(e.alive / 2)
        last.voters = nums(e.playerNumbers).filter(valid)
        last.dead = last.voters.filter((n) => dead.has(n))
        break
      }
      case 6: {
        const who = e.messager
        if (!valid(who) || !started) break
        let how: DeathHow = isDay ? 'day' : 'night'
        if (isDay) {
          const exiled = today.find((x) => x.exile && x.nominee === who && x.votes > 0 && x.votes >= x.need && x.out === 'none')
          const hit = exiled ? undefined : executionOf(today.filter((x) => !x.exile), execFrom, who)
          // 提名贞洁者当场被处决：记录里没有这次提名，按贞洁者紧接着给自己挂的标记认，补一条提名（没有投票）
          const virgin = !exiled && !hit && !pending ? virginAfter(logs, i, who) : null
          if (exiled) { exiled.out = 'exiled'; how = 'exiled' }
          else if (hit) { hit.out = 'executed'; how = 'executed'; execFrom = today.filter((x) => !x.exile).length }
          else if (virgin) {
            today.push({ by: who, nominee: virgin, votes: 0, voters: [], dead: [], exile: false, out: 'executed', need: 0, deadNominee: false })
            how = 'executed'
            execFrom = today.filter((x) => !x.exile).length
          }
        }
        add(who, { k: 'death', how })
        dead.add(who)
        break
      }
      case 12:
        if (valid(e.messager) && started) { dead.delete(e.messager); add(e.messager, { k: 'revived' }) }
        break
    }
  }
  closeDay()
  tidyRoles()
  // 记录最后多出来的空阶段（点了入夜就结束游戏）去掉
  while (phases.length && phases.at(-1)!.seats.every((s) => !s.length)) phases.pop()
  return { phases, start: start ?? Array.from({ length: seats }, (_, i) => side.get(i + 1)), enter: enter.map((k) => Math.min(k, Math.max(0, phases.length - 1))) }
}

/** 一个座位最后怎么死的（被救活过的按最后一次） */
export function lastDeath(phases: Phase[], seat: number): { how: DeathHow; phase: Phase } | null {
  let out: { how: DeathHow; phase: Phase } | null = null
  for (const phase of phases) {
    for (const ev of phase.seats[seat] ?? []) {
      if (ev.k === 'death') out = { how: ev.how, phase }
      if (ev.k === 'revived') out = null
    }
  }
  return out
}
