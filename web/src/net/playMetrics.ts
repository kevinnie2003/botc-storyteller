// 战绩里的“个人表现”、AI 复盘里的 MVP、说书人带的局的摘要（纯函数，不用翻译）。
// 中转记战绩、同步存档时用它算好存下（relay/src/index.ts、accounts.ts），网页只负责显示。测试在 relay/test/account.test.ts 和 playMetrics.test.ts
import type { GameLogEntry } from '../game/types'
import { STORYTELLER_SEAT, executionOf, exileNeed, isExile, virginAfter, voteCount } from '../game/deathRules'
import type { HostedGame, SeatPerf, SeatRole } from './protocol'
import { PSEUDO, isPseudoRole, isRoleName } from '../game/roleNames'
import { sideOf } from '../game/side'
import { tidyGame } from '../game/tidyLogs'
import { DEMON, MINION, OUTSIDER, TRAVELER, featsOf, isF4, type Feat, type Nomination, type PerfCtx } from './roleFeats'

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {})
const logsOf = (game: unknown): GameLogEntry[] => {
  const l = obj(game).allLogs
  return Array.isArray(l) ? l.filter((e): e is GameLogEntry => !!e && typeof e === 'object' && typeof (e as Obj).type === 'number') : []
}
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number') : [])

/** 记录的时间戳：现在是毫秒，很早的存档里可能是秒 */
const ms = (ts: unknown) => (typeof ts === 'number' && ts > 0 ? (ts < 1e11 ? ts * 1000 : ts) : 0)

/** 一局多少分钟：第一条到最后一条记录，最多算到结束那一刻（结束后再打开存档改东西也会加记录）。精简过的复盘没有时间戳，就没有 */
export function gameMinutes(game: unknown): number | undefined {
  const logs = logsOf(game)
  const first = ms(logs[0]?.timestamp), end = ms((game as Obj | null)?.endedAt)
  let last = ms(logs.at(-1)?.timestamp)
  if (end > first) last = Math.min(last, end)
  const m = Math.round((last - first) / 60000)
  return first && last && m > 0 && m < 24 * 60 ? m : undefined
}

/**
 * 一天里上过处决台的人：票数过半、比之前的都多就上台；和台上的人平票，两个都下台（之后要超过这个票数才能上台）
 */
function onBlock(today: readonly Nomination[]): Set<number> {
  const out = new Set<number>()
  let top = 0
  for (const x of today) {
    if (x.need <= 0 || x.votes < x.need) continue
    if (x.votes > top) { top = x.votes; out.add(x.nominee) }
  }
  return out
}

/** 几天、几夜 */
function dayNight(logs: GameLogEntry[]) {
  return { days: logs.filter((e) => e.type === 10).length, nights: logs.filter((e) => e.type === 9 || e.type === 11).length }
}

/** 个人表现算法的版本：加了新的项就加一，以前记的战绩读的时候从存下的复盘重算（relay/src/accounts.ts 的 plays） */
/** 玩家在手机上点“这次不发动”时记录里写的（中英文界面各一种） */
const SKIPPED = /^(这次不发动|Not this time)$/ // i18n-ignore 记录里的数据

export const PERF_VERSION = 17
/** 说书人带局摘要的版本，同上（accounts.ts 的 hosted） */
export const HOSTED_VERSION = 8

/** 挂上的标记把人定成哪边：“善良”“变成邪恶”这类（和魔典判胜负用同一套认法，game/side.ts） */
export const alignment = sideOf

/**
 * 真实身份里写成“善良”“邪恶”这类的（2026-12-22 以前，挂过这两个标记的座位会记成这样）换回手上那张牌。没有要换的原样返回
 */
export function realRoles(game: unknown, roles: SeatRole[] | undefined): SeatRole[] | undefined {
  const cards = obj(game).playersAssignedCharacters
  if (!roles?.some((r) => r && isPseudoRole(r.name)) || !Array.isArray(cards)) return roles
  return roles.map((r, i) => {
    const c = obj(cards[i])
    if (!r || !isPseudoRole(r.name) || typeof c.name !== 'string' || !c.name) return r
    return { ...r, name: c.name, team: typeof c.team === 'string' ? c.team : '', icon: typeof c.imageURL === 'string' ? c.imageURL : '' }
  })
}

/** 游戏结束时还活着几个人（存档里的 playersIsAlive） */
function aliveAtEnd(game: unknown): number | undefined {
  const alive = obj(game).playersIsAlive
  return Array.isArray(alive) && alive.length ? alive.filter((x) => x === true).length : undefined
}

/**
 * 一个座位（seat 从 0 开始）这一局的表现。记录里的座位号从 1 开始。
 * 处决的判断和 deaths.ts 的 deathKinds 共用 deathRules 的 executionOf：白天死的人是当天（上一次处决之后）得票最多的被提名者就是被处决（流放也算）。
 * 阵营按游戏结束时算（roles 的 evil）；角色变化看开局以后的“获得角色”记录，阵营变化看开局以后挂上的“善良”“邪恶”标记。
 * 我换角色按阶段算：一个夜晚或白天结束时手上的牌和这个阶段开始时不一样才算换了一次（说书人点错再改、改回原样都不算，以前会算成换了两次）。
 * 记录先用 game/tidyLogs.ts 整理：点错的死亡、没发给玩家的换角色去掉，最后一天漏点的处决补上。
 * 这里只算谁都有的项，角色专属的在 roleFeats.ts 的表里
 */
export function seatPerf(game: unknown, seat: number, sent?: SeatRole[]): SeatPerf {
  const roles = realRoles(game, sent)
  const { logs, alive } = tidyGame(game)
  const me = seat + 1
  const cards = obj(game).playersAssignedCharacters
  const seats = Math.max(Array.isArray(cards) ? cards.length : 0, roles?.length ?? 0)
  const teamOf = (n: number) => roles?.[n - 1]?.team ?? (Array.isArray(cards) ? obj(cards[n - 1]).team : undefined)
  const p: SeatPerf = { nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, ...dayNight(logs), v: PERF_VERSION }
  const bump = (k: 'revived' | 'deadVotes' | 'deadVoteDemon' | 'selfVote' | 'keyVote' | 'votedTeammate' | 'roleChanges' | 'selfNomExecuted' | 'blockSaved' | 'calledDemon' | 'nomExecuted' | 'nomsTotal' | 'nomDays' | 'firstNoms' | 'clutchDemon' | 'hagChanges' | 'soloNoms' | 'zeroNoms' | 'oneShort' | 'enemyNomExecuted') => { p[k] = (p[k] ?? 0) + 1 }
  /** 记下角色表里返回的项 */
  const give = (k: Feat | false | null | undefined | 0 | '' | (Feat | false | null | undefined | 0 | '')[]) => {
    if (Array.isArray(k)) { k.forEach(give); return }
    if (!k) return
    if (k === 'hagChanges') bump(k)
    else p[k] = true
  }
  // 开局时每个座位的角色类型、牌（记录里开局前的“获得角色”）；每个座位现在拿的牌（记录里的“获得角色”，没有就看分到的牌）
  const startTeams = new Map<number, number>(), startCards = new Map<number, string>()
  /** 恶魔在手机上点了“这次不发动”的那几晚 */
  const heldNights = new Set<number>()
  /** 每晚恶魔在手机上选了谁；恶魔选了我（我还活着）的那几晚和当时恶魔的牌 */
  const demonPicks = new Map<number, number[]>(), pickedMe = new Map<number, string>()
  const curCards = new Map<number, string>(), curTeams = new Map<number, number>()
  /** 记录里每个座位最后拿到的牌 */
  const lastCards = new Map(logs.flatMap((e) => (e.type === 0 && Array.isArray(e.playerCharacters) && e.playerCharacters[0] ? [[e.messager, String(e.playerCharacters[0])] as const] : [])))
  /** 我在哪几个晚上换了角色 */
  const myGainNights = new Set<number>()
  /**
   * 这个座位此刻是不是恶魔（爪牙）：后来才当上恶魔的（小恶魔自杀传位、红唇女郎），以前几晚不算；疯子拿着恶魔牌也不算。
   * 现在这张就是最后那张牌的，按结束时的真实身份；换牌没进记录的分不清是哪晚换的，也按结束时的
   */
  const isNow = (n: number, team: number, name: string) => {
    const held = Array.isArray(cards) ? String(obj(cards[n - 1]).name ?? '') : ''
    const card = curCards.get(n)
    return card === undefined || card === held || lastCards.get(n) !== held ? teamOf(n) === name : curTeams.get(n) === team
  }
  const c: PerfCtx = {
    me, seats, isDay: false, day: 0, night: 0, dead: new Set(), today: [], exiles: [], pending: null,
    dayDeaths: 0, nightDeaths: 0, execsToday: 0, myNomsToday: 0, outsiderDiedLastDay: false,
    nightDead: new Map(), gains: [], execs: [], myDeath: null, othersBecameDemon: false, perf: p,
    marks: [], noms: [], picks: [],
    peaceful: (n) => !c.nightDead.get(n)?.length && !dawnDead.has(n),
    demonHeld: (n) => heldNights.has(n),
    demonPicked: (n) => demonPicks.get(n) ?? [],
    killedAt: (n) => [...(c.nightDead.get(n) ?? []), ...(dawnDead.get(n) ?? [])],
    teamOf,
    myTeam: () => myTeam,
    isDemon: (n) => isNow(n, DEMON, 'demon'),
    isMinion: (n) => isNow(n, MINION, 'minion'),
    evilOf: (n) => roles?.[n - 1]?.evil,
    cardOf: (n) => curCards.get(n) ?? (Array.isArray(cards) ? String(obj(cards[n - 1]).name ?? '') : ''),
    startCard: (n) => startCards.get(n) ?? '',
    startTeam: (n) => startTeams.get(n),
    aliveNeighbors: () => {
      const out: number[] = []
      for (const step of [-1, 1]) {
        for (let k = 1; k < seats; k++) {
          const n = ((me - 1 + step * k + seats * k) % seats) + 1
          if (!c.dead.has(n)) { out.push(n); break }
        }
      }
      return out
    },
  }
  /** 我现在拿的牌、开局拿的牌（记录里的“获得角色”）；角色表里我现在这张牌的那一行 */
  let myCard = '', myStart = ''
  /** 这个阶段开始时我拿的牌、我现在这张牌的角色类型 */
  let myPhaseCard = '', myTeam: number | undefined
  const mine = () => featsOf(myCard)
  let started = false
  /** 今天被处决的人；上一次处决之后的提名从 today 的第几项起；今天有没有外来者死 */
  let executedToday = new Set<number>(), execFrom = 0, outsiderDiedToday = false
  /** 最近一个白天没有处决，而且之后没人死（涡流） */
  let lastDayClean = false
  /** 天亮后、当天第一次提名前死了人（不是处决）的是哪几晚的第二天：说书人天亮后才点昨晚死的人 */
  const dawnDead = new Map<number, number[]>()
  /**
   * 流放（提名旅行者，今天的在 c.exiles）：不是提名，不算提名、投票次数，也不算处决（流放和处决可以在同一天）。
   * exileVote 是刚发起、等着记票的那次流放；死人投流放票不用掉死人票
   */
  let exileVote: Nomination | null = null
  /** 旅行者入场时说书人挂的“善良”“邪恶”是定阵营，不是换阵营：记下已经定过的旅行者座位 */
  const travelerAligned = new Set<number>()
  /** 开局前挂在我身上的“善良”“邪恶”（比如善良的爪牙）：开局时我是哪边 */
  let setupSide: 'good' | 'evil' | null = null
  /** 开局前挂在我身上、和角色同名的那个角色自己的标记（拿着镇民牌的双生花）：那个角色和它的类型，开局时没人拿着这张牌才算我的真实身份 */
  let secretRole: { name: string; team: number } | null = null
  /** 我现在是哪边（开局时按牌和开局前的标记定，之后跟着阵营标记变）：挂上和现在一样的标记不算换阵营，比如被麻脸巫婆变成爪牙、挂“善良”保持阵营 */
  let mySide: 'good' | 'evil' | null = null

  /** 这一晚谁用手机选了谁（座位 → 选的人），整局最多的一晚有几个别人选了我 */
  let nightPicks = new Map<number, Set<number>>(), chosenMost = 0
  /** 一晚结束：几个别人选了我、有没有互相选 */
  const closeNight = () => {
    const by = [...nightPicks].filter(([who, seats]) => who !== me && seats.has(me)).map(([who]) => who)
    chosenMost = Math.max(chosenMost, by.length)
    if (by.some((who) => nightPicks.get(me)?.has(who))) p.mutualPick = true
    nightPicks = new Map()
  }
  /** 我投过票的提名里，被提名的人；我死后又有几次提名 */
  const votedFor: number[] = []
  let nomsSinceDeath = 0
  /** 有人拿过无神论者的牌；说书人被票数过半处决过 */
  let atheistSeen = false, godExec = false

  /** 开始游戏那一刻定下我是哪边 */
  const startSide = () => {
    if (started || mySide) return
    if (!setupSide && secretRole && ![...startCards.values()].includes(secretRole.name)) {
      startTeams.set(me, secretRole.team)
      setupSide = secretRole.team === MINION || secretRole.team === DEMON ? 'evil' : 'good'
    }
    const team = startTeams.get(me)
    mySide = setupSide ?? (team === undefined ? null : team === MINION || team === DEMON ? 'evil' : 'good')
  }

  /** 一个阶段结束：我手上的牌和阶段开始时不一样，算换了一次角色 */
  const closePhase = () => {
    if (!started || !myCard || !myPhaseCard || myCard === myPhaseCard) { if (myCard) myPhaseCard = myCard; return }
    myPhaseCard = myCard
    bump('roleChanges')
    if (myTeam === DEMON && startTeams.get(me) !== DEMON) p.becameDemon = true
    if (myTeam === DEMON && startTeams.get(me) === OUTSIDER) p.possessed = true
    // 恶魔被舞蛇人换走了
    if (startTeams.get(me) === DEMON && isRoleName(myCard, '舞蛇人')) p.charmedAway = true // i18n-ignore
    give(featsOf(myStart)?.myGain?.(c, myCard, myTeam))
  }

  /** 一天结束（天黑、或者记录完了） */
  const closeDay = () => {
    if (c.isDay) give(mine()?.dayEnd?.(c))
    if (c.isDay) lastDayClean = executedToday.size === 0
    for (const x of c.today) {
      if (x.by === me && x.nominee !== me && x.votes === 1 && x.voters.length === 1 && x.voters[0] === me) bump('soloNoms')
      if (x.by === me && x.nominee !== me && c.today.some((y) => y.by === x.nominee && y.nominee === me)) p.faceOff = true
      if (x.nominee === me && x.by !== me && x.counted && x.votes === 0 && !x.voters.length) bump('zeroNoms')
      if (x.nominee === me && x.votes > 0 && x.votes === x.need - 1 && !executedToday.has(me) && !c.dead.has(me)) bump('oneShort')
    }
    c.outsiderDiedLastDay = c.isDay && outsiderDiedToday
    // 我上了处决台（票数过半、比之前的都多；平票时谁都不在台上）却没被处决。已经死了的人上台是处决死人（涡流在场时交差），不算
    if (c.isDay && !executedToday.has(me) && !c.dead.has(me) && onBlock(c.today).has(me)) bump('blockSaved')
    // 得票最多的只有一个人、票数过半，当天却没人被处决（他已经死了的是处决了死人，不算）
    if (c.isDay && c.today.length && !executedToday.size) {
      const top = Math.max(...c.today.map((x) => x.votes))
      const tops = c.today.filter((x) => x.votes === top)
      if (tops.length === 1 && tops[0].need > 0 && top >= tops[0].need && !c.dead.has(tops[0].nominee)) give(mine()?.block?.(c, tops[0].nominee))
      // 说书人票数过半、得票最多（没有无神论者的局，说书人本不该被提名），胜负在结算时看
      if (tops.length === 1 && tops[0].need > 0 && top >= tops[0].need && tops[0].nominee === STORYTELLER_SEAT) godExec = true
    }
    c.execsToday = 0
    c.myNomsToday = 0
    c.dayDeaths = 0
    outsiderDiedToday = false
    c.today = []
    c.exiles = []
    exileVote = null
    executedToday = new Set()
    execFrom = 0
    c.pending = null
  }

  /**
   * 白天有人死了、不是处决：是不是提名当场死的（女巫诅咒的人提名、提名贞洁者、魔像提名）。
   * 提名和投票要投完票才一起记下来，所以当场死的人记录里排在那次提名前面：往后看，下一次提名之前没别的死亡、没换阶段，
   * 那次提名是他提名的或者提名他的，就是它。没投票就放弃的提名不进记录，只认得出女巫：他挂着女巫昨晚放的标记
   */
  const nomAfter = (i: number, who: number): { by: number; nominee: number } | null => {
    for (let k = i + 1; k < logs.length; k++) {
      const x = logs[k]
      if (x.type === 6 || x.type === 10 || x.type === 11 || x.type === 12) break
      if (x.type !== 4 || isExile(x)) continue
      const [by, nominee] = nums(x.playerNumbers)
      return by === who || nominee === who ? { by, nominee } : null
    }
    const cursed = c.marks.some((m) => m.who === who && m.night === c.night && !m.isDay && isRoleName(m.from, '女巫')) // i18n-ignore
    return cursed ? { by: who, nominee: -1 } : null
  }

  for (const [i, e] of logs.entries()) {
    switch (e.type) {
      case 8: startSide(); started = true; break
      case 9: case 11: startSide(); closePhase(); closeDay(); closeNight(); started = true; c.isDay = false; c.night += 1; c.nightDeaths = 0; break
      case 10: closePhase(); closeDay(); closeNight(); started = true; c.isDay = true; c.day += 1; lastDayClean = false; break
      case 0: {
        const who = e.messager
        const team = nums(e.playerTeams)[0]
        const card = Array.isArray(e.playerCharacters) ? String(e.playerCharacters[0] ?? '') : ''
        if (who === me && card) {
          if (started && !c.isDay && card !== myCard) myGainNights.add(c.night)
          myCard = card
          myTeam = team
        }
        const prevCard = c.cardOf(who), prevTeam = curTeams.get(who) ?? (c.isDemon(who) ? DEMON : undefined)
        if (card) { curCards.set(who, card); curTeams.set(who, team) }
        if (card && isRoleName(card, '无神论者')) atheistSeen = true // i18n-ignore
        if (!started) { startTeams.set(who, team); startCards.set(who, card); if (who === me) myStart = myPhaseCard = card; break }
        // 我的在阶段结束时算（closePhase）
        if (who !== me) {
          if (team === DEMON) c.othersBecameDemon = true
          if (card) c.gains.push({ who, card, night: c.night })
          give(mine()?.otherGain?.(c, { who, card, team, prevCard, prevTeam }))
        }
        break
      }
      case 1: {
        if (!started && e.messager === me) {
          const aligned = alignment(e.message)
          setupSide = aligned ?? setupSide
          const team = nums(e.playerTeams)[1], name = String(e.source ?? '').trim()
          if (!aligned && name && String(e.message ?? '').trim() === name && !PSEUDO.has(name) && team !== undefined && team < TRAVELER) secretRole = { name, team }
        }
        let side = started ? alignment(e.message) : null
        // 旅行者头一次挂上阵营标记是入场时定阵营
        if (side && (curTeams.get(e.messager) === TRAVELER || teamOf(e.messager) === 'traveler') && !travelerAligned.has(e.messager)) {
          travelerAligned.add(e.messager)
          side = null
        }
        if (side && e.messager === me) {
          if (side !== mySide) p.turned = side
          mySide = side
        }
        if (side === 'evil' && e.messager !== me) give(mine()?.turnEvil?.(c, e.messager))
        // 开局就放好的标记（红鲱鱼、“是酒鬼”这类）也记下，night 是 0；只有开局以后放的才算“说书人放了标记”
        if (e.messager > 0) {
          const m = { who: e.messager, from: String(e.source ?? ''), effect: String(e.message ?? ''), night: c.night, isDay: c.isDay, noms: c.noms.length }
          c.marks.push(m)
          if (started) give(mine()?.mark?.(c, m))
        }
        break
      }
      case 3: {
        if (!started || c.isDay || e.messager < 1 || e.messager >= STORYTELLER_SEAT) break
        if (c.isDemon(e.messager) && SKIPPED.test(String(e.message ?? '').trim())) heldNights.add(c.night)
        const seats = picksOf(e)
        if (seats.length && c.isDemon(e.messager)) {
          demonPicks.set(c.night, seats)
          if (e.messager !== me && seats.includes(me) && !c.dead.has(me)) pickedMe.set(c.night, c.cardOf(e.messager))
        }
        // 同一晚重选了（说书人重发了一次）以最后一次为准
        if (seats.length) nightPicks.set(e.messager, new Set(seats))
        if (e.messager !== me) break
        const roles = rolePicksOf(e)
        if (!seats.length && !roles.length) break
        const pick = { night: c.night, seats, roles }
        c.picks.push(pick)
        give(mine()?.pick?.(c, pick))
        break
      }
      case 4: {
        const [by, nominee] = nums(e.playerNumbers)
        exileVote = null
        if (isExile(e)) {
          c.pending = null
          exileVote = { by: by ?? -1, nominee: nominee ?? STORYTELLER_SEAT, votes: 0, voters: [], dead: [], need: 1 }
          c.exiles.push(exileVote)
          break
        }
        if (by === me) { p.nominations += 1; c.myNomsToday += 1 }
        if (nominee === me) p.nominated += 1
        bump('nomsTotal')
        if (c.dead.has(me)) nomsSinceDeath += 1
        // 今天第一个提名
        if (c.isDay && !c.today.length) { bump('nomDays'); if (by === me) bump('firstNoms') }
        c.pending = by && nominee ? { by, nominee } : null
        // 处决要的票数：活人的一半（向上取整）
        const nom: Nomination = { by: by ?? -1, nominee: nominee ?? STORYTELLER_SEAT, votes: 0, voters: [], dead: [], need: Math.ceil(Math.max(0, seats - c.dead.size) / 2) }
        c.today.push(nom)
        c.noms.push(nom)
        give(mine()?.nominate?.(c, by ?? -1, nominee ?? STORYTELLER_SEAT))
        break
      }
      case 5: {
        c.pending = null
        if (exileVote) {
          const ex = exileVote
          exileVote = null
          ex.votes = voteCount(e)
          ex.need = exileNeed(e)
          ex.voters = nums(e.playerNumbers).filter((n) => n < STORYTELLER_SEAT)
          ex.dead = ex.voters.filter((n) => c.dead.has(n))
          give(mine()?.vote?.(c, ex))
          break
        }
        const last = c.today.at(-1)
        if (!last) break
        last.counted = true
        last.votes = voteCount(e)
        // 按投票时活着几个算：后来才加进来的旅行者不算在里面
        if (typeof e.alive === 'number') last.need = Math.ceil(e.alive / 2)
        last.voters = nums(e.playerNumbers).filter((n) => n < STORYTELLER_SEAT)
        last.dead = last.voters.filter((n) => c.dead.has(n))
        give(mine()?.vote?.(c, last))
        if (last.voters.includes(me)) {
          p.votes += 1
          votedFor.push(last.nominee)
          if (c.dead.has(me)) bump('deadVotes')
        }
        break
      }
      case 6: {
        const who = e.messager
        // 白天被流放：今天有一次流放他、票数够了（流放的票不和提名比）
        const exiled = c.isDay ? c.exiles.find((x) => x.nominee === who && x.votes >= x.need) : undefined
        const hit = c.isDay && !exiled ? executionOf(c.today, execFrom, who) : undefined
        // 提名贞洁者当场被处决：记录里没有这次提名，按贞洁者紧接着给自己挂的标记认（deathRules 的 virginAfter），提名、被提名也补上
        const virgin = c.isDay && !hit && !exiled && !c.pending ? virginAfter(logs, i, who) : null
        // 也是处决：今天有人被处决了，后面的提名只和这之后的比
        if (virgin) {
          if (who === me) p.nominations += 1
          if (virgin === me) p.nominated += 1
          executedToday.add(who)
          execFrom = c.today.length
          c.execsToday += 1
        }
        const looked = virgin ? { by: who, nominee: virgin } : c.isDay && !hit && !exiled && !c.pending ? nomAfter(i, who) : null
        if (looked) c.pending = looked
        const onNom = !!c.pending
        if (hit) {
          executedToday.add(who)
          execFrom = c.today.length
          c.execsToday += 1
          c.execs.push({ who, by: hit.by, day: c.day, night: c.night })
          if (c.isDemon(who)) p.demonExecuted = true
          if (c.isDemon(who) && c.day === 1) p.demonDay1 = true
          if (who === me && hit.by === me) bump('selfNomExecuted')
          if (who !== me && hit.by === me) bump('nomExecuted')
          if (who !== me && hit.by === me && c.evilOf(me) !== undefined && c.evilOf(who) === !c.evilOf(me)) bump('enemyNomExecuted')
          if (who !== me && hit.by === me && c.isDemon(who)) bump('calledDemon')
          if (who !== me && hit.by === me && c.isDemon(who) && seats - c.dead.size <= 4) bump('clutchDemon')
          if (who === me && c.evilOf(me) === false && hit.voters.filter((v) => c.evilOf(v) === false).length * 2 > hit.voters.length) p.executedByTeam = true
          // 被队友卖了：我是邪恶，投票处决我的人里至少 2 个邪恶队友
          if (who === me && c.evilOf(me) === true && hit.voters.filter((v) => v !== me && c.evilOf(v) === true).length >= 2) p.soldOut = true
          if (who === me) {
            // 全票：所有人都投了，包括你自己，死了的也交了死人票
            if (seats >= 5 && Array.from({ length: seats }, (_, i) => i + 1).every((n) => hit.voters.includes(n))) p.unanimousOut = true
          }
          if (hit.voters.includes(me)) {
            p.votedOut += 1
            if (c.isDemon(who)) {
              p.votedDemon += 1
              if (hit.dead.includes(me)) bump('deadVoteDemon')
            }
            if (who === me) bump('selfVote')
            if (seats && hit.votes === hit.need) bump('keyVote')
            const mineEvil = c.evilOf(me), theirs = c.evilOf(who)
            if (who !== me && mineEvil !== undefined && mineEvil === theirs) bump('votedTeammate')
            // 挥泪斩马谡：我是邪恶，投票处决了邪恶队友（不是恶魔）
            if (who !== me && mineEvil === true && theirs === true && !c.isDemon(who)) p.votedMinion = true
            // 死后复仇：我死了，用死人票处决了以前提名过我的人
            if (who !== me && hit.dead.includes(me) && c.noms.some((n) => n.nominee === me && n.by === who)) p.deadRevenge = true
          }
        }
        if (c.isDay && !hit && !exiled && !onNom && !c.today.length) dawnDead.set(c.night, [...(dawnDead.get(c.night) ?? []), who])
        if (c.isDay) {
          c.dayDeaths += 1
          if (teamOf(who) === 'outsider') outsiderDiedToday = true
        } else {
          lastDayClean = false
          c.nightDeaths += 1
          c.nightDead.set(c.night, [...(c.nightDead.get(c.night) ?? []), who])
        }
        // 角色表里流放也按“投票死的”算（猎手、枪手这些白天技能杀人的不认它）
        give(mine()?.death?.(c, who, hit ?? exiled))
        // 往后看认出来的提名只给这一次死亡用，真正的提名记录到了再算
        if (looked) c.pending = null
        if (who === me) {
          c.myDeath = { night: c.night, isDay: c.isDay }
          p.death = hit || virgin ? 'executed' : exiled ? 'exiled' : c.isDay ? 'day' : 'night'
          p.deathDay = c.isDay ? c.day : c.night
          nomsSinceDeath = 0
        }
        c.dead.add(who)
        break
      }
      case 12:
        c.dead.delete(e.messager)
        if (e.messager === me) { delete p.death; delete p.deathDay; bump('revived') }
        else give(mine()?.revive?.(c, e.messager))
        break
    }
  }
  closePhase()
  closeDay()
  closeNight()
  if (chosenMost >= 3) p.chosenBy = chosenMost
  if (godExec && !atheistSeen) p.godExec = true
  // 恶魔选了我，我活过了那一晚（选人不当晚杀的恶魔不算；方古跳到我身上这类那晚我换了角色的不算）
  for (const [n, demon] of pickedMe) {
    if (n < 2 || ['普卡', '哈迪寂亚', '痢蛭'].some((r) => isRoleName(demon, r))) continue // i18n-ignore 角色名
    if (c.killedAt(n).includes(me) || myGainNights.has(n)) continue
    p.dodgedDemon = (p.dodgedDemon ?? 0) + 1
  }
  if (c.evilOf(me) === false && votedFor.length && votedFor.every((n) => c.evilOf(n) === true)) p.evilOnlyVotes = true
  // 旅行者被流放没有死人票
  if (p.death && p.death !== 'exiled' && nomsSinceDeath >= 3 && !p.deadVotes) p.ticketKept = true
  // 换了角色，跟着换了阵营（舞蛇人和恶魔对换、方古跳到外来者身上）：牌从善良那边换到邪恶那边（或反过来），最后的阵营也跟着变了
  if (!p.turned && p.roleChanges && myTeam !== undefined && startTeams.get(me) !== undefined && c.evilOf(me) !== undefined) {
    const isEvilTeam = (t: number) => t === MINION || t === DEMON
    const wasEvil = setupSide ? setupSide === 'evil' : isEvilTeam(startTeams.get(me)!)
    if (isEvilTeam(myTeam) !== isEvilTeam(startTeams.get(me)!) && c.evilOf(me) === isEvilTeam(myTeam) && wasEvil !== c.evilOf(me)) p.turned = c.evilOf(me) ? 'evil' : 'good'
  }
  // 开局是恶魔，后来恶魔换成了别人，我最后还是邪恶（被舞蛇人换成善良的不算传位）
  if (startTeams.get(me) === DEMON && c.othersBecameDemon && c.evilOf(me) !== false) p.passedDemon = true
  // 小怪宝局里所有邪恶玩家都照看过小怪宝（身上放过小怪宝的标记，或者写着小怪宝的标记），我是其中之一
  const sitters = new Set(c.marks.filter((m) => isRoleName(m.from, '小怪宝') || /小怪宝|monsta/i.test(m.effect)).map((m) => m.who)) // i18n-ignore
  const evils = Array.from({ length: seats }, (_, i) => i + 1).filter((n) => c.evilOf(n) === true)
  if (c.evilOf(me) === true && evils.length >= 2 && evils.every((n) => sitters.has(n))) p.monstaAll = true
  if (p.roleChanges && myStart && myCard && myStart !== myCard) p.startRole = myStart
  // 拿着 F4 的牌，其实是酒鬼
  if (roles?.[seat]?.name && isRoleName(roles[seat].name, '酒鬼') && isF4(myStart)) p.f4Drunk = true // i18n-ignore
  give(mine()?.end?.(c))
  if (lastDayClean && c.day > 0) p.noExecEnd = true
  if (alive) p.aliveEnd = alive.filter(Boolean).length
  // 我和左右两边邻座都活着，邻座都是善良（茶艺师护得住的才算；2026-12-12 横行霸道v5 里邻座是投毒者也给了）
  if (alive && alive.length >= 3) {
    const n = alive.length
    const sides = [(seat + n - 1) % n, (seat + 1) % n]
    if (alive[seat] === true && sides.every((i) => alive[i] === true && c.evilOf(i + 1) === false)) p.neighborsAlive = true
  }
  // 善良阵营只剩我一个活着
  if (alive && alive[seat] === true && c.evilOf(me) === false
    && alive.every((a, i) => i === seat || a !== true || c.evilOf(i + 1) === true)) p.soleGood = true
  const minutes = gameMinutes(game)
  if (minutes) p.minutes = minutes
  return p
}

/**
 * 玩家用手机选了的座位（从 1 开始）：记录里的 playerNumbers；以前的记录没有，从“选了 3号、5号”“Chose #3, #5”里认（附言不算）
 */
export function picksOf(e: { message?: unknown; playerNumbers?: unknown }): number[] {
  const n = nums(e.playerNumbers).filter((x) => x > 0 && x < STORYTELLER_SEAT)
  if (n.length) return n
  const text = typeof e.message === 'string' ? e.message : ''
  if (!/^(选了|Chose) /.test(text)) return [] // i18n-ignore 记录里的文字
  const body = text.split(/，附言：|, note: /)[0] // i18n-ignore
  return [...body.matchAll(/(\d{1,2})\s*号|#(\d{1,2})/g)].map((m) => Number(m[1] ?? m[2])) // i18n-ignore
}

/** 玩家用手机选了的角色：只记在文字里，“选了 3号、洗衣妇”去掉座位号就是（附言不算） */
export function rolePicksOf(e: { message?: unknown }): string[] {
  const text = typeof e.message === 'string' ? e.message : ''
  const m = /^(?:选了|Chose) (.*)$/s.exec(text) // i18n-ignore 记录里的文字
  if (!m) return []
  return m[1].split(/，附言：|, note: /)[0].split(/、|, /).map((x) => x.trim()) // i18n-ignore
    .filter((x) => x && !/^(\d{1,2}\s*号|#\d{1,2})/.test(x) && x !== '没有人' && x !== 'nobody') // i18n-ignore
}

export { seatInText } from './seatText'
import { seatInText } from './seatText'

/** AI 复盘里这个座位（从 0 开始）当了什么 MVP：win 胜方、lose 败方、mvp 旧版只有一个 MVP */
export function mvpOf(recap: unknown, seat: number): ('win' | 'lose' | 'mvp')[] {
  const r = obj(recap)
  const out: ('win' | 'lose' | 'mvp')[] = []
  if (seatInText(r.mvpWinPlayer) === seat + 1) out.push('win')
  if (seatInText(r.mvpLosePlayer) === seat + 1) out.push('lose')
  if (!out.length && seatInText(r.mvpPlayer) === seat + 1) out.push('mvp')
  return out
}

/** 传奇角色“失败的上帝”（Deus ex Fiasco） */
const isFiasco = (c: unknown) => {
  const x = obj(c)
  const name = typeof x.name === 'string' ? x.name.trim() : ''
  const id = typeof x.id === 'string' ? x.id.toLowerCase().replace(/[^a-z]/g, '') : ''
  return name === '失败的上帝' || /^deuss*exs*fiasco$/i.test(name) || id === 'deusexfiasco' // i18n-ignore
}

/** 几个平安夜、几个人中途换过角色（说书人的成就用） */
function nightsAndSwaps(game: unknown): { calmNights?: number; swapped?: number; bloodiest?: number } {
  const { logs } = tidyGame(game)
  let started = false, night = 0, quiet = false, dawn = false, calm = 0
  /** 这一晚死了几个（天亮后第一次提名前不是提名当场死的也算），最多的一晚 */
  let killed = 0, bloodiest = 0, day = false
  const cards = new Map<number, string>(), swapped = new Set<number>()
  // 天亮到第一次提名之间也没人死才算；这一晚之后没有白天（游戏结束在夜里）不算
  const close = () => { if (dawn && quiet && night >= 2) calm += 1; dawn = false }
  for (const [i, e] of logs.entries()) {
    if (e.type === 8) started = true
    else if (e.type === 9 || e.type === 11) { close(); started = true; night += 1; quiet = true; killed = 0; day = false }
    else if (e.type === 10) { started = true; dawn = true; day = true }
    else if (e.type === 4) close()
    else if (e.type === 6) {
      if (night < 1 || (dawn && nominatedDeath(logs, i))) continue
      // 天亮后有了提名（close 把 dawn 清掉）就是白天死的
      if (day && !dawn) continue
      quiet = false
      bloodiest = Math.max(bloodiest, (killed += 1))
    }
    else if (e.type === 0) {
      const card = Array.isArray(e.playerCharacters) ? String(e.playerCharacters[0] ?? '') : ''
      if (!card) continue
      const before = cards.get(e.messager)
      cards.set(e.messager, card)
      if (started && before !== undefined && before !== card && nums(e.playerTeams)[0] !== TRAVELER) swapped.add(e.messager)
    }
  }
  close()
  return { ...(calm ? { calmNights: calm } : {}), ...(swapped.size ? { swapped: swapped.size } : {}), ...(bloodiest ? { bloodiest } : {}) }
}

/** 白天第一次提名前记下的死亡，其实是提名当场死的（贞洁者、女巫、魔像）：死亡记在那次提名前面 */
function nominatedDeath(logs: GameLogEntry[], i: number): boolean {
  const who = logs[i].messager
  if (virginAfter(logs, i, who)) return true
  const next = logs.slice(i + 1).find((x) => x.type === 4 || x.type === 6 || x.type === 10 || x.type === 11 || x.type === 12)
  return next?.type === 4 && !isExile(next) && nums(next.playerNumbers).slice(0, 2).includes(who)
}

/** 说书人带的一局的摘要：存档同步上来时算好存下，账号页的“说书人战绩”用 */
export function hostedSummary(id: string, savedAt: number, game: unknown): HostedGame | null {
  const g = obj(game)
  const seats = Array.isArray(g.playersAssignedCharacters) ? g.playersAssignedCharacters.length : 0
  if (!seats) return null
  const logs = logsOf(g)
  const winner = g.winner === 'good' || g.winner === 'evil' ? g.winner : undefined
  // 结束了的按结束的时刻记（管理接口补进账号的局保存时间是补的那天，2026-12-21）
  const endedAt = typeof g.endedAt === 'number' && g.endedAt > 0 && g.endedAt <= savedAt ? g.endedAt : savedAt
  return {
    id, savedAt: winner ? endedAt : savedAt, playName: typeof g.playName === 'string' ? g.playName.slice(0, 60) : '', players: seats,
    ...(winner ? { winner } : {}), ...dayNight(logs), ...(gameMinutes(g) ? { minutes: gameMinutes(g) } : {}),
    ...(aliveAtEnd(g) !== undefined ? { aliveEnd: aliveAtEnd(g) } : {}),
    ...rating(g), ...(Array.isArray(g.selectedFabledCharacters) && g.selectedFabledCharacters.some(isFiasco) ? { fiasco: true } : {}),
    ...nightsAndSwaps(g),
    // 没有无神论者的局，说书人被处决了，邪恶赢了（判断和玩家战绩里的 godExec 共用）
    ...(winner === 'evil' && seatPerf(game, 0).godExec ? { innocentGod: true } : {}),
    v: HOSTED_VERSION,
  }
}

/** 玩家给说书人的赞、踩（联机结束后存进存档的 endSummary.rating） */
function rating(g: Obj): { up?: number; down?: number } {
  const r = obj(obj(g.endSummary).rating)
  const n = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.floor(v) : 0)
  return n(r.up) || n(r.down) ? { up: n(r.up), down: n(r.down) } : {}
}
