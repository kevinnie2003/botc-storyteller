// 说书人的联机中转。
// 每个房间是一个 Durable Object：存座位、说书人发的信息、玩家的已读和选择，
// 用 WebSocket 推给说书人和玩家。消息格式见 web/src/net/protocol.ts
import { DurableObject } from 'cloudflare:workers'
import {
  CODE_CHARS, CODE_LENGTH, normalizeCode,
  type AchievementNote, type ClientMessage, type EndedInfo, type GroupAsk, type GroupInfo, type FinalInfo, type MvpInfo, type GrimoireInfo, type GrimoireReminder, type GrimoireSeat, type LiveLog, type LiveOrder, type LiveStory, type MessageKind, type PublicDeath, type PushSub, type RecapBy, type TimerInfo, type RoomInfo, type RoomMessage, type ScriptCharacter, type ScriptInfo, type ServerMessage, type WatchMessage, type Whisper,
  HostRoom, TakenRoom, type TalkLine, type TalkChunk, type TalkDone, type TalkSetup, type TalkStat, type TalkErrorCode, type RoomError, type RoomErrorCode
} from '../../web/src/net/protocol'
import { pushAllowed, sendPush } from './push'
import { Accounts, UserData, cleanNotes } from './accounts'
import { handleAccount, handleEndNotes, viewerOf } from './accountRoutes'
import { runDaily } from './daily'
import { yearPushIfDue } from './yearPush'
import { handleAdmin } from './admin'
import { Community } from './community'
import { handleLibrary, Library, noteScriptPlayed } from './library'
import { handleErrors } from './errors'
import { handleTranscribe, gptTranscribe, whisperTranscribe } from './transcribe'
import { cleanTranscript } from '../../web/src/game/transcript'
import { withoutGroups } from '../../web/src/game/groupChat'
import { MAX_ICONS, MAX_ICONS_TEXT, type IconMap } from '../../web/src/net/icons'
import { playIcon, slimFinal } from '../../web/src/net/playDetail'
import { mvpOf, seatPerf } from '../../web/src/net/playMetrics'

export { Accounts, Community, Library, UserData }

export interface Env {
  ROOM: DurableObjectNamespace<Room>
  /** 账号（全站一个）和每个用户的数据（存档、复盘、战绩） */
  ACCOUNTS: DurableObjectNamespace<Accounts>
  USERDATA: DurableObjectNamespace<UserData>
  /** 剧本库（全站一个，library.ts） */
  LIBRARY: DurableObjectNamespace<Library>
  /** 以前的社区（全站一个，community.ts，2026-12-21 删了，只剩站长是谁） */
  COMMUNITY: DurableObjectNamespace<Community>
  /** 推送用的 VAPID 公钥（base64url），私钥是 secret VAPID_PRIVATE_JWK */
  VAPID_PUBLIC?: string
  VAPID_PRIVATE_JWK?: string
  /** “用 Google 账号登录”的客户端 ID（公开的，写在 wrangler.jsonc 的 vars 里） */
  GOOGLE_CLIENT_ID?: string
  /** 测试用：Google 公钥换成这里的（JSON 格式的 JWKS），见 vitest.config.ts */
  GOOGLE_TEST_JWKS?: string
  /** 发登录验证码用的 Resend 密钥（secret，见 email.ts）；没设就没有邮箱登录 */
  RESEND_API_KEY?: string
  /** 验证码邮件的发件人 */
  EMAIL_FROM?: string
  /** 本地开发写 1：不真的发邮件，验证码印在日志里 */
  EMAIL_DEV?: string
  /** 管理接口的口令（secret，见 admin.ts）；没设就没有管理接口 */
  ADMIN_TOKEN?: string
  /** 每天备份账号数据的 R2 存储桶（见 daily.ts）；没绑定就不备份 */
  BACKUP?: R2Bucket
  /** 开房间限流：每个 IP 每分钟最多开几个（wrangler.jsonc 的 ratelimits） */
  ROOM_LIMIT?: RateLimit
  /** Cloudflare 自带的 AI（录音转文字，transcribe.ts） */
  AI?: Ai
  /** 测试用：不调 AI，假装转好了 */
  ASR_FAKE?: string
}

const MAX_SEATS = 20

/** 说书人发来的死亡：只留死着的座位，每个座位一条，字段检查一遍 */
function deaths(v: unknown, alive: boolean[]): PublicDeath[] {
  if (!Array.isArray(v)) return []
  const out = new Map<number, PublicDeath>()
  for (const d of v as Partial<PublicDeath>[]) {
    const seat = Number(d?.seat)
    if (!Number.isInteger(seat) || alive[seat] !== false || out.has(seat)) continue
    const cause = d.cause === 'executed' || d.cause === 'exiled' ? d.cause : 'died'
    const n = Number(d.n)
    out.set(seat, Number.isInteger(n) && n >= 0 && n < 100 ? { seat, cause, night: d.night === true, n } : { seat, cause })
  }
  return [...out.values()]
}
const MAX_MESSAGES = 500
const MAX_SPECTATORS = 30
/** 说书人开了“允许两个人坐同一个座位”时，一个座位最多坐几个人 */
const MAX_PER_SEAT = 2
const MAX_GROUPS = 12
const MAX_GROUP_MESSAGES = 300
/** 旁观聊天室最多留几条 */
const MAX_WATCH_MESSAGES = 300
/** 一天没人动的房间就删掉 */
const EXPIRE_MS = 24 * 60 * 60 * 1000
/** 游戏结束多久后自动公布 MVP 和给说书人的赞踩 */
const REVEAL_MS = 60 * 60 * 1000
/** 这个房间已经沿用到新的一局：上一局的说书人页面不能再连 */
const REUSED: ServerMessage = { type: 'error', code: 'reused', message: '该房间已开始新对局' }
const MOVED: ServerMessage = { type: 'error', code: 'bad-token', message: '该房间已在其他设备接管', moved: true }

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors } })

/** 房间接口报错：状态码按代号定，没有代号的是 400 */
const ROOM_ERROR_STATUS: Record<RoomErrorCode, number> = { forbidden: 403, 'not-seated': 403, 'has-recap': 409, 'too-fast': 429, 'queue-full': 429, quota: 429 }
const roomError = (e: RoomError) => json({ error: e.error, ...(e.code ? { code: e.code } : {}) }, e.code ? ROOM_ERROR_STATUS[e.code] : 400)

const CHOOSE_TEAMS = ['townsfolk', 'outsider', 'minion', 'demon']

/** 让玩家选：选几个人、几个角色、能选哪些角色、不能选自己、只能选活着的、能不能不发动、能不能附带一句话。人和角色都不选就是只打字回答 */
function chooseOptions(m: { count?: unknown; roles?: unknown; roleTeams?: unknown; fewer?: unknown; oneEach?: unknown; notSelf?: unknown; aliveOnly?: unknown; deadOnly?: unknown; notSeats?: unknown; canSkip?: unknown; withNote?: unknown }) {
  const num = (v: unknown, fallback: number, max: number) => Math.max(0, Math.min(max, Math.floor(Number(v ?? fallback)) || 0))
  const roles = num(m.roles, 0, 5)
  const count = num(m.count, 1, MAX_SEATS)
  // 人和角色都不选：只让他打字回答（以前的“要他发动”），一定收他写的话
  const textOnly = !count && !roles
  const teams = Array.isArray(m.roleTeams) ? CHOOSE_TEAMS.filter((x) => (m.roleTeams as unknown[]).includes(x)) : []
  // 不能选的座位（比如上一晚选过的）：只留座位号，去重
  const notSeats = count && Array.isArray(m.notSeats)
    ? [...new Set(m.notSeats.map((x) => Math.floor(Number(x))).filter((x) => x >= 0 && x < MAX_SEATS))].slice(0, MAX_SEATS)
    : []
  return {
    count,
    ...(roles ? { roles } : {}),
    ...(roles && teams.length && teams.length < CHOOSE_TEAMS.length ? { roleTeams: teams } : {}),
    ...(m.fewer === true && (count > 1 || roles > 1) ? { fewer: true } : {}),
    ...(m.oneEach === true && roles > 1 ? { oneEach: true } : {}),
    ...(m.notSelf === true ? { notSelf: true } : {}),
    ...(m.aliveOnly === true ? { aliveOnly: true } : {}),
    ...(count && m.deadOnly === true ? { deadOnly: true } : {}),
    ...(notSeats.length ? { notSeats } : {}),
    ...(m.canSkip === true ? { canSkip: true } : {}),
    ...(m.withNote === true || textOnly ? { withNote: true } : {}),
  }
}

/** 说书人发来的魔典：只留认识的字段，限制长度和条数；不像样就不收（返回 undefined） */
function cleanGrimoire(g: unknown): GrimoireInfo | undefined {
  if (!g || typeof g !== 'object') return undefined
  const src = g as Partial<GrimoireInfo>
  const role = (r: unknown) => {
    const x = (r ?? {}) as Partial<GrimoireSeat['role']>
    return { name: String(x.name ?? '').slice(0, 30), imageURL: String(x.imageURL ?? '').slice(0, 300), team: String(x.team ?? '').slice(0, 20) }
  }
  const reminders = (list: unknown): GrimoireReminder[] => (Array.isArray(list) ? list : []).slice(0, 30).map((r) => ({
    from: String(r?.from ?? '').slice(0, 30), effect: String(r?.effect ?? '').slice(0, 40), ...(r?.reversed ? { reversed: true } : {}),
    ...(Number.isInteger(r?.team) && r.team >= 0 && r.team <= 9 ? { team: r.team } : {}),
    ...(Number.isInteger(r?.seat) && r.seat >= 0 && r.seat < MAX_SEATS ? { seat: r.seat } : {}),
  }))
  if (!Array.isArray(src.seats)) return undefined
  return {
    seats: src.seats.slice(0, MAX_SEATS).map((s) => ({
      role: role(s?.role), alive: s?.alive !== false, deadVote: s?.deadVote !== false, reminders: reminders(s?.reminders),
    })),
    bluffs: (Array.isArray(src.bluffs) ? src.bluffs : []).slice(0, 6).map(role),
    globals: reminders(src.globals),
  }
}

/** 旁观的人看的夜晚顺序和记录：只留要的字段、限制长短（记录太多只留最近的） */
const MAX_LIVE_LOGS = 1500
/** 玩家录的私聊：最多暂存几段等说书人取（大约两个多小时），一段最大多少字（base64） */
const MAX_TALK_CHUNKS = 120
const MAX_TALK_AUDIO = 1_800_000
/** 同一个人两段之间至少隔多久（一段 30 秒，防止脚本狂传） */
const TALK_GAP_MS = 8_000
/** 发给旁观的人的公聊文字最多存几段 */
const MAX_TALK_LINES = 3000
/** 一段没转成（太忙、连不上）隔几秒再试：试完这几次还不行就放弃、告诉说书人；认不出格式的只再试一次 */
const TALK_RETRY_S = [10, 30, 60, 120, 300, 300, 300, 300]
/** 第几次没转成时告诉说书人“暂时转不了，录音先存着” */
const TALK_TELL_AT = 3
/** 结束游戏以后这么久还收录音：手上最后那段是结束以后才传上来的 */
const TALK_LATE_MS = 5 * 60_000
/** 有录音等着转时，隔多久看一眼是不是停住了 */
const TALK_CHECK_MS = 2 * 60_000
/** 转好了、说书人还没收下的私聊最多留几段 */
const MAX_TALK_DONE = 600

/** 房间里存着的一段录音：from 是谁录的（说书人是 host，玩家是座位口令），转完告诉他（以前存的没有） */
type StoredChunk = TalkChunk & { from?: string }

/** 说书人发来的转文字设置：Key 只能是一行看得见的字符，关键词、提示限长 */
function cleanSetup(v: unknown): TalkSetup | null {
  const g = v as Partial<TalkSetup> | null
  if (!g || typeof g !== 'object') return null
  if (g.key !== undefined && (typeof g.key !== 'string' || !/^[\x21-\x7e]{8,300}$/.test(g.key))) return null
  const strs = (x: unknown, n: number, len: number) => Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string' && !!y && !/[<>\n]/.test(y)).map((y) => y.slice(0, len)).slice(0, n) : []
  return {
    ...(g.key ? { key: g.key } : {}),
    languages: strs(g.languages, 2, 5),
    keywords: strs(g.keywords, 100, 40),
    prompt: typeof g.prompt === 'string' ? g.prompt.slice(0, 1000) : '',
  }
}

function talkFrames(lines: TalkLine[], reset: boolean): ServerMessage[] {
  const frames: ServerMessage[] = []
  let cur: TalkLine[] = [], len = 0
  for (const l of lines) {
    const n = JSON.stringify(l).length + 1
    if (cur.length && len + n > 50_000) { frames.push({ type: 'talk', lines: cur, ...(reset && !frames.length ? { reset: true as const } : {}) }); cur = []; len = 0 }
    cur.push(l); len += n
  }
  if (cur.length || (reset && !frames.length)) frames.push({ type: 'talk', lines: cur, ...(reset && !frames.length ? { reset: true as const } : {}) })
  return frames
}
function cleanStory(v: unknown): LiveStory | null {
  if (!v || typeof v !== 'object') return null
  const s = v as Partial<LiveStory>
  const str = (x: unknown, n: number) => String(x ?? '').slice(0, n)
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0)
  const nums = (x: unknown, n: number) => (Array.isArray(x) ? x : []).slice(0, n).map(num)
  const order = (r: unknown): LiveOrder => {
    const x = (r ?? {}) as Partial<LiveOrder>
    return { order: num(x.order), reminder: str(x.reminder, 400), playerID: num(x.playerID), imageURL: str(x.imageURL, 300), characterName: str(x.characterName, 30), team: str(x.team, 20) }
  }
  const log = (e: unknown): LiveLog => {
    const x = (e ?? {}) as Partial<LiveLog>
    return {
      id: str(x.id, 40), timestamp: num(x.timestamp), message: str(x.message, 600), messager: num(x.messager), source: str(x.source, 30), type: num(x.type),
      characterName: str(x.characterName, 30), logText: str(x.logText, 600), playerNumbers: nums(x.playerNumbers, MAX_SEATS + 2),
      playerCharacters: (Array.isArray(x.playerCharacters) ? x.playerCharacters : []).slice(0, MAX_SEATS + 2).map((c) => str(c, 30)), playerTeams: nums(x.playerTeams, MAX_SEATS + 2),
      ...(x.exile ? { exile: true } : {}),
    }
  }
  return {
    firstNight: !!s.firstNight, awake: num(s.awake),
    night: (Array.isArray(s.night) ? s.night : []).slice(0, 80).map(order),
    idle: (Array.isArray(s.idle) ? s.idle : []).slice(0, 80).map(order),
    unassigned: (Array.isArray(s.unassigned) ? s.unassigned : []).slice(0, 60).map((n) => str(n, 30)),
    alive: (Array.isArray(s.alive) ? s.alive : []).slice(0, MAX_SEATS).map((a) => a !== false),
    logs: (Array.isArray(s.logs) ? s.logs : []).slice(-MAX_LIVE_LOGS).map(log),
  }
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('')
}

export default {
  /** 定时任务：清口令、后台重算、备份（daily.ts） */
  async scheduled(_ctrl: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runDaily(env).then(() => {}))
    // 年度总结：到点推送（发过的不再发）
    ctx.waitUntil(yearPushIfDue(env).then(() => {}, (e) => console.error('year push', String(e))))
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors })
    const parts = url.pathname.split('/').filter(Boolean)

    // 开房间：随机一个没人用的房间号
    if (request.method === 'POST' && parts.length === 1 && parts[0] === 'rooms') {
      // 有人用脚本狂开房间会把额度吃光：同一个 IP 一分钟最多开几个
      const ip = request.headers.get('CF-Connecting-IP') ?? ''
      if (env.ROOM_LIMIT && ip && !(await env.ROOM_LIMIT.limit({ key: ip })).success) return json({ error: '创建房间过于频繁，请 1 分钟后重试' }, 429)
      const body = (await request.json().catch(() => ({}))) as { seats?: number }
      const seats = Math.max(0, Math.min(MAX_SEATS, Math.floor(body.seats ?? 0)))
      for (let i = 0; i < 30; i++) {
        const code = randomCode()
        const stub = env.ROOM.get(env.ROOM.idFromName(code))
        const res = await stub.init(code, seats)
        if (res) return json({ code, hostToken: res })
      }
      return json({ error: '暂无可用房间号，请稍后重试' }, 503)
    }

    // /rooms/<房间号> 看房间在不在；/rooms/<房间号>/ws 连上房间
    if (parts[0] === 'rooms' && parts.length >= 2) {
      const code = normalizeCode(parts[1])
      if (code.length !== CODE_LENGTH) return json({ error: '房间号无效' }, 404)
      const stub = env.ROOM.get(env.ROOM.idFromName(code))
      // 结束游戏后的复盘：说书人上传（带说书人口令），玩家读取
      if (parts[2] === 'final') {
        if (request.method === 'POST') {
          const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
          const res = await stub.setFinal(token, await request.text())
          return res === 'ok' ? json({ ok: true }) : roomError(res)
        }
        const final = await stub.getFinal()
        return final ? new Response(final, { headers: { 'Content-Type': 'application/json', ...cors } }) : json({ error: '暂无复盘' }, 404)
      }
      // 说书人为下一局开了新房间：带这个房间的说书人口令，body 是 { code: 新房间号 }
      if (parts[2] === 'next' && request.method === 'POST') {
        const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
        const body = await request.json().catch(() => null) as { code?: unknown } | null
        const res = await stub.setNext(token, String(body?.code ?? ''))
        return res === 'ok' ? json({ ok: true }) : roomError(res)
      }
      // 剧本里嵌着的角色小图（web/src/net/icons.ts）：说书人上传（带说书人口令），玩家读取
      if (parts[2] === 'icons') {
        if (request.method === 'POST') {
          const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
          const res = await stub.setIcons(token, await request.text())
          return res === 'ok' ? json({ ok: true }) : roomError(res)
        }
        return json((await stub.getIcons()) ?? {})
      }
      // 说书人没生成 AI 复盘：结束时坐在桌上的玩家用自己的 AI 生成了传上来（带座位口令）
      // GET 先问能不能传（生成之前问，免得白花钱），POST 传上来
      if (parts[2] === 'recap') {
        const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
        const res = request.method === 'POST' ? await stub.setRecap(token, await request.text()) : await stub.canRecap(token)
        return res === 'ok' ? json({ ok: true }) : roomError(res)
      }
      // 录音（说书人录的公聊 online/recorder.ts 带说书人口令，玩家录的私聊 player/talkRecorder.ts 带座位口令）：POST 一段，中转统一转
      if (parts[2] === 'talk' && request.method === 'POST') {
        const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
        const body = await request.json().catch(() => ({})) as { audio?: unknown; type?: unknown; seconds?: unknown; phase?: unknown; ago?: unknown }
        const res = await stub.putTalk(token, body)
        return 'error' in res ? roomError(res) : json({ ok: true, stat: res })
      }
      if (parts[2] === 'ws') {
        if (request.headers.get('Upgrade') !== 'websocket') return new Response('需要 WebSocket', { status: 426 })
        return stub.fetch(request)
      }
      const info = await stub.info()
      return info ? json(info) : json({ error: '房间不存在' }, 404)
    }

    // 账号：/auth/... 登录注册，/me/... 自己的存档和战绩
    if (parts[0] === 'auth' || parts[0] === 'me') return handleAccount(request, env, parts)
    if (parts[0] === 'plays' && parts.length === 3 && parts[2] === 'achievements' && request.method === 'GET') return handleEndNotes(env, decodeURIComponent(parts[1]), url.searchParams.get('tz'))
    if (parts[0] === 'library') return handleLibrary(request, env, parts)
    if (parts[0] === 'transcribe' && parts.length === 1) return handleTranscribe(request, env)
    if (parts[0] === 'errors' && parts.length === 1) return handleErrors(request, env)
    // 管理：修正记错的战绩（admin.ts）
    if (parts[0] === 'admin') return handleAdmin(request, env, parts, url)

    // 玩家开通知时要用的公钥
    if (url.pathname === '/push-key') return env.VAPID_PUBLIC ? json({ key: env.VAPID_PUBLIC }) : json({ error: '暂未配置通知推送' }, 404)

    if (url.pathname === '/') return new Response('storyteller relay ok', { headers: cors })
    return json({ error: 'not found' }, 404)
  },
} satisfies ExportedHandler<Env>

/** userId：这个座位的玩家登录了账号，战绩记到这个账号；avatar：他挑的默认头像，玩家列表、三叉戟联机面板里显示 */
/**
 * mates：和坐下的这个人一起坐的（说书人开了 shareSeats，人多时两个人玩同一个角色，2026-12-12 用户要的）。
 * 每人自己的口令、推送、账号；信息、私信、群、选人都按座位，几个人的手机都收到，谁回都算这个座位的
 */
/** at：什么时候坐下的（坐回来、换座位接着算原来的），中途退出时看他是不是真的在玩 */
interface SeatData { token: string | null; name: string; push?: PushSub; userId?: string; avatar?: string; at?: number; mates?: SeatData[] }
/** 结算前自己离开座位的人（2026-12-18 用户要的：说书人迟迟不点结束，大家先退出了，战绩就没记上） */
interface Leaver { seat: number; token: string; name: string; userId?: string; at?: number }
/** 坐下不到这么久就离开的不算在玩（旁观的人点错入座又退出来） */
const PLAYED_MS = 10 * 60 * 1000
/** 网页发来的阶段名（game/phase.ts 的 phaseLabel）：配版时还没开始 */
const SETUP_PHASE = '配版'

/** 坐在这个座位上的人：坐下的那个在前，一起坐的在后。没人坐是空的 */
function peopleOf(s: SeatData | undefined): SeatData[] {
  if (!s || s.token === null) return []
  return s.mates?.length ? [s, ...s.mates] : [s]
}
/** 显示用的昵称：几个人一起坐时合起来（“小明、小红”） */
function seatNameOf(s: SeatData): string {
  const ps = peopleOf(s)
  return ps.length > 1 ? ps.map((p) => p.name).join('、') : s.name
}
/** 一个座位几个人的新成就合成一份（同一个成就留级别高的），说书人的成就统计按座位显示 */
function mergeNotes(lists: (AchievementNote[] | undefined)[]): AchievementNote[] | null {
  const have = lists.filter((x): x is AchievementNote[] => !!x)
  if (have.length <= 1) return have[0] ?? null
  const byId = new Map<string, AchievementNote>()
  for (const n of have.flat()) { const o = byId.get(n.id); if (!o || n.level > o.level) byId.set(n.id, n) }
  return [...byId.values()]
}
/** 存结束名单用：只留口令、昵称、账号 */
function endPerson(s: SeatData): SeatData {
  return {
    token: s.token, name: s.name, ...(s.userId ? { userId: s.userId } : {}),
    ...(s.mates?.length ? { mates: s.mates.map((m) => ({ token: m.token, name: m.name, ...(m.userId ? { userId: m.userId } : {}) })) } : {}),
  }
}
interface RoomData {
  code: string
  hostToken: string
  /** 说书人登录了账号：结束一局时和登录了的玩家互相加好友，好友列表里写他在这个房间 */
  hostUserId?: string
  /** 说书人带的是哪个存档、以前的口令（换了设备接着带，旧设备连上来要告诉它） */
  hostGameId?: string
  /** 沿用房间开过新的一局（新网页带着 gameId 清的）：以后说书人连上必须带 gameId，旧版网页的上一局页面也连不上 */
  gameLocked?: true
  oldHostTokens?: string[]
  seats: SeatData[]
  /** 剧本里嵌着的角色小图的编号（图另存在 icons 键下） */
  icons?: string
  phase: string
  night: boolean
  script?: ScriptInfo
  /** 说书人的推送订阅：玩家私信、回复时提醒说书人 */
  hostPush?: PushSub
  ended?: EndedInfo
  /** 玩家评选 MVP：votes 是座位口令 → 投给哪个座位（换了人的座位那票就不算了）；公布后存下结果，不能再改 */
  mvp?: { votes: Record<string, number>; result?: { counts: number[]; winners: number[] } }
  /** 战绩里的复盘已经存了评选结果。2026-12-05 以前公布的没存，说书人重新连上时补记一次（见 backfillMvp） */
  mvpDetail?: boolean
  /** 玩家给说书人的赞（true）、踩（false）：座位口令 → 赞还是踩（换了人的座位不算），新的一局清掉 */
  rating?: Record<string, boolean>
  /** 说书人公布了赞踩，不能再改 */
  ratingClosed?: boolean
  /** 公布那一刻的赞踩数：之后有人离座、被移出也不变（2026-12-21 以前按还坐着的人现数，走一个少一个） */
  ratingResult?: { up: number; down: number }
  /** 到这个时刻 MVP 和赞踩还没公布就自动公布（游戏结束后 1 小时，2026-12-18 用户要的） */
  revealAt?: number
  /** 说书人为下一局开的新房间：还停在这个房间的人点一下就过去 */
  nextRoom?: string
  /** 每个存档（gameID）第一次结束时的 endId：同一个存档又结束一次、endId 不一样，就是接着玩的另一局，战绩另起编号 */
  endIds?: Record<string, string>
  /**
   * 结束游戏那一刻每个座位是谁（座位口令、账号、昵称）。之后再记战绩（AI 复盘好了再传、公布 MVP、结束后才登录）只认这份名单：
   * 结束后换了座位、换了人、改了座位数，都不会把这局记到别人头上。key 认是不是同一次结束（存档编号 + 结束记录编号），新的一局清掉。
   * 座位口令不能发给别人（roomInfo 不发它）
   */
  endSeats?: { key: string; seats: SeatData[] }
  /** 这一局开始以后、结束以前自己离开座位的人：到结束时座位还空着（或者一起坐的还有空位），照样算这一局的人（withLeavers） */
  leavers?: Leaver[]
  /** 这个房间一共结束过几局：ended.version 跟着它往上加，新的一局也不从 1 重来（玩家手机按 version 认复盘，重来会拿到上一局的） */
  endedSeq?: number
  timer?: TimerInfo | null
  alive?: boolean[]
  deadVote?: boolean[]
  /** 死了的人怎么死的（白天跟着死活一起同步） */
  deaths?: PublicDeath[]
  messages: RoomMessage[]
  whispers?: Whisper[]
  /** 旁观的人：id 给说书人看（移出旁观用），token 是旁观的人自己存着重连用的 */
  spectators?: { id: string; token: string; name: string }[]
  /** 旁观聊天室：旁观的人和说书人能看、能发，玩家看不到；新的一局清掉 */
  watchChat?: WatchMessage[]
  /** 说书人允许旁观的人看魔典（魔典、夜晚顺序、记录单独存在 live 键里）；live 字段是旧版本存的，不再用 */
  watchGrimoire?: boolean
  /** 说书人允许两个人坐同一个座位（见 SeatData 的 mates） */
  shareSeats?: boolean
  /** 说书人正在录公聊转文字：玩家手机上一直写着（transcribe.ts） */
  recording?: boolean
  /**
   * 说书人允许玩家录私聊（2026-12-21 用户要的，默认允许）：玩家手机每 30 秒传一段（POST /rooms/<房间号>/talk），和说书人录的公聊一样暂存在这个房间，
   * 中转转成文字（runTalk，说书人关了网页也照样转）
   */
  privateTalk?: boolean
  /** 说书人给了 GPT Key（Key 本身存在 talkSetup 键里）：没有就用免费额度转，录音要传 WAV */
  talkKey?: boolean
  /** 正在录私聊的座位（只给说书人看） */
  talking?: number[]
  /** 有录音没转成，到这个时刻再试（闹钟叫醒） */
  talkRetryAt?: number
  /** 结束后收录音收到什么时候 */
  talkUntil?: number
  live?: GrimoireInfo | null
  /** 说书人拉的群 */
  groups?: GroupInfo[]
  /** 玩家的拉群申请（说书人同意了就变成群） */
  groupAsks?: GroupAsk[]
  /** 游戏结束后玩家发来的这局新达成的成就：座位口令 → 列表（换了人的座位不算） */
  achievements?: Record<string, AchievementNote[]>
  updatedAt: number
}

/** 每条连接自己记着是谁 */
/** 玩家的 token 是他自己的座位口令（一个座位坐了两个人时分得清是谁）；以前的连接没记，算坐下的那个 */
type Who = { role: 'guest' } | { role: 'host'; hidden?: boolean } | { role: 'player'; seat: number; token?: string; hidden?: boolean } | { role: 'spectator'; id: string; hidden?: boolean }
type PlayerWho = Extract<Who, { role: 'player' }>

/** 旁观的人的编号：从他设备上的口令和房间号算，同一台设备再来旁观还是这个编号（别人拿编号推不出口令） */
async function spectatorId(code: string, token: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}:${token}`))
  return [...new Uint8Array(hash)].slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** 通知的标题统一是这一句，没有正文，不说是什么事（锁屏上旁边的人也看得到） */
/** 推送只写这几句，不写内容；按订阅时那台设备的语言写 */
const PUSH_TEXT = {
  nudge: { zh: '说书人拍了拍你', en: 'The Storyteller nudged you' },
  reply: { zh: '有玩家回复了你', en: 'A player replied' },
  call: { zh: '有玩家在找你', en: 'A player is looking for you' },
  group: { zh: '群里有新消息', en: 'New group message' },
  ended: { zh: '对局已结束，前往评选本局 MVP', en: 'Game over. Vote for the MVP.' },
} as const
const pushText = (key: keyof typeof PUSH_TEXT, sub: PushSub) => PUSH_TEXT[key][sub.lang === 'en' ? 'en' : 'zh']
/** 存订阅时只留需要的字段 */
const keepSub = (sub: PushSub): PushSub => ({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, ...(sub.lang === 'en' ? { lang: 'en' as const } : {}) })

export class Room extends DurableObject<Env> {
  private data: RoomData | null | undefined
  /** 每个座位口令上一次传私聊录音的时刻（防止狂传） */
  private talkAt = new Map<string, number>()
  /** 说书人发来的魔典、夜晚顺序和记录（旁观的人看），单独存一个键（记录可能很长，不跟着房间每次都写） */
  private liveData: { grimoire: GrimoireInfo; story: LiveStory | null } | null | undefined

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // 心跳不用叫醒房间
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'))
  }

  private async load(): Promise<RoomData | null> {
    if (this.data === undefined) this.data = (await this.ctx.storage.get<RoomData>('room')) ?? null
    return this.data
  }

  /**
   * 存下房间。active 是真的有人在用（入座、发消息、换阶段这些），过期时间从现在重新算；
   * 打开页面自动重连时发的（登记账号、通知，说书人重发剧本、计时）传 false，不续，
   * 不然有人隔天点开一下页面，房间就又多留一天，说书人下次开房间还会问要不要接着用
   */
  private async save(active = true) {
    if (!this.data) return
    if (active) this.data.updatedAt = Date.now()
    // 结束了、还没都公布的一定有自动公布的时刻（这个功能上线前就结束的局没有，从现在起算）
    const d = this.data
    if (d.ended && !d.revealAt && !(d.mvp?.result && d.ratingClosed)) d.revealAt = Date.now() + REVEAL_MS
    await this.ctx.storage.put('room', this.data)
    await this.ctx.storage.setAlarm(Math.min(this.data.updatedAt + EXPIRE_MS, this.data.revealAt ?? Infinity, this.data.talkRetryAt ?? Infinity))
  }

  /** 新开房间：已经有人用这个房间号就返回 null */
  async init(code: string, seats: number): Promise<string | null> {
    if (await this.load()) return null
    const hostToken = crypto.randomUUID()
    this.data = {
      code, hostToken, phase: '', night: false, messages: [], updatedAt: Date.now(),
      seats: Array.from({ length: seats }, () => ({ token: null, name: '' })),
    }
    await this.save()
    return hostToken
  }

  async info(): Promise<RoomInfo | null> {
    const data = await this.load()
    return data ? this.publicRoom(data, false) : null
  }

  /** 是不是这个房间的说书人（录音转文字认人用） */
  async isHost(token: string): Promise<boolean> {
    const data = await this.load()
    return !!data && !!token && token === data.hostToken
  }

  /** 剧本里嵌着的角色小图：存下，房间信息里带上编号，玩家手机看到就来取 */
  /** 说书人为下一局开了新房间（带这个房间的说书人口令）：告诉还在这个房间的人 */
  async setNext(token: string, next: string): Promise<'ok' | RoomError> {
    const data = await this.load()
    if (!data) return { error: '房间不存在' }
    if (!token || token !== data.hostToken) return { error: '无权操作此房间', code: 'forbidden' }
    const code = normalizeCode(next)
    if (code.length !== CODE_LENGTH || code === data.code) return { error: '房间号无效' }
    data.nextRoom = code
    await this.save(false)
    this.broadcastRoom(data)
    return 'ok'
  }

  async setIcons(token: string, body: string): Promise<'ok' | RoomError> {
    const data = await this.load()
    if (!data) return { error: '房间不存在' }
    if (!token || token !== data.hostToken) return { error: '无权操作此房间', code: 'forbidden' }
    if (body.length > MAX_ICONS_TEXT + 10_000) return { error: '图片过大' }
    let b: { key?: unknown; icons?: unknown } | null
    try { b = JSON.parse(body) as typeof b } catch { return { error: '格式不正确' } }
    const key = String(b?.key ?? '').slice(0, 40)
    if (!key || !b?.icons || typeof b.icons !== 'object') return { error: '格式不正确' }
    const icons: IconMap = {}
    for (const [name, v] of Object.entries(b.icons).slice(0, MAX_ICONS)) {
      const icon = playIcon(v)
      if (icon && name) icons[name.slice(0, 30)] = icon
    }
    await this.ctx.storage.put('icons', icons)
    data.icons = key
    await this.save(false)
    this.broadcastRoom(data)
    return 'ok'
  }

  /** 这个账号是不是正在这个房间说书：带的哪个存档、有没有设备连着 */
  async hostedBy(userId: string): Promise<HostRoom | null> {
    const data = await this.load()
    if (!data?.hostGameId || data.hostUserId !== userId) return null
    return { code: data.code, gameId: data.hostGameId, online: this.sockets().some((ws) => this.who(ws).role === 'host') }
  }

  /** 管理接口：这个账号正在说书的房间现在什么样（补结束之前核对用） */
  async hostingInfo(userId: string) {
    const room = await this.hostedBy(userId)
    const data = this.data
    if (!room || !data) return null
    const person = (p: SeatData) => ({ name: p.name, ...(p.userId ? { userId: p.userId } : {}) })
    return {
      ...room, phase: data.phase, ended: data.ended ?? null, updatedAt: data.updatedAt,
      seats: data.seats.map((s) => peopleOf(s).map(person)),
      leavers: (data.leavers ?? []).map((l) => ({ seat: l.seat, name: l.name, ...(l.userId ? { userId: l.userId } : {}) })),
    }
  }

  /** 管理接口：结束的结果没送到时替说书人补上，只认他正在带的这一局，已经结束了的不动 */
  async finalFor(userId: string, gameId: string, body: string): Promise<'ok' | RoomError> {
    const room = await this.hostedBy(userId)
    const data = this.data
    if (!room || !data || room.gameId !== gameId) return { error: '房间不存在' }
    if (data.ended) return { error: '已结束' }
    try { if ((JSON.parse(body) as { game?: { gameID?: unknown } }).game?.gameID !== gameId) return { error: '对局不匹配' } } catch { return { error: '格式不正确' } }
    return this.setFinal(data.hostToken, body)
  }

  /**
   * 站长后台补 AI 复盘（owner.ts）：这一局结束了才收，换掉原来的（说书人或玩家生成的都换），
   * 和说书人传的一样发给所有人、记进战绩；不写是谁生成的
   */
  async ownerRecap(gameId: string, body: string): Promise<string> {
    const data = await this.load()
    if (!data?.ended) return '对局尚未结束'
    if (body.length > 200_000) return '复盘内容过大'
    let final: FinalInfo
    try { final = JSON.parse((await this.ctx.storage.get<string>('final')) ?? '') as FinalInfo } catch { return '暂无复盘' }
    if ((final.game as { gameID?: unknown } | null)?.gameID !== gameId) return '对局不匹配'
    let recap: unknown
    try { recap = JSON.parse(body) } catch { return '格式不正确' }
    if (!recap || typeof recap !== 'object' || Array.isArray(recap)) return '格式不正确'
    if (final.recap) this.dropStaleMvp(data, final.recap, recap)
    const { recapBy: _by, ...rest } = final
    const next: FinalInfo = { ...rest, recap }
    await this.ctx.storage.put('final', JSON.stringify(next))
    const { recapBy: _was, ...ended } = data.ended
    data.ended = { ...ended, version: (data.endedSeq = (data.endedSeq ?? data.ended.version) + 1) }
    await this.save()
    this.broadcastRoom(data)
    await this.recordPlays(data, next, data.ended.results)
    return 'ok'
  }

  /** 站长后台看一局的结算（owner.ts）：和说书人看到的房间一样（MVP、赞踩、成就统计、座位昵称），只给这一局 */
  async ownerView(gameId: string): Promise<RoomInfo | null> {
    const data = await this.load()
    if (!data || (data.ended?.gameId ?? data.hostGameId) !== gameId) return null
    return this.roomInfo(data)
  }

    /** 说书人换一台设备接着带（同一个账号、同一个存档）：换新口令，原来那台断开，玩家不受影响 */
  async takeHost(userId: string, gameId: string): Promise<TakenRoom | null> {
    const room = await this.hostedBy(userId)
    const data = this.data
    if (!room || !data || room.gameId !== gameId) return null
    data.oldHostTokens = [...(data.oldHostTokens ?? []), data.hostToken].slice(-5)
    data.hostToken = crypto.randomUUID()
    // 通知是那台设备的，新的这台连上会再登记
    delete data.hostPush
    for (const ws of this.sockets()) {
      if (this.who(ws).role !== 'host') continue
      ws.serializeAttachment({ role: 'guest' } satisfies Who)
      this.send(ws, MOVED)
      try { ws.close(1000, 'moved') } catch { /* 已经断了 */ }
    }
    await this.save()
    this.broadcastRoom(data)
    return { code: data.code, hostToken: data.hostToken, online: room.online }
  }

  async getIcons(): Promise<IconMap | null> {
    return (await this.ctx.storage.get<IconMap>('icons')) ?? null
  }

  /** 说书人结束游戏、或者 AI 复盘好了：存下复盘，告诉所有人。第一次结束时给每个人推送提醒 */
  async setFinal(token: string, body: string): Promise<'ok' | RoomError> {
    const data = await this.load()
    if (!data) return { error: '房间不存在' }
    if (!token || token !== data.hostToken) return { error: '无权操作此房间', code: 'forbidden' }
    if (body.length > 1_800_000) return { error: '复盘内容过大' }
    let final: FinalInfo
    try { final = JSON.parse(body) as FinalInfo } catch { return { error: '格式不正确' } }
    if (final.winner !== 'good' && final.winner !== 'evil') return { error: '缺少胜利方信息' }
    // 群聊只给说书人和他的 AI 看：网页发之前已经去掉了，这里再挡一次
    final.game = withoutGroups(final.game)
    const first = !data.ended
    const gameID = (final.game as { gameID?: unknown } | null)?.gameID
    // 同一次结束再传（比如 AI 复盘好了）沿用第一次的座位名单，别的就是新的一次结束，按现在的座位记
    const key = `${typeof gameID === 'string' ? gameID.slice(0, 64) : ''}|${typeof final.endId === 'string' ? final.endId.slice(0, 64) : ''}`
    const sameEnd = !!data.ended && data.endSeats?.key === key
    if (!sameEnd || !data.endSeats) {
      if (data.ended) {
        // 接着玩、又结束了一次：上一次的 MVP、赞踩、成就不带过来，大家重新投
        await this.revealIfVoted(data)
        delete data.mvp
        delete data.mvpDetail
        delete data.rating
        delete data.ratingClosed
        delete data.ratingResult
        delete data.achievements
      }
      data.endSeats = { key, seats: this.withLeavers(data) }
      delete data.leavers
      data.revealAt = Date.now() + REVEAL_MS
      data.talkUntil = Date.now() + TALK_LATE_MS
    }
    const results = Array.from({ length: data.endSeats.seats.length }, (_, i) => !!final.results?.[i])
    // 同一次结束说书人又传了一次但没带 AI 复盘：玩家代替生成的那份留着（说书人自己生成了就用说书人的）
    let recapBy: FinalInfo['recapBy']
    if (sameEnd && !final.recap && data.ended?.recapBy) {
      const old = await this.ctx.storage.get<string>('final')
      try {
        const prev = old ? JSON.parse(old) as FinalInfo : null
        if (prev?.recap && prev.recapBy) { final = { ...final, recap: prev.recap, recapBy: prev.recapBy }; recapBy = prev.recapBy }
      } catch { /* 坏了就不留 */ }
    } else delete final.recapBy
    const version = (data.endedSeq = (data.endedSeq ?? data.ended?.version ?? 0) + 1)
    data.ended = { winner: final.winner, results, version }
    const playId = this.playIdOf(data, final)
    data.ended = {
      winner: final.winner, results, version,
      ...(typeof gameID === 'string' && gameID ? { gameId: gameID.slice(0, 64) } : {}),
      ...(playId !== (typeof gameID === 'string' ? gameID.slice(0, 64) : '') ? { playId } : {}),
      ...(recapBy ? { recapBy } : {}),
    }
    // 同一次结束换了一份 AI 复盘：按旧复盘算的“AI 点赞”撤掉（见 dropStaleMvp）
    if (sameEnd) {
      try {
        const prev = JSON.parse((await this.ctx.storage.get<string>('final')) ?? 'null') as FinalInfo | null
        if (prev?.recap) this.dropStaleMvp(data, prev.recap, final.recap)
      } catch { /* 坏了就不管 */ }
    }
    // 结束那一刻各座位的昵称：复盘长图画在座位下面（之后大家离座、换人也还是这一局的人）
    const names = data.endSeats.seats.map(seatNameOf)
    await this.ctx.storage.put('final', JSON.stringify({ ...final, results, names }))
    await this.save()
    this.broadcastRoom(data)
    // 结束了：玩家、没被允许看魔典的旁观也看得到录音转的文字
    if (first) for (const ws of this.sockets()) if (this.who(ws).role === 'player' || (this.who(ws).role === 'spectator' && !data.watchGrimoire)) await this.sendAllTalk(ws)
    if (first) data.seats.forEach((_, seat) => this.notify(data, seat, 'ended'))
    await this.recordPlays(data, final, results)
    return 'ok'
  }

  /**
   * AI 复盘换了一份（说书人重新生成）：以前被评为 MVP、现在不是的座位，手机上按旧复盘算的“AI 点赞”“双料 MVP”从成就统计里撤掉。
   * 还在结算页的人会按新复盘重算再发；已经走了的人不会，不撤的话说书人的成就统计里就留着给错了人的 AI 点赞
   */
  private dropStaleMvp(data: RoomData, oldRecap: unknown, newRecap: unknown) {
    const list = data.achievements
    if (!list) return
    ;(data.endSeats?.seats ?? data.seats).forEach((s, seat) => {
      if (!mvpOf(oldRecap, seat).length || mvpOf(newRecap, seat).length) return
      for (const p of peopleOf(s)) {
        const notes = list[p.token!]
        if (notes) list[p.token!] = notes.filter((n) => n.id !== 'mvp' && n.id !== 'doubleMvp')
      }
    })
  }

  /**
   * 说书人没设 AI、没生成复盘时，房间里坐着的玩家可以用自己的 AI 代替生成：只在还没有复盘时收下，
   * 和说书人传的一样发给所有人、记进战绩（AI 评的 MVP）。说书人之后自己生成了就换成说书人的。
   * 结束后才坐下的人也可以（比如大家都离座了，有人回来补生成）：复盘只是按存档写的，不是投票，不影响谁记这局
   */
  private async recapTarget(data: RoomData | null, token: string): Promise<RoomError | { final: FinalInfo; by: RecapBy }> {
    if (!data) return { error: '房间不存在' }
    if (!data.ended) return { error: '对局尚未结束' }
    const ends = data.endSeats?.seats ?? []
    const find = (list: SeatData[]) => {
      for (let i = 0; i < list.length; i++) {
        const p = peopleOf(list[i]).find((x) => x.token === token)
        if (p) return { seat: i, name: p.name }
      }
      return { seat: -1, name: '' }
    }
    let { seat, name } = token ? find(ends) : { seat: -1, name: '' }
    if (seat < 0 && token) ({ seat, name } = find(data.seats))
    if (seat < 0) return { error: '当前未入座此房间', code: 'not-seated' }
    const raw = await this.ctx.storage.get<string>('final')
    if (!raw) return { error: '暂无复盘' }
    let final: FinalInfo
    try { final = JSON.parse(raw) as FinalInfo } catch { return { error: '暂无复盘' } }
    if (final.recap) return { error: '已存在 AI 复盘', code: 'has-recap' }
    return { final, by: { seat, name: name.slice(0, 40) } }
  }

  /** 生成之前先问一下能不能传，免得 AI 白花钱：能传返回 ok */
  async canRecap(token: string): Promise<'ok' | RoomError> {
    const res = await this.recapTarget(await this.load(), token)
    return 'error' in res ? res : 'ok'
  }

  async setRecap(token: string, body: string): Promise<'ok' | RoomError> {
    const data = await this.load()
    const target = await this.recapTarget(data, token)
    if ('error' in target) return target
    if (!data?.ended) return { error: '对局尚未结束' }
    if (body.length > 200_000) return { error: '复盘内容过大' }
    let recap: unknown
    try { recap = JSON.parse(body) } catch { return { error: '格式不正确' } }
    if (!recap || typeof recap !== 'object' || Array.isArray(recap)) return { error: '格式不正确' }
    const recapBy = target.by
    const final: FinalInfo = { ...target.final, recap, recapBy }
    await this.ctx.storage.put('final', JSON.stringify(final))
    data.ended = { ...data.ended, recapBy, version: (data.endedSeq = (data.endedSeq ?? data.ended.version) + 1) }
    await this.save()
    this.broadcastRoom(data)
    await this.recordPlays(data, final, data.ended.results)
    return 'ok'
  }

  /** 登录了账号的玩家：把这一局记进他的战绩（同一局再传一次就更新） */
  /** only：只记这一个座位（游戏结束后才登录的人），同桌的人还是按整桌算 */
  /**
   * 这次结束记进战绩用的编号：存档的 gameID；同一个存档里接着玩的第二局（结束游戏的记录编号不一样）另起一个编号，不把上一局的盖掉。
   * 第一次见到的结束记录编号记进 data.endIds（调用的人负责存）
   */
  private playIdOf(data: RoomData, final: FinalInfo): string {
    const game = (final.game ?? {}) as { gameID?: unknown }
    const base = typeof game.gameID === 'string' && game.gameID ? game.gameID.slice(0, 64) : `${data.code}-${data.ended?.version ?? 0}`
    const endId = typeof final.endId === 'string' ? final.endId.slice(0, 64) : ''
    if (!endId) return base
    const firsts = data.endIds ?? {}
    if (!firsts[base]) {
      data.endIds = Object.fromEntries([...Object.entries(firsts), [base, endId]].slice(-20))
      return base
    }
    return firsts[base] !== endId ? `${base}-${endId.slice(0, 8)}` : base
  }

  private async recordPlays(data: RoomData, final: FinalInfo, results: boolean[], only?: number) {
    const game = (final.game ?? {}) as { gameID?: unknown; playName?: unknown; endedAt?: unknown }
    const known = { ...(data.endIds ?? {}) }
    const gameId = this.playIdOf(data, final)
    if (JSON.stringify(known) !== JSON.stringify(data.endIds ?? {})) await this.save(false)
    const playName = typeof game.playName === 'string' ? game.playName.slice(0, 60) : ''
    // 结束的结果可能晚到（当时没送到，后来补发的）：按存档里点结束的时刻记，离谱的（设备时钟不对）不用
    const at = Number(game.endedAt)
    const now = at > Date.now() - 3 * 24 * 60 * 60 * 1000 && at < Date.now() ? Math.round(at) : Date.now()
    // 复盘也精简一份存到玩家账号里：房间一天后就删了，战绩里还能点开看（画出来和结算页一样）
    // 玩家评选 MVP 的结果（公布了才有，公布时会再记一遍）和座位昵称也存进去，战绩里点开一局能看到谁当选
    // 没人投票的（到点自动公布的）不记：不然大家都记成“没当选”，拉低 MVP 率
    const mvpResult = data.mvp?.result?.winners.length ? data.mvp.result : undefined
    // 按结束时的座位名单记（以前的房间没有名单，按现在的座位）
    const seats = data.endSeats?.seats ?? data.seats
    const names = seats.map((s) => (s.token !== null ? seatNameOf(s) ?? '' : ''))
    const talk = (await this.ctx.storage.get<TalkLine[]>('talkText')) ?? []
    const detail = JSON.stringify(slimFinal({ ...final, results, names, ...(mvpResult ? { mvp: mvpResult } : {}), ...(talk.length ? { talk } : {}) }))
    const alive = (final.game as { playersIsAlive?: unknown } | null)?.playersIsAlive
    // 一个座位坐了两个人：两个人的战绩都记这个座位
    const people = seats.flatMap((s, seat) => peopleOf(s).map((p) => ({ p, seat })))
    // 入座以后把账号删了的不记：不然又给他存下一份，删不掉了。查不到（出错）就照记
    const ids = [...new Set(people.flatMap(({ p }) => (p.userId ? [p.userId] : [])))]
    const there = new Set(ids.length ? await this.accounts.existing(ids).catch(() => ids) : [])
    await Promise.all(people.map(async ({ p: s, seat }) => {
      if (!s.userId || !there.has(s.userId) || (only !== undefined && seat !== only)) return
      const role = final.roles?.[seat]
      const icon = playIcon(role?.icon)
      try {
        await this.env.USERDATA.get(this.env.USERDATA.idFromName(s.userId)).recordPlay({
          gameId, roomCode: data.code, playName, seat, playerCount: seats.length, nickname: s.name,
          role: String(role?.name ?? '').slice(0, 30), evil: !!role?.evil, win: results[seat], winner: final.winner as 'good' | 'evil', endedAt: now,
          ...(typeof role?.team === 'string' && role.team ? { team: role.team.slice(0, 20) } : {}),
          ...(icon ? { icon } : {}),
          ...(Array.isArray(alive) && typeof alive[seat] === 'boolean' ? { alive: alive[seat] as boolean } : {}),
          perf: seatPerf(final.game, seat, final.roles),
          mvp: mvpOf(final.recap, seat),
          // 评选公布了才有：没当选也记 false，好算 MVP 率
          ...(mvpResult ? { peerMvp: mvpResult.winners.includes(seat) } : {}),
          ...(mvpResult?.counts[seat] ? { peerVotes: mvpResult.counts[seat] } : {}),
          ...(mvpResult ? { peerVoters: mvpResult.counts.reduce((a, b) => a + b, 0) } : {}),
          // 间谍、寡妇在手机上看了魔典（看完了的，没看就被收回的不算）
          ...(data.messages.some((m) => m.kind === 'grimoire' && m.seat === seat && m.readAt && !m.cancelled) ? { sawGrimoire: true } : {}),
          // 和另一个人坐同一个座位（成就“同舟共济”）
          ...(peopleOf(seats[seat]).length > 1 ? { shared: true } : {}),
          // 同桌也登录了账号的人（显示名字时按编号查，见 accountRoutes）
          mates: people.flatMap(({ p: o, seat: i }) => (o !== s && o.userId && there.has(o.userId) ? [{ id: o.userId, evil: !!final.roles?.[i]?.evil }] : [])),
        }, detail)
      } catch (e) { console.log('record play failed', String(e)) }
    }))
    // 对照表：这一局记在了哪些账号上（说书人结算页取重算的成就用）
    const users = people.flatMap(({ p: s, seat }) => (s.userId && there.has(s.userId) && (only === undefined || seat === only) ? [{ gameId, userId: s.userId }] : []))
    if (users.length) {
      try { await this.accounts.addPlayUsers(users) } catch (e) { console.log('play users failed', String(e)) }
    }
    // 玩完了这份剧本：说书人和登录了的玩家能在剧本库给它打分
    try { await noteScriptPlayed(this.env, final.game, [...new Set([...users.map((u) => u.userId), ...(data.hostUserId ? [data.hostUserId] : [])])]) } catch (e) { console.log('note script failed', String(e)) }
    // 一起玩了一局：说书人和登录了的玩家互相加好友（删过的不再加回来）。结束后才登录的人也加上
    const together = [...people.flatMap(({ p: s }) => (s.userId ? [s.userId] : [])), ...(data.hostUserId ? [data.hostUserId] : [])]
    if (together.length > 1 && (only === undefined || peopleOf(seats[only]).some((p) => p.userId))) {
      try { await this.accounts.addFriendsAmong(together) } catch (e) { console.log('friends failed', String(e)) }
    }
  }

  async getFinal(): Promise<string | null> {
    const data = await this.load()
    if (!data) return null
    const raw = (await this.ctx.storage.get<string>('final')) ?? null
    // 以前结束的局没存座位昵称（复盘长图要用）：按结束时的座位名单补上
    if (raw && data.endSeats) {
      try {
        const final = JSON.parse(raw) as FinalInfo
        if (!final.names) return JSON.stringify({ ...final, names: data.endSeats.seats.map((s) => (s.token !== null ? seatNameOf(s) ?? '' : '')) })
      } catch { /* 坏了就原样给 */ }
    }
    return raw
  }

  async alarm() {
    const data = await this.load()
    if (data && Date.now() - data.updatedAt < EXPIRE_MS) {
      if (data.revealAt && Date.now() >= data.revealAt) await this.autoReveal(data)
      if (data.talkRetryAt && Date.now() >= data.talkRetryAt) { delete data.talkRetryAt; await this.checkTalkLater(); this.kickTalk() }
      // 重新定闹钟：下一次自动公布、再试没转成的录音，或者房间过期
      await this.save(false)
      return
    }
    this.closeAll()
    await this.ctx.storage.deleteAll()
    this.data = null
    this.liveData = null
    await this.roomGone(data?.code)
  }

  async fetch(): Promise<Response> {
    const pair = new WebSocketPair()
    const [client, server] = Object.values(pair)
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ role: 'guest' } satisfies Who)
    return new Response(null, { status: 101, webSocket: client })
  }

  // ——— 连接 ———
  private who(ws: WebSocket): Who {
    return (ws.deserializeAttachment() as Who | null) ?? { role: 'guest' }
  }

  private sockets(except?: WebSocket) {
    return this.ctx.getWebSockets().filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN)
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    try { ws.send(JSON.stringify(msg)) } catch { /* 已经断了 */ }
  }

  private roomInfo(data: RoomData, except?: WebSocket): RoomInfo {
    const online = new Set<number>()
    const watching = new Set<string>()
    let hostOnline = false
    for (const ws of this.sockets(except)) {
      const w = this.who(ws)
      if (w.role === 'player') online.add(w.seat)
      if (w.role === 'host') hostOnline = true
      if (w.role === 'spectator') watching.add(w.id)
    }
    const achievements = data.achievements ?? {}
    return {
      code: data.code,
      ...(data.icons ? { icons: data.icons } : {}),
      phase: data.phase,
      night: data.night,
      alive: data.alive ?? [],
      deadVote: data.deadVote ?? [],
      deaths: data.deaths ?? [],
      ended: data.ended ? {
        ...data.ended, mvp: this.mvpInfo(data),
        // 按结束时坐着的人：之后有人离座，他那份成就还在（成就按座位口令存，后来坐下的人拿不到）
        achievements: (data.endSeats?.seats ?? data.seats).map((s) => mergeNotes(peopleOf(s).map((p) => achievements[p.token!]))),
        rating: data.ratingResult ?? this.countRatings(data),
        ...(data.endSeats ? { names: data.endSeats.seats.map((s) => (s.token !== null ? seatNameOf(s) : '')) } : {}),
        ...(data.ratingClosed ? { ratingClosed: true } : {}),
      } : null,
      timer: data.timer ?? null,
      serverTime: Date.now(),
      hostOnline,
      seats: data.seats.map((s, i) => {
        const ps = peopleOf(s)
        const avatar = ps.find((p) => p.avatar)?.avatar
        // 没开通知（手机上没给权限、iPhone 没加到主屏幕）：只给说书人看，见 broadcastRoom（2026-12-20 用户要的）
        const noPush = s.token !== null && ps.some((p) => !p.push)
        return { taken: s.token !== null, name: seatNameOf(s), online: online.has(i), ...(avatar ? { avatar } : {}), ...(ps.length > 1 ? { names: ps.map((p) => p.name) } : {}), ...(noPush ? { noPush } : {}) }
      }),
      spectators: (data.spectators ?? []).map((s) => ({ id: s.id, name: s.name, online: watching.has(s.id) })),
      watchGrimoire: !!data.watchGrimoire,
      ...(data.shareSeats ? { shareSeats: true } : {}),
      ...(data.recording ? { recording: true } : {}),
      ...(data.privateTalk ? { privateTalk: true } : {}),
      ...(data.talkKey ? {} : { talkWav: true }),
      ...(data.talking?.length ? { talking: data.talking } : {}),
      ...(data.nextRoom ? { nextRoom: data.nextRoom } : {}),
    }
  }

  /** 现在入座的人投的票（座位口令换了的不算） */
  /** 结束时就坐着的人（座位口令认）：结束后才坐下的人没打这局，不能投 MVP、点赞点踩 */
  private playedEnd(data: RoomData): (token: string) => boolean {
    const set = data.endSeats ? new Set(data.endSeats.seats.flatMap(peopleOf).map((s) => s.token)) : null
    return (token) => !set || set.has(token)
  }

  /**
   * 能投 MVP、能给说书人评的人的口令：结束时坐着的。评过、投过以后自己离座的照样算（2026-12-21，以前走一个少一个），
   * 被说书人移出的不算（dropVotes 把他的票删掉）。以前的房间没有结束名单，按还坐着的人
   */
  private voters(data: RoomData): string[] {
    return (data.endSeats?.seats ?? data.seats).flatMap(peopleOf).flatMap((s) => (s.token ? [s.token] : []))
  }

  /** 这个人在结束名单里坐几号；没打这局（结束后才坐下）是 -1，以前的房间没有名单是 undefined */
  private endSeatOf(data: RoomData, token: string | null | undefined): number | undefined {
    return data.ended && data.endSeats ? data.endSeats.seats.findIndex((s) => peopleOf(s).some((p) => p.token === token)) : undefined
  }

  /** 投了谁、给说书人评了什么、结束时坐几号（结束后换了座位、才坐下的人和现在坐的不一样）发给这条连接 */
  private sendPicks(ws: WebSocket, data: RoomData, token: string) {
    const endSeat = this.endSeatOf(data, token)
    this.send(ws, { type: 'mvpPick', seat: data.mvp?.votes[token] ?? null, ...(endSeat === undefined ? {} : { endSeat }) })
    this.send(ws, { type: 'ratePick', up: data.rating?.[token] ?? null })
  }

  /**
   * 结束后同一个人换了座位口令（从 Safari 换到主屏幕坐回来、换座位、离开又坐下）：结束名单、投过的票、给的赞踩、新成就都换成新口令。
   * 以前没换，投过的票不算、换来的手机上又能投一次，结束后再登录也记不进这局（2026-12-22）
   */
  private renamePerson(data: RoomData, from: string | null | undefined, to: string) {
    if (!data.ended || !from) return
    const p = data.endSeats?.seats.flatMap(peopleOf).find((x) => x.token === from)
    if (data.endSeats && !p) return
    if (p) p.token = to
    const move = (rec: Record<string, unknown> | undefined) => { if (rec && rec[from] !== undefined) { rec[to] = rec[from]; delete rec[from] } }
    move(data.mvp?.votes)
    move(data.rating)
    move(data.achievements)
  }

  private dropVotes(data: RoomData, s: SeatData | undefined) {
    for (const p of peopleOf(s)) {
      if (!p.token) continue
      if (data.rating) delete data.rating[p.token]
      if (data.mvp && !data.mvp.result) delete data.mvp.votes[p.token]
      if (data.achievements) delete data.achievements[p.token]
    }
  }

  /** 给说书人的赞（true）、踩（false） */
  private ratings(data: RoomData): boolean[] {
    return this.voters(data).flatMap((t) => (data.rating?.[t] !== undefined ? [data.rating[t]] : []))
  }

  private countRatings(data: RoomData): { up: number; down: number } {
    const rated = this.ratings(data)
    return { up: rated.filter((x) => x).length, down: rated.filter((x) => !x).length }
  }

  /** 公布赞踩，数字就定下来了 */
  private closeRating(data: RoomData) {
    if (data.ratingClosed) return
    data.ratingClosed = true
    data.ratingResult = this.countRatings(data)
  }

  /** 还坐着的人都给说书人评过了（都走了的话，有人评过就算） */
  private allRated(data: RoomData): boolean {
    return this.ratings(data).length > 0 && this.seatedPlayers(data).every((s) => data.rating?.[s.token!] !== undefined)
  }
  private allVoted(data: RoomData): boolean {
    return this.mvpVotes(data).length > 0 && this.seatedPlayers(data).every((s) => data.mvp?.votes[s.token!] !== undefined)
  }

  /** 有人离座、被移出之后：剩下的人要是都评完了、投完了就公布（2026-12-21，以前没投的人走了会一直停在“都投完了”，要等说书人点） */
  private async settleAfterLeave(data: RoomData) {
    if (!data.ended) return
    if (this.allRated(data)) this.closeRating(data)
    if (!data.mvp?.result && this.allVoted(data)) await this.revealMvp(data)
  }

  /** 投给了哪些座位 */
  private mvpVotes(data: RoomData): number[] {
    const votes = data.mvp?.votes ?? {}
    return this.voters(data).flatMap((t) => (votes[t] !== undefined ? [votes[t]] : []))
  }

  private mvpInfo(data: RoomData): MvpInfo {
    const result = data.mvp?.result
    const played = this.playedEnd(data)
    // 还坐着的人，加上投完走了的
    const seated = new Set(this.seatedPlayers(data).map((s) => s.token!))
    const total = seated.size + this.voters(data).filter((t) => !seated.has(t) && data.mvp?.votes[t] !== undefined).length
    if (result) return { voted: result.counts.reduce((a, b) => a + b, 0), total, counts: result.counts, winners: result.winners }
    return { voted: this.mvpVotes(data).length, total }
  }

  /**
   * 游戏结束 1 小时了说书人还没公布：自动公布 MVP 和赞踩，没人投、没人评也公布（2026-12-18 用户定的，有的说书人走了就不管了）。
   * 不算有人在用，房间照样按原来的时间过期
   */
  private async autoReveal(data: RoomData) {
    delete data.revealAt
    if (!data.ended) return
    this.closeRating(data)
    if (data.mvp?.result) { await this.save(false); this.broadcastRoom(data) }
    else await this.revealMvp(data, false)
  }

  /** 公布 MVP：数票，票最多的当选（平票并列），然后记进登录了的玩家的战绩 */
  private async revealMvp(data: RoomData, active = true) {
    const counts = (data.endSeats?.seats ?? data.seats).map(() => 0)
    for (const v of this.mvpVotes(data)) if (v >= 0 && v < counts.length) counts[v] += 1
    const top = Math.max(0, ...counts)
    const winners = top > 0 ? counts.flatMap((c, i) => (c === top ? [i] : [])) : []
    data.mvp = { votes: data.mvp?.votes ?? {}, result: { counts, winners } }
    data.mvpDetail = true
    await this.save(active)
    this.broadcastRoom(data)
    await this.recordAgain(data)
  }

  /** 这一局的票要清掉了（开新的一局、关房间、接着玩又结束一次）：MVP 还没公布、有人投了就先公布，记进战绩，免得票白投 */
  private async revealIfVoted(data: RoomData) {
    if (data.ended && !data.mvp?.result && this.mvpVotes(data).length) await this.revealMvp(data)
  }

  /** 以前公布的评选结果没存进战绩里的复盘：房间还在的话补记一次（同桌登录了的人的战绩里点开这局就能看到谁当选、各几票） */
  private async backfillMvp(data: RoomData) {
    if (!data.ended || !data.mvp?.result || data.mvpDetail) return
    data.mvpDetail = true
    await this.save(false)
    await this.recordAgain(data)
  }

  private broadcastRoom(data: RoomData, except?: WebSocket) {
    const room = this.roomInfo(data, except)
    // 入座的玩家看不到别人在不在线：夜里谁的手机亮着、谁掉线，会让人猜出谁被唤醒了。
    // 说书人照常看；还没入座的人要靠它坐回自己的座位（原来那台手机不在线才能坐回去）
    // 旁观的人名单、成就统计只给说书人；赞踩在说书人公布以后才给大家看
    const ended = room.ended ? { ...room.ended, achievements: undefined, rating: room.ended.ratingClosed ? room.ended.rating : undefined } : room.ended
    const seats = room.seats.map(({ noPush: _, ...s }) => s)
    const pub: RoomInfo = { ...room, ended, spectators: undefined, talking: undefined, seats }
    const hidden: RoomInfo = { ...pub, seats: seats.map((s) => ({ ...s, online: s.taken })) }
    // 旁观的人看得到还有谁在旁观、在不在线（2026-12-18）；玩家在不在线照样看不到
    const watcher: RoomInfo = { ...hidden, spectators: room.spectators }
    for (const ws of this.sockets(except)) {
      const role = this.who(ws).role
      this.send(ws, { type: 'room', room: role === 'host' ? room : role === 'guest' ? pub : role === 'spectator' ? watcher : hidden })
    }
  }

  /** 给说书人以外的人看的房间信息（hello 时单独发） */
  private publicRoom(data: RoomData, hide: boolean): RoomInfo {
    const room = this.roomInfo(data)
    const ended = room.ended ? { ...room.ended, achievements: undefined, rating: room.ended.ratingClosed ? room.ended.rating : undefined } : room.ended
    const seats = room.seats.map(({ noPush: _, ...s }) => s)
    return { ...room, ended, spectators: undefined, talking: undefined, seats: hide ? seats.map((s) => ({ ...s, online: s.taken })) : seats }
  }

  /** 某个座位所在的群（说书人是 -1，收到全部） */
  private groupsFor(data: RoomData, seat: number): GroupInfo[] {
    const all = data.groups ?? []
    return seat < 0 ? all : all.filter((g) => g.seats.includes(seat))
  }

  /** 群变了：说书人收到全部，每个玩家只收到自己在的群 */
  private pushGroups(data: RoomData) {
    for (const ws of this.sockets()) {
      const w = this.who(ws)
      if (w.role === 'host') this.send(ws, { type: 'groups', groups: this.groupsFor(data, -1) })
      else if (w.role === 'player') this.send(ws, { type: 'groups', groups: this.groupsFor(data, w.seat) })
    }
  }

  /** 拉群申请变了：说书人收到还没回的，申请的人收到自己的 */
  private pushGroupAsks(data: RoomData) {
    for (const ws of this.sockets()) {
      const w = this.who(ws)
      if (w.role === 'host' || w.role === 'player') this.send(ws, { type: 'groupAsks', asks: this.asksFor(data, w.role === 'host' ? -1 : w.seat) })
    }
  }

  private asksFor(data: RoomData, seat: number): GroupAsk[] {
    const all = data.groupAsks ?? []
    return seat < 0 ? all.filter((a) => !a.declined) : all.filter((a) => a.from === seat)
  }

  /** 这个座位换了人（离开、被移出）：他的拉群申请也删掉 */
  private dropTalking(data: RoomData, seat: number) {
    if (!data.talking?.includes(seat)) return
    data.talking = data.talking.filter((s) => s !== seat)
    if (!data.talking.length) delete data.talking
  }

  private dropAsks(data: RoomData, seat: number) {
    if (data.groupAsks?.some((a) => a.from === seat)) data.groupAsks = data.groupAsks.filter((a) => a.from !== seat)
  }

  private async loadLive() {
    if (this.liveData === undefined) this.liveData = (await this.ctx.storage.get<{ grimoire: GrimoireInfo; story: LiveStory | null }>('live')) ?? null
    return this.liveData
  }

  private async saveLive(live: { grimoire: GrimoireInfo; story: LiveStory | null } | null) {
    this.liveData = live
    if (live) await this.ctx.storage.put('live', live)
    else await this.ctx.storage.delete('live')
  }

  private liveMsg(data: RoomData, live: { grimoire: GrimoireInfo; story: LiveStory | null } | null): ServerMessage {
    return data.watchGrimoire && live ? { type: 'live', grimoire: live.grimoire, story: live.story } : { type: 'live', grimoire: null, story: null }
  }

  /** 开始旁观（或旁观的人重新连上）：发剧本和魔典、夜晚顺序、记录（说书人允许了才有） */
  private async startWatching(ws: WebSocket, data: RoomData, s: { id: string; token: string; name: string }) {
    ws.serializeAttachment({ role: 'spectator', id: s.id } satisfies Who)
    this.send(ws, { type: 'watching', id: s.id, name: s.name, watchToken: s.token })
    this.send(ws, { type: 'script', script: data.script ?? null })
    this.send(ws, this.liveMsg(data, await this.loadLive()))
    this.send(ws, { type: 'watchChat', messages: data.watchChat ?? [] })
    if (this.hearsTalk(ws, data)) await this.sendAllTalk(ws)
  }

  // ——— 录音转文字（说书人录的公聊、玩家录的私聊，都传到这里统一转）———
  // 说书人关了网页也照样转（2026-12-21 用户要的）。存储：talkIndex 等着转的编号，talk:<id> 录音，talkText 这一局转好的全部文字，
  // talkDone 说书人那台手机还没收下的，talkSetup 说书人给的 Key 和提示（不发给任何人），talkBadKey Key 不对或余额用完、停着等换 Key，talkWait 没转成的试了几次、什么时候再试，talkStat 每个录音的人交了几段、转好几段，talkQuota 免费额度用完的那天（UTC）

  private async talkIndex(): Promise<string[]> {
    return (await this.ctx.storage.get<string[]>('talkIndex')) ?? []
  }

  /** 告诉说书人还有几段等着转 */
  private async pushTalkQueue() {
    const n = (await this.talkIndex()).length
    for (const ws of this.sockets()) if (this.who(ws).role === 'host') this.send(ws, { type: 'talkQueue', n })
  }

  /** 这个人（说书人是 host，玩家是座位口令）录的几段怎么样了 */
  private async talkStatOf(from: string): Promise<TalkStat> {
    return (await this.ctx.storage.get<Record<string, TalkStat>>('talkStat'))?.[from] ?? { got: 0, done: 0, empty: 0, lost: 0 }
  }

  /** 记一段：收到了、转好了、没听到说话、转不出来 */
  private async countTalk(from: string, what: 'got' | 'done' | 'empty' | 'lost', id = ''): Promise<TalkStat> {
    const all = (await this.ctx.storage.get<Record<string, TalkStat>>('talkStat')) ?? {}
    const cur = all[from] ?? { got: 0, done: 0, empty: 0, lost: 0 }
    const stat = { ...cur, [what]: cur[what] + 1, ...(id ? { ids: [...(cur.ids ?? []), id].slice(-8) } : {}) }
    await this.ctx.storage.put('talkStat', { ...all, [from]: stat })
    return stat
  }

  /** 一段有结果了：不再等着转，告诉录的人（只告诉他自己，不带文字） */
  private async endChunk(id: string, chunk: StoredChunk, what: 'done' | 'empty' | 'lost') {
    await this.dropChunk(id)
    const from = chunk.from
    if (!from) return
    const stat = await this.countTalk(from, what)
    for (const ws of this.sockets()) {
      const who = this.who(ws)
      if (from === 'host' ? who.role === 'host' : who.role === 'player' && who.token === from) this.send(ws, { type: 'talkStat', stat })
    }
  }

  /** 说书人连上来：发还没收下的文字、还有几段没转、Key 是不是不对 */
  private async talkHello(ws: WebSocket) {
    this.send(ws, { type: 'talkQueue', n: (await this.talkIndex()).length })
    this.send(ws, { type: 'talkStat', stat: await this.talkStatOf('host') })
    const done = (await this.ctx.storage.get<TalkDone[]>('talkDone')) ?? []
    if (done.length) this.send(ws, { type: 'talkDone', lines: done })
    const stuck = await this.ctx.storage.get<true | 'noMoney'>('talkBadKey')
    if (stuck) this.send(ws, { type: 'talkError', code: stuck === 'noMoney' ? 'noMoney' : 'badKey' })
  }

  /**
   * 看得到转好的文字的人：旁观的人要说书人允许看魔典（私聊也在里面，不然玩家拿另一台手机旁观就能偷看，2026-12-22 用户定的），
   * 结束后玩家、旁观都看得到
   */
  private hearsTalk(ws: WebSocket, data: RoomData): boolean {
    const role = this.who(ws).role
    return (role === 'spectator' && (!!data.watchGrimoire || !!data.ended)) || (role === 'player' && !!data.ended)
  }

  /** 把这一局转好的全部文字整份发给一个人（旁观开始、结束后玩家连上） */
  private async sendAllTalk(ws: WebSocket) {
    for (const f of talkFrames((await this.ctx.storage.get<TalkLine[]>('talkText')) ?? [], true)) this.send(ws, f)
  }

  /** 今天（UTC）免费额度用完了 */
  private async quotaGone(): Promise<boolean> {
    return (await this.ctx.storage.get<string>('talkQuota')) === new Date().toISOString().slice(0, 10)
  }

  /**
   * 传一段录音：说书人口令是公聊，座位口令是私聊（要说书人允许）。成功返回这个人录的几段怎么样了，不收的返回原因。
   * phase、ago 是开始录的那一刻是第几天、离现在多少毫秒（入夜时手上那段是入夜以后才传上来的，按传到的时候算就成了夜里说的）
   */
  async putTalk(token: string, body: { audio?: unknown; type?: unknown; seconds?: unknown; phase?: unknown; ago?: unknown; with?: unknown; private?: unknown; id?: unknown }): Promise<RoomError | TalkStat> {
    const data = await this.load()
    if (!data) return { error: '房间不存在' }
    const host = !!token && token === data.hostToken
    let seat = -1, name = ''
    if (token && !host) {
      for (let i = 0; i < data.seats.length && seat < 0; i++) {
        const p = peopleOf(data.seats[i]).find((x) => x.token === token)
        if (p) { seat = i; name = p.name }
      }
    }
    if (!host && seat < 0) return { error: '当前未入座此房间', code: 'not-seated' }
    if (!host && !data.privateTalk) return { error: '说书人未开启私聊录音' }
    if (data.ended && Date.now() > (data.talkUntil ?? 0)) return { error: '对局已结束' }
    // 收到过的又传来一次（上次收到了、回音没送到，手机当没传上去）：不再转一遍，免得文字重复、额度算两次
    const sent = typeof body.id === 'string' && body.id ? body.id.slice(0, 40) : ''
    const seen = sent ? (await this.ctx.storage.get<string[]>('talkSeen')) ?? [] : []
    const from = host ? 'host' : token
    if (sent && seen.includes(sent)) return this.talkStatOf(from)
    if (!data.talkKey && await this.quotaGone()) return { error: '今日转写额度已用完，请明天再试', code: 'quota' }
    const audio = typeof body.audio === 'string' ? body.audio : ''
    if (!audio || audio.length > MAX_TALK_AUDIO) return { error: '录音为空或文件过大，未能接收' }
    const now = Date.now()
    if (now - (this.talkAt.get(token) ?? 0) < TALK_GAP_MS) return { error: '上传过于频繁', code: 'too-fast' }
    const index = await this.talkIndex()
    if (index.length >= MAX_TALK_CHUNKS) return { error: '待转写队列已满，请稍后重试', code: 'queue-full' }
    this.talkAt.set(token, now)
    const seconds = Math.max(1, Math.min(120, Number(body.seconds) || 30))
    const id = crypto.randomUUID().slice(0, 8)
    const ago = Math.max(seconds * 1000, Math.min(15 * 60_000, Number(body.ago) || 0))
    // 私聊（玩家录的都是，说书人录的看 private）：录的人选的和几号聊（-1 是说书人），只留这个房间有的、不是自己的座位
    const secret = !host || body.private === true
    const withSeats = secret && Array.isArray(body.with) ? [-1, ...data.seats.map((_, i) => i)].filter((i) => i !== seat && (body.with as unknown[]).includes(i)) : []
    const chunk: StoredChunk = {
      id, from, seat, name: name.slice(0, 40), ...(secret ? { private: true as const } : {}), ...(withSeats.length ? { with: withSeats } : {}), at: now - ago, phase: typeof body.phase === 'string' && body.phase ? body.phase.slice(0, 20) : data.phase, seconds,
      type: typeof body.type === 'string' ? body.type.slice(0, 60) : 'audio/webm', audio,
    }
    await this.ctx.storage.put(`talk:${id}`, chunk)
    await this.ctx.storage.put('talkIndex', [...index, id])
    if (sent) await this.ctx.storage.put('talkSeen', [...seen, sent].slice(-MAX_TALK_CHUNKS))
    if (!data.talkRetryAt) { data.talkRetryAt = now + TALK_CHECK_MS; await this.save(false) }
    const stat = await this.countTalk(from, 'got', sent)
    await this.pushTalkQueue()
    this.kickTalk()
    return stat
  }

  private talkRunning: Promise<void> | null = null
  /** 正在转的时候又来了新的：转完再看一遍，免得正好卡在收尾时漏掉 */
  private talkAgain = false

  /** 开始转等着的录音（已经在转就不重复开） */
  private kickTalk() {
    if (this.talkRunning) { this.talkAgain = true; return }
    this.talkRunning = this.runTalk().catch(async (e) => {
      console.error('runTalk', String(e))
      await this.checkTalkLater()
    }).finally(() => {
      this.talkRunning = null
      if (this.talkAgain) { this.talkAgain = false; this.kickTalk() }
    })
    this.ctx.waitUntil(this.talkRunning)
  }

  /** 还有录音没转：过一会儿再看一眼（中转自己重启、临时出错时，正在转的那一轮就没了，不能等说书人连上来才接着转） */
  private async checkTalkLater() {
    const data = await this.load()
    if (!data || !(await this.talkIndex()).length || await this.ctx.storage.get('talkBadKey')) return
    data.talkRetryAt = Date.now() + TALK_CHECK_MS
    await this.save(false)
  }

  /** GPT 转不了的原因记进站长后台的“出错”（同样的合成一条记次数） */
  private async noteTalkFail(type: string, why: string) {
    try {
      await this.env.ACCOUNTS.get(this.env.ACCOUNTS.idFromName('global')).addClientError({ page: '录音转文字', msg: `OpenAI ${why}`, stack: '', ua: type, ver: '' })
    } catch (e) { console.error('noteTalkFail', String(e)) }
  }

  /** 告诉说书人转不了 */
  private talkError(code: TalkErrorCode) {
    for (const ws of this.sockets()) if (this.who(ws).role === 'host') this.send(ws, { type: 'talkError', code })
  }

  /**
   * 一段一段转：有说书人的 Key 用 GPT，没有用免费额度（Whisper）。转好的存进 talkText、talkDone，发给说书人、旁观的人（结束后还有玩家）。
   * Key 不对、余额用完停下等换；免费额度用完扔掉剩下的；别的错这一段先放着、隔一会儿自己再试（TALK_RETRY_S），后面的接着转，不堵着
   */
  private async runTalk() {
    let added = false
    for (;;) {
      const wait = (await this.ctx.storage.get<Record<string, { tries: number; at: number }>>('talkWait')) ?? {}
      const id = (await this.talkIndex()).find((x) => (wait[x]?.at ?? 0) <= Date.now())
      if (!id) break
      const setup = (await this.ctx.storage.get<TalkSetup>('talkSetup')) ?? { languages: ['zh'], keywords: [], prompt: '' }
      if (setup.key && await this.ctx.storage.get('talkBadKey')) return
      const chunk = await this.ctx.storage.get<StoredChunk>(`talk:${id}`)
      if (!chunk) { await this.dropChunk(id); continue }
      const free = async () => whisperTranscribe(this.env, `r:${(await this.load())?.code ?? ''}`, setup, chunk.audio, chunk.type, chunk.seconds)
      let out = setup.key ? await gptTranscribe(this.env, { ...setup, key: setup.key }, chunk.audio, chunk.type, chunk.seconds) : await free()
      let by: 'free' | undefined
      if (setup.key && 'error' in out && (out.error === 'format' || out.error === 'other')) {
        await this.noteTalkFail(chunk.type, out.why ?? out.error)
        // GPT 说这段录音不行，或者连不上、过一会再试还是不行：这一段改用免费的转，别让说书人一段都拿不到（2026-12-22，那晚用 GPT 一段都没转出来）
        if (chunk.type.includes('wav') && (out.error === 'format' || (wait[id]?.tries ?? 0) >= 1)) {
          const second = await free()
          if ('text' in second) { out = second; by = 'free' }
        }
      }
      // 转的时候新的一局了（录音被清掉了），结果不要
      if (!(await this.talkIndex()).includes(id)) continue
      if ('text' in out) {
        const text = cleanTranscript(out.text).slice(0, 4000)
        if (text) added = true
        if (text) await this.addTalk({ id, at: chunk.at, phase: chunk.phase, text, ...(by ? { by } : {}), ...(chunk.private || chunk.seat >= 0 ? { private: { seat: chunk.seat, name: chunk.name, ...(chunk.with ? { with: chunk.with } : {}) } } : {}) })
        await this.endChunk(id, chunk, text ? 'done' : 'empty')
      } else if (out.error === 'badKey' || out.error === 'noMoney') {
        await this.ctx.storage.put('talkBadKey', out.error === 'badKey' ? true : 'noMoney')
        this.talkError(out.error)
        return
      } else if (out.error === 'quota') {
        await this.ctx.storage.put('talkQuota', new Date().toISOString().slice(0, 10))
        this.talkError('quota')
        await this.endChunk(id, chunk, 'lost')
      } else {
        const tries = (wait[id]?.tries ?? 0) + 1
        if (tries > (out.error === 'format' ? 1 : TALK_RETRY_S.length)) {
          await this.endChunk(id, chunk, 'lost')
          this.talkError('lost')
        } else {
          await this.ctx.storage.put('talkWait', { ...wait, [id]: { tries, at: Date.now() + TALK_RETRY_S[tries - 1] * 1000 } })
          if (tries === TALK_TELL_AT) this.talkError('down')
        }
      }
    }
    const data = await this.load()
    if (!data) return
    // 还有放着没转成的：定好闹钟再试
    const wait = (await this.ctx.storage.get<Record<string, { tries: number; at: number }>>('talkWait')) ?? {}
    const next = Math.min(...(await this.talkIndex()).map((x) => wait[x]?.at ?? Infinity))
    if (Number.isFinite(next)) { data.talkRetryAt = next; await this.save(false) }
    else if (data.talkRetryAt) { delete data.talkRetryAt; await this.save(false) }
    // 结束以后才转好的：战绩里存的复盘也补上
    if (added && data.ended) await this.recordAgain(data)
  }

  /** 按存下的复盘把战绩再记一遍（公布了 MVP、结束后才转好的录音） */
  private async recordAgain(data: RoomData) {
    const raw = await this.ctx.storage.get<string>('final')
    if (!raw || !data.ended) return
    try { await this.recordPlays(data, JSON.parse(raw) as FinalInfo, data.ended.results) } catch { /* 复盘坏了就不记 */ }
  }

  /** 转好一段：存起来，发给说书人（等他收下）、旁观的人、结束后的玩家 */
  private async addTalk(line: TalkDone) {
    const { id: _id, by: _by, ...pub } = line
    const text = [...((await this.ctx.storage.get<TalkLine[]>('talkText')) ?? []), pub].sort((a, b) => a.at - b.at).slice(-MAX_TALK_LINES)
    await this.ctx.storage.put('talkText', text)
    const done = [...((await this.ctx.storage.get<TalkDone[]>('talkDone')) ?? []), line].slice(-MAX_TALK_DONE)
    await this.ctx.storage.put('talkDone', done)
    const data = await this.load()
    for (const ws of this.sockets()) {
      if (this.who(ws).role === 'host') this.send(ws, { type: 'talkDone', lines: [line] })
      else if (data && this.hearsTalk(ws, data)) this.send(ws, { type: 'talk', lines: [pub] })
    }
  }

  /** 存下说书人的转文字设置；换了 Key 的清掉“Key 不对”，接着转 */
  private async setTalk(data: RoomData, raw: unknown) {
    const setup = cleanSetup(raw)
    if (!setup) return
    // 换了 Key、换了用谁转：放着等的马上再试
    if ((await this.ctx.storage.get<TalkSetup>('talkSetup'))?.key !== setup.key) await this.ctx.storage.delete('talkWait')
    await this.ctx.storage.put('talkSetup', setup)
    await this.ctx.storage.delete(['talkBadKey', 'talkGPT'])
    if (!!setup.key !== !!data.talkKey) {
      if (setup.key) data.talkKey = true
      else delete data.talkKey
      await this.save(false)
      this.broadcastRoom(data)
    }
    this.kickTalk()
  }

  /** 删掉一段录音（转完了或者转不了） */
  private async dropChunk(id: string) {
    await this.ctx.storage.delete(`talk:${id}`)
    await this.ctx.storage.put('talkIndex', (await this.talkIndex()).filter((x) => x !== id))
    const wait = await this.ctx.storage.get<Record<string, unknown>>('talkWait')
    if (wait?.[id]) { const { [id]: _, ...rest } = wait; await this.ctx.storage.put('talkWait', rest) }
    await this.pushTalkQueue()
  }

  /** 删掉全部录音、转好的文字（新的一局）。说书人的设置留着，私聊录音还开着 */
  private async clearTalk() {
    const index = await this.talkIndex()
    if (index.length) await this.ctx.storage.delete(index.map((id) => `talk:${id}`))
    await this.ctx.storage.delete(['talkIndex', 'talkText', 'talkDone', 'talkWait', 'talkSeen', 'talkStat'])
    for (const ws of this.sockets()) if (this.who(ws).role === 'host') this.send(ws, { type: 'talkStat', stat: await this.talkStatOf('host') })
  }

  /** 旁观聊天室变了：发给说书人和旁观的人 */
  private pushWatchChat(data: RoomData) {
    const msg: ServerMessage = { type: 'watchChat', messages: data.watchChat ?? [] }
    for (const ws of this.sockets()) {
      const role = this.who(ws).role
      if (role === 'host' || role === 'spectator') this.send(ws, msg)
    }
  }

  /** 魔典、夜晚顺序、记录发给旁观的人（说书人不允许时是 null） */
  private async pushLive(data: RoomData) {
    const msg = this.liveMsg(data, await this.loadLive())
    for (const ws of this.sockets()) if (this.who(ws).role === 'spectator') this.send(ws, msg)
  }

  /**
   * 收回魔典：删掉内容（只留下“看过魔典”这条记录），还没看的标成收回、不再显示。
   * 给了 seat 只收这个座位的（发新的一份之前），不给就全部收回（天亮）。返回动过的座位
   */
  private revokeGrimoires(data: RoomData, seat?: number): Set<number> {
    const seats = new Set<number>()
    for (const m of data.messages) {
      if (m.kind !== 'grimoire' || !m.grimoire || (seat !== undefined && m.seat !== seat)) continue
      delete m.grimoire
      if (!m.readAt) { m.cancelled = true; m.readAt = Date.now() }
      seats.add(m.seat)
    }
    return seats
  }

  private inbox(data: RoomData, seat: number): RoomMessage[] {
    return data.messages.filter((m) => m.seat === seat)
  }

  private inboxMsg(data: RoomData, seat: number): ServerMessage {
    return { type: 'inbox', messages: this.inbox(data, seat), sent: (data.whispers ?? []).filter((w) => w.seat === seat) }
  }

  private hostMsg(data: RoomData): ServerMessage {
    return { type: 'host', messages: data.messages, whispers: data.whispers ?? [] }
  }

  private pushInbox(data: RoomData, seat: number) {
    const msg = this.inboxMsg(data, seat)
    for (const ws of this.sockets()) {
      const w = this.who(ws)
      if (w.role === 'player' && w.seat === seat) this.send(ws, msg)
    }
  }

  private pushHost(data: RoomData) {
    const msg = this.hostMsg(data)
    for (const ws of this.sockets()) {
      if (this.who(ws).role === 'host') this.send(ws, msg)
    }
  }

  /** 把坐在某个座位上的人请下去（变回没入座） */
  private get accounts() { return this.env.ACCOUNTS.get(this.env.ACCOUNTS.idFromName('global')) }

  /** 好友列表里的“在哪个房间”：入座、开房间时记下，离开、被请出去、房间关了删掉。出错不影响房间 */
  private async presence(userId: string | undefined, code: string, role: 'host' | 'player' | 'noHost' | 'noPlayer') {
    if (!userId) return
    try {
      if (role === 'host' || role === 'player') await this.accounts.setPresence(userId, code, role)
      else await this.accounts.clearPresence(userId, code, role === 'noHost' ? 'host' : 'player')
    } catch (e) { console.log('presence failed', String(e)) }
  }

  private async roomGone(code: string | undefined) {
    if (!code) return
    try { await this.accounts.clearRoomPresence(code) } catch (e) { console.log('presence failed', String(e)) }
  }

  /** 这条连接是座位上的哪个人（以前的连接没记口令，算坐下的那个） */
  /** 同座位时发消息的人的昵称（私信、回复、群聊写上是谁），一个人坐的返回 undefined */
  private sharedBy(data: RoomData, who: PlayerWho): string | undefined {
    if (peopleOf(data.seats[who.seat]).length < 2) return undefined
    return this.personOf(data, who)?.name || undefined
  }

  private personOf(data: RoomData, who: PlayerWho): SeatData | undefined {
    const s = data.seats[who.seat]
    if (!s || s.token === null) return undefined
    if (!who.token || who.token === s.token) return s
    return s.mates?.find((m) => m.token === who.token)
  }

  /** 连接 w 是不是座位上的这个人 */
  private isPerson(data: RoomData, w: Who, seat: number, token: string | null): boolean {
    return w.role === 'player' && w.seat === seat && (w.token ?? data.seats[seat]?.token) === token
  }

  /** 玩家自己离开座位：游戏开始了、还没结束，坐了一阵子的就记下来，结算时照样算他这一局 */
  private noteLeaver(data: RoomData, seat: number, p: SeatData | undefined) {
    if (!p?.token || data.ended || !data.phase || data.phase === SETUP_PHASE) return
    if (p.at && Date.now() - p.at < PLAYED_MS) return
    const me: Leaver = { seat, token: p.token, name: p.name, ...(p.userId ? { userId: p.userId } : {}), ...(p.at ? { at: p.at } : {}) }
    data.leavers = [...(data.leavers ?? []).filter((l) => l.token !== me.token && !(me.userId && l.userId === me.userId)), me].slice(-MAX_SEATS * MAX_PER_SEAT)
  }

  /** 结束时的座位名单：现在坐着的人，加上中途退出、座位没有别人来坐的人。同一个账号只算一次（换了座位的按现在坐的） */
  private withLeavers(data: RoomData): SeatData[] {
    const seats = data.seats.map(endPerson)
    const users = new Set(data.seats.flatMap(peopleOf).flatMap((p) => (p.userId ? [p.userId] : [])))
    for (const l of data.leavers ?? []) {
      const s = seats[l.seat]
      if (!s || (l.userId && users.has(l.userId)) || peopleOf(s).length >= MAX_PER_SEAT) continue
      const p: SeatData = { token: l.token, name: l.name, ...(l.userId ? { userId: l.userId } : {}) }
      if (s.token === null) seats[l.seat] = p
      else s.mates = [...(s.mates ?? []), p]
      if (l.userId) users.add(l.userId)
    }
    return seats
  }

  /** 一个人离开座位：一起坐的人留着；坐下的那个走了，一起坐的顶上 */
  private removePerson(data: RoomData, seat: number, token: string | null) {
    const s = data.seats[seat]
    if (!s || s.token === null) return
    if (!token || token === s.token) {
      const [next, ...rest] = s.mates ?? []
      data.seats[seat] = next ? { ...next, ...(rest.length ? { mates: rest } : {}) } : { token: null, name: '' }
    } else {
      const mates = (s.mates ?? []).filter((m) => m.token !== token)
      if (mates.length) s.mates = mates
      else delete s.mates
    }
  }

  /** 同一个人开着的别的标签页（座位口令一样）：在这一页离开、换了座位，那边也变回没入座，不然会接着收到后来坐这个座位的人的角色 */
  private dropTabs(data: RoomData, ws: WebSocket, seat: number, token: string | null) {
    for (const x of this.sockets(ws)) {
      if (!this.isPerson(data, this.who(x), seat, token)) continue
      x.serializeAttachment({ role: 'guest' } satisfies Who)
      this.send(x, { type: 'kicked', reason: 'left' })
    }
  }

  /** 玩家自己空出了座位，但那条“离开”没送到（网不好）：他带着那个座位的口令来旁观、坐别的座位时，再把座位空出来 */
  private async dropLeft(data: RoomData, token: string | undefined) {
    if (!token || typeof token !== 'string') return
    const seat = data.seats.findIndex((s) => peopleOf(s).some((p) => p.token === token))
    if (seat < 0) return
    const me = peopleOf(data.seats[seat]).find((p) => p.token === token)
    for (const ws of this.sockets()) if (this.isPerson(data, this.who(ws), seat, token)) { ws.serializeAttachment({ role: 'guest' } satisfies Who); this.send(ws, { type: 'kicked', reason: 'left' }) }
    this.noteLeaver(data, seat, me)
    this.removePerson(data, seat, token)
    if (data.seats[seat].token === null) this.dropAsks(data, seat)
    await this.settleAfterLeave(data)
    await this.presence(me?.userId, data.code, 'noPlayer')
    await this.save(false)
  }

  /** 结束时就坐着、现在还坐着的人（一个座位两个人算两个） */
  private seatedPlayers(data: RoomData): SeatData[] {
    const played = this.playedEnd(data)
    return data.seats.flatMap(peopleOf).filter((s) => s.token && played(s.token))
  }

  /** 把坐在某个座位上的人请下去（变回没入座）；给了 token 只请这一个人 */
  private unseat(seat: number, reason?: 'reset', token?: string, primary?: string | null) {
    for (const ws of this.sockets()) {
      const w = this.who(ws)
      if (w.role === 'player' && w.seat === seat && (!token || (w.token ?? primary) === token)) {
        ws.serializeAttachment({ role: 'guest' } satisfies Who)
        this.send(ws, reason ? { type: 'kicked', reason } : { type: 'kicked' })
      }
    }
  }

  /** 座位上的这个人现在有没有在看页面（在看就不用推送） */
  private watching(data: RoomData, seat: number, token: string | null): boolean {
    return this.sockets().some((ws) => {
      const w = this.who(ws)
      return this.isPerson(data, w, seat, token) && !(w as PlayerWho).hidden
    })
  }

  /** 给这个座位上不在看页面的人推送一条提醒（两个人坐一起就各推各的）；订阅失效了就删掉 */
  private notify(data: RoomData, seat: number, kind: 'nudge' | 'group' | 'ended' = 'nudge') {
    if (!this.env.VAPID_PUBLIC || !this.env.VAPID_PRIVATE_JWK) return
    for (const p of peopleOf(data.seats[seat])) {
      const sub = p.push
      if (!sub || this.watching(data, seat, p.token)) continue
      const task = sendPush(sub, { title: pushText(kind, sub), body: '' }, this.env.VAPID_PUBLIC, this.env.VAPID_PRIVATE_JWK)
        .then(async (gone) => {
          if (gone && p.push?.endpoint === sub.endpoint) {
            delete p.push
            await this.save()
            this.broadcastRoom(data)
          }
        })
        .catch((e) => console.log('push failed', String(e)))
      this.ctx.waitUntil(task)
    }
  }

  /** 玩家找说书人：说书人没在看页面时推送提醒；订阅失效了就删掉 */
  private notifyHost(data: RoomData, kind: 'reply' | 'call' | 'group') {
    const sub = data.hostPush
    if (!sub || !this.env.VAPID_PUBLIC || !this.env.VAPID_PRIVATE_JWK) return
    const watching = this.sockets().some((ws) => {
      const w = this.who(ws)
      return w.role === 'host' && !w.hidden
    })
    if (watching) return
    const task = sendPush(sub, { title: pushText(kind, sub), body: '' }, this.env.VAPID_PUBLIC, this.env.VAPID_PRIVATE_JWK)
      .then(async (gone) => {
        if (gone && data.hostPush?.endpoint === sub.endpoint) {
          delete data.hostPush
          await this.save()
        }
      })
      .catch((e) => console.log('push failed', String(e)))
    this.ctx.waitUntil(task)
  }

  /** 沿用房间开新的一局：清掉信息、私信、结果和复盘，大家重新选座位 */
  private async resetRoom(data: RoomData) {
    await this.revealIfVoted(data)
    // 新的一局：清掉信息、私信、结果和复盘，大家重新选座位。
    // 以前可以沿用座位，但大家换了位置、手机上还是上一局的座位号，结算和战绩就记到别的座位上了，所以一律重新选
    data.messages = []
    data.whispers = []
    delete data.ended
    delete data.endSeats
    delete data.leavers
    delete data.mvp
    delete data.mvpDetail
    delete data.alive
    delete data.deadVote
    delete data.deaths
    delete data.achievements
    delete data.rating
    delete data.ratingClosed
    delete data.ratingResult
    delete data.revealAt
    delete data.nextRoom
    data.groups = []
    data.groupAsks = []
    delete data.watchChat
    data.timer = null
    await this.ctx.storage.delete('final')
    await this.clearTalk()
    delete data.talking
    data.seats.forEach((s, i) => { if (s.token) this.unseat(i, 'reset') })
    data.seats = data.seats.map(() => ({ token: null, name: '' }))
    await this.save()
    this.broadcastRoom(data)
    data.seats.forEach((_, i) => this.pushInbox(data, i))
    this.pushHost(data)
    this.pushGroups(data)
    this.pushGroupAsks(data)
  }

  private closeAll() {
    for (const ws of this.sockets()) {
      this.send(ws, { type: 'error', code: 'closed', message: '说书人关闭了房间' })
      try { ws.close(1000, 'closed') } catch { /* 已经断了 */ }
    }
  }

  /**
   * 入座。单独一段、重新看这条连接现在是谁：前面把以前的座位空出来时要等账号那边，等的时候同一条连接可能又发来一次（连点了两个座位），
   * 还按进来时的身份算就会一个人占两个座位
   */
  private async claim(ws: WebSocket, data: RoomData, msg: Extract<ClientMessage, { type: 'claim' }>) {
    const who = this.who(ws)
    if (who.role === 'host') return
    const seat = Math.floor(msg.seat)
    if (!(seat >= 0 && seat < data.seats.length)) {
      this.send(ws, { type: 'error', code: 'bad-seat', message: '座位不存在' })
      return
    }
    // 坐回自己的座位：昵称一样、原来那台手机已经不在线（比如 iPhone 从 Safari 换到主屏幕）
    const name = String(msg.name ?? '').trim().slice(0, 20)
    const target = data.seats[seat]
    const people = peopleOf(target)
    const online = (p: SeatData) => this.sockets(ws).some((x) => this.isPerson(data, this.who(x), seat, p.token))
    const back = name !== '' ? people.find((p) => p.name.trim() === name && !online(p)) : undefined
    // 和坐着的人一起坐：说书人开了，还没坐满，不是自己已经坐着的座位
    const share = !back && people.length > 0 && msg.share === true && !!data.shareSeats && people.length < MAX_PER_SEAT && !(who.role === 'player' && who.seat === seat)
    if (people.length && !back && !share) {
      const full = msg.share === true && !!data.shareSeats
      this.send(ws, { type: 'error', code: 'seat-taken', message: full ? `${seat + 1}号座位已满` : `${seat + 1}号座位已被占用` })
      this.send(ws, { type: 'room', room: this.publicRoom(data, false) })
      return
    }
    // 换座位：先让出原来的（一起坐的人留着）；旁观的人入座了就不再旁观
    const moved = who.role === 'player' ? this.personOf(data, who) : (data.leavers ?? []).find((l) => l.token === msg.left)
    const at = back?.at ?? moved?.at ?? Date.now()
    const mine = who.role === 'player' ? this.personOf(data, who) : undefined
    if (who.role === 'player' && mine) {
      this.dropTabs(data, ws, who.seat, mine.token)
      this.removePerson(data, who.seat, mine.token)
    }
    if (who.role === 'spectator') data.spectators = (data.spectators ?? []).filter((s) => s.id !== who.id)
    // “不旁观了”没送到的（网不好），入座时按口令再清一次
    else if (msg.watchToken) data.spectators = (data.spectators ?? []).filter((s) => s.token !== msg.watchToken)
    const seatToken = crypto.randomUUID()
    const nick = String(msg.name ?? '').slice(0, 20)
    // 坐下了就不算中途退出的；别人坐了这个座位，原来退出的那个人也不算了（坐回自己座位的不影响一起坐过的人）
    if (data.leavers) data.leavers = data.leavers.filter((l) => l.token !== msg.left && (back || l.seat !== seat) && (l.userId || l.name !== nick))
    const cur = data.seats[seat]
    const again = back ? peopleOf(cur).find((p) => p.token === back.token) : undefined
    if (again === cur) data.seats[seat] = { token: seatToken, name: nick, at, ...(cur.mates?.length ? { mates: cur.mates } : {}) }
    else if (again) cur.mates = cur.mates!.map((m) => (m === again ? { token: seatToken, name: nick, at } : m))
    else if (cur.token === null) data.seats[seat] = { token: seatToken, name: nick, at }
    else cur.mates = [...(cur.mates ?? []), { token: seatToken, name: nick, at }]
    // 结束后换手机坐回来、换座位、离开又坐下：还是打了这局的那个人，票和名单跟着走
    this.renamePerson(data, back?.token ?? mine?.token ?? msg.left, seatToken)
    ws.serializeAttachment({ role: 'player', seat, token: seatToken } satisfies Who)
    await this.save()
    this.send(ws, { type: 'seated', seat, name: nick, seatToken })
    if (data.ended) this.sendPicks(ws, data, seatToken)
    this.send(ws, this.inboxMsg(data, seat))
    this.send(ws, { type: 'script', script: data.script ?? null })
    this.send(ws, { type: 'groups', groups: this.groupsFor(data, seat) })
    // 结束以后才坐下（比如从主屏幕打开、坐回自己的座位）：录音转的文字也给他，和重新连上一样
    if (data.ended) await this.sendAllTalk(ws)
    this.send(ws, { type: 'talkStat', stat: await this.talkStatOf(seatToken) })
    this.broadcastRoom(data)
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > 64_000) return
    let msg: ClientMessage
    try { msg = JSON.parse(raw) as ClientMessage } catch { return }
    const data = await this.load()
    if (!data) {
      this.send(ws, { type: 'error', code: 'no-room', message: '房间不存在，可能已关闭或过期' })
      ws.close(1000, 'no room')
      return
    }
    const who = this.who(ws)

    switch (msg.type) {
      case 'ping':
        this.send(ws, { type: 'pong' })
        return

      case 'hello': {
        if (msg.hostToken) {
          if (msg.hostToken !== data.hostToken) {
            this.send(ws, data.oldHostTokens?.includes(msg.hostToken) ? MOVED : { type: 'error', code: 'bad-token', message: '无权操作此房间' })
            return
          }
          // 房间认这一局的存档：沿用房间开了新的一局以后，上一局还开着的说书人页面（别的标签页、别的设备）再连上来，
          // 会把上一局的死活、阶段又发过来，玩家列表里一堆人死了，所以不让它连
          const gameId = typeof msg.gameId === 'string' ? msg.gameId.slice(0, 80) : ''
          if (gameId && msg.reset) {
            await this.resetRoom(data)
            data.hostGameId = gameId
            data.gameLocked = true
            for (const other of this.sockets(ws)) {
              if (this.who(other).role !== 'host') continue
              other.serializeAttachment({ role: 'guest' } satisfies Who)
              this.send(other, REUSED)
              try { other.close(1000, 'reused') } catch { /* 已经断了 */ }
            }
            await this.save(false)
          } else if (data.gameLocked && gameId !== data.hostGameId) {
            // 只有带着 gameId 沿用过的房间才认：以前的房间里 hostGameId 只有登录了账号才更新，可能是很早以前那一局的，不能拿来拒绝
            this.send(ws, REUSED)
            return
          } else if (gameId && gameId !== data.hostGameId) {
            data.hostGameId = gameId
            await this.save(false)
          }
          ws.serializeAttachment({ role: 'host' } satisfies Who)
          this.send(ws, this.hostMsg(data))
          this.send(ws, { type: 'groups', groups: this.groupsFor(data, -1) })
          this.send(ws, { type: 'groupAsks', asks: this.asksFor(data, -1) })
          this.send(ws, { type: 'watchChat', messages: data.watchChat ?? [] })
          await this.talkHello(ws)
          this.kickTalk()
          this.broadcastRoom(data)
          await this.backfillMvp(data)
          return
        }
        if (msg.watchToken) {
          const s = (data.spectators ?? []).find((x) => x.token === msg.watchToken)
          if (!s) {
            this.send(ws, { type: 'kicked', reason: 'unwatch' })
            this.send(ws, { type: 'room', room: this.publicRoom(data, false) })
            return
          }
          await this.startWatching(ws, data, s)
          this.broadcastRoom(data)
          return
        }
        if (msg.seatToken) {
          const seat = data.seats.findIndex((s) => peopleOf(s).some((p) => p.token === msg.seatToken))
          if (seat < 0) {
            this.send(ws, { type: 'error', code: 'bad-token', message: '你已被说书人移出座位，请重新选择' })
            this.send(ws, { type: 'room', room: this.publicRoom(data, false) })
            return
          }
          const me = peopleOf(data.seats[seat]).find((p) => p.token === msg.seatToken)!
          ws.serializeAttachment({ role: 'player', seat, token: msg.seatToken } satisfies Who)
          this.send(ws, { type: 'seated', seat, name: me.name, seatToken: msg.seatToken })
          this.send(ws, this.inboxMsg(data, seat))
          this.send(ws, { type: 'script', script: data.script ?? null })
          this.sendPicks(ws, data, msg.seatToken)
          if (data.ended) await this.sendAllTalk(ws)
          this.send(ws, { type: 'talkStat', stat: await this.talkStatOf(msg.seatToken) })
          this.send(ws, { type: 'groups', groups: this.groupsFor(data, seat) })
          this.send(ws, { type: 'groupAsks', asks: this.asksFor(data, seat) })
          this.broadcastRoom(data)
          return
        }
        this.send(ws, { type: 'room', room: this.publicRoom(data, false) })
        return
      }

      case 'watch': {
        if (who.role !== 'guest') return
        await this.dropLeft(data, msg.left)
        // 等的时候可能已经坐下了
        if (this.who(ws).role !== 'guest') return
        const list = data.spectators ?? (data.spectators = [])
        const name = String(msg.name ?? '').trim().slice(0, 20)
        // 这台设备一直用同一个口令，编号从口令算：不旁观了再回来还是同一个人，名单里不会有两个我，聊天里以前说的话也认得出。
        // 旧版网页没带口令，照旧每次随机
        const token = typeof msg.token === 'string' && /^[\w-]{30,64}$/.test(msg.token) ? msg.token : crypto.randomUUID()
        let s = list.find((x) => x.token === token)
        if (s) s.name = name
        else {
          if (list.length >= MAX_SPECTATORS) list.shift()
          s = { id: await spectatorId(data.code, token), token, name }
          list.push(s)
        }
        await this.save()
        await this.startWatching(ws, data, s)
        this.broadcastRoom(data)
        return
      }

      case 'unwatch': {
        if (who.role !== 'spectator') return
        data.spectators = (data.spectators ?? []).filter((s) => s.id !== who.id)
        await this.save()
        ws.serializeAttachment({ role: 'guest' } satisfies Who)
        this.broadcastRoom(data)
        return
      }

      case 'claim': {
        if (who.role === 'host') return
        if (who.role === 'guest') await this.dropLeft(data, msg.left)
        await this.claim(ws, data, msg)
        return
      }

      case 'seen': {
        if (who.role !== 'player') return
        const m = data.messages.find((x) => x.id === msg.id && x.seat === who.seat)
        if (!m || m.cancelled || m.seenAt || m.readAt) return
        m.seenAt = Date.now()
        await this.save(false)
        this.pushHost(data)
        return
      }

      case 'ack':
      case 'respond':
      case 'reply': {
        if (who.role !== 'player') return
        const m = data.messages.find((x) => x.id === msg.id && x.seat === who.seat)
        // 没有这条、收回了：也回一份 inbox，玩家手机等着回音（等不到会以为断线了），看到收回了就不再重发
        if (!m || m.cancelled) { this.pushInbox(data, who.seat); return }
        if (!m.readAt) m.readAt = Date.now()
        // 魔典只能看一次：看完就删掉内容，刷新页面也看不到了
        if (m.kind === 'grimoire') delete m.grimoire
        if (msg.type === 'respond') {
          // 选人：可以点“这次不发动”（说书人允许时），可以带上选的角色和一句话
          const skip = msg.skip === true && m.kind === 'choose' && !!m.canSkip
          m.picks = skip ? [] : (Array.isArray(msg.picks) ? msg.picks : []).map((p) => Math.floor(Number(p))).filter((p) => p >= 0 && p < data.seats.length).slice(0, MAX_SEATS)
          if (m.kind === 'choose') {
            if (skip) m.skipped = true
            else delete m.skipped
            const roles = skip || !m.roles ? [] : (Array.isArray(msg.roles) ? msg.roles : []).map((r) => String(r ?? '').trim().slice(0, 60)).filter(Boolean).slice(0, m.roles)
            if (roles.length) m.rolePicks = roles
            else delete m.rolePicks
            // 没收到剧本的玩家只能打字写角色，所以要选角色时也收这句话
            const note = !skip && (m.withNote || m.roles) ? String(msg.note ?? '').trim().slice(0, 500) : ''
            if (note) m.reply = note
            else delete m.reply
          }
        }
        if (msg.type === 'reply' && m.kind === 'ask') m.reply = String(msg.text ?? '').slice(0, 500)
        if (msg.type !== 'ack') {
          const by = this.sharedBy(data, who)
          if (by) m.by = by
          else delete m.by
        }
        await this.save()
        this.pushInbox(data, who.seat)
        this.pushHost(data)
        if (msg.type !== 'ack') this.notifyHost(data, 'reply')
        return
      }

      case 'whisper': {
        if (who.role !== 'player') return
        const list = data.whispers ?? (data.whispers = [])
        // 重新连上后补发的：已经有了就只回一份 inbox
        if (list.some((w) => w.id === msg.id)) { this.pushInbox(data, who.seat); return }
        const kind = msg.kind === 'ability' || msg.kind === 'talk' ? msg.kind : 'text'
        const by = this.sharedBy(data, who)
        list.push({ id: String(msg.id).slice(0, 64), seat: who.seat, kind, text: String(msg.text ?? '').slice(0, 500), phase: data.phase, sentAt: Date.now(), ...(by ? { by } : {}) })
        if (list.length > MAX_MESSAGES) data.whispers = list.slice(-MAX_MESSAGES)
        await this.save()
        this.pushInbox(data, who.seat)
        this.pushHost(data)
        this.notifyHost(data, 'call')
        return
      }

      case 'push': {
        const sub = msg.sub
        if (who.role === 'host') {
          if (sub && pushAllowed(sub)) data.hostPush = keepSub(sub)
          else delete data.hostPush
          await this.save(false)
          return
        }
        if (who.role !== 'player') return
        const me = this.personOf(data, who)
        if (!me) return
        const had = !!me.push
        if (sub && pushAllowed(sub)) me.push = keepSub(sub)
        else delete me.push
        await this.save(false)
        // 开没开通知变了：说书人的联机面板跟着变
        if (had !== !!me.push) this.broadcastRoom(data)
        return
      }

      case 'visible': {
        if (who.role === 'guest') return
        ws.serializeAttachment({ ...who, hidden: !msg.visible } satisfies Who)
        return
      }

      case 'account': {
        // 说书人登录了账号：一局结束时和玩家互相加好友，好友能看到他开着这个房间
        if (who.role === 'host') {
          const user = msg.token ? await this.accounts.verify(String(msg.token)) : null
          const prev = data.hostUserId
          if (user) data.hostUserId = user.id
          else delete data.hostUserId
          if (typeof msg.gameId === 'string' && msg.gameId) data.hostGameId = msg.gameId.slice(0, 80)
          await this.save(false)
          if (prev && prev !== user?.id) await this.presence(prev, data.code, 'noHost')
          await this.presence(user?.id, data.code, 'host')
          return
        }
        if (who.role !== 'player') return
        const seat = who.seat
        const user = msg.token ? await this.accounts.verify(String(msg.token)) : null
        // 等账号查完，座位可能已经换人了
        const now = this.who(ws)
        const me = now.role === 'player' && now.seat === seat ? this.personOf(data, now) : undefined
        if (!me) return
        const prev = me.userId
        const prevAvatar = me.avatar
        if (user) me.userId = user.id
        else delete me.userId
        // 退出过、又在别的座位坐下登录了：按现在坐的算
        if (user && data.leavers) data.leavers = data.leavers.filter((l) => l.userId !== user.id)
        if (user?.avatar) me.avatar = user.avatar
        else delete me.avatar
        await this.save(false)
        if (prevAvatar !== me.avatar) this.broadcastRoom(data)
        if (prev && prev !== user?.id) await this.presence(prev, data.code, 'noPlayer')
        await this.presence(user?.id, data.code, 'player')
        this.send(ws, { type: 'account', username: user?.username ?? null })
        // 游戏结束以后才登录：这一局也记进去。只记结束时就坐在这个座位上的人（同一个座位口令），结束后才坐下的人没打这局
        const endSeat = this.endSeatOf(data, me.token) ?? seat
        const atEnd = peopleOf(data.endSeats?.seats[endSeat]).find((p) => p.token === me.token)
        if (user && data.ended && (!data.endSeats || atEnd)) {
          if (atEnd) { atEnd.userId = user.id; await this.save(false) }
          const raw = await this.ctx.storage.get<string>('final')
          if (raw) {
            try {
              const final = JSON.parse(raw) as FinalInfo
              await this.recordPlays(data, final, data.ended.results, endSeat)
            } catch { /* 复盘坏了就不记 */ }
          }
        }
        return
      }

      case 'mvpVote': {
        if (who.role !== 'player' || !data.ended || data.mvp?.result) return
        const token = this.personOf(data, who)?.token
        if (!token) return
        // 结束后才坐下的人没打这局，不能投（回一句，手机上不显示投票）
        if (!this.playedEnd(data)(token)) { this.sendPicks(ws, data, token); return }
        const votes = { ...(data.mvp?.votes ?? {}) }
        // 投了就不能改（2026-12-12 用户定的：玩家点“确认”才投，投完锁住），再发来的只回他投的是谁
        if (votes[token] !== undefined) { this.send(ws, { type: 'mvpPick', seat: votes[token] }); return }
        const pick = msg.seat === null ? null : Math.floor(Number(msg.seat))
        if (pick === null || !(pick >= 0 && pick < (data.endSeats?.seats ?? data.seats).length)) return
        votes[token] = pick
        data.mvp = { votes }
        this.send(ws, { type: 'mvpPick', seat: pick })
        // 打了这局、还坐着的人都投了就公布
        if (this.allVoted(data)) { await this.revealMvp(data); return }
        await this.save()
        this.broadcastRoom(data)
        return
      }

      case 'mvpReveal': {
        if (who.role !== 'host' || !data.ended || data.mvp?.result) return
        await this.revealMvp(data)
        return
      }

      case 'ratingReveal': {
        if (who.role !== 'host' || !data.ended || data.ratingClosed) return
        this.closeRating(data)
        await this.save()
        this.broadcastRoom(data)
        return
      }

      case 'rateHost': {
        if (who.role !== 'player' || !data.ended || data.ratingClosed) return
        const token = this.personOf(data, who)?.token
        if (!token) return
        if (!this.playedEnd(data)(token)) { this.sendPicks(ws, data, token); return }
        const rating = { ...(data.rating ?? {}) }
        // 评过就不能改（和 MVP 一样，点“确认”才发）
        if (rating[token] !== undefined) { this.send(ws, { type: 'ratePick', up: rating[token] }); return }
        if (msg.up === null) return
        rating[token] = !!msg.up
        data.rating = rating
        // 打了这局、还坐着的人都评了就自动公布（和 MVP 一样；评了不能改，结果不会再变）
        if (this.allRated(data)) this.closeRating(data)
        await this.save()
        this.send(ws, { type: 'ratePick', up: rating[token] })
        this.broadcastRoom(data)
        return
      }

      case 'achievements': {
        if (who.role !== 'player' || !data.ended) return
        const token = this.personOf(data, who)?.token
        if (!token || !Array.isArray(msg.list) || !this.playedEnd(data)(token)) return
        const list = cleanNotes(msg.list)
        data.achievements = { ...(data.achievements ?? {}), [token]: list }
        await this.save(false)
        this.broadcastRoom(data)
        return
      }

      // ——— 群 ———
      case 'group': {
        if (who.role !== 'host') return
        const id = String(msg.id ?? '').slice(0, 64)
        if (!id) return
        const seats = [...new Set((Array.isArray(msg.seats) ? msg.seats : []).map((s) => Math.floor(Number(s))))]
          .filter((s) => s >= 0 && s < data.seats.length).sort((a, b) => a - b)
        const name = String(msg.name ?? '').trim().slice(0, 20)
        const groups = data.groups ?? (data.groups = [])
        const g = groups.find((x) => x.id === id)
        if (g) { g.name = name; g.seats = seats }
        else if (groups.length < MAX_GROUPS) groups.push({ id, name, seats, messages: [] })
        else return
        await this.save()
        this.pushGroups(data)
        return
      }

      case 'groupAsk': {
        if (who.role !== 'player') return
        const seat = who.seat
        const had = (data.groupAsks ?? []).some((a) => a.from === seat && !a.declined)
        this.dropAsks(data, seat)
        const ask = msg.ask
        let fresh = false
        if (ask) {
          const id = String(ask.id ?? '').slice(0, 64)
          const seats = [...new Set((Array.isArray(ask.seats) ? ask.seats : []).map((s) => Math.floor(Number(s))))]
            .filter((s) => s >= 0 && s < data.seats.length && s !== seat).sort((a, b) => a - b)
          if (!id || seats.length === 0 || (data.groups ?? []).some((g) => g.id === id)) return
          const asks = data.groupAsks ?? (data.groupAsks = [])
          asks.push({ id, from: seat, name: String(ask.name ?? '').trim().slice(0, 20), seats, at: Date.now() })
          fresh = !had
        }
        await this.save()
        this.pushGroupAsks(data)
        if (fresh) this.notifyHost(data, 'call')
        return
      }

      case 'groupAnswer': {
        if (who.role !== 'host') return
        const ask = (data.groupAsks ?? []).find((a) => a.id === msg.id && !a.declined)
        if (!ask) return
        const groups = data.groups ?? (data.groups = [])
        if (msg.ok) {
          if (groups.length >= MAX_GROUPS) return
          groups.push({ id: ask.id, name: ask.name, seats: [ask.from, ...ask.seats].filter((s) => s < data.seats.length).sort((a, b) => a - b), messages: [] })
          data.groupAsks = (data.groupAsks ?? []).filter((a) => a !== ask)
        } else {
          ask.declined = true
        }
        await this.save()
        if (msg.ok) this.pushGroups(data)
        this.pushGroupAsks(data)
        return
      }

      case 'groupDelete': {
        if (who.role !== 'host') return
        data.groups = (data.groups ?? []).filter((g) => g.id !== msg.id)
        await this.save()
        this.pushGroups(data)
        return
      }

      case 'groupSay': {
        if (who.role !== 'host' && who.role !== 'player') return
        const from = who.role === 'host' ? -1 : who.seat
        const g = (data.groups ?? []).find((x) => x.id === msg.group)
        const text = String(msg.text ?? '').trim().slice(0, 500)
        const id = String(msg.id ?? '').slice(0, 64)
        if (!g || !text || !id || (from >= 0 && !g.seats.includes(from)) || g.messages.some((m) => m.id === id)) return
        const by = who.role === 'player' ? this.sharedBy(data, who) : undefined
        g.messages.push({ id, from, text, at: Date.now(), ...(by ? { by } : {}) })
        if (g.messages.length > MAX_GROUP_MESSAGES) g.messages = g.messages.slice(-MAX_GROUP_MESSAGES)
        await this.save()
        this.pushGroups(data)
        for (const seat of g.seats) if (seat !== from) this.notify(data, seat, 'group')
        if (from >= 0) this.notifyHost(data, 'group')
        return
      }

      case 'watchSay': {
        if (who.role !== 'host' && who.role !== 'spectator') return
        const me = who.role === 'spectator' ? (data.spectators ?? []).find((x) => x.id === who.id) : null
        if (who.role === 'spectator' && !me) return
        const text = String(msg.text ?? '').trim().slice(0, 500)
        const id = String(msg.id ?? '').slice(0, 64)
        const chat = data.watchChat ?? (data.watchChat = [])
        if (!text || !id || chat.some((m) => m.id === id)) return
        chat.push({ id, from: me ? me.id : 'host', name: me ? me.name : '', text, at: Date.now() })
        if (chat.length > MAX_WATCH_MESSAGES) data.watchChat = chat.slice(-MAX_WATCH_MESSAGES)
        await this.save()
        this.pushWatchChat(data)
        if (me) this.notifyHost(data, 'group')
        return
      }

      // ——— 旁观 ———
      case 'shareSeats': {
        if (who.role !== 'host' || !!data.shareSeats === !!msg.on) return
        if (msg.on) data.shareSeats = true
        else delete data.shareSeats
        await this.save(false)
        this.broadcastRoom(data)
        return
      }

      // 说书人开始、停止录公聊（玩家手机上写着“说书人正在录音”）
      case 'recording': {
        if (who.role !== 'host' || !!data.recording === !!msg.on) return
        if (msg.on) data.recording = true
        else delete data.recording
        await this.save(false)
        this.broadcastRoom(data)
        return
      }

      // 说书人允许、不允许玩家录私聊
      case 'privateTalk': {
        if (who.role !== 'host') return
        // 以前的网页开私聊录音时带着 Key
        if (msg.gpt) await this.setTalk(data, msg.gpt)
        if (!!data.privateTalk === !!msg.on) return
        if (msg.on) data.privateTalk = true
        else { delete data.privateTalk; delete data.talking }
        await this.save(false)
        this.broadcastRoom(data)
        return
      }

      // 说书人的转文字设置（连上时、改了 AI 设置时发）：有 Key 用 GPT，没有用免费额度
      case 'talkSetup': {
        if (who.role !== 'host') return
        await this.setTalk(data, msg.setup)
        return
      }

      // 说书人那台手机收下了转好的私聊
      case 'talkAck': {
        if (who.role !== 'host' || !Array.isArray(msg.ids)) return
        const ids = new Set(msg.ids.filter((x): x is string => typeof x === 'string'))
        const done = (await this.ctx.storage.get<TalkDone[]>('talkDone')) ?? []
        const left = done.filter((l) => !ids.has(l.id))
        if (left.length === done.length) return
        if (left.length) await this.ctx.storage.put('talkDone', left)
        else await this.ctx.storage.delete('talkDone')
        return
      }

      // 玩家开始、停止录私聊（说书人看得到谁在录）
      case 'talking': {
        if (who.role !== 'player') return
        const on = !!msg.on && !!data.privateTalk
        const list = (data.talking ?? []).filter((s) => s !== who.seat)
        if (on) list.push(who.seat)
        if (list.length === (data.talking ?? []).length && list.every((s) => data.talking?.includes(s))) return
        if (list.length) data.talking = list.sort((a, b) => a - b)
        else delete data.talking
        await this.save(false)
        this.broadcastRoom(data)
        return
      }

      case 'watchGrimoire': {
        if (who.role !== 'host') return
        const changed = !!data.watchGrimoire !== !!msg.allow
        data.watchGrimoire = !!msg.allow
        delete data.live
        if (!data.watchGrimoire) await this.saveLive(null)
        await this.save()
        await this.pushLive(data)
        // 录音转的文字跟着：允许了把前面的整份发过去，不允许了收回（结束后不收）
        if (changed && !data.ended) {
          for (const x of this.sockets()) {
            if (this.who(x).role !== 'spectator') continue
            if (data.watchGrimoire) await this.sendAllTalk(x)
            else this.send(x, { type: 'talk', lines: [], reset: true })
          }
        }
        this.broadcastRoom(data)
        return
      }

      case 'grimoireLive': {
        if (who.role !== 'host' || !data.watchGrimoire) return
        const grimoire = msg.grimoire ? cleanGrimoire(msg.grimoire) : undefined
        const story = cleanStory(msg.story)
        // 只发来后面一截记录的：接在已经有的前面那些后面
        const from = Number(msg.logsFrom)
        if (story && Number.isInteger(from) && from > 0) {
          const have = (await this.loadLive())?.story?.logs ?? []
          story.logs = [...have.slice(0, from), ...story.logs].slice(0, MAX_LIVE_LOGS)
        }
        await this.saveLive(grimoire ? { grimoire, story } : null)
        if (!msg.more) await this.pushLive(data)
        return
      }

      case 'unwatchKick': {
        if (who.role !== 'host') return
        data.spectators = (data.spectators ?? []).filter((s) => s.id !== msg.id)
        await this.save()
        for (const x of this.sockets()) {
          const w = this.who(x)
          if (w.role === 'spectator' && w.id === msg.id) {
            x.serializeAttachment({ role: 'guest' } satisfies Who)
            this.send(x, { type: 'kicked', reason: 'unwatch' })
          }
        }
        this.broadcastRoom(data)
        return
      }

      case 'leave': {
        if (who.role !== 'player') return
        const me = this.personOf(data, who)
        // 已经不是这个座位上的人了（在另一个标签页离开过、座位换了人）：只改这条连接，不动现在坐着的人
        if (!me) { ws.serializeAttachment({ role: 'guest' } satisfies Who); return }
        this.noteLeaver(data, who.seat, me)
        this.dropTabs(data, ws, who.seat, me.token)
        this.removePerson(data, who.seat, me.token)
        if (data.seats[who.seat]?.token === null) { this.dropAsks(data, who.seat); this.dropTalking(data, who.seat) }
        ws.serializeAttachment({ role: 'guest' } satisfies Who)
        await this.settleAfterLeave(data)
        await this.save()
        this.broadcastRoom(data)
        this.pushGroupAsks(data)
        // 好友列表里的“在哪个房间”最后再改：等账号那边的时候，同一条连接可能已经发来“坐另一个座位”，
        // 以前先等它、再改座位，改的就是刚坐下的那个，手机上写着坐下了、中转却当他没入座（2026-12-22）
        await this.presence(me.userId, data.code, 'noPlayer')
        return
      }

      // ——— 说书人 ———
      case 'seats': {
        if (who.role !== 'host') return
        const count = Math.max(0, Math.min(MAX_SEATS, Math.floor(msg.count)))
        const changed = count !== data.seats.length
        const out = data.seats.slice(count).flatMap(peopleOf)
        for (let i = count; i < data.seats.length; i++) if (data.seats[i].token) this.unseat(i)
        data.seats = Array.from({ length: count }, (_, i) => data.seats[i] ?? { token: null, name: '' })
        await this.save(changed)
        this.broadcastRoom(data)
        for (const p of out) await this.presence(p.userId, data.code, 'noPlayer')
        return
      }

      case 'phase': {
        if (who.role !== 'host') return
        const changed = data.phase !== String(msg.phase).slice(0, 20)
        data.phase = String(msg.phase).slice(0, 20)
        data.night = !!msg.night
        // 回到配版：是新的一局了，上一局退出的人不算
        if (data.phase === SETUP_PHASE) delete data.leavers
        // 入夜：私聊录音玩家手机自己停，这里也不再写谁在录
        if (data.night) delete data.talking
        // 天亮了：间谍、寡妇看的魔典收回（删掉内容，还没看的也不再显示）
        const revoked = data.night ? new Set<number>() : this.revokeGrimoires(data)
        // 新的一晚：之前没回的（上一晚没选的人、没回的发动能力这些）不再显示，免得和今晚的混在一起。
        // 角色不算；说书人发的文字也不算（白天回的话、给的信息，手机锁着没看到，入夜就没了）
        if (data.night && changed) {
          for (const m of data.messages) {
            if (m.readAt || m.cancelled || m.kind === 'role' || m.kind === 'text' || m.phase === data.phase) continue
            m.cancelled = true
            m.readAt = Date.now()
            revoked.add(m.seat)
          }
        }
        await this.save(changed)
        this.broadcastRoom(data)
        for (const seat of revoked) this.pushInbox(data, seat)
        if (revoked.size) this.pushHost(data)
        return
      }

      case 'send': {
        if (who.role !== 'host') return
        const now = Date.now()
        const seats = new Map<number, MessageKind>()
        for (const m of msg.messages.slice(0, MAX_SEATS * 2)) {
          if (!(m.seat >= 0 && m.seat < data.seats.length)) continue
          let grimoire: GrimoireInfo | undefined
          if (m.kind === 'grimoire') {
            grimoire = cleanGrimoire(m.grimoire)
            if (!grimoire) continue
            // 每个座位只留最新的一份魔典：旧的删掉内容，还没看的也不再显示
            this.revokeGrimoires(data, m.seat)
          }
          data.messages.push({
            id: String(m.id).slice(0, 64), seat: m.seat, kind: m.kind, text: String(m.text ?? '').slice(0, 2000),
            count: m.count, role: m.role, step: m.step, phase: data.phase, sentAt: now, ...(grimoire ? { grimoire } : {}),
            ...(m.kind === 'choose' ? chooseOptions(m) : {}),
          })
          seats.set(m.seat, m.kind)
        }
        if (data.messages.length > MAX_MESSAGES) data.messages = data.messages.slice(-MAX_MESSAGES)
        // 说书人给这个座位发了东西，就算看过他之前的私信了（不管是点通知条“回复”、从夜晚顺序还是记事本发的）
        for (const w of data.whispers ?? []) if (!w.readAt && seats.has(w.seat)) w.readAt = now
        await this.save()
        for (const seat of seats.keys()) this.pushInbox(data, seat)
        this.pushHost(data)
        for (const seat of seats.keys()) this.notify(data, seat)
        return
      }

      case 'script': {
        if (who.role !== 'host') return
        const s = msg.script
        const clean = (list: ScriptCharacter[] | undefined): ScriptCharacter[] => (Array.isArray(list) ? list : []).slice(0, 120).map((c) => ({
          id: String(c.id ?? '').slice(0, 60), name: String(c.name ?? '').slice(0, 30), ability: String(c.ability ?? '').slice(0, 400),
          imageURL: String(c.imageURL ?? '').slice(0, 300), team: String(c.team ?? '').slice(0, 20),
          firstNightOrder: Number(c.firstNightOrder) || 0, otherNightOrder: Number(c.otherNightOrder) || 0,
        }))
        data.script = {
          name: String(s?.name ?? '').slice(0, 60), characters: clean(s?.characters), travelers: clean(s?.travelers), fabled: clean(s?.fabled),
          travelerSeats: Math.max(0, Math.min(20, Math.floor(Number(s?.travelerSeats)) || 0)),
          jinxes: (Array.isArray(s?.jinxes) ? s.jinxes : []).slice(0, 60).map((j) => ({
            name: String(j.name ?? '').slice(0, 60), description: String(j.description ?? '').slice(0, 600),
            imageURL: String(j.imageURL ?? '').slice(0, 300), type: Number(j.type) === 0 ? 0 : 1,
          })),
          ...(Array.isArray(s?.infoOrder) && s.infoOrder.length === 2 && s.infoOrder.every((n) => Number.isFinite(n)) ? { infoOrder: s.infoOrder } : {}),
        }
        await this.save(false)
        for (const ws of this.sockets()) {
          const role = this.who(ws).role
          if (role === 'player' || role === 'spectator') this.send(ws, { type: 'script', script: data.script })
        }
        return
      }

      case 'cancel': {
        if (who.role !== 'host') return
        const ids = new Set(msg.ids)
        const seats = new Set<number>()
        for (const m of data.messages) {
          if (ids.has(m.id) && !m.readAt) { m.cancelled = true; m.readAt = Date.now(); seats.add(m.seat) }
        }
        await this.save()
        for (const seat of seats) this.pushInbox(data, seat)
        this.pushHost(data)
        return
      }

      case 'whisperRead': {
        if (who.role !== 'host') return
        const ids = new Set(msg.ids)
        const seats = new Set<number>()
        for (const w of data.whispers ?? []) {
          if (ids.has(w.id) && !w.readAt) { w.readAt = Date.now(); seats.add(w.seat) }
        }
        await this.save()
        for (const seat of seats) this.pushInbox(data, seat)
        this.pushHost(data)
        return
      }

      case 'status': {
        if (who.role !== 'host') return
        const n = data.seats.length
        const before = JSON.stringify([data.alive, data.deadVote])
        data.alive = Array.from({ length: n }, (_, i) => msg.alive?.[i] !== false)
        data.deadVote = Array.from({ length: n }, (_, i) => msg.deadVote?.[i] !== false)
        data.deaths = deaths(msg.deaths, data.alive)
        await this.save(before !== JSON.stringify([data.alive, data.deadVote]))
        this.broadcastRoom(data)
        return
      }

      case 'timer': {
        if (who.role !== 'host') return
        const t = msg.timer
        const now = Date.now()
        const num = (v: unknown) => Math.max(0, Number(v) || 0)
        data.timer = t ? {
          gameStart: now - num(t.gameElapsed), phaseStart: now - num(t.phaseElapsed), night: !!t.night,
          timerAt: now, timerElapsed: num(t.timerElapsed), running: !!t.running, countdown: num(t.countdown),
        } : null
        await this.save(false)
        this.broadcastRoom(data)
        return
      }

      case 'reset': {
        if (who.role !== 'host') return
        await this.resetRoom(data)
        // 以前的网页不在 hello 里带是哪一局：不知道新的一局是哪个存档，下次说书人连上时再认
        delete data.hostGameId
        delete data.gameLocked
        await this.save(false)
        return
      }

      case 'kick': {
        if (who.role !== 'host') return
        const seat = Math.floor(msg.seat)
        if (!(seat >= 0 && seat < data.seats.length)) return
        const out = peopleOf(data.seats[seat])
        this.unseat(seat)
        this.dropVotes(data, data.seats[seat])
        data.seats[seat] = { token: null, name: '' }
        this.dropAsks(data, seat)
        this.dropTalking(data, seat)
        await this.settleAfterLeave(data)
        await this.save()
        this.broadcastRoom(data)
        this.pushGroupAsks(data)
        for (const p of out) await this.presence(p.userId, data.code, 'noPlayer')
        return
      }

      case 'close': {
        if (who.role !== 'host') return
        // MVP 还没公布、有人投了：先公布，记进战绩（和沿用房间开新的一局一样）
        await this.revealIfVoted(data)
        this.closeAll()
        await this.ctx.storage.deleteAll()
        this.data = null
        this.liveData = null
        await this.roomGone(data.code)
        return
      }
    }
  }

  async webSocketClose(ws: WebSocket) {
    const data = await this.load()
    if (data) this.broadcastRoom(data, ws)
  }

  async webSocketError(ws: WebSocket) {
    const data = await this.load()
    if (data) this.broadcastRoom(data, ws)
  }
}
