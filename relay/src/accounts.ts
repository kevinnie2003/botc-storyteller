// 账号和数据：用 Google 账号或者邮箱验证码登录，说书人的存档同步，玩家的战绩。
// - Accounts：全站一个，存用户（Google 账号的固定编号、邮箱对应哪个用户）和登录口令（只存哈希）
// - UserData：每个用户一个，存他的存档、AI 复盘、战绩
// 都是 SQLite 版的 Durable Object，不用另开数据库。Google 的 ID token 在 accountRoutes.ts 里验证（google.ts）
import { DurableObject } from 'cloudflare:workers'
import { sendPush } from './push'
import { yearPushMessage } from './yearPush'
import { planSync } from '../../web/src/net/accountSync'
import type { AccountUser, AchievementNote, AuthResult, FinalInfo, FriendInfo, FriendRequest, HostedGame, PlayRecord, PushSub, SyncPlan, SyncRequest } from '../../web/src/net/protocol'
import { HOSTED_VERSION, PERF_VERSION, hostedSummary, mvpOf, realRoles, seatPerf } from '../../web/src/net/playMetrics'
import { playIcon } from '../../web/src/net/playDetail'
import { gameAchievements, toNotes, withTimezone } from '../../web/src/account/achievements'

/** 登录口令多久没用就失效（每次用都会续上） */
export const SESSION_TTL = 90 * 24 * 60 * 60 * 1000
/** 口令最后使用时间隔多久才更新一次（免得每个请求都写一次） */
const TOUCH_EVERY = 60 * 60 * 1000

/** 备份用：整张表导出成 JSON（BLOB 转成 base64），恢复时原样写回 */
type Dump = Record<string, Record<string, unknown>[]>
const toB64 = (buf: ArrayBuffer) => {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer
export function dumpTables(sql: SqlStorage, tables: string[]): Dump {
  const out: Dump = {}
  for (const t of tables) {
    out[t] = sql.exec(`SELECT * FROM ${t}`).toArray().map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof ArrayBuffer ? { b64: toB64(v) } : v])))
  }
  return out
}
export function loadTables(sql: SqlStorage, dump: Dump) {
  for (const [t, rows] of Object.entries(dump)) {
    sql.exec(`DELETE FROM ${t}`)
    for (const row of rows) {
      const keys = Object.keys(row)
      const vals = keys.map((k) => { const v = row[k] as { b64?: string } | null; return v && typeof v === 'object' && typeof v.b64 === 'string' ? fromB64(v.b64) : v })
      sql.exec(`INSERT INTO ${t} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...(vals as SqlStorageValue[]))
    }
  }
}

/** 一局存档压缩后最大多少（Durable Object 的一行最多 2MB） */
const MAX_BLOB = 1_900_000
/** 剧本库最多收藏几份 */
const MAX_FAVORITES = 500

export type Result<T> = T | { error: string }

/** 玩家手机上算好的“这局新达成的成就”（房间里结束时发来的）：只留认得的字段，最多 60 个 */
export function cleanNotes(raw: unknown): AchievementNote[] {
  if (!Array.isArray(raw)) return []
  const changes = new Set(['new', 'up', 'again'])
  return raw.slice(0, 60).flatMap((a) => {
    const id = String(a?.id ?? '').slice(0, 40)
    const level = Math.floor(Number(a?.level))
    if (!id || !(level >= 0 && level < 20) || !changes.has(a?.change)) return []
    const times = Math.floor(Number(a?.times))
    return [{ id, level, change: a.change, ...(times > 0 ? { times: Math.min(times, 100_000) } : {}) }]
  })
}

const enc = new TextEncoder()
const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)))
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')

async function sha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(text)))
}

function randomToken(): string {
  return b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * 用户名：2 到 20 个字，中文、字母、数字、下划线、点、减号都行。只是显示用的名字（登录靠 Google 或邮箱），可以和别人重复。
 * 表里的 name_key 列以前用来防重名（有 UNIQUE 约束，改不了），现在存用户 id
 */
export function checkUsername(name: string): string | null {
  const n = name.normalize('NFKC').trim()
  if (n.length < 2 || n.length > 20) return '用户名要 2 到 20 个字'
  if (!/^[\p{L}\p{N}_.-]+$/u.test(n)) return '用户名只能用中文、字母、数字和 _ . -'
  return null
}

/** 第一次用 Google 登录时的用户名：取 Google 上的名字，去掉不能用的字符；太短就叫“玩家” */
export function nameFromGoogle(name: string): string {
  const cleaned = Array.from(name.normalize('NFKC').replace(/[^\p{L}\p{N}_.-]/gu, '')).slice(0, 16).join('')
  return cleaned.length >= 2 ? cleaned : '玩家'
}

export async function gzip(text: string): Promise<ArrayBuffer> {
  return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
}
export async function gunzip(buf: ArrayBuffer): Promise<string> {
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
}

// pass、recovery 两列是以前用户名加密码登录时留下的（表结构改不了），现在都是空的；name_key 现在存用户 id
type UserRow = { id: string; name: string; name_key: string; google_sub: string | null; created_at: number; hide_stats?: number | null; private_stats?: number | null; avatar?: string | null; email?: string | null; friend_code?: string | null }
/** 只给本人看（登录、/me 的返回），别人看到的在 friends、profiles 里另外挑字段 */
const toUser = (r: UserRow): AccountUser => ({ id: r.id, username: r.name, createdAt: r.created_at, ...(r.hide_stats ? { hideStats: true } : {}), ...(r.private_stats ? { privateStats: true } : {}), ...(r.avatar ? { avatar: r.avatar } : {}), ...(r.email ? { email: r.email } : {}), ...(r.google_sub ? { google: true } : {}), ...(r.friend_code ? { friendCode: r.friend_code } : {}) })
const USER_COLS = 'users.id, users.name, users.name_key, users.google_sub, users.created_at, users.hide_stats, users.private_stats, users.avatar, users.email, users.friend_code'
/** 好友链接里的随机码：和账号编号无关（同桌、好友的编号会出现在战绩里，拿编号就能加的话，不用对方给链接也能加，2026-12-21） */
function newFriendCode(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => chars[b % chars.length]).join('')
}
/** 头像是网页里那批默认头像的编号（account/avatars.tsx），这里只看格式 */
const validAvatar = (v: string) => /^[a-z0-9-]{1,24}$/.test(v)

/** 好友在哪个房间：入座、开房间时记下，离开座位、关房间时删掉；超过这么久没更新的当他已经不在了（房间一天没人动就删了） */
export const PRESENCE_TTL = 12 * 60 * 60 * 1000
/** 账号上的推送订阅：半年没再存过（没再打开玩家页）就删 */
const PUSH_TTL = 180 * 24 * 60 * 60 * 1000
/** 一个人最多记几台设备的推送订阅 */
const PUSH_PER_USER = 5
/** 同一个人隔多久才能再邀请一次 */
const INVITE_GAP = 60 * 1000

/** 登录验证码：10 分钟有效，最多试 5 次 */
const CODE_TTL = 10 * 60 * 1000
const CODE_TRIES = 5
/** 同一个邮箱隔多久才能再发、一小时最多几封；同一个 IP 一天最多几封；全站一天最多几封（Resend 免费版一天 100 封） */
const CODE_GAP = 60 * 1000
const CODE_PER_HOUR = 5
const CODE_PER_IP = 30
const CODE_PER_DAY = 95
const DAY_MS = 24 * 60 * 60 * 1000

/** 年度总结推送发到哪了（Accounts 的 startYearPush、alarm） */
interface YearPushState { year: number; after: string; sent: number; gone: number; done: boolean }
/** 一次 alarm 发几台（免费版一次调用最多 50 个子请求） */
const YEAR_PUSH_BATCH = 40
/** 年度总结的推送留三天：跨年夜手机不在手边、没连网的，之后连上也收得到（平时叫人看手机的只留 10 分钟） */
const YEAR_PUSH_TTL = 3 * 24 * 60 * 60

export class Accounts extends DurableObject<object> {
  constructor(ctx: DurableObjectState, env: object) {
    super(ctx, env)
    const sql = ctx.storage.sql
    sql.exec(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, pass TEXT NOT NULL, recovery TEXT NOT NULL, created_at INTEGER NOT NULL)`)
    sql.exec(`CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, used_at INTEGER NOT NULL)`)
    const cols = sql.exec<{ name: string }>('PRAGMA table_info(users)').toArray().map((c) => c.name)
    if (!cols.includes('google_sub')) sql.exec('ALTER TABLE users ADD COLUMN google_sub TEXT')
    sql.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users(google_sub)')
    // 隐藏战绩：有人不想看，账号页和结算页就不显示（战绩照样记）
    if (!cols.includes('hide_stats')) sql.exec('ALTER TABLE users ADD COLUMN hide_stats INTEGER')
    // 一局记在了哪些账号上（说书人结算页按局取各座位按现在的规则重算的成就，见 accountRoutes 的 handleEndNotes）。
    // 座位不记在这里，取的时候问那个账号的战绩（管理接口换座位后也对）；战绩删了的取的时候跳过
    sql.exec('CREATE TABLE IF NOT EXISTS play_users (game_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (game_id, user_id))')
    // 以前试过让玩家手机重算后传上来存着，改成中转自己算了
    sql.exec('DROP TABLE IF EXISTS end_notes')
    // 好友：两个方向各一行。一起玩过一局（说书人和登录了的玩家）自动互相加上；removed 是删掉了的，之后一起玩也不再自动加回来，手动加才恢复
    const hadFriends = sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'friends'").toArray().length > 0
    sql.exec('CREATE TABLE IF NOT EXISTS friends (user_id TEXT NOT NULL, friend_id TEXT NOT NULL, created_at INTEGER NOT NULL, removed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, friend_id))')
    // 第一次建表：以前一起玩过的（按 play_users）都加上
    if (!hadFriends) sql.exec('INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) SELECT DISTINCT a.user_id, b.user_id, ? FROM play_users a JOIN play_users b ON a.game_id = b.game_id AND a.user_id != b.user_id', Date.now())
    // 自动和所有人是好友的账号（站长，2026-12-21 用户要的）：设的时候和已有的人都加上，之后新注册的也加上
    sql.exec('CREATE TABLE IF NOT EXISTS auto_friends (user_id TEXT PRIMARY KEY)')
    // 不给好友看战绩
    if (!cols.includes('private_stats')) sql.exec('ALTER TABLE users ADD COLUMN private_stats INTEGER')
    // 头像：从一批默认头像里挑的编号，没挑是名字第一个字
    if (!cols.includes('avatar')) sql.exec('ALTER TABLE users ADD COLUMN avatar TEXT')
    // 邮箱：用邮箱登录的、绑定了邮箱的才有
    if (!cols.includes('email')) sql.exec('ALTER TABLE users ADD COLUMN email TEXT')
    sql.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email)')
    // 好友链接的随机码：以前的账号一次补齐
    if (!cols.includes('friend_code')) sql.exec('ALTER TABLE users ADD COLUMN friend_code TEXT')
    sql.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_friend_code ON users(friend_code)')
    for (const { id } of sql.exec<{ id: string }>('SELECT id FROM users WHERE friend_code IS NULL').toArray()) sql.exec('UPDATE users SET friend_code = ? WHERE id = ?', newFriendCode(), id)
    // 发出去的验证码（只存哈希）：id 是只给发起的那台设备的编号，没有它猜不了也废不掉别人的验证码。
    // user_id 是给哪个账号绑定邮箱，登录用的是空的。留一天用来数发了几封，不备份
    sql.exec("CREATE TABLE IF NOT EXISTS email_codes (id TEXT PRIMARY KEY, email TEXT NOT NULL, user_id TEXT NOT NULL DEFAULT '', hash TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, ip TEXT NOT NULL DEFAULT '')")
    // 现在在哪个房间（好友列表里写、能直接进），不备份
    sql.exec('CREATE TABLE IF NOT EXISTS presence (user_id TEXT PRIMARY KEY, room TEXT NOT NULL, role TEXT NOT NULL, at INTEGER NOT NULL)')
    // 账号上的推送订阅（玩家页开了通知、登录着时存）：好友邀请进房间时推给他。一个人最多记几台设备，不备份
    sql.exec('CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, sub TEXT NOT NULL, at INTEGER NOT NULL)')
    // 好友申请（社区里点名字加的）：对方同意才加上。id 只给收到的人，不是账号编号；忽略了的留着，同一个人再申请不再推送。不备份
    sql.exec('CREATE TABLE IF NOT EXISTS friend_requests (id TEXT PRIMARY KEY, from_id TEXT NOT NULL, to_id TEXT NOT NULL, at INTEGER NOT NULL, ignored INTEGER NOT NULL DEFAULT 0, UNIQUE (from_id, to_id))')
    // 录音转文字用了多少秒（transcribe.ts）：按 UTC 的日子记，全站一行 key 是 '*'，每个说书人（账号或房间）一行。留几天，不备份
    sql.exec('CREATE TABLE IF NOT EXISTS asr_usage (day TEXT NOT NULL, key TEXT NOT NULL, seconds INTEGER NOT NULL, PRIMARY KEY (day, key))')
    // 网页出错的报告（errors.ts），同样的错只记一行、数次数；不备份，留 7 天、最多 300 种
    sql.exec('CREATE TABLE IF NOT EXISTS client_errors (key TEXT PRIMARY KEY, page TEXT NOT NULL, msg TEXT NOT NULL, stack TEXT NOT NULL, ua TEXT NOT NULL, ver TEXT NOT NULL, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, count INTEGER NOT NULL)')
  }

  /**
   * 录音转文字记账：先占上这一段的秒数，超过全站或这个人当天的上限就不给（返回 null）。
   * seconds 是负的就是退回（转失败了）。返回全站今天还剩几秒
   */
  /** 最近 7 天每天转了多少秒、几个人（站长后台看） */
  async asrUsage(): Promise<{ day: string; seconds: number; people: number }[]> {
    return this.sql.exec<{ day: string; seconds: number; people: number }>(
      "SELECT day, SUM(CASE WHEN key = '*' THEN seconds ELSE 0 END) AS seconds, SUM(CASE WHEN key != '*' AND seconds > 0 THEN 1 ELSE 0 END) AS people FROM asr_usage GROUP BY day ORDER BY day DESC",
    ).toArray()
  }

  /** 记下网页出的一个错：同一版本、同一页、同样的错只记一行 */
  async addClientError(e: { page: string; msg: string; stack: string; ua: string; ver: string }, now = Date.now()): Promise<void> {
    const key = `${e.ver}|${e.page}|${e.msg}`.slice(0, 400)
    this.sql.exec(
      'INSERT INTO client_errors (key, page, msg, stack, ua, ver, first_at, last_at, count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT (key) DO UPDATE SET last_at = excluded.last_at, count = count + 1, ua = excluded.ua',
      key, e.page, e.msg, e.stack, e.ua, e.ver, now, now,
    )
    this.sql.exec('DELETE FROM client_errors WHERE last_at < ?', now - 7 * DAY_MS)
    this.sql.exec('DELETE FROM client_errors WHERE key NOT IN (SELECT key FROM client_errors ORDER BY last_at DESC LIMIT 300)')
  }

  async clientErrors(): Promise<{ key: string; page: string; msg: string; stack: string; ua: string; ver: string; firstAt: number; lastAt: number; count: number }[]> {
    return this.sql.exec<{ key: string; page: string; msg: string; stack: string; ua: string; ver: string; firstAt: number; lastAt: number; count: number }>(
      'SELECT key, page, msg, stack, ua, ver, first_at AS firstAt, last_at AS lastAt, count FROM client_errors ORDER BY last_at DESC LIMIT 200',
    ).toArray()
  }

  /** 站长看过、修好了：删掉一条（key）或者全部 */
  async clearClientErrors(key?: string): Promise<void> {
    if (key) this.sql.exec('DELETE FROM client_errors WHERE key = ?', key)
    else this.sql.exec('DELETE FROM client_errors')
  }

  async asrUse(key: string, seconds: number, limits: { all: number }, now = Date.now()): Promise<number | null> {
    const day = new Date(now).toISOString().slice(0, 10)
    const used = (k: string) => this.sql.exec<{ s: number }>('SELECT seconds AS s FROM asr_usage WHERE day = ? AND key = ?', day, k).toArray()[0]?.s ?? 0
    const all = used('*')
    if (seconds > 0 && all + seconds > limits.all) return null
    const add = 'INSERT INTO asr_usage (day, key, seconds) VALUES (?, ?, ?) ON CONFLICT (day, key) DO UPDATE SET seconds = MAX(0, seconds + excluded.seconds)'
    this.sql.exec(add, day, '*', seconds)
    this.sql.exec(add, day, key, seconds)
    this.sql.exec('DELETE FROM asr_usage WHERE day < ?', new Date(now - 7 * DAY_MS).toISOString().slice(0, 10))
    return Math.max(0, limits.all - all - seconds)
  }

  /** 邀请过谁、什么时候：同一个人一分钟内只能邀请一次（只记在内存里，够防连点） */
  private invited = new Map<string, number>()

  private get sql() { return this.ctx.storage.sql }

  private async newSession(user: UserRow): Promise<string> {
    const token = randomToken()
    const now = Date.now()
    this.sql.exec('INSERT INTO sessions (hash, user_id, created_at, used_at) VALUES (?, ?, ?, ?)', await sha256(token), user.id, now, now)
    return token
  }

  /**
   * 用 Google 账号登录（google.ts 已经验证过）：第一次登录就新建账号，newUser 为 true。
   * email 是确定归这个 Google 账号的邮箱：记在账号上，以后用它收验证码登录是同一个账号；已经用它登录过的也接到那个账号上
   */
  async googleLogin(sub: string, googleName: string, email = ''): Promise<AuthResult & { newUser: boolean }> {
    const find = (where: string, v: string) => this.sql.exec<UserRow>(`SELECT ${USER_COLS} FROM users WHERE ${where} = ?`, v).toArray()[0] as UserRow | undefined
    let row = find('google_sub', sub)
    const owner = email ? find('email', email) : undefined
    if (!row && owner && !owner.google_sub) {
      this.sql.exec('UPDATE users SET google_sub = ? WHERE id = ?', sub, owner.id)
      row = { ...owner, google_sub: sub }
    }
    const newUser = !row
    if (!row) {
      const id = crypto.randomUUID()
      row = { id, name: nameFromGoogle(googleName), name_key: id, google_sub: sub, created_at: Date.now(), friend_code: newFriendCode() }
      this.sql.exec('INSERT INTO users (id, name, name_key, pass, recovery, created_at, google_sub, friend_code) VALUES (?, ?, ?, \'\', \'\', ?, ?, ?)', row.id, row.name, row.name_key, row.created_at, sub, row.friend_code)
      this.addAutoFriends(id)
    }
    // 自己换过邮箱的、这个邮箱已经是别的账号的不动
    if (email && !row.email && !owner) {
      this.sql.exec('UPDATE users SET email = ? WHERE id = ?', email, row.id)
      row = { ...row, email }
    }
    return { token: await this.newSession(row), user: toUser(row), newUser }
  }

  /** 给这个邮箱做一个验证码（accountRoutes 拿去发邮件）。userId：给这个账号绑定邮箱用的；不传是登录用的 */
  async newCode(email: string, ip: string, userId = ''): Promise<Result<{ id: string; code: string }>> {
    const id = randomToken()
    // 4294000000 是 1000000 的整数倍，超过的重抽，每个数出现的机会一样
    let r = 0
    do { r = crypto.getRandomValues(new Uint32Array(1))[0] } while (r >= 4_294_000_000)
    const code = String(r % 1_000_000).padStart(6, '0')
    const hash = await sha256(`${id}:${code}`)
    const ipHash = ip ? (await sha256(`ip:${ip}`)).slice(0, 24) : ''
    // 从这里到写进表里不停下来等，同时来的几个请求也数得对
    const now = Date.now()
    this.sql.exec('DELETE FROM email_codes WHERE at < ?', now - DAY_MS)
    const count = (where: string, ...args: SqlStorageValue[]) => this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM email_codes WHERE ${where}`, ...args).one().n
    if (count('email = ? AND at > ?', email, now - CODE_GAP)) return { error: '刚发过一封，请过一分钟再试' }
    if (count('email = ? AND at > ?', email, now - 60 * 60 * 1000) >= CODE_PER_HOUR) return { error: '这个邮箱发得太频繁了，请过一小时再试' }
    if ((ipHash && count('ip = ?', ipHash) >= CODE_PER_IP) || count('1 = 1') >= CODE_PER_DAY) return { error: '今日验证码发送次数已达上限，请明天再试，或使用 Google 账号登录' }
    this.sql.exec('INSERT INTO email_codes (id, email, user_id, hash, at, ip) VALUES (?, ?, ?, ?, ?, ?)', id, email, userId, hash, now, ipHash)
    return { id, code }
  }

  /** 邮件没发出去：这个验证码作废，不算发过 */
  async dropCode(id: string): Promise<void> { this.sql.exec('DELETE FROM email_codes WHERE id = ?', id) }

  /** 验证码对不对，对的话返回是哪个邮箱；用过一次就作废 */
  private async useCode(id: string, code: string, userId: string): Promise<Result<{ email: string }>> {
    // 先算好哈希再查表：查、记次数、作废中间不能停下来等，不然同时发很多个请求能多猜几次
    const hash = await sha256(`${id}:${code}`)
    const row = this.sql.exec<{ email: string; user_id: string; hash: string; tries: number; at: number }>('SELECT email, user_id, hash, tries, at FROM email_codes WHERE id = ?', id).toArray()[0]
    if (!row || row.user_id !== userId || !row.hash || row.tries >= CODE_TRIES || Date.now() - row.at > CODE_TTL) return { error: '验证码失效了，请重新发送' }
    if (row.hash !== hash) {
      this.sql.exec('UPDATE email_codes SET tries = tries + 1 WHERE id = ?', id)
      return { error: row.tries + 1 >= CODE_TRIES ? '验证码失效了，请重新发送' : '验证码不对' }
    }
    this.sql.exec("UPDATE email_codes SET hash = '' WHERE id = ?", id)
    return { email: row.email }
  }

  /** 用邮箱验证码登录：这个邮箱没有账号就新建一个，newUser 为 true。用户名不用邮箱，免得让别人看到 */
  async emailLogin(id: string, code: string): Promise<Result<AuthResult & { newUser: boolean }>> {
    const r = await this.useCode(id, code, '')
    if ('error' in r) return r
    let row = this.sql.exec<UserRow>(`SELECT ${USER_COLS} FROM users WHERE email = ?`, r.email).toArray()[0] as UserRow | undefined
    const newUser = !row
    if (!row) {
      const uid = crypto.randomUUID()
      row = { id: uid, name: '玩家', name_key: uid, google_sub: null, created_at: Date.now(), email: r.email, friend_code: newFriendCode() }
      this.sql.exec("INSERT INTO users (id, name, name_key, pass, recovery, created_at, email, friend_code) VALUES (?, ?, ?, '', '', ?, ?, ?)", row.id, row.name, row.name_key, row.created_at, r.email, row.friend_code)
      this.addAutoFriends(uid)
    }
    return { token: await this.newSession(row), user: toUser(row), newUser }
  }

  private userById(id: string): Result<AccountUser> {
    const row = this.sql.exec<UserRow>(`SELECT ${USER_COLS} FROM users WHERE id = ?`, id).toArray()[0] as UserRow | undefined
    return row ? toUser(row) : { error: '请重新登录' }
  }

  /** 给账号绑定邮箱（已经有的换成新的） */
  async bindEmail(userId: string, id: string, code: string): Promise<Result<AccountUser>> {
    const r = await this.useCode(id, code, userId)
    if ('error' in r) return r
    const other = this.sql.exec<{ id: string }>('SELECT id FROM users WHERE email = ?', r.email).toArray()[0]
    if (other && other.id !== userId) return { error: '这个邮箱已经有另一个账号了' }
    this.sql.exec('UPDATE users SET email = ? WHERE id = ?', r.email, userId)
    return this.userById(userId)
  }

  /** 给用邮箱登录的账号绑定 Google（已经绑定了的不能换） */
  async bindGoogle(userId: string, sub: string): Promise<Result<AccountUser>> {
    const user = this.userById(userId)
    if ('error' in user) return user
    const other = this.sql.exec<{ id: string }>('SELECT id FROM users WHERE google_sub = ?', sub).toArray()[0]
    if (other && other.id !== userId) return { error: '这个 Google 账号已经有另一个账号了' }
    if (user.google) return other ? user : { error: '已经绑定了另一个 Google 账号' }
    this.sql.exec('UPDATE users SET google_sub = ? WHERE id = ?', sub, userId)
    return this.userById(userId)
  }

  /** 看登录口令对不对，对的话返回是谁；90 天没用过的口令失效（要重新登录） */
  async verify(token: string): Promise<AccountUser | null> {
    if (!token) return null
    const hash = await sha256(token)
    const row = this.sql.exec<UserRow & { used_at: number }>(`SELECT ${USER_COLS}, sessions.used_at FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.hash = ?`, hash).toArray()[0] as (UserRow & { used_at: number }) | undefined
    if (!row) return null
    const now = Date.now()
    if (now - row.used_at > SESSION_TTL) { this.sql.exec('DELETE FROM sessions WHERE hash = ?', hash); return null }
    if (now - row.used_at > TOUCH_EVERY) this.sql.exec('UPDATE sessions SET used_at = ? WHERE hash = ?', now, hash)
    return toUser(row)
  }

  /** 退出这台设备：口令删掉，这台的推送地址也从账号上摘掉（不然退出了还收得到这个账号的好友邀请） */
  async logout(token: string, endpoint?: string): Promise<void> {
    if (!token) return
    const hash = await sha256(token)
    const row = this.sql.exec<{ user_id: string }>('SELECT user_id FROM sessions WHERE hash = ?', hash).toArray()[0]
    if (row && endpoint) this.sql.exec('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?', endpoint, row.user_id)
    this.sql.exec('DELETE FROM sessions WHERE hash = ?', hash)
  }

  /** 退出所有设备（丢了手机时用）：这个用户的口令、推送地址全删掉，包括这台的 */
  async logoutAll(token: string): Promise<boolean> {
    const user = await this.verify(token)
    if (!user) return false
    this.sql.exec('DELETE FROM sessions WHERE user_id = ?', user.id)
    this.sql.exec('DELETE FROM push_subs WHERE user_id = ?', user.id)
    return true
  }

  /** 清掉过期的口令（每天的定时任务），返回删了几个 */
  async cleanSessions(now = Date.now()): Promise<number> {
    this.sql.exec('DELETE FROM presence WHERE at < ?', now - PRESENCE_TTL)
    this.sql.exec('DELETE FROM push_subs WHERE at < ?', now - PUSH_TTL)
    this.sql.exec('DELETE FROM email_codes WHERE at < ?', now - DAY_MS)
    return this.sql.exec('DELETE FROM sessions WHERE used_at < ?', now - SESSION_TTL).rowsWritten
  }

  /** 定时任务的进度之类的小数据 */
  async getMeta(key: string): Promise<unknown> { return this.ctx.storage.get(key) }
  async setMeta(key: string, value: unknown): Promise<void> { await this.ctx.storage.put(key, value) }

  /**
   * 年度总结推送（yearPush.ts）：到点后开始，记下发到哪了，用 alarm 一批批发（一次调用能发的子请求有限）。
   * 同一年只发一次；隐藏了战绩的人不推
   */
  async startYearPush(year: number): Promise<boolean> {
    const key = `yearPush:${year}`
    if (await this.ctx.storage.get(key)) return false
    const state: YearPushState = { year, after: '', sent: 0, gone: 0, done: false }
    await this.ctx.storage.put(key, state)
    await this.ctx.storage.put('yearPushActive', key)
    await this.ctx.storage.setAlarm(Date.now())
    return true
  }

  async alarm(): Promise<void> {
    const key = await this.ctx.storage.get<string>('yearPushActive')
    const state = key ? await this.ctx.storage.get<YearPushState>(key) : undefined
    if (!key || !state || state.done) return
    const { VAPID_PUBLIC: pub, VAPID_PRIVATE_JWK: priv } = this.env as { VAPID_PUBLIC?: string; VAPID_PRIVATE_JWK?: string }
    const rows = this.sql.exec<{ endpoint: string; sub: string }>(
      'SELECT push_subs.endpoint AS endpoint, push_subs.sub AS sub FROM push_subs JOIN users ON users.id = push_subs.user_id WHERE push_subs.endpoint > ? AND COALESCE(users.hide_stats, 0) = 0 ORDER BY push_subs.endpoint LIMIT ?',
      state.after, YEAR_PUSH_BATCH,
    ).toArray()
    for (const r of rows) {
      state.after = r.endpoint
      if (!pub || !priv) continue
      try {
        const sub = JSON.parse(r.sub) as PushSub
        const gone = await sendPush(sub, yearPushMessage(sub, state.year), pub, priv, YEAR_PUSH_TTL)
        if (gone) { this.sql.exec('DELETE FROM push_subs WHERE endpoint = ?', r.endpoint); state.gone++ } else state.sent++
      } catch { /* 这一台发不出去就跳过 */ }
    }
    if (rows.length < YEAR_PUSH_BATCH) {
      state.done = true
      await this.ctx.storage.delete('yearPushActive')
      console.log('year push done', JSON.stringify(state))
    } else {
      await this.ctx.storage.setAlarm(Date.now() + 1000)
    }
    await this.ctx.storage.put(key, state)
  }

  /** 备份：用户和“哪局记在了谁身上”（登录口令不备份，恢复后大家重新登录） */
  async exportGz(): Promise<ArrayBuffer> {
    return gzip(JSON.stringify(dumpTables(this.sql, ['users', 'play_users', 'friends'])))
  }

  /** 改用户名（可以和别人重复） */
  async changeUsername(token: string, username: string): Promise<Result<AccountUser>> {
    const user = await this.verify(token)
    if (!user) return { error: '请重新登录' }
    const bad = checkUsername(String(username ?? ''))
    if (bad) return { error: bad }
    const name = username.normalize('NFKC').trim()
    this.sql.exec('UPDATE users SET name = ? WHERE id = ?', name, user.id)
    return { ...user, username: name }
  }

  /** 隐藏或显示自己的战绩（hideStats）、给不给好友看（privateStats）；没传的不改 */
  async setPrefs(token: string, prefs: { hideStats?: boolean; privateStats?: boolean; avatar?: string | null }): Promise<Result<AccountUser>> {
    const user = await this.verify(token)
    if (!user) return { error: '请重新登录' }
    if (prefs.avatar !== undefined) {
      if (prefs.avatar !== null && !validAvatar(prefs.avatar)) return { error: '格式不对' }
      this.sql.exec('UPDATE users SET avatar = ? WHERE id = ?', prefs.avatar, user.id)
    }
    if (typeof prefs.hideStats === 'boolean') this.sql.exec('UPDATE users SET hide_stats = ? WHERE id = ?', prefs.hideStats ? 1 : null, user.id)
    if (typeof prefs.privateStats === 'boolean') this.sql.exec('UPDATE users SET private_stats = ? WHERE id = ?', prefs.privateStats ? 1 : null, user.id)
    const row = this.sql.exec<UserRow>(`SELECT ${USER_COLS} FROM users WHERE id = ?`, user.id).toArray()[0] as UserRow | undefined
    return row ? toUser(row) : { error: '请重新登录' }
  }

  /** 一起玩了一局的人（说书人和登录了的玩家）互相加好友；删过的不再加回来 */
  async addFriendsAmong(ids: string[]): Promise<void> {
    const list = [...new Set(ids.filter((id) => typeof id === 'string' && id))].slice(0, 40)
    const now = Date.now()
    for (const a of list) for (const b of list) if (a !== b) this.sql.exec('INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)', a, b, now)
  }

  /** 新账号：和自动加所有人的账号（站长）互相加上 */
  private addAutoFriends(userId: string): void {
    const now = Date.now()
    for (const { user_id: a } of this.sql.exec<{ user_id: string }>('SELECT user_id FROM auto_friends').toArray()) {
      if (a === userId) continue
      for (const [x, y] of [[a, userId], [userId, a]]) this.sql.exec('INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)', x, y, now)
    }
  }

  /** 设、撤自动和所有人是好友（设站长时跟着设）：设的时候和现在所有账号互相加上，删过的也恢复；撤了已经加上的不动 */
  async setAutoFriend(userId: string, on: boolean): Promise<number> {
    if (!on) {
      this.sql.exec('DELETE FROM auto_friends WHERE user_id = ?', userId)
      return 0
    }
    this.sql.exec('INSERT OR IGNORE INTO auto_friends (user_id) VALUES (?)', userId)
    const now = Date.now()
    const others = this.sql.exec<{ id: string }>('SELECT id FROM users WHERE id != ?', userId).toArray()
    for (const { id } of others) for (const [a, b] of [[userId, id], [id, userId]]) {
      this.sql.exec('INSERT INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, friend_id) DO UPDATE SET removed = 0', a, b, now)
    }
    return others.length
  }

  /** 好友链接里的随机码是谁的 */
  async userByFriendCode(code: string): Promise<{ id: string; name: string } | null> {
    return this.sql.exec<{ id: string; name: string }>('SELECT id, name FROM users WHERE friend_code = ?', code).toArray()[0] ?? null
  }

  /** 手动加好友（打开别人的好友链接、同意申请）：两边都加上，删过的也恢复 */
  async addFriend(userId: string, friendId: string): Promise<Result<FriendInfo>> {
    if (userId === friendId) return { error: '不能加自己为好友' }
    const row = this.sql.exec<{ id: string; name: string }>('SELECT id, name FROM users WHERE id = ?', friendId).toArray()[0]
    if (!row) return { error: '找不到这个账号' }
    const now = Date.now()
    for (const [a, b] of [[userId, friendId], [friendId, userId]]) {
      this.sql.exec('INSERT INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, friend_id) DO UPDATE SET removed = 0', a, b, now)
    }
    this.sql.exec('DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', userId, friendId, friendId, userId)
    return this.friends(userId).find((f) => f.id === friendId) ?? { id: row.id, name: row.name, since: now }
  }

  /** 别人发给我、还没处理的好友申请（已经成了好友的不算） */
  async friendRequests(userId: string): Promise<FriendRequest[]> {
    return this.sql.exec<{ id: string; name: string; avatar: string | null; at: number }>(`SELECT r.id AS id, users.name AS name, users.avatar AS avatar, r.at AS at FROM friend_requests r JOIN users ON users.id = r.from_id
      WHERE r.to_id = ? AND r.ignored = 0 AND NOT EXISTS (SELECT 1 FROM friends f WHERE f.user_id = r.to_id AND f.friend_id = r.from_id AND f.removed = 0) ORDER BY r.at DESC LIMIT 50`, userId).toArray()
      .map((r) => ({ id: r.id, name: r.name, at: r.at, ...(r.avatar ? { avatar: r.avatar } : {}) }))
  }

  /** 同意（两边加上）或忽略好友申请 */
  async answerFriendRequest(userId: string, requestId: string, accept: boolean): Promise<Result<{ ok: true; friend?: FriendInfo }>> {
    const r = this.sql.exec<{ from_id: string }>('SELECT from_id FROM friend_requests WHERE id = ? AND to_id = ?', requestId, userId).toArray()[0]
    if (!r) return { error: '这个申请已经不在了' }
    if (!accept) { this.sql.exec('UPDATE friend_requests SET ignored = 1 WHERE id = ?', requestId); return { ok: true } }
    const friend = await this.addFriend(userId, r.from_id)
    return 'error' in friend ? friend : { ok: true, friend }
  }

  /** 删好友：两边都删，之后一起玩也不再自动加回来 */
  async removeFriend(userId: string, friendId: string): Promise<void> {
    this.sql.exec('UPDATE friends SET removed = 1 WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)', userId, friendId, friendId, userId)
  }

  /** 好友列表：名字、什么时候成的好友、现在在哪个房间（12 小时内记下的）、给不给看战绩 */
  friends(userId: string, now = Date.now()): FriendInfo[] {
    type Row = { id: string; name: string; avatar: string | null; since: number; private_stats: number | null; room: string | null; role: string | null; at: number | null }
    return this.sql.exec<Row>(`SELECT users.id AS id, users.name AS name, users.avatar AS avatar, friends.created_at AS since, users.private_stats AS private_stats, presence.room AS room, presence.role AS role, presence.at AS at
      FROM friends JOIN users ON users.id = friends.friend_id LEFT JOIN presence ON presence.user_id = friends.friend_id
      WHERE friends.user_id = ? AND friends.removed = 0`, userId).toArray().map((r) => ({
      id: r.id, name: r.name, since: r.since,
      ...(r.avatar ? { avatar: r.avatar } : {}),
      ...(r.private_stats ? { privateStats: true } : {}),
      ...(r.room && r.at && now - r.at < PRESENCE_TTL ? { room: { code: r.room, role: r.role === 'host' ? 'host' as const : 'player' as const, at: r.at } } : {}),
    }))
  }

  /** 看好友的战绩之前：是不是好友、对方给不给看。返回对方的名字 */
  async friendAccess(userId: string, friendId: string): Promise<Result<{ name: string }>> {
    const r = this.sql.exec<{ name: string; private_stats: number | null }>('SELECT users.name AS name, users.private_stats AS private_stats FROM friends JOIN users ON users.id = friends.friend_id WHERE friends.user_id = ? AND friends.friend_id = ? AND friends.removed = 0', userId, friendId).toArray()[0]
    if (!r) return { error: '你们还不是好友' }
    if (r.private_stats) return { error: '对方没有公开战绩' }
    return { name: r.name }
  }

  async userName(id: string): Promise<string | null> {
    return this.sql.exec<{ name: string }>('SELECT name FROM users WHERE id = ?', id).toArray()[0]?.name ?? null
  }

  /** 这几个账号里还在的（没删掉的） */
  async existing(ids: string[]): Promise<string[]> {
    return ids.filter((id) => this.sql.exec('SELECT id FROM users WHERE id = ?', id).toArray().length > 0)
  }

  /** 记下这个人现在在哪个房间（入座、说书人开房间时） */
  async setPresence(userId: string, room: string, role: 'host' | 'player'): Promise<void> {
    // 说书人用同一个账号又在自己的房间里坐了个座位（试玩家页）：还算他在带这个房间，不然换设备接着带、站长后台都找不到这个房间
    if (role === 'player' && this.sql.exec("SELECT room FROM presence WHERE user_id = ? AND room = ? AND role = 'host'", userId, room).toArray().length) return
    this.sql.exec('INSERT OR REPLACE INTO presence (user_id, room, role, at) VALUES (?, ?, ?, ?)', userId, room, role, Date.now())
  }

  /** 说书人现在开着的房间（12 小时内记下的），没有是 null */
  async hostRoom(userId: string, now = Date.now()): Promise<string | null> {
    return this.sql.exec<{ room: string }>("SELECT room FROM presence WHERE user_id = ? AND role = 'host' AND at > ?", userId, now - PRESENCE_TTL).toArray()[0]?.room ?? null
  }

  /** 站长后台：这段时间里开着房间说书的人（房间 24 小时没人用才删，所以默认看 24 小时） */
  async hostingNow(since = 24 * 60 * 60 * 1000, now = Date.now()): Promise<{ userId: string; room: string; at: number }[]> {
    return this.sql.exec<{ user_id: string; room: string; at: number }>("SELECT user_id, room, at FROM presence WHERE role = 'host' AND at > ? ORDER BY at DESC", now - since).toArray()
      .map((r) => ({ userId: r.user_id, room: r.room, at: r.at }))
  }

  /** 离开了这个房间（离开座位、被请出去是 player，换了人带是 host）；已经去了别的房间的、同时在带这个房间的不动 */
  async clearPresence(userId: string, room: string, role: 'host' | 'player'): Promise<void> {
    this.sql.exec('DELETE FROM presence WHERE user_id = ? AND room = ? AND role = ?', userId, room, role)
  }

  /** 房间关了 */
  async clearRoomPresence(room: string): Promise<void> {
    this.sql.exec('DELETE FROM presence WHERE room = ?', room)
  }

  /** 存下这台设备的推送订阅（玩家页开着通知、登录着）；一个人只留最近的几台 */
  async savePush(userId: string, sub: PushSub): Promise<void> {
    this.sql.exec('INSERT OR REPLACE INTO push_subs (endpoint, user_id, sub, at) VALUES (?, ?, ?, ?)', sub.endpoint, userId, JSON.stringify(sub), Date.now())
    this.sql.exec('DELETE FROM push_subs WHERE user_id = ? AND endpoint NOT IN (SELECT endpoint FROM push_subs WHERE user_id = ? ORDER BY at DESC LIMIT ?)', userId, userId, PUSH_PER_USER)
  }

  /** 他开着通知的设备 */
  async pushSubs(userId: string): Promise<PushSub[]> {
    return this.sql.exec<{ sub: string }>('SELECT sub FROM push_subs WHERE user_id = ?', userId).toArray().flatMap((r) => { try { return [JSON.parse(r.sub) as PushSub] } catch { return [] } })
  }

  /** 推送服务说这个订阅没了（换了手机、关了通知） */
  async dropPush(endpoint: string): Promise<void> {
    this.sql.exec('DELETE FROM push_subs WHERE endpoint = ?', endpoint)
  }

  /**
   * 邀请好友进我现在在的房间：要是好友、我现在在一个房间里、他不在这个房间里，同一个人一分钟内只邀请一次。
   * 返回房间号、我的名字、他的推送订阅（由调用的人去推）
   */
  async invite(userId: string, friendId: string, now = Date.now()): Promise<Result<{ code: string; name: string; subs: PushSub[] }>> {
    const me = this.sql.exec<{ name: string; room: string | null; at: number | null }>('SELECT users.name AS name, presence.room AS room, presence.at AS at FROM users LEFT JOIN presence ON presence.user_id = users.id WHERE users.id = ?', userId).toArray()[0]
    if (!me) return { error: '请重新登录' }
    if (!me.room || !me.at || now - me.at > PRESENCE_TTL) return { error: '你现在不在房间里' }
    const friend = this.sql.exec<{ removed: number }>('SELECT removed FROM friends WHERE user_id = ? AND friend_id = ?', userId, friendId).toArray()[0]
    if (!friend || friend.removed) return { error: '你们还不是好友' }
    const there = this.sql.exec<{ room: string; at: number }>('SELECT room, at FROM presence WHERE user_id = ?', friendId).toArray()[0]
    if (there && there.room === me.room && now - there.at < PRESENCE_TTL) return { error: '他已经在这个房间里了' }
    const key = `${userId}>${friendId}`
    if (now - (this.invited.get(key) ?? 0) < INVITE_GAP) return { error: '刚邀请过，请稍后再邀请' }
    this.invited.set(key, now)
    if (this.invited.size > 2000) this.invited.clear()
    const subs = this.sql.exec<{ sub: string }>('SELECT sub FROM push_subs WHERE user_id = ?', friendId).toArray().flatMap((r) => {
      try { return [JSON.parse(r.sub) as PushSub] } catch { return [] }
    })
    return { code: me.room, name: me.name, subs }
  }

  /** 按账号编号查现在的用户名；删了账号的查不到 */
  async usernames(ids: string[]): Promise<Record<string, string>> {
    return Object.fromEntries(Object.entries(await this.profiles(ids)).map(([id, p]) => [id, p.name]))
  }

  /** 按账号编号查现在的用户名和头像（战绩里“常一起玩的人”显示用）；删了账号的查不到，没挑头像的没有 avatar */
  async profiles(ids: string[]): Promise<Record<string, { name: string; avatar?: string }>> {
    const out: Record<string, { name: string; avatar?: string }> = {}
    const list = [...new Set(ids.filter((id) => typeof id === 'string'))].slice(0, 500)
    for (let i = 0; i < list.length; i += 50) {
      const part = list.slice(i, i + 50)
      for (const r of this.sql.exec<{ id: string; name: string; avatar: string | null }>(`SELECT id, name, avatar FROM users WHERE id IN (${part.map(() => '?').join(',')})`, ...part).toArray()) out[r.id] = { name: r.name, ...(r.avatar ? { avatar: r.avatar } : {}) }
    }
    return out
  }

  /** 记下这一局记在了这些账号上（房间记战绩、管理接口改编号、重记时） */
  async addPlayUsers(rows: { gameId: string; userId: string }[]): Promise<void> {
    for (const r of rows) this.sql.exec('INSERT OR IGNORE INTO play_users (game_id, user_id) VALUES (?, ?)', r.gameId, r.userId)
  }

  /** 这一局记在了哪些账号上（隐藏了战绩、删了账号的不给） */
  async playUsers(gameId: string): Promise<string[]> {
    return this.sql.exec<{ id: string }>('SELECT users.id AS id FROM play_users JOIN users ON users.id = play_users.user_id WHERE play_users.game_id = ? AND users.hide_stats IS NULL', gameId).toArray().map((r) => r.id)
  }

  /** 这一局记在了哪些账号上，隐藏了战绩的也算（管理接口用） */
  async playUsersAll(gameId: string): Promise<string[]> {
    return this.sql.exec<{ user_id: string }>('SELECT user_id FROM play_users WHERE game_id = ?', gameId).toArray().map((r) => r.user_id)
  }

  /** 后台统计（管理接口 /admin/stats） */
  async stats(now = Date.now()): Promise<{ users: number; newUsers7d: number; activeSessions7d: number; plays: number }> {
    const one = (q: string, ...a: SqlStorageValue[]) => Number(this.sql.exec<{ n: number }>(q, ...a).one().n)
    const week = now - 7 * 24 * 60 * 60 * 1000
    return {
      users: one('SELECT COUNT(*) AS n FROM users'),
      newUsers7d: one('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', week),
      activeSessions7d: one('SELECT COUNT(DISTINCT user_id) AS n FROM sessions WHERE used_at >= ?', week),
      plays: one('SELECT COUNT(DISTINCT game_id) AS n FROM play_users'),
    }
  }

  /** 加这张表以前记的战绩补进来过没有（只补一次，见 handleEndNotes） */
  async playUsersFilled(): Promise<boolean> { return !!(await this.ctx.storage.get<boolean>('playUsersFilled')) }
  async markPlayUsersFilled(): Promise<void> { await this.ctx.storage.put('playUsersFilled', true) }

  /** 所有账号（管理接口找某一局记在了谁身上，见 admin.ts） */
  async allUsers(): Promise<{ id: string; name: string }[]> {
    return this.sql.exec<{ id: string; name: string }>('SELECT id, name FROM users').toArray()
  }

  /** 删除账号（登录口令就是确认）。返回用户 id，好让调用的地方把他的数据也删掉 */
  async deleteUser(token: string): Promise<Result<{ id: string }>> {
    const user = await this.verify(token)
    if (!user) return { error: '请重新登录' }
    this.sql.exec('DELETE FROM sessions WHERE user_id = ?', user.id)
    this.sql.exec('DELETE FROM play_users WHERE user_id = ?', user.id)
    this.sql.exec('DELETE FROM friends WHERE user_id = ? OR friend_id = ?', user.id, user.id)
    this.sql.exec('DELETE FROM presence WHERE user_id = ?', user.id)
    this.sql.exec('DELETE FROM push_subs WHERE user_id = ?', user.id)
    this.sql.exec('DELETE FROM friend_requests WHERE from_id = ? OR to_id = ?', user.id, user.id)
    if (user.email) this.sql.exec('DELETE FROM email_codes WHERE email = ?', user.email)
    this.sql.exec('DELETE FROM users WHERE id = ?', user.id)
    return { id: user.id }
  }
}

type GameRow = { id: string; saved_at: number; deleted_at: number | null }
/** 传上来的存档有没有胜负 */
function savedWinner(data: string): boolean {
  try {
    const w = (JSON.parse(data) as { winner?: unknown }).winner
    return w === 'good' || w === 'evil'
  } catch { return false }
}
/** 摘要里有没有胜负：有摘要才知道，算不出摘要的（存档坏了）也当不知道 */
function summaryEnded(json: string | null): { ended?: boolean } {
  if (!json) return {}
  try {
    const s = JSON.parse(json) as { winner?: string | null } | null
    return s ? { ended: !!s.winner } : {}
  } catch { return {} }
}
/** UserData 的所有表（备份、恢复用；加了表要加进来） */
/** 存档的旧版本每局留几份、留几天（见 UserData 的 game_versions） */
const GAME_VERSIONS = 3
const VERSION_DAYS = 7
const USER_TABLES = ['games', 'recaps', 'plays', 'play_details', 'game_summaries', 'hidden_games', 'favorites']

export class UserData extends DurableObject<object> {
  constructor(ctx: DurableObjectState, env: object) {
    super(ctx, env)
    this.createTables()
  }

  private createTables() {
    const sql = this.ctx.storage.sql
    sql.exec(`CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, saved_at INTEGER NOT NULL, deleted_at INTEGER, data BLOB)`)
    sql.exec(`CREATE TABLE IF NOT EXISTS recaps (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, data BLOB NOT NULL)`)
    sql.exec(`CREATE TABLE IF NOT EXISTS plays (game_id TEXT PRIMARY KEY, ended_at INTEGER NOT NULL, json TEXT NOT NULL)`)
    // 每局的复盘（精简过的存档加 AI 复盘，见 web/src/net/playDetail.ts），点开战绩里的一局时看
    sql.exec(`CREATE TABLE IF NOT EXISTS play_details (game_id TEXT PRIMARY KEY, data BLOB NOT NULL)`)
    // 说书人同步上来的每一局的摘要（net/playMetrics.ts 的 hostedSummary），“说书人战绩”用，不用每次解压整个存档
    sql.exec(`CREATE TABLE IF NOT EXISTS game_summaries (id TEXT PRIMARY KEY, json TEXT NOT NULL)`)
    // 说书人设成“不计入战绩”的存档（比如别人发来查问题的），存档照样同步
    sql.exec(`CREATE TABLE IF NOT EXISTS hidden_games (id TEXT PRIMARY KEY)`)
    // 剧本库里收藏的剧本（library.ts 的编号），n 大的是新收藏的
    sql.exec(`CREATE TABLE IF NOT EXISTS favorites (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE)`)
    // 存档被换掉之前的旧版本（2026-12-12：冰与火之歌被旧页面盖掉，只能靠战绩拼回来）：每局最多留 GAME_VERSIONS 份、留 VERSION_DAYS 天，
    // 只给管理接口找回用，不同步、不进每天的备份
    sql.exec(`CREATE TABLE IF NOT EXISTS game_versions (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, saved_at INTEGER NOT NULL, replaced_at INTEGER NOT NULL, data BLOB NOT NULL)`)
  }

  private get sql() { return this.ctx.storage.sql }

  /** 剧本库的收藏，新收藏的在前。changes 是 [编号, 收藏还是取消]，按顺序改（web/src/game/libraryShelf.ts） */
  async favorites(changes: unknown = []): Promise<string[]> {
    for (const c of Array.isArray(changes) ? changes.slice(0, MAX_FAVORITES) : []) {
      if (!Array.isArray(c) || typeof c[0] !== 'string' || !c[0] || c[0].length > 40) continue
      this.sql.exec('DELETE FROM favorites WHERE id = ?', c[0])
      if (c[1] === true) this.sql.exec('INSERT INTO favorites (id) VALUES (?)', c[0])
    }
    this.sql.exec('DELETE FROM favorites WHERE n NOT IN (SELECT n FROM favorites ORDER BY n DESC LIMIT ?)', MAX_FAVORITES)
    return this.sql.exec<{ id: string }>('SELECT id FROM favorites ORDER BY n DESC').toArray().map((r) => r.id)
  }

  async plan(req: SyncRequest): Promise<SyncPlan> {
    // 结束了没有：看同步上来时算好的摘要（有胜负就是结束了）；没有摘要的（以前同步的）不知道，按保存时间比
    const games = this.sql.exec<GameRow & { json: string | null }>('SELECT g.id AS id, g.saved_at AS saved_at, g.deleted_at AS deleted_at, s.json AS json FROM games g LEFT JOIN game_summaries s ON s.id = g.id').toArray()
      .map((r) => ({ id: r.id, savedAt: r.saved_at, ...(r.deleted_at ? { deletedAt: r.deleted_at } : {}), ...summaryEnded(r.json) }))
    const rows = this.sql.exec<{ id: string; updated_at: number }>('SELECT id, updated_at FROM recaps').toArray()
    const recaps = rows.map((r) => r.id)
    const local = {
      games: (Array.isArray(req?.games) ? req.games : []).filter((g) => typeof g?.id === 'string' && typeof g.savedAt === 'number').slice(0, 5000)
        .map((g) => ({ id: g.id, savedAt: g.savedAt, ...(typeof g.ended === 'boolean' ? { ended: g.ended } : {}) })),
      recaps: (Array.isArray(req?.recaps) ? req.recaps : []).filter((id) => typeof id === 'string').slice(0, 5000),
    }
    const plan = planSync(local, { games, recaps })
    // 复盘在别的设备上重新生成过：网页带着自己那份是什么时候的（recapAt），比云端的旧就再下载一次。
    // 旧版网页不带；第一次带的时候还不知道，先告诉它云端现在的时间
    const known = req?.recapAt && typeof req.recapAt === 'object' ? req.recapAt : null
    if (!known) return plan
    const mine = new Set(local.recaps)
    plan.recapPull.push(...rows.filter((r) => mine.has(r.id) && typeof known[r.id] === 'number' && known[r.id] < r.updated_at).map((r) => r.id))
    return { ...plan, recapAt: Object.fromEntries(rows.map((r) => [r.id, r.updated_at])) }
  }

  /** 存一局：body 是 { savedAt, data }（data 是存档的 JSON 文本） */
  async putGame(id: string, savedAt: number, data: string, force = false): Promise<Result<{ ok: true }>> {
    // 云端这局已经结束了，传上来的却没结束：多半是停在半路的旧页面醒来存了一次，不收（旧版网页不带 ended，规则只能在这里挡）
    if (!force && !savedWinner(data)) {
      const row = this.sql.exec<{ json: string | null }>('SELECT s.json AS json FROM games g JOIN game_summaries s ON s.id = g.id WHERE g.id = ? AND g.deleted_at IS NULL', id).toArray()[0]
      if (row && summaryEnded(row.json).ended) return { error: '这一局在别的设备上已经结束了，这台设备上的是结束前的旧版本，没有同步' }
    }
    const blob = await gzip(data)
    if (blob.byteLength > MAX_BLOB) return { error: '这一局的存档太大了，没有同步' }
    this.keepVersion(id)
    this.sql.exec('INSERT OR REPLACE INTO games (id, saved_at, deleted_at, data) VALUES (?, ?, NULL, ?)', id, savedAt, blob)
    this.summarize(id, savedAt, data)
    return { ok: true }
  }

  /** 换掉存档之前把旧的那份留下（每局最多 GAME_VERSIONS 份，VERSION_DAYS 天后删） */
  private keepVersion(id: string) {
    const now = Date.now()
    const old = this.sql.exec<{ saved_at: number; data: ArrayBuffer | null }>('SELECT saved_at, data FROM games WHERE id = ? AND deleted_at IS NULL', id).toArray()[0]
    if (old?.data) this.sql.exec('INSERT INTO game_versions (id, saved_at, replaced_at, data) VALUES (?, ?, ?, ?)', id, old.saved_at, now, old.data)
    this.sql.exec('DELETE FROM game_versions WHERE replaced_at < ?', now - VERSION_DAYS * 86_400_000)
    this.sql.exec('DELETE FROM game_versions WHERE id = ? AND n NOT IN (SELECT n FROM game_versions WHERE id = ? ORDER BY n DESC LIMIT ?)', id, id, GAME_VERSIONS)
  }

  /** 这一局留着的旧版本，新的在前（管理接口用）：n 拿来取整份 */
  async gameVersions(id: string): Promise<{ n: number; savedAt: number; replacedAt: number; winner?: string; logs: number }[]> {
    const rows = this.sql.exec<{ n: number; saved_at: number; replaced_at: number; data: ArrayBuffer }>('SELECT n, saved_at, replaced_at, data FROM game_versions WHERE id = ? ORDER BY n DESC', id).toArray()
    const out = []
    for (const r of rows) {
      let winner: string | undefined
      let logs = 0
      try {
        const g = JSON.parse(await gunzip(r.data)) as { winner?: string; allLogs?: unknown[] }
        winner = g.winner || undefined
        logs = Array.isArray(g.allLogs) ? g.allLogs.length : 0
      } catch { /* 坏了就只列时间 */ }
      out.push({ n: r.n, savedAt: r.saved_at, replacedAt: r.replaced_at, ...(winner ? { winner } : {}), logs })
    }
    return out
  }

  async gameVersion(id: string, n: number): Promise<{ savedAt: number; data: string } | null> {
    const row = this.sql.exec<{ saved_at: number; data: ArrayBuffer }>('SELECT saved_at, data FROM game_versions WHERE id = ? AND n = ?', id, n).toArray()[0]
    return row ? { savedAt: row.saved_at, data: await gunzip(row.data) } : null
  }

  async getGame(id: string): Promise<{ savedAt: number; data: string } | null> {
    const row = this.sql.exec<{ saved_at: number; data: ArrayBuffer | null }>('SELECT saved_at, data FROM games WHERE id = ? AND deleted_at IS NULL', id).toArray()[0]
    if (!row?.data) return null
    return { savedAt: row.saved_at, data: await gunzip(row.data) }
  }

  /** 删一局：内容删掉，留下删除时间，别的设备同步时跟着删。at 以后别的设备又存过的不删，返回 false */
  async deleteGame(id: string, at?: number): Promise<boolean> {
    if (at !== undefined && this.sql.exec('SELECT id FROM games WHERE id = ? AND deleted_at IS NULL AND saved_at > ?', id, at).toArray().length) return false
    this.keepVersion(id) // 删错了也能找回
    this.sql.exec('INSERT OR REPLACE INTO games (id, saved_at, deleted_at, data) VALUES (?, 0, ?, NULL)', id, Date.now())
    this.sql.exec('DELETE FROM recaps WHERE id = ?', id)
    this.sql.exec('DELETE FROM game_summaries WHERE id = ?', id)
    this.sql.exec('DELETE FROM hidden_games WHERE id = ?', id)
    return true
  }

  /** 说书人战绩里不计入（或者恢复计入）这一局 */
  async setHostedHidden(id: string, hidden: boolean): Promise<void> {
    if (hidden) this.sql.exec('INSERT OR REPLACE INTO hidden_games (id) VALUES (?)', id)
    else this.sql.exec('DELETE FROM hidden_games WHERE id = ?', id)
  }

  private summarize(id: string, savedAt: number, data: string) {
    let summary: HostedGame | null = null
    try { summary = hostedSummary(id, savedAt, JSON.parse(data)) } catch { /* 存档坏了 */ }
    // 算不出来也存一条空的，免得每次都重新解压
    this.sql.exec('INSERT OR REPLACE INTO game_summaries (id, json) VALUES (?, ?)', id, JSON.stringify(summary))
  }

  /** 说书人带的局（同步上来的存档）：以前同步的没有摘要、或者是旧版本的摘要，这时补算 */
  async hosted(): Promise<HostedGame[]> {
    const rows = this.sql.exec<{ id: string; saved_at: number; data: ArrayBuffer; json: string | null }>(
      'SELECT g.id AS id, g.saved_at AS saved_at, g.data AS data, s.json AS json FROM games g LEFT JOIN game_summaries s ON s.id = g.id WHERE g.deleted_at IS NULL AND g.data IS NOT NULL',
    ).toArray()
    const stale = (json: string | null) => {
      if (json === null) return true
      const s = JSON.parse(json) as HostedGame | null
      return !!s && (s.v ?? 1) < HOSTED_VERSION
    }
    for (const g of rows) if (stale(g.json)) this.summarize(g.id, g.saved_at, await gunzip(g.data))
    const hidden = new Set(this.sql.exec<{ id: string }>('SELECT id FROM hidden_games').toArray().map((r) => r.id))
    return this.sql.exec<{ json: string }>(
      'SELECT s.json AS json FROM game_summaries s JOIN games g ON g.id = s.id WHERE g.deleted_at IS NULL ORDER BY g.saved_at DESC',
    ).toArray().map((r) => JSON.parse(r.json) as HostedGame | null).filter((x): x is HostedGame => !!x)
      .map((g) => (hidden.has(g.id) ? { ...g, hidden: true } : g)).sort((x, y) => y.savedAt - x.savedAt)
  }

  async putRecap(id: string, data: string): Promise<Result<{ ok: true; at: number }>> {
    const blob = await gzip(data)
    if (blob.byteLength > MAX_BLOB) return { error: '复盘太大了，没有同步' }
    const at = Date.now()
    this.sql.exec('INSERT OR REPLACE INTO recaps (id, updated_at, data) VALUES (?, ?, ?)', id, at, blob)
    return { ok: true, at }
  }

  async getRecap(id: string): Promise<string | null> {
    const row = this.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM recaps WHERE id = ?', id).toArray()[0]
    return row ? gunzip(row.data) : null
  }

  /**
   * 记一条战绩：同一局再记（比如 AI 复盘好了说书人又传一次）就更新，结束时间用第一次的。
   * final 是这一局精简过的复盘（FinalInfo 的 JSON），一起存下，以后在战绩里点开看
   */
  async recordPlay(p: PlayRecord, final?: string): Promise<void> {
    const old = this.sql.exec<{ ended_at: number }>('SELECT ended_at FROM plays WHERE game_id = ?', p.gameId).toArray()[0]
    const { detail: _, ...rest } = p
    const rec = { ...rest, endedAt: old?.ended_at ?? p.endedAt }
    this.sql.exec('INSERT OR REPLACE INTO plays (game_id, ended_at, json) VALUES (?, ?, ?)', p.gameId, rec.endedAt, JSON.stringify(rec))
    if (final) {
      const blob = await gzip(final)
      if (blob.byteLength <= MAX_BLOB) this.sql.exec('INSERT OR REPLACE INTO play_details (game_id, data) VALUES (?, ?)', p.gameId, blob)
    }
  }

  /** 战绩列表；detail 表示这一局存了完整复盘，可以点开 */
  async plays(): Promise<PlayRecord[]> {
    const rows = this.sql.exec<{ json: string; has: number }>(
      'SELECT p.json AS json, d.game_id IS NOT NULL AS has FROM plays p LEFT JOIN play_details d ON d.game_id = p.game_id ORDER BY p.ended_at DESC LIMIT 2000',
    ).toArray()
    const out: PlayRecord[] = []
    for (const r of rows) {
      let p = JSON.parse(r.json) as PlayRecord
      // 以前记的没有个人表现、MVP，或者是旧版本算的：存了复盘的话从复盘里重算，存回去
      if ((p.perf?.v ?? 1) < PERF_VERSION && r.has) {
        const detail = await this.playDetail(p.gameId)
        try {
          const final = JSON.parse(detail ?? 'null') as FinalInfo | null
          if (final) {
            // 精简过的复盘没有时间戳，算不出时长：用以前记的
            // 真实身份记成了“善良”“邪恶”的（2026-12-22 修的），换回手上那张牌，存下的复盘也改
            const roles = realRoles(final.game, final.roles)
            if (roles !== final.roles) {
              const mine = roles?.[p.seat]
              if (mine && final.roles?.[p.seat] !== mine) {
                const { team: _t, icon: _i, ...rest } = p
                const icon = playIcon(mine.icon)
                p = { ...rest, role: mine.name.slice(0, 30), ...(mine.team ? { team: mine.team } : {}), ...(icon ? { icon } : {}) }
              }
              final.roles = roles
              this.sql.exec('UPDATE play_details SET data = ? WHERE game_id = ?', await gzip(JSON.stringify(final)), p.gameId)
            }
            const perf = seatPerf(final.game, p.seat, final.roles)
            if (!perf.minutes && p.perf?.minutes) perf.minutes = p.perf.minutes
            p = { ...p, perf, mvp: mvpOf(final.recap, p.seat) }
            // 玩家评选 MVP 一共几个人投（复盘里存了票数的才有）
            const counts = (final as { mvp?: { counts?: unknown } }).mvp?.counts
            if (p.peerMvp !== undefined && p.peerVoters === undefined && Array.isArray(counts)) {
              p.peerVoters = counts.reduce((a: number, b) => a + (typeof b === 'number' ? b : 0), 0)
            }
            this.sql.exec('UPDATE plays SET json = ? WHERE game_id = ?', JSON.stringify(p), p.gameId)
          }
        } catch { /* 复盘坏了就不补 */ }
      }
      // hidden：以前玩家能设“不计入战绩”（2026-12-06 去掉了），设过的照样算
      const { hidden: _, ...shown } = p as PlayRecord & { hidden?: boolean }
      out.push({ ...shown, detail: !!r.has })
    }
    return out
  }

  /** 一局的复盘（精简过的 FinalInfo 的 JSON 文本） */
  async playDetail(gameId: string): Promise<string | null> {
    const row = this.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM play_details WHERE game_id = ?', gameId).toArray()[0]
    return row ? gunzip(row.data) : null
  }

  /** 战绩里这一局我坐几号（从 0 开始）；没有这一局是 null */
  async playSeat(gameId: string): Promise<number | null> {
    const row = this.sql.exec<{ json: string }>('SELECT json FROM plays WHERE game_id = ?', gameId).toArray()[0]
    if (!row) return null
    const seat = (JSON.parse(row.json) as PlayRecord).seat
    return typeof seat === 'number' && seat >= 0 ? seat : null
  }

  /** 定时任务：旧版本算的战绩表现、说书人摘要先在后台重算存好，免得玩家打开账号页时才算（PERF_VERSION、HOSTED_VERSION 加一后） */
  async warm(): Promise<void> {
    await this.plays()
    await this.hosted()
  }

  /** 备份：这个用户的全部数据（存档、复盘、战绩），压缩好的 JSON */
  async exportGz(): Promise<ArrayBuffer> {
    return gzip(JSON.stringify(dumpTables(this.sql, USER_TABLES)))
  }

  /** 从备份恢复：整个换成备份里的（管理接口用） */
  async importGz(buf: ArrayBuffer): Promise<void> {
    const dump = JSON.parse(await gunzip(buf)) as Dump
    this.ctx.storage.transactionSync(() => loadTables(this.sql, Object.fromEntries(USER_TABLES.map((t) => [t, dump[t] ?? []]))))
  }

  /** 这一局我按现在的规则新达成的成就和座位（说书人结算页的成就统计用）；战绩里没有这一局是 null */
  async endNotes(gameId: string, tz: number | null = null): Promise<{ seat: number; notes: AchievementNote[] } | null> {
    const seat = await this.playSeat(gameId)
    if (seat === null) return null
    const hosted = (await this.hosted()).filter((g) => !g.hidden)
    const plays = await this.plays()
    // 早鸟、夜猫子这类按那桌的本地时间算（tz：说书人设备的时差，分钟）
    return { seat, notes: withTimezone(tz, () => toNotes(gameAchievements(plays, hosted, gameId))) }
  }

  /** 存着的战绩原样拿出来（不重算，管理接口用） */
  async rawPlays(): Promise<PlayRecord[]> {
    return this.sql.exec<{ json: string }>('SELECT json FROM plays').toArray().map((r) => JSON.parse(r.json) as PlayRecord)
  }

  /** 管理接口改正一局：战绩和复盘整个换掉（结束时间、不计入照旧） */
  async replacePlay(p: PlayRecord, final: string): Promise<void> {
    const old = this.sql.exec<{ ended_at: number }>('SELECT ended_at FROM plays WHERE game_id = ?', p.gameId).toArray()[0]
    if (!old) return
    const { detail: _, ...rec } = p
    this.sql.exec('UPDATE plays SET json = ? WHERE game_id = ?', JSON.stringify({ ...rec, endedAt: old.ended_at }), p.gameId)
    const blob = await gzip(final)
    if (blob.byteLength <= MAX_BLOB) this.sql.exec('INSERT OR REPLACE INTO play_details (game_id, data) VALUES (?, ?)', p.gameId, blob)
  }

  /** 管理接口把一局换个编号（同一个编号记了两局时分开）；新编号已经有了就不动，返回 false */
  async movePlay(gameId: string, to: string): Promise<boolean> {
    if (this.sql.exec('SELECT 1 FROM plays WHERE game_id = ?', to).toArray().length) return false
    const row = this.sql.exec<{ json: string }>('SELECT json FROM plays WHERE game_id = ?', gameId).toArray()[0]
    if (!row) return true
    this.sql.exec('UPDATE plays SET game_id = ?, json = ? WHERE game_id = ?', to, JSON.stringify({ ...(JSON.parse(row.json) as PlayRecord), gameId: to }), gameId)
    this.sql.exec('UPDATE play_details SET game_id = ? WHERE game_id = ?', to, gameId)
    return true
  }

  /** 管理接口删掉一局战绩和它的复盘 */
  async deletePlay(gameId: string): Promise<void> {
    this.sql.exec('DELETE FROM plays WHERE game_id = ?', gameId)
    this.sql.exec('DELETE FROM play_details WHERE game_id = ?', gameId)
  }

  /** 删除账号时把数据全删掉 */
  async wipe(): Promise<void> {
    await this.ctx.storage.deleteAll()
    // 表也一起删了：建回来，后面删账号那步要是出错，这个账号还能照常用、再删一次
    this.createTables()
  }
}
