// 战绩里的“个人表现”、AI 复盘里的 MVP、说书人带的局的摘要（纯函数，不用翻译）。
// 中转记战绩、同步存档时用它算好存下（relay/src/index.ts、accounts.ts），网页只负责显示。测试在 relay/test/account.test.ts 和 playMetrics.test.ts
import type { GameLogEntry } from '../game/types'
import { STORYTELLER_SEAT, voteCount } from '../game/deathRules'
import type { HostedGame, SeatPerf, SeatRole } from './protocol'
import { isRoleName } from '../game/roleNames'

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {})
const logsOf = (game: unknown): GameLogEntry[] => {
  const l = obj(game).allLogs
  return Array.isArray(l) ? l.filter((e): e is GameLogEntry => !!e && typeof e === 'object' && typeof (e as Obj).type === 'number') : []
}
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number') : [])

/** 记录的时间戳：现在是毫秒，iPad 版导进来的可能是秒 */
const ms = (ts: unknown) => (typeof ts === 'number' && ts > 0 ? (ts < 1e11 ? ts * 1000 : ts) : 0)

/** 一局多少分钟：第一条到最后一条记录（精简过的复盘没有时间戳，就没有） */
export function gameMinutes(game: unknown): number | undefined {
  const logs = logsOf(game)
  const first = ms(logs[0]?.timestamp), last = ms(logs.at(-1)?.timestamp)
  const m = Math.round((last - first) / 60000)
  return first && last && m > 0 && m < 24 * 60 ? m : undefined
}

/** 几天、几夜 */
function dayNight(logs: GameLogEntry[]) {
  return { days: logs.filter((e) => e.type === 10).length, nights: logs.filter((e) => e.type === 9 || e.type === 11).length }
}

/** 个人表现算法的版本：加了新的项就加一，以前记的战绩读的时候从存下的复盘重算（relay/src/accounts.ts 的 plays） */
export const PERF_VERSION = 3
/** 说书人带局摘要的版本，同上（accounts.ts 的 hosted） */
export const HOSTED_VERSION = 3

/** 记录里的角色类型编号（loadScript.ts 的 team2Int）：1 是外来者，3 是恶魔 */
const OUTSIDER = 1
const DEMON = 3
const TOWNSFOLK = 0
/** 挂上的标记是不是“善良”“邪恶”（英文 Good / Evil） */
const alignment = (text: unknown): 'good' | 'evil' | null => {
  const s = typeof text === 'string' ? text.trim().toLowerCase() : ''
  return s === '善良' || s === 'good' ? 'good' : s === '邪恶' || s === 'evil' ? 'evil' : null // i18n-ignore
}

/** 游戏结束时还活着几个人（存档里的 playersIsAlive） */
function aliveAtEnd(game: unknown): number | undefined {
  const alive = obj(game).playersIsAlive
  return Array.isArray(alive) && alive.length ? alive.filter((x) => x === true).length : undefined
}

/**
 * 一个座位（seat 从 0 开始）这一局的表现。记录里的座位号从 1 开始。
 * 处决的判断和 game/deathRules、deaths.ts 的 deathKinds 一样：白天死的人是当天得票最多的被提名者就是被处决（流放也算）。
 * 阵营按游戏结束时算（roles 的 evil）；角色变化看开局以后的“获得角色”记录，阵营变化看开局以后挂上的“善良”“邪恶”标记
 */
export function seatPerf(game: unknown, seat: number, roles?: SeatRole[]): SeatPerf {
  const logs = logsOf(game)
  const me = seat + 1
  const cards = obj(game).playersAssignedCharacters
  const seats = Math.max(Array.isArray(cards) ? cards.length : 0, roles?.length ?? 0)
  const isDemon = (n: number) => {
    const team = roles?.[n - 1]?.team ?? (Array.isArray(cards) ? obj(cards[n - 1]).team : undefined)
    return team === 'demon'
  }
  const evilOf = (n: number) => roles?.[n - 1]?.evil
  const isMinion = (n: number) => (roles?.[n - 1]?.team ?? (Array.isArray(cards) ? obj(cards[n - 1]).team : undefined)) === 'minion'
  const p: SeatPerf = { nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, ...dayNight(logs), v: PERF_VERSION }
  const bump = (k: 'revived' | 'deadVotes' | 'deadVoteDemon' | 'selfVote' | 'keyVote' | 'votedTeammate' | 'roleChanges' | 'selfNomExecuted' | 'blockSaved' | 'calledDemon' | 'nomExecuted' | 'nomsTotal' | 'nomDays' | 'firstNoms' | 'clutchDemon' | 'hagChanges') => { p[k] = (p[k] ?? 0) + 1 }
  let isDay = false, day = 0, night = 0, started = false
  let today: { by: number; nominee: number; votes: number; voters: number[]; dead: number[]; need: number }[] = []
  /** 今天被处决的人 */
  let executedToday = new Set<number>()
  /** 一天结束（天黑、或者记录完了）：我上了处决台（票数过半）却没被处决 */
  /** 我（贞洁者）刚被提名：提名我的人（投票前死了就是贞洁者的能力） */
  let virginBy = 0
  /** 刚发起、还没投票的提名（投票前有人死了：女巫、魔像） */
  let pending: { by: number; nominee: number } | null = null
  /** 今天处决了几个人（屠夫：上一个处决之后再提名、刚投完票就死的也算）、我今天提名了几次、这一晚死了几个人 */
  let execsToday = 0, myNomsToday = 0, nightDeaths = 0
  /** 今天死了几个人、今天有没有外来者死（教父）、这一晚是不是教父能多杀一个的晚上 */
  let dayDeaths = 0, outsiderDiedToday = false, godfatherNight = false
  /** 每一晚死了谁（祖母） */
  const nightDead = new Map<number, number[]>()
  /** 报丧女妖夜里死了；公主第一天提名的人被处决了（那时是第几晚） */
  let bansheeDead = false, princessNight = -1
  /** 我死的时候是第几晚、是不是白天 */
  let myDeath: { night: number; isDay: boolean } | null = null
  /** 我两边最近的活人（座位号从 1 开始） */
  const aliveNeighbors = () => {
    const out: number[] = []
    for (const step of [-1, 1]) {
      for (let k = 1; k < seats; k++) {
        const n = ((me - 1 + step * k + seats * k) % seats) + 1
        if (!dead.has(n)) { out.push(n); break }
      }
    }
    return out
  }
  const closeDay = () => {
    if (isDay) lastDayClean = executedToday.size === 0
    execsToday = 0
    myNomsToday = 0
    dayDeaths = 0
    godfatherNight = isDay && outsiderDiedToday
    outsiderDiedToday = false
    if (isDay && today.some((x) => x.nominee === me && x.need > 0 && x.votes >= x.need) && !executedToday.has(me)) bump('blockSaved')
    // 得票最多的只有一个人、票数过半，当天却没人被处决
    if (isDay && today.length && !executedToday.size) {
      const top = Math.max(...today.map((x) => x.votes))
      const tops = today.filter((x) => x.votes === top)
      const block = tops.length === 1 && tops[0].need > 0 && top >= tops[0].need ? tops[0].nominee : 0
      if (block === STORYTELLER_SEAT && isRoleName(myCard, '无神论者')) p.atheistExec = true // i18n-ignore
      if (block && block < STORYTELLER_SEAT) {
        if (evilOf(block) === false && isRoleName(myCard, '和平主义者')) p.pacifistSave = true // i18n-ignore
        if (isRoleName(myCard, '魔鬼代言人')) p.advocateSave = true // i18n-ignore
        if (isRoleName(myCard, '法官')) p.judgeCall = true // i18n-ignore
        if (block === me && isRoleName(myCard, '痢蛭')) p.lleechSurvive = true // i18n-ignore
        if (block === me && isRoleName(myCard, '弄臣')) p.foolSurvive = true // i18n-ignore
        if (block === me && isRoleName(myCard, '僵怖')) p.zombuulSurvive = true // i18n-ignore
      }
    }
    today = []
    executedToday = new Set()
    virginBy = 0
    pending = null
  }
  /** 我现在拿的牌、开局拿的牌（记录里的“获得角色”） */
  let myCard = '', startCard = ''
  const dead = new Set<number>()
  // 开局时每个座位的角色类型（记录里开局前的“获得角色”）
  const startTeam = new Map<number, number>()
  const startCards = new Map<number, string>()
  /** 每个座位现在拿的牌（记录里的“获得角色”，没有就看分到的牌） */
  const curCards = new Map<number, string>()
  const curTeams = new Map<number, number>()
  const cardOf = (n: number) => curCards.get(n) ?? (Array.isArray(cards) ? String(obj(cards[n - 1]).name ?? '') : '')
  const teamOf = (n: number) => roles?.[n - 1]?.team ?? (Array.isArray(cards) ? obj(cards[n - 1]).team : undefined)
  let othersBecameDemon = false
  /** 开局以后别人获得的角色（第几晚，白天算前一晚） */
  const gains: { who: number; card: string; night: number }[] = []
  /** 最近一个白天没有处决，而且之后没人死（涡流） */
  let lastDayClean = false
  for (const e of logs) {
    switch (e.type) {
      case 8: started = true; break
      case 9: case 11: closeDay(); started = true; isDay = false; night += 1; nightDeaths = 0; break
      case 10:
        // 公主：第一天提名的人被处决了，接下来这一晚没人死
        if (princessNight >= 0 && night > princessNight && !nightDeaths) p.princessSave = true
        princessNight = -1
        closeDay(); started = true; isDay = true; day += 1; lastDayClean = false; break
      case 0: {
        const team = nums(e.playerTeams)[0]
        const card = Array.isArray(e.playerCharacters) ? String(e.playerCharacters[0] ?? '') : ''
        if (e.messager === me && card) myCard = card
        const prevCard = cardOf(e.messager), prevTeam = curTeams.get(e.messager) ?? (teamOf(e.messager) === 'demon' ? DEMON : undefined)
        if (card) { curCards.set(e.messager, card); curTeams.set(e.messager, team) }
        if (!started) { startTeam.set(e.messager, team); startCards.set(e.messager, card); if (e.messager === me) startCard = card; break }
        if (e.messager === me) {
          bump('roleChanges')
          if (team === DEMON && startTeam.get(me) !== DEMON) p.becameDemon = true
          if (team === DEMON && isRoleName(startCard, '舞蛇人')) p.charmedDemon = true // i18n-ignore
          if (team === DEMON && isRoleName(startCard, '红唇女郎')) p.scarletHeir = true // i18n-ignore
          if (team === DEMON && startTeam.get(me) === OUTSIDER) p.possessed = true
          if (startTeam.get(me) === DEMON && isRoleName(card, '舞蛇人')) p.charmedAway = true // i18n-ignore
          if (isRoleName(startCard, '哲学家')) p.philosopherGained = true // i18n-ignore
          if (isRoleName(startCard, '落难少女') && team === TOWNSFOLK) p.damselSaved = true // i18n-ignore
        } else {
          if (team === DEMON) othersBecameDemon = true
          // 工程师：恶魔换成了别的恶魔角色
          if (started && team === DEMON && prevTeam === DEMON && card && card !== prevCard && isRoleName(myCard, '工程师')) p.engineerDemon = true // i18n-ignore
          if (card) gains.push({ who: e.messager, card, night })
          if (isRoleName(startCards.get(e.messager) ?? '', '落难少女') && isRoleName(myCard, '巡山人')) p.huntsmanSave = true // i18n-ignore
          if (!isDay && isRoleName(myCard, '麻脸巫婆')) bump('hagChanges') // i18n-ignore
        }
        break
      }
      case 1: {
        const side = started && e.messager === me ? alignment(e.message) : null
        if (side) p.turned = side
        if (started && e.messager !== me && alignment(e.message) === 'evil' && isRoleName(myCard, '灵言师')) p.mezTurn = true // i18n-ignore
        break
      }
      case 4: {
        const [by, nominee] = nums(e.playerNumbers)
        if (by === me) {
          p.nominations += 1
          myNomsToday += 1
          if (bansheeDead && isDay && myNomsToday >= 2) p.bansheeNoms = true
        }
        if (nominee === me) p.nominated += 1
        bump('nomsTotal')
        // 今天第一个提名
        if (isDay && !today.length) { bump('nomDays'); if (by === me) bump('firstNoms') }
        virginBy = nominee === me && by !== me && isRoleName(myCard, '贞洁者') ? by ?? 0 : 0 // i18n-ignore
        pending = by && nominee ? { by, nominee } : null
        // 处决要的票数：活人的一半（向上取整）
        today.push({ by: by ?? -1, nominee: nominee ?? STORYTELLER_SEAT, votes: 0, voters: [], dead: [], need: Math.ceil(Math.max(0, seats - dead.size) / 2) })
        break
      }
      case 5: {
        virginBy = 0
        pending = null
        const last = today.at(-1)
        if (!last) break
        last.votes = voteCount(e)
        last.voters = nums(e.playerNumbers).filter((n) => n < STORYTELLER_SEAT)
        last.dead = last.voters.filter((n) => dead.has(n))
        if (last.voters.includes(me)) {
          p.votes += 1
          if (dead.has(me)) bump('deadVotes')
        }
        break
      }
      case 6: {
        const who = e.messager
        let executed = false
        if (isDay && today.length) {
          const top = Math.max(...today.map((x) => x.votes))
          const hit = today.find((x) => x.nominee === who && x.votes === top && top > 0)
          if (hit) {
            executed = true
            executedToday.add(who)
            if (isDemon(who)) p.demonExecuted = true
            if (hit.need > 0 && hit.votes < hit.need && isRoleName(myCard, '维齐尔')) p.vizierExec = true // i18n-ignore
            if (hit.need > 0 && hit.votes < hit.need && isRoleName(myCard, '法官')) p.judgeCall = true // i18n-ignore
            // 巫毒师：投票的除了我都是死人
            const others = hit.voters.filter((v) => v !== me)
            if (others.length && others.every((v) => hit.dead.includes(v)) && isRoleName(myCard, '巫毒师')) p.voudonExec = true // i18n-ignore
            if (isMinion(who) && !dead.has(me) && isRoleName(myCard, '吟游诗人')) p.minstrelHit = true // i18n-ignore
            if (day === 1 && hit.by === me && who !== me && isRoleName(myCard, '公主')) princessNight = night // i18n-ignore
            if (isDemon(who) && day === 1) p.demonDay1 = true
            if (who === me && hit.by === me) bump('selfNomExecuted')
            if (who !== me && hit.by === me) bump('nomExecuted')
            if (who !== me && hit.by === me && isDemon(who) && seats - dead.size <= 4) bump('clutchDemon')
            if (who === me && evilOf(me) === false && hit.voters.filter((v) => evilOf(v) === false).length * 2 > hit.voters.length) p.executedByTeam = true
            if (who !== me && hit.by === me && isDemon(who)) bump('calledDemon')
            if (hit.voters.includes(me)) {
              p.votedOut += 1
              if (isDemon(who)) {
                p.votedDemon += 1
                if (hit.dead.includes(me)) bump('deadVoteDemon')
              }
              if (who === me) bump('selfVote')
              if (seats && hit.votes === hit.need) bump('keyVote')
              const mine = evilOf(me), theirs = evilOf(who)
              if (who !== me && mine !== undefined && mine === theirs) bump('votedTeammate')
            }
          }
        }
        // 猎手开枪：恶魔白天死了，不是被处决的
        if (isDay && !executed && who !== me && isDemon(who) && isRoleName(myCard, '猎手')) p.slayerShot = true // i18n-ignore
        // 贞洁者：提名我的人投票前当场死了
        if (isDay && virginBy && who === virginBy) { p.virginKill = true; virginBy = 0 }
        // 女巫：发起提名的人投票前死了；魔像：我提名的人投票前死了
        if (isDay && pending && who !== me) {
          if (who === pending.by && isRoleName(myCard, '女巫')) p.witchCurse = true // i18n-ignore
          if (pending.by === me && who === pending.nominee && isRoleName(myCard, '魔像')) p.golemKill = true // i18n-ignore
        }
        // 枪手：刚投完票，投票的人死了
        const lastVote = today.at(-1)
        if (isDay && !executed && who !== me && !pending && lastVote?.voters.includes(who) && isRoleName(myCard, '枪手')) p.gunKill = true // i18n-ignore
        // 精神病患者：白天有别人死了，不是被处决、不是提名当场死的
        if (isDay && !executed && who !== me && !pending && !dead.has(me) && isRoleName(myCard, '精神病患者')) p.psychoKill = true // i18n-ignore
        // 畸形秀演员：白天死了，不是投票处决的，也不是自己提名当场死的
        if (isDay && !executed && who === me && !(pending && pending.by === me) && isRoleName(myCard, '畸形秀演员')) p.mutantExecuted = true // i18n-ignore
        if (isDay) {
          dayDeaths += 1
          if (dayDeaths >= 3 && isRoleName(myCard, '暴乱')) p.riotBurst = true // i18n-ignore
          if (teamOf(who) === 'outsider') outsiderDiedToday = true
          if (!executed && who !== me && !pending && !dead.has(me) && isRoleName(myCard, '洗脑师')) p.cerenovusExec = true // i18n-ignore
          if (!executed && who !== me && !pending && !dead.has(me) && isRoleName(myCard, '鹰身女妖')) p.harpyExec = true // i18n-ignore
          // 侏儒：发起提名的人投票前当场死了
          if (pending && who === pending.by && who !== me && !dead.has(me) && isRoleName(myCard, '侏儒')) p.gnomeKill = true // i18n-ignore
          if (!executed && who === me && !pending && today.every((x) => x.nominee !== me) && isRoleName(myCard, '替罪羊')) p.scapegoatExec = true // i18n-ignore
          // 黑帮：白天杀了两边最近的活人邻座之一
          if (!executed && who !== me && !pending && !dead.has(me) && isRoleName(myCard, '黑帮') && aliveNeighbors().includes(who)) p.gangsterKill = true // i18n-ignore
        }
        if (!isDay) {
          lastDayClean = false
          nightDeaths += 1
          nightDead.set(night, [...(nightDead.get(night) ?? []), who])
          if (godfatherNight && nightDeaths >= 2 && isRoleName(myCard, '教父')) p.godfatherKill = true // i18n-ignore
          if (who !== me && isRoleName(cardOf(who), '国王') && isRoleName(myCard, '唱诗男孩')) p.choirKing = true // i18n-ignore
          if (nightDeaths >= 3 && isRoleName(myCard, '珀')) p.poBurst = true // i18n-ignore
          if (nightDeaths >= 3 && isRoleName(myCard, '哈迪寂亚')) p.hadikhiaBurst = true // i18n-ignore
          if (nightDeaths >= 3 && isRoleName(myCard, '牙噶巴卜')) p.yaggaBurst = true // i18n-ignore
          if (isMinion(who) && isRoleName(myCard, '亡骨魔')) p.vigorMinion = true // i18n-ignore
        }
        // 屠夫：一天处决两个人（第二个是上一个处决之后提名、刚投完票死的）
        const latest = today.at(-1)
        if (isDay && (executed || (!pending && latest && latest.nominee === who && latest.votes > 0))) {
          execsToday += 1
          if (execsToday >= 2 && isRoleName(myCard, '屠夫')) p.doubleExec = true // i18n-ignore
        }
        if (isDay && !executed && who === me && !pending && isRoleName(myCard, '修补匠')) p.tinkerDeath = true // i18n-ignore
        if (who === me) {
          myDeath = { night, isDay }
          if (!isDay && isRoleName(myCard, '报丧女妖')) bansheeDead = true // i18n-ignore
        }
        if (who === me) {
          p.death = executed ? 'executed' : isDay ? 'day' : 'night'
          p.deathDay = isDay ? day : night
        }
        dead.add(who)
        break
      }
      case 12:
        dead.delete(e.messager)
        if (e.messager !== me && isRoleName(myCard, '教授')) p.professorRevive = true // i18n-ignore
        if (e.messager !== me && isRoleName(myCard, '沙巴洛斯')) p.shabalothRevive = true // i18n-ignore
        if (e.messager === me) { delete p.death; delete p.deathDay; bump('revived') }
        break
    }
  }
  closeDay()
  if (startTeam.get(me) === DEMON && othersBecameDemon) p.passedDemon = true
  if (othersBecameDemon && isRoleName(myCard, '召唤师')) p.summoned = true // i18n-ignore
  // 理发师、帽匠死了：当晚（白天死的是接下来那一晚）有人换了角色（理发师要两个人）
  if (myDeath) {
    const target = myDeath.isDay ? myDeath.night + 1 : myDeath.night
    const swapped = new Set(gains.filter((g) => g.who !== me && g.night === target).map((g) => g.who)).size
    if (swapped >= 2 && isRoleName(myCard, '理发师')) p.barberSwap = true // i18n-ignore
    if (swapped >= 1 && isRoleName(myCard, '帽匠')) p.hatterSwap = true // i18n-ignore
    // 祖母：夜里和另一个人同一晚死了
    if (!myDeath.isDay && (nightDead.get(myDeath.night) ?? []).some((n) => n !== me) && isRoleName(myCard, '祖母')) p.grandmaPair = true // i18n-ignore
    if (!myDeath.isDay && (nightDead.get(myDeath.night) ?? []).some((n) => n !== me) && isRoleName(myCard, '交际花')) p.harlotPair = true // i18n-ignore
    // 月之子：死了以后接下来那一晚有善良玩家死了
    if ((nightDead.get(myDeath.night + 1) ?? []).some((n) => n !== me && evilOf(n) === false) && isRoleName(myCard, '月之子')) p.moonchildCurse = true // i18n-ignore
  }
  if (lastDayClean && day > 0) p.noExecEnd = true
  // 夜里死了，同一晚别人拿到了我的角色：小恶魔传位、方古跳到外来者身上、农夫传下去
  if (p.death === 'night') {
    const same = gains.filter((g) => g.who !== me && g.night === p.deathDay)
    const got = (role: string) => isRoleName(myCard, role) && same.filter((g) => isRoleName(g.card, role))
    if ((got('小恶魔') || []).length) p.starPass = true // i18n-ignore
    if ((got('方古') || []).some((g) => startTeam.get(g.who) === OUTSIDER)) p.fangJump = true // i18n-ignore
    if ((got('农夫') || []).length) p.farmerPass = true // i18n-ignore
  }
  const end = aliveAtEnd(game)
  if (end !== undefined) p.aliveEnd = end
  // 善良阵营只剩我一个活着
  const alive = obj(game).playersIsAlive
  // 我和左右两边邻座都活着（茶艺师）
  if (Array.isArray(alive) && alive.length >= 3) {
    const n = alive.length
    if (alive[seat] === true && alive[(seat + n - 1) % n] === true && alive[(seat + 1) % n] === true) p.neighborsAlive = true
  }
  if (Array.isArray(alive) && alive[seat] === true && evilOf(me) === false
    && alive.every((a, i) => i === seat || a !== true || evilOf(i + 1) === true)) p.soleGood = true
  const minutes = gameMinutes(game)
  if (minutes) p.minutes = minutes
  return p
}

/** “2号 占卜师”“#2 Fortune Teller”“Seat 2” 里的座位号（从 1 开始），认不出是 0 */
export function seatInText(text: unknown): number {
  if (typeof text !== 'string') return 0
  const m = /(\d{1,2})\s*号/.exec(text) ?? /#\s*(\d{1,2})/.exec(text) ?? /\b(?:seat|player)\s*(\d{1,2})\b/i.exec(text) ?? /^\s*(\d{1,2})\b/.exec(text) // i18n-ignore
  return m ? Number(m[1]) : 0
}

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

/** 说书人带的一局的摘要：存档同步上来时算好存下，账号页的“说书人战绩”用 */
export function hostedSummary(id: string, savedAt: number, game: unknown): HostedGame | null {
  const g = obj(game)
  const seats = Array.isArray(g.playersAssignedCharacters) ? g.playersAssignedCharacters.length : 0
  if (!seats) return null
  const logs = logsOf(g)
  const winner = g.winner === 'good' || g.winner === 'evil' ? g.winner : undefined
  return {
    id, savedAt, playName: typeof g.playName === 'string' ? g.playName.slice(0, 60) : '', players: seats,
    ...(winner ? { winner } : {}), ...dayNight(logs), ...(gameMinutes(g) ? { minutes: gameMinutes(g) } : {}),
    ...(aliveAtEnd(g) !== undefined ? { aliveEnd: aliveAtEnd(g) } : {}),
    ...rating(g), ...(Array.isArray(g.selectedFabledCharacters) && g.selectedFabledCharacters.some(isFiasco) ? { fiasco: true } : {}),
    v: HOSTED_VERSION,
  }
}

/** 玩家给说书人的赞、踩（联机结束后存进存档的 endSummary.rating） */
function rating(g: Obj): { up?: number; down?: number } {
  const r = obj(obj(g.endSummary).rating)
  const n = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.floor(v) : 0)
  return n(r.up) || n(r.down) ? { up: n(r.up), down: n(r.down) } : {}
}
