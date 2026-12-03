// 账号和数据：用户名加密码登录，说书人的存档同步，玩家的战绩。
// - Accounts：全站一个，存用户、登录口令（只存哈希）、登录失败次数
// - UserData：每个用户一个，存他的存档、AI 复盘、战绩
// 都是 SQLite 版的 Durable Object，不用另开数据库
import { DurableObject } from 'cloudflare:workers'
import { planSync } from '../../web/src/net/accountSync'
import type { AccountUser, AuthResult, PlayRecord, SyncPlan, SyncRequest } from '../../web/src/net/protocol'

/** 密码哈希的迭代次数（PBKDF2-SHA256） */
const ITERATIONS = 100_000
/** 连续输错这么多次，这个用户名锁一会儿 */
const MAX_FAILS = 8
const LOCK_MS = 10 * 60 * 1000
/** 一局存档压缩后最大多少（Durable Object 的一行最多 2MB） */
const MAX_BLOB = 1_900_000

const RECOVERY_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

export type Result<T> = T | { error: string }

const enc = new TextEncoder()
const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')

async function sha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(text)))
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256))
}

/** 存起来的格式：pbkdf2$迭代次数$盐$哈希 */
async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(await pbkdf2(password, salt, ITERATIONS))}`
}

async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [kind, iter, salt, hash] = stored.split('$')
  if (kind !== 'pbkdf2') return false
  const got = b64(await pbkdf2(password, unb64(salt), Number(iter)))
  // 长度固定，逐位比较，不提前返回
  let diff = got.length ^ hash.length
  for (let i = 0; i < Math.min(got.length, hash.length); i++) diff |= got.charCodeAt(i) ^ hash.charCodeAt(i)
  return diff === 0
}

function randomToken(): string {
  return b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** 恢复码：16 位，四个一组，去掉了容易看错的字符 */
function recoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const s = Array.from(bytes, (b) => RECOVERY_CHARS[b % RECOVERY_CHARS.length]).join('')
  return s.match(/.{4}/g)!.join('-')
}
const normalizeRecovery = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, '')

/** 用户名：2 到 20 个字，中文、字母、数字、下划线、点、减号都行；不分大小写 */
export function usernameKey(name: string): string { return name.normalize('NFKC').trim().toLowerCase() }
export function checkUsername(name: string): string | null {
  const n = name.normalize('NFKC').trim()
  if (n.length < 2 || n.length > 20) return '用户名要 2 到 20 个字'
  if (!/^[\p{L}\p{N}_.-]+$/u.test(n)) return '用户名只能用中文、字母、数字和 _ . -'
  return null
}
export function checkPasswordRule(p: string): string | null {
  if (typeof p !== 'string' || p.length < 6) return '密码至少 6 位'
  if (p.length > 200) return '密码太长了'
  return null
}

async function gzip(text: string): Promise<ArrayBuffer> {
  return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
}
async function gunzip(buf: ArrayBuffer): Promise<string> {
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
}

type UserRow = { id: string; name: string; name_key: string; pass: string; recovery: string; created_at: number }
const toUser = (r: UserRow): AccountUser => ({ id: r.id, username: r.name, createdAt: r.created_at })

export class Accounts extends DurableObject<object> {
  constructor(ctx: DurableObjectState, env: object) {
    super(ctx, env)
    const sql = ctx.storage.sql
    sql.exec(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, pass TEXT NOT NULL, recovery TEXT NOT NULL, created_at INTEGER NOT NULL)`)
    sql.exec(`CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, used_at INTEGER NOT NULL)`)
    sql.exec(`CREATE TABLE IF NOT EXISTS fails (name_key TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL)`)
  }

  private get sql() { return this.ctx.storage.sql }

  private userByKey(key: string): UserRow | null {
    return (this.sql.exec<UserRow>('SELECT * FROM users WHERE name_key = ?', key).toArray()[0] as UserRow | undefined) ?? null
  }

  private async newSession(user: UserRow): Promise<string> {
    const token = randomToken()
    const now = Date.now()
    this.sql.exec('INSERT INTO sessions (hash, user_id, created_at, used_at) VALUES (?, ?, ?, ?)', await sha256(token), user.id, now, now)
    return token
  }

  private locked(key: string): boolean {
    const row = this.sql.exec<{ count: number; until: number }>('SELECT count, until FROM fails WHERE name_key = ?', key).toArray()[0]
    return !!row && row.count >= MAX_FAILS && row.until > Date.now()
  }
  private fail(key: string) {
    const row = this.sql.exec<{ count: number; until: number }>('SELECT count, until FROM fails WHERE name_key = ?', key).toArray()[0]
    const count = row && row.until > Date.now() ? row.count + 1 : 1
    this.sql.exec('INSERT OR REPLACE INTO fails (name_key, count, until) VALUES (?, ?, ?)', key, count, Date.now() + LOCK_MS)
  }

  async register(username: string, password: string): Promise<Result<AuthResult>> {
    const bad = checkUsername(String(username ?? '')) ?? checkPasswordRule(password)
    if (bad) return { error: bad }
    const name = username.normalize('NFKC').trim()
    const key = usernameKey(name)
    if (this.userByKey(key)) return { error: '这个用户名已经有人用了' }
    const code = recoveryCode()
    const row: UserRow = { id: crypto.randomUUID(), name, name_key: key, pass: await hashPassword(password), recovery: await sha256(normalizeRecovery(code)), created_at: Date.now() }
    this.sql.exec('INSERT INTO users (id, name, name_key, pass, recovery, created_at) VALUES (?, ?, ?, ?, ?, ?)', row.id, row.name, row.name_key, row.pass, row.recovery, row.created_at)
    return { token: await this.newSession(row), user: toUser(row), recoveryCode: code }
  }

  async login(username: string, password: string): Promise<Result<AuthResult>> {
    const key = usernameKey(String(username ?? ''))
    if (this.locked(key)) return { error: '输错太多次了，请过 10 分钟再试' }
    const row = this.userByKey(key)
    if (!row || !(await checkPassword(String(password ?? ''), row.pass))) {
      this.fail(key)
      return { error: '用户名或密码不对' }
    }
    this.sql.exec('DELETE FROM fails WHERE name_key = ?', key)
    return { token: await this.newSession(row), user: toUser(row) }
  }

  /** 忘了密码：用注册时给的恢复码重设，同时换一个新的恢复码，其他设备都要重新登录 */
  async reset(username: string, code: string, password: string): Promise<Result<AuthResult>> {
    const bad = checkPasswordRule(password)
    if (bad) return { error: bad }
    const key = usernameKey(String(username ?? ''))
    if (this.locked(key)) return { error: '输错太多次了，请过 10 分钟再试' }
    const row = this.userByKey(key)
    if (!row || (await sha256(normalizeRecovery(String(code ?? '')))) !== row.recovery) {
      this.fail(key)
      return { error: '用户名或恢复码不对' }
    }
    const next = recoveryCode()
    row.pass = await hashPassword(password)
    row.recovery = await sha256(normalizeRecovery(next))
    this.sql.exec('UPDATE users SET pass = ?, recovery = ? WHERE id = ?', row.pass, row.recovery, row.id)
    this.sql.exec('DELETE FROM sessions WHERE user_id = ?', row.id)
    this.sql.exec('DELETE FROM fails WHERE name_key = ?', key)
    return { token: await this.newSession(row), user: toUser(row), recoveryCode: next }
  }

  /** 看登录口令对不对，对的话返回是谁 */
  async verify(token: string): Promise<AccountUser | null> {
    if (!token) return null
    const hash = await sha256(token)
    const row = this.sql.exec<UserRow>('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.hash = ?', hash).toArray()[0] as UserRow | undefined
    if (!row) return null
    this.sql.exec('UPDATE sessions SET used_at = ? WHERE hash = ?', Date.now(), hash)
    return toUser(row)
  }

  async logout(token: string): Promise<void> {
    if (token) this.sql.exec('DELETE FROM sessions WHERE hash = ?', await sha256(token))
  }

  /** 改密码：要旧密码；其他设备上的登录都失效，这台设备换一个新的口令 */
  async changePassword(token: string, oldPassword: string, password: string): Promise<Result<AuthResult>> {
    const user = await this.verify(token)
    if (!user) return { error: '请重新登录' }
    const bad = checkPasswordRule(password)
    if (bad) return { error: bad }
    const row = this.sql.exec<UserRow>('SELECT * FROM users WHERE id = ?', user.id).toArray()[0] as UserRow
    if (!(await checkPassword(String(oldPassword ?? ''), row.pass))) return { error: '原来的密码不对' }
    row.pass = await hashPassword(password)
    this.sql.exec('UPDATE users SET pass = ? WHERE id = ?', row.pass, row.id)
    this.sql.exec('DELETE FROM sessions WHERE user_id = ?', row.id)
    return { token: await this.newSession(row), user }
  }

  /** 改用户名：不能和别人重复（只改大小写可以），登录口令不变 */
  async changeUsername(token: string, username: string): Promise<Result<AccountUser>> {
    const user = await this.verify(token)
    if (!user) return { error: '请重新登录' }
    const bad = checkUsername(String(username ?? ''))
    if (bad) return { error: bad }
    const name = username.normalize('NFKC').trim()
    const key = usernameKey(name)
    const owner = this.userByKey(key)
    if (owner && owner.id !== user.id) return { error: '这个用户名已经有人用了' }
    this.sql.exec('UPDATE users SET name = ?, name_key = ? WHERE id = ?', name, key, user.id)
    return { ...user, username: name }
  }

  /** 删除账号：要密码。返回用户 id，好让调用的地方把他的数据也删掉 */
  async deleteUser(token: string, password: string): Promise<Result<{ id: string }>> {
    const user = await this.verify(token)
    if (!user) return { error: '请重新登录' }
    const row = this.sql.exec<UserRow>('SELECT * FROM users WHERE id = ?', user.id).toArray()[0] as UserRow
    if (!(await checkPassword(String(password ?? ''), row.pass))) return { error: '密码不对' }
    this.sql.exec('DELETE FROM sessions WHERE user_id = ?', row.id)
    this.sql.exec('DELETE FROM users WHERE id = ?', row.id)
    return { id: row.id }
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

  /** 记一条战绩：同一局再记（比如 AI 复盘好了说书人又传一次）就更新，结束时间用第一次的 */
  async recordPlay(p: PlayRecord): Promise<void> {
    const old = this.sql.exec<{ ended_at: number }>('SELECT ended_at FROM plays WHERE game_id = ?', p.gameId).toArray()[0]
    const rec = { ...p, endedAt: old?.ended_at ?? p.endedAt }
    this.sql.exec('INSERT OR REPLACE INTO plays (game_id, ended_at, json) VALUES (?, ?, ?)', p.gameId, rec.endedAt, JSON.stringify(rec))
  }

  async plays(): Promise<PlayRecord[]> {
    return this.sql.exec<{ json: string }>('SELECT json FROM plays ORDER BY ended_at DESC LIMIT 2000').toArray().map((r) => JSON.parse(r.json) as PlayRecord)
  }

  /** 删除账号时把数据全删掉 */
  async wipe(): Promise<void> {
    await this.ctx.storage.deleteAll()
  }
}
