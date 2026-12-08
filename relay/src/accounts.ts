// 账号和数据：用 Google 账号登录，说书人的存档同步，玩家的战绩。
// - Accounts：全站一个，存用户（Google 账号的固定编号对应哪个用户）和登录口令（只存哈希）
// - UserData：每个用户一个，存他的存档、AI 复盘、战绩
// 都是 SQLite 版的 Durable Object，不用另开数据库。Google 的 ID token 在 accountRoutes.ts 里验证（google.ts）
import { DurableObject } from 'cloudflare:workers'
import { planSync } from '../../web/src/net/accountSync'
import type { AccountUser, AchievementNote, AuthResult, FinalInfo, HostedGame, PlayRecord, SyncPlan, SyncRequest } from '../../web/src/net/protocol'
import { HOSTED_VERSION, PERF_VERSION, hostedSummary, mvpOf, seatPerf } from '../../web/src/net/playMetrics'

/** 一局存档压缩后最大多少（Durable Object 的一行最多 2MB） */
const MAX_BLOB = 1_900_000

export type Result<T> = T | { error: string }

/** 玩家手机上算好的“这局新达成的成就”：只留认得的字段，最多 60 个（房间里结束时发来的、之后按新规则重算传上来的都用它） */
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
 * 用户名：2 到 20 个字，中文、字母、数字、下划线、点、减号都行。只是显示用的名字（登录靠 Google），可以和别人重复。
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

async function gzip(text: string): Promise<ArrayBuffer> {
  return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
}
async function gunzip(buf: ArrayBuffer): Promise<string> {
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
}

// pass、recovery 两列是以前用户名加密码登录时留下的（表结构改不了），现在都是空的；name_key 现在存用户 id
type UserRow = { id: string; name: string; name_key: string; google_sub: string | null; created_at: number; hide_stats?: number | null }
const toUser = (r: UserRow): AccountUser => ({ id: r.id, username: r.name, createdAt: r.created_at, ...(r.hide_stats ? { hideStats: true } : {}) })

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
    // 每局每个座位新达成的成就：玩家手机按现在的规则重算后传上来（改了算法以前的局也跟着变），说书人结算页的成就统计用它换掉结束时的快照
    sql.exec(`CREATE TABLE IF NOT EXISTS end_notes (game_id TEXT NOT NULL, seat INTEGER NOT NULL, user_id TEXT NOT NULL, json TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (game_id, seat))`)
    sql.exec('CREATE INDEX IF NOT EXISTS end_notes_user ON end_notes(user_id)')
  }

  private get sql() { return this.ctx.storage.sql }

  private async newSession(user: UserRow): Promise<string> {
    const token = randomToken()
    const now = Date.now()
    this.sql.exec('INSERT INTO sessions (hash, user_id, created_at, used_at) VALUES (?, ?, ?, ?)', await sha256(token), user.id, now, now)
    return token
  }

  /** 用 Google 账号登录（google.ts 已经验证过）：第一次登录就新建账号，newUser 为 true */
  async googleLogin(sub: string, googleName: string): Promise<AuthResult & { newUser: boolean }> {
    let row = this.sql.exec<UserRow>('SELECT id, name, name_key, google_sub, created_at, hide_stats FROM users WHERE google_sub = ?', sub).toArray()[0] as UserRow | undefined
    const newUser = !row
    if (!row) {
      const id = crypto.randomUUID()
      row = { id, name: nameFromGoogle(googleName), name_key: id, google_sub: sub, created_at: Date.now() }
      this.sql.exec('INSERT INTO users (id, name, name_key, pass, recovery, created_at, google_sub) VALUES (?, ?, ?, \'\', \'\', ?, ?)', row.id, row.name, row.name_key, row.created_at, sub)
    }
    return { token: await this.newSession(row), user: toUser(row), newUser }
  }

  /** 看登录口令对不对，对的话返回是谁 */
  async verify(token: string): Promise<AccountUser | null> {
    if (!token) return null
    const hash = await sha256(token)
    const row = this.sql.exec<UserRow>('SELECT users.id, users.name, users.name_key, users.google_sub, users.created_at, users.hide_stats FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.hash = ?', hash).toArray()[0] as UserRow | undefined
    if (!row) return null
    this.sql.exec('UPDATE sessions SET used_at = ? WHERE hash = ?', Date.now(), hash)
    return toUser(row)
  }

  async logout(token: string): Promise<void> {
    if (token) this.sql.exec('DELETE FROM sessions WHERE hash = ?', await sha256(token))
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

  /** 隐藏或显示自己的战绩 */
  async setHideStats(token: string, hide: boolean): Promise<Result<AccountUser>> {
    const user = await this.verify(token)
    if (!user) return { error: '请重新登录' }
    this.sql.exec('UPDATE users SET hide_stats = ? WHERE id = ?', hide ? 1 : null, user.id)
    const { hideStats: _, ...rest } = user
    return hide ? { ...rest, hideStats: true } : rest
  }

  /** 按账号编号查现在的用户名（战绩里“常一起玩的人”显示用）；删了账号的查不到 */
  async usernames(ids: string[]): Promise<Record<string, string>> {
    const out: Record<string, string> = {}
    const list = [...new Set(ids.filter((id) => typeof id === 'string'))].slice(0, 500)
    for (let i = 0; i < list.length; i += 50) {
      const part = list.slice(i, i + 50)
      for (const r of this.sql.exec<{ id: string; name: string }>(`SELECT id, name FROM users WHERE id IN (${part.map(() => '?').join(',')})`, ...part).toArray()) out[r.id] = r.name
    }
    return out
  }

  /** 存下一局里我那个座位新达成的成就（重算的）；notes 是 null 就删掉（隐藏了战绩） */
  async setEndNotes(gameId: string, seat: number, userId: string, notes: AchievementNote[] | null): Promise<void> {
    if (!notes) { this.sql.exec('DELETE FROM end_notes WHERE game_id = ? AND user_id = ?', gameId, userId); return }
    this.sql.exec('INSERT OR REPLACE INTO end_notes (game_id, seat, user_id, json, updated_at) VALUES (?, ?, ?, ?, ?)', gameId, seat, userId, JSON.stringify(notes), Date.now())
  }

  /** 一局里各座位重算过的成就（隐藏了战绩、删了账号的不给） */
  async endNotes(gameId: string): Promise<Record<number, AchievementNote[]>> {
    const out: Record<number, AchievementNote[]> = {}
    const rows = this.sql.exec<{ seat: number; json: string }>('SELECT end_notes.seat, end_notes.json FROM end_notes JOIN users ON users.id = end_notes.user_id WHERE end_notes.game_id = ? AND users.hide_stats IS NULL', gameId).toArray()
    for (const r of rows) out[r.seat] = JSON.parse(r.json) as AchievementNote[]
    return out
  }

  /** 所有账号（管理接口找某一局记在了谁身上，见 admin.ts） */
  async allUsers(): Promise<{ id: string; name: string }[]> {
    return this.sql.exec<{ id: string; name: string }>('SELECT id, name FROM users').toArray()
  }

  /** 删除账号（登录口令就是确认）。返回用户 id，好让调用的地方把他的数据也删掉 */
  async deleteUser(token: string): Promise<Result<{ id: string }>> {
    const user = await this.verify(token)
    if (!user) return { error: '请重新登录' }
    this.sql.exec('DELETE FROM sessions WHERE user_id = ?', user.id)
    this.sql.exec('DELETE FROM end_notes WHERE user_id = ?', user.id)
    this.sql.exec('DELETE FROM users WHERE id = ?', user.id)
    return { id: user.id }
  }
}

type GameRow = { id: string; saved_at: number; deleted_at: number | null }

export class UserData extends DurableObject<object> {
  constructor(ctx: DurableObjectState, env: object) {
    super(ctx, env)
    const sql = ctx.storage.sql
    sql.exec(`CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, saved_at INTEGER NOT NULL, deleted_at INTEGER, data BLOB)`)
    sql.exec(`CREATE TABLE IF NOT EXISTS recaps (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, data BLOB NOT NULL)`)
    sql.exec(`CREATE TABLE IF NOT EXISTS plays (game_id TEXT PRIMARY KEY, ended_at INTEGER NOT NULL, json TEXT NOT NULL)`)
    // 每局的复盘（精简过的存档加 AI 复盘，见 web/src/net/playDetail.ts），点开战绩里的一局时看
    sql.exec(`CREATE TABLE IF NOT EXISTS play_details (game_id TEXT PRIMARY KEY, data BLOB NOT NULL)`)
    // 说书人同步上来的每一局的摘要（net/playMetrics.ts 的 hostedSummary），“说书人战绩”用，不用每次解压整个存档
    sql.exec(`CREATE TABLE IF NOT EXISTS game_summaries (id TEXT PRIMARY KEY, json TEXT NOT NULL)`)
    // 说书人设成“不计入战绩”的存档（比如别人发来查问题的），存档照样同步
    sql.exec(`CREATE TABLE IF NOT EXISTS hidden_games (id TEXT PRIMARY KEY)`)
  }

  private get sql() { return this.ctx.storage.sql }

  async plan(req: SyncRequest): Promise<SyncPlan> {
    const games = this.sql.exec<GameRow>('SELECT id, saved_at, deleted_at FROM games').toArray()
      .map((r) => ({ id: r.id, savedAt: r.saved_at, ...(r.deleted_at ? { deletedAt: r.deleted_at } : {}) }))
    const recaps = this.sql.exec<{ id: string }>('SELECT id FROM recaps').toArray().map((r) => r.id)
    const local = {
      games: (Array.isArray(req?.games) ? req.games : []).filter((g) => typeof g?.id === 'string' && typeof g.savedAt === 'number').slice(0, 5000),
      recaps: (Array.isArray(req?.recaps) ? req.recaps : []).filter((id) => typeof id === 'string').slice(0, 5000),
    }
    return planSync(local, { games, recaps })
  }

  /** 存一局：body 是 { savedAt, data }（data 是存档的 JSON 文本） */
  async putGame(id: string, savedAt: number, data: string): Promise<Result<{ ok: true }>> {
    const blob = await gzip(data)
    if (blob.byteLength > MAX_BLOB) return { error: '这一局的存档太大了，没有同步' }
    this.sql.exec('INSERT OR REPLACE INTO games (id, saved_at, deleted_at, data) VALUES (?, ?, NULL, ?)', id, savedAt, blob)
    this.summarize(id, savedAt, data)
    return { ok: true }
  }

  async getGame(id: string): Promise<{ savedAt: number; data: string } | null> {
    const row = this.sql.exec<{ saved_at: number; data: ArrayBuffer | null }>('SELECT saved_at, data FROM games WHERE id = ? AND deleted_at IS NULL', id).toArray()[0]
    if (!row?.data) return null
    return { savedAt: row.saved_at, data: await gunzip(row.data) }
  }

  /** 删一局：内容删掉，留下删除时间，别的设备同步时跟着删 */
  async deleteGame(id: string): Promise<void> {
    this.sql.exec('INSERT OR REPLACE INTO games (id, saved_at, deleted_at, data) VALUES (?, 0, ?, NULL)', id, Date.now())
    this.sql.exec('DELETE FROM recaps WHERE id = ?', id)
    this.sql.exec('DELETE FROM game_summaries WHERE id = ?', id)
    this.sql.exec('DELETE FROM hidden_games WHERE id = ?', id)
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
      .map((g) => (hidden.has(g.id) ? { ...g, hidden: true } : g))
  }

  async putRecap(id: string, data: string): Promise<Result<{ ok: true }>> {
    const blob = await gzip(data)
    if (blob.byteLength > MAX_BLOB) return { error: '复盘太大了，没有同步' }
    this.sql.exec('INSERT OR REPLACE INTO recaps (id, updated_at, data) VALUES (?, ?, ?)', id, Date.now(), blob)
    return { ok: true }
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
  }
}
