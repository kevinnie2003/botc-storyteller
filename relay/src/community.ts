// 社区：组局、分享对局、分享剧本、讨论、分享年度总结。全站一个 Durable Object，谁都能看，登录了才能发。
//   GET    /community?kind=&before=        一页帖子 {list, more}（不用登录）。kind 是 meet / game / script / talk / year，不写是全部；meet 只列还没开始的，按时间排
//   GET    /community/<id>                 一个帖子和回复（不用登录；带了口令才知道哪些是我的、看得到组局的联系方式）
//   GET    /me/community                   我发的帖子 {list, more: false}
//   POST   /me/community                   发帖（格式和检查在 web/src/game/community.ts）{id}
//   DELETE /me/community/<id>              删掉我的帖子
//   POST   /me/community/<id>/comments {text, re?}     回复，re 是回哪一条（楼中楼，都收在最外面那一条下面）
//   DELETE /me/community/<id>/comments/<n>        删掉我的回复（发帖的人能删自己帖子下面所有的回复）
//   POST   /me/community/<id>/join {on}    组局报名、取消报名
//   POST   /me/community/<id>/report {kind, text, n?}  举报帖子，n 是举报哪条回复。3 个人举报了先藏起来，等管理员看
//   POST   /me/community/<id>/friend {n?}  加发帖的人（n 是加哪条回复的人）为好友：发申请，对方同意才加上（accounts.ts 的 requestFriend）
//   GET    /me/community/admin             社区管理员的“待处理”：被举报的、封了的人、最近的管理记录（game/community.ts 的 ModView）
//   POST   /me/community/admin {action, target, reason}   管理员处理：审核通过、删掉、封禁、解封、置顶、取消置顶；站长还能设、撤管理员（MOD_ACTIONS）
//   GET    /admin/community                被举报的、藏起来的（tools/community/review.mjs）
//   POST   /admin/community {action, target}   和上面一样处理，用管理口令
//   GET    /admin/community/admins         站长和管理员；POST {id, on, role} 设、撤（账号编号，/admin/users 里找；role 是 owner 设成站长）
// 返回里一律不带账号编号：知道编号就能加好友、看到人在哪个房间
import { DurableObject } from 'cloudflare:workers'
import { cleanLine, cleanPost, cleanText, COMMUNITY_ROLES, MAX_COMMENT, MAX_PINS, MAX_REASON, MAX_REPORT, MOD_ACTIONS, POST_KINDS, REPORT_KINDS, type CommunityRole, type ModAction, type ModView, type PostAuthor, type PostComment, type PostDetail, type PostDraft, type PostSummary } from '../../web/src/game/community'
import type { AccountUser } from '../../web/src/net/protocol'
import type { Env } from './index'
import { dumpTables, gunzip, gzip, loadTables, type Accounts, type Result } from './accounts'
import { pushToUser } from './notify'

export const POSTS_PER_DAY = 10
const COMMENTS_PER_DAY = 100
/** 一分钟最多回几条 */
const COMMENTS_PER_MINUTE = 6
const MAX_POSTS = 20_000
const MAX_COMMENTS_PER_POST = 500
const PAGE = 20
/** 几个人举报了就先藏起来 */
const HIDE_AFTER = 3
const REPORTS_PER_DAY = 30
const DAY = 24 * 60 * 60 * 1000
/** 开始以后多久还算“没结束”，列表里还看得到、还能报名 */
const MEET_GRACE = 3 * 60 * 60 * 1000
/** 列表里正文给多少字 */
const PREVIEW = 160
/** 同一个帖子隔多久才再推送一次 */
const PUSH_GAP = 5 * 60 * 1000

type Row = { id: string; user_id: string; kind: string; title: string; text: string; data: string; contact: string; when_at: number | null; at: number; hidden: number; comments: number; joined: number; pinned: number }
/** 还没换成名字的：author 先放账号编号 */
type Raw<T> = Omit<T, 'author'> & { user: string }
type RawComment = Omit<Raw<PostComment>, 'to'> & { toUser?: string }
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12)
const COLS = 'p.id, p.user_id, p.kind, p.title, p.text, p.data, p.contact, p.when_at, p.at, p.hidden, (SELECT COUNT(*) FROM comments c WHERE c.post = p.id AND c.hidden = 0) AS comments, (SELECT COUNT(*) FROM joins j WHERE j.post = p.id) AS joined, (SELECT COUNT(*) FROM pins WHERE pins.post = p.id) AS pinned'
/** 管理记录留多少条 */
const MOD_LOG = 500
/** 管理口令（tools/community/review.mjs）做的，记录里的管理员 */
const BACKSTAGE = 'admin'
type RawView = { reported: Raw<ModView['reported'][number]>[]; bans: Raw<ModView['bans'][number]>[]; admins: Raw<ModView['admins'][number]>[]; owner?: true; log: (Omit<ModView['log'][number], 'admin' | 'author'> & { adminId: string; user: string })[] }
/** 删了谁的什么：推送告诉他 */
export type Removed = { user: string; title: string; comment: boolean; reason: string }
const GONE = { error: '这个帖子已经不在了' }

export class Community extends DurableObject<object> {
  constructor(ctx: DurableObjectState, env: object) {
    super(ctx, env)
    const sql = ctx.storage.sql
    // hidden：0 正常，1 举报的人多先藏起来。checked：管理员看过没问题，再举报也不自动藏
    sql.exec("CREATE TABLE IF NOT EXISTS posts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, data TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', when_at INTEGER, at INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL DEFAULT 0)")
    sql.exec('CREATE TABLE IF NOT EXISTS comments (n INTEGER PRIMARY KEY AUTOINCREMENT, post TEXT NOT NULL, user_id TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL DEFAULT 0, root INTEGER NOT NULL DEFAULT 0, re_user TEXT NOT NULL DEFAULT \'\')')
    sql.exec('CREATE TABLE IF NOT EXISTS joins (post TEXT NOT NULL, user_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (post, user_id))')
    // root：楼中楼收在哪一条下面，0 是直接回帖子；re_user：回的是楼里的谁（账号编号），直接回那一层的空着
    // target：帖子是编号，回复是 编号#第几条
    sql.exec('CREATE TABLE IF NOT EXISTS reports (target TEXT NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (target, user_id))')
    sql.exec('CREATE TABLE IF NOT EXISTS bans (user_id TEXT PRIMARY KEY, at INTEGER NOT NULL)')
    // 封禁的 key 是管理员解封用的编号（不给账号编号），reason 是封的时候写的原因
    const banCols = sql.exec<{ name: string }>('PRAGMA table_info(bans)').toArray().map((c) => c.name)
    if (!banCols.includes('key')) sql.exec('ALTER TABLE bans ADD COLUMN key TEXT')
    if (!banCols.includes('reason')) sql.exec("ALTER TABLE bans ADD COLUMN reason TEXT NOT NULL DEFAULT ''")
    // 社区管理员（用管理口令设，/admin/community/admins）、置顶的帖子、管理记录（删掉的内容也留一份，删错了能找回来）
    sql.exec('CREATE TABLE IF NOT EXISTS admins (user_id TEXT PRIMARY KEY, at INTEGER NOT NULL)')
    // role：owner 站长（能设、撤管理员），admin 管理员；key 是站长撤销时用的编号（不给账号编号）
    const adminCols = sql.exec<{ name: string }>('PRAGMA table_info(admins)').toArray().map((c) => c.name)
    if (!adminCols.includes('role')) sql.exec("ALTER TABLE admins ADD COLUMN role TEXT NOT NULL DEFAULT 'admin'")
    if (!adminCols.includes('key')) sql.exec('ALTER TABLE admins ADD COLUMN key TEXT')
    sql.exec('CREATE TABLE IF NOT EXISTS pins (post TEXT PRIMARY KEY, at INTEGER NOT NULL)')
    sql.exec("CREATE TABLE IF NOT EXISTS mod_log (n INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, admin_id TEXT NOT NULL, action TEXT NOT NULL, user_id TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '')")
    this.keyBans()
    sql.exec('CREATE INDEX IF NOT EXISTS posts_at ON posts(at)')
    sql.exec('CREATE INDEX IF NOT EXISTS posts_user ON posts(user_id)')
    sql.exec('CREATE INDEX IF NOT EXISTS comments_post ON comments(post)')
    sql.exec('CREATE INDEX IF NOT EXISTS comments_user ON comments(user_id, at)')
  }

  private get sql() { return this.ctx.storage.sql }
  /** 以前封的人没有解封用的编号，补上 */
  private keyBans() {
    this.sql.exec('UPDATE bans SET key = lower(hex(randomblob(6))) WHERE key IS NULL')
    this.sql.exec('UPDATE admins SET key = lower(hex(randomblob(6))) WHERE key IS NULL')
  }
  /** 站长、管理员，普通人是 undefined */
  roleOf(userId?: string): CommunityRole | undefined {
    const r = userId ? this.sql.exec<{ role: string }>('SELECT role FROM admins WHERE user_id = ?', userId).toArray()[0]?.role : undefined
    return COMMUNITY_ROLES.find((x) => x === r)
  }
  isAdmin(userId?: string): boolean { return !!this.roleOf(userId) }
  /** 帖子、回复的作者里谁是站长、管理员（名字旁边写上） */
  async rolesOf(ids: string[]): Promise<Record<string, CommunityRole>> {
    const set = new Set(ids)
    return Object.fromEntries(this.sql.exec<{ user_id: string; role: string }>('SELECT user_id, role FROM admins').toArray().filter((a) => set.has(a.user_id)).map((a) => [a.user_id, a.role === 'owner' ? 'owner' : 'admin']))
  }
  private pushed = new Map<string, number>()
  private count(from: string, ...args: SqlStorageValue[]): number { return this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${from}`, ...args).one().n }
  private row(id: string): Row | undefined { return this.sql.exec<Row>(`SELECT ${COLS} FROM posts p WHERE p.id = ?`, id).toArray()[0] }
  /** 看得到的帖子：藏起来的只有发帖的人自己和管理员看得到 */
  private visible(id: string, userId?: string): Row | undefined { const r = this.row(id); return r && (!r.hidden || r.user_id === userId || this.isAdmin(userId)) ? r : undefined }
  private banned(userId: string) { return this.count('bans WHERE user_id = ?', userId) > 0 }

  private summary(r: Row, full = false): Raw<PostSummary> {
    const more = JSON.parse(r.data) as Pick<PostDraft, 'meet' | 'game' | 'script' | 'year'>
    return { id: r.id, kind: r.kind as PostDraft['kind'], title: r.title, text: full || r.text.length <= PREVIEW ? r.text : `${r.text.slice(0, PREVIEW)}…`, ...more, at: r.at, user: r.user_id, comments: r.comments, joined: r.joined, ...(r.pinned ? { pinned: true as const } : {}), ...(r.hidden ? { hidden: true as const } : {}) }
  }

  async list(kind: string, before: number, viewer?: string, now = Date.now()): Promise<{ list: Raw<PostSummary>[]; more: boolean; admin?: true; owner?: true }> {
    // 组局按什么时候开排，近的在前；before 这时是上一页最后一局的时刻（同一时刻的会再给一遍，网页按编号去重）
    const rows = kind === 'meet'
      ? this.sql.exec<Row>(`SELECT ${COLS} FROM posts p WHERE p.hidden = 0 AND p.kind = 'meet' AND p.when_at >= ? ORDER BY p.when_at, p.at LIMIT ?`, Math.max(before, now - MEET_GRACE), PAGE + 1).toArray()
      : kind
        ? this.sql.exec<Row>(`SELECT ${COLS} FROM posts p WHERE p.hidden = 0 AND p.kind = ? AND p.at < ? ORDER BY p.at DESC LIMIT ?`, kind, before || now + DAY, PAGE + 1).toArray()
        : this.sql.exec<Row>(`SELECT ${COLS} FROM posts p WHERE p.hidden = 0 AND p.at < ? AND p.id NOT IN (SELECT post FROM pins) ORDER BY p.at DESC LIMIT ?`, before || now + DAY, PAGE + 1).toArray()
    // “全部”的第一页最上面是置顶的帖子，后面的页不再列
    const pinned = !kind && !before ? this.sql.exec<Row>(`SELECT ${COLS} FROM posts p JOIN pins ON pins.post = p.id WHERE p.hidden = 0 ORDER BY pins.at DESC`).toArray() : []
    return { list: [...pinned, ...rows.slice(0, PAGE)].map((r) => this.summary(r)), more: rows.length > PAGE, ...(this.isAdmin(viewer) ? { admin: true as const } : {}), ...(this.roleOf(viewer) === 'owner' ? { owner: true as const } : {}) }
  }

  async mine(userId: string): Promise<Raw<PostSummary>[]> {
    return this.sql.exec<Row>(`SELECT ${COLS} FROM posts p WHERE p.user_id = ? ORDER BY p.at DESC LIMIT 200`, userId).toArray().map((r) => this.summary(r))
  }

  async detail(id: string, userId?: string): Promise<(Raw<Omit<PostDetail, 'thread' | 'people'>> & { thread: RawComment[]; people?: string[] }) | null> {
    const r = this.visible(id, userId)
    if (!r) return null
    const admin = this.isAdmin(userId)
    const thread = this.sql.exec<{ n: number; user_id: string; text: string; at: number; root: number; re_user: string; hidden: number }>('SELECT n, user_id, text, at, root, re_user, hidden FROM comments WHERE post = ? AND (hidden = 0 OR user_id = ? OR ?) ORDER BY n LIMIT ?', id, userId ?? '', admin ? 1 : 0, MAX_COMMENTS_PER_POST).toArray()
      .map((c): RawComment => ({ n: c.n, text: c.text, at: c.at, user: c.user_id, ...(c.user_id === userId ? { mine: true as const } : {}), ...(c.user_id === r.user_id ? { op: true as const } : {}), ...(c.root ? { root: c.root } : {}), ...(c.re_user ? { toUser: c.re_user } : {}), ...(c.hidden ? { hidden: true as const } : {}) }))
    const mine = !!userId && r.user_id === userId
    const joined = !!userId && this.count('joins WHERE post = ? AND user_id = ?', id, userId) > 0
    return {
      ...this.summary(r, true), thread, ...(mine ? { mine: true as const } : {}), ...(joined ? { in: true as const } : {}), ...(admin ? { admin: true as const } : {}), ...(this.roleOf(userId) === 'owner' ? { owner: true as const } : {}),
      ...(mine || joined ? { ...(r.contact ? { contact: r.contact } : {}), people: this.sql.exec<{ user_id: string }>('SELECT user_id FROM joins WHERE post = ? ORDER BY at', id).toArray().map((j) => j.user_id) } : {}),
    }
  }

  async add(userId: string, post: PostDraft, now = Date.now()): Promise<Result<{ id: string }>> {
    if (this.banned(userId)) return { error: '你的账号不能在社区发言了' }
    if (this.count('posts WHERE user_id = ? AND at > ?', userId, now - DAY) >= POSTS_PER_DAY) return { error: '今天发得太多了，明天再发吧' }
    if (this.count('posts') >= MAX_POSTS) return { error: '社区放不下了' }
    const id = newId()
    const { meet, game, script, year } = post
    this.sql.exec('INSERT INTO posts (id, user_id, kind, title, text, data, contact, when_at, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, userId, post.kind, post.title, post.text, JSON.stringify({ meet, game, script, year }), post.contact ?? '', meet?.when ?? null, now)
    return { id }
  }

  private drop(id: string) {
    this.sql.exec('DELETE FROM reports WHERE target = ? OR target LIKE ?', id, `${id}#%`)
    this.sql.exec('DELETE FROM comments WHERE post = ?', id)
    this.sql.exec('DELETE FROM joins WHERE post = ?', id)
    this.sql.exec('DELETE FROM pins WHERE post = ?', id)
    this.sql.exec('DELETE FROM posts WHERE id = ?', id)
  }
  private dropComment(post: string, n: number) {
    this.sql.exec('DELETE FROM reports WHERE target = ?', `${post}#${n}`)
    this.sql.exec('DELETE FROM comments WHERE post = ? AND n = ?', post, n)
  }

  async remove(id: string, userId: string): Promise<Result<{ ok: true }>> {
    if (this.row(id)?.user_id !== userId) return GONE
    this.drop(id)
    return { ok: true }
  }

  /** 隔几分钟才推一次，免得一热闹就响个不停 */
  private notify(r: Row, userId: string, now: number, to = r.user_id): string | undefined {
    const key = `${r.id} ${to}`
    if (to === userId || now - (this.pushed.get(key) ?? 0) < PUSH_GAP) return undefined
    if (this.pushed.size > 2000) this.pushed.clear()
    this.pushed.set(key, now)
    return to
  }

  /** re：回哪一条，0 是回帖子。notify：要推送的发帖的人；answered：要推送的被回复的人（就是发帖的人时只推这一条） */
  async comment(id: string, userId: string, text: string, re = 0, now = Date.now()): Promise<Result<{ n: number; notify?: string; answered?: string }>> {
    const r = this.visible(id, userId)
    if (!r) return GONE
    if (this.banned(userId)) return { error: '你的账号不能在社区发言了' }
    if (this.count('comments WHERE user_id = ? AND at > ?', userId, now - 60_000) >= COMMENTS_PER_MINUTE) return { error: '发得太频繁了，请过一分钟再试' }
    if (this.count('comments WHERE user_id = ? AND at > ?', userId, now - DAY) >= COMMENTS_PER_DAY) return { error: '今天发得太多了，明天再发吧' }
    if (this.count('comments WHERE post = ?', id) >= MAX_COMMENTS_PER_POST) return { error: '这个帖子的回复满了' }
    const target = re ? this.sql.exec<{ user_id: string; root: number }>('SELECT user_id, root FROM comments WHERE post = ? AND n = ? AND (hidden = 0 OR user_id = ?)', id, re, userId).toArray()[0] : undefined
    if (re && !target) return { error: '这条回复已经不在了' }
    const { n } = this.sql.exec<{ n: number }>('INSERT INTO comments (post, user_id, text, at, root, re_user) VALUES (?, ?, ?, ?, ?, ?) RETURNING n', id, userId, text, now, target ? target.root || re : 0, target?.root ? target.user_id : '').one()
    const answered = target ? this.notify(r, userId, now, target.user_id) : undefined
    const notify = target?.user_id === r.user_id ? undefined : this.notify(r, userId, now)
    return { n, ...(notify ? { notify } : {}), ...(answered ? { answered } : {}) }
  }

  async removeComment(id: string, n: number, userId: string): Promise<Result<{ ok: true }>> {
    const c = this.sql.exec<{ user_id: string }>('SELECT user_id FROM comments WHERE post = ? AND n = ?', id, n).toArray()[0]
    if (!c || (c.user_id !== userId && this.row(id)?.user_id !== userId)) return { error: '这条回复已经不在了' }
    this.dropComment(id, n)
    return { ok: true }
  }

  /** 加好友时找人：帖子或者某条回复是谁写的（看得到的才算），账号编号不出这个文件和 handleMyCommunity */
  async authorOf(id: string, n: number | null, viewer: string): Promise<string | null> {
    const r = this.visible(id, viewer)
    if (!r) return null
    if (n === null) return r.user_id
    return this.sql.exec<{ user_id: string }>('SELECT user_id FROM comments WHERE post = ? AND n = ? AND (hidden = 0 OR user_id = ? OR ?)', id, n, viewer, this.isAdmin(viewer) ? 1 : 0).toArray()[0]?.user_id ?? null
  }

  async join(id: string, userId: string, on: boolean, now = Date.now()): Promise<Result<{ ok: true; notify?: string }>> {
    const r = this.visible(id, userId)
    if (!r || r.kind !== 'meet') return GONE
    if (!on) { this.sql.exec('DELETE FROM joins WHERE post = ? AND user_id = ?', id, userId); return { ok: true } }
    if (this.banned(userId)) return { error: '你的账号不能在社区发言了' }
    if (r.user_id === userId) return { error: '这是你自己的局' }
    if ((r.when_at ?? 0) < now - MEET_GRACE) return { error: '这一局已经过了' }
    if (this.count('joins WHERE post = ? AND user_id = ?', id, userId)) return { ok: true }
    if (r.joined >= ((JSON.parse(r.data) as PostDraft).meet?.need ?? 0)) return { error: '人已经满了' }
    this.sql.exec('INSERT INTO joins (post, user_id, at) VALUES (?, ?, ?)', id, userId, now)
    const notify = this.notify(r, userId, now)
    return { ok: true, ...(notify ? { notify } : {}) }
  }

  async report(id: string, n: number | null, userId: string, kind: string, text: string, now = Date.now()): Promise<Result<{ ok: true }>> {
    const r = this.visible(id, userId)
    const c = n === null ? undefined : this.sql.exec<{ checked: number }>('SELECT checked FROM comments WHERE post = ? AND n = ?', id, n).toArray()[0]
    if (!r || (n !== null && !c)) return GONE
    if (this.count('reports WHERE user_id = ? AND at > ?', userId, now - DAY) >= REPORTS_PER_DAY) return { error: '今天发得太多了，明天再发吧' }
    const target = n === null ? id : `${id}#${n}`
    this.sql.exec('INSERT OR REPLACE INTO reports (target, user_id, kind, text, at) VALUES (?, ?, ?, ?, ?)', target, userId, kind, text, now)
    if (this.count('reports WHERE target = ?', target) >= HIDE_AFTER) {
      if (n === null) this.sql.exec('UPDATE posts SET hidden = 1 WHERE id = ? AND checked = 0', id)
      else this.sql.exec('UPDATE comments SET hidden = 1 WHERE post = ? AND n = ? AND checked = 0', id, n)
    }
    return { ok: true }
  }

  // ——— 管理 ———

  async reported() {
    const groups = new Map<string, { kind: string; text: string; at: number }[]>()
    for (const r of this.sql.exec<{ target: string; kind: string; text: string; at: number }>('SELECT target, kind, text, at FROM reports ORDER BY at').toArray()) groups.set(r.target, [...(groups.get(r.target) ?? []), { kind: r.kind, text: r.text, at: r.at }])
    return [...groups].map(([target, reports]) => {
      const [id, n] = target.split('#')
      const post = this.row(id)
      const c = n ? this.sql.exec<{ user_id: string; text: string; hidden: number }>('SELECT user_id, text, hidden FROM comments WHERE post = ? AND n = ?', id, Number(n)).toArray()[0] : undefined
      return { target, title: post?.title ?? '', text: n ? c?.text ?? '' : post?.text ?? '', user: (n ? c?.user_id : post?.user_id) ?? '', hidden: !!(n ? c?.hidden : post?.hidden), reports }
    })
  }

  /** 管理口令和管理员都走这里。by 是哪个管理员（管理口令是 BACKSTAGE），记进管理记录 */
  async moderate(action: string, target: string, by = BACKSTAGE, reason = '', now = Date.now()): Promise<Result<{ ok: true; removed?: Removed; promoted?: string }>> {
    const act = MOD_ACTIONS.find((a) => a === action)
    if (!act) return { error: '格式不对' }
    const log = (user: string, title: string, text: string) => {
      this.sql.exec('INSERT INTO mod_log (at, admin_id, action, user_id, title, text, reason) VALUES (?, ?, ?, ?, ?, ?, ?)', now, by, act, user, title, text, reason)
      this.sql.exec('DELETE FROM mod_log WHERE n NOT IN (SELECT n FROM mod_log ORDER BY n DESC LIMIT ?)', MOD_LOG)
    }
    if (act === 'demote') {
      // 撤管理员：站长用 key（站长撤不了自己和别的站长，那个用管理口令）
      const a = this.sql.exec<{ user_id: string; role: string }>('SELECT user_id, role FROM admins WHERE key = ? OR user_id = ?', target, target).toArray()[0]
      if (!a) return { error: '这个人不是管理员' }
      if (a.role === 'owner') return { error: '不能撤销站长' }
      this.sql.exec('DELETE FROM admins WHERE user_id = ?', a.user_id)
      log(a.user_id, '', '')
      return { ok: true }
    }
    if (act === 'unban') {
      // 管理员用 key，管理口令也可以直接写账号编号
      const b = this.sql.exec<{ user_id: string }>('SELECT user_id FROM bans WHERE key = ? OR user_id = ?', target, target).toArray()[0]
      if (!b) return { error: '这个人没有被封禁' }
      this.sql.exec('DELETE FROM bans WHERE user_id = ?', b.user_id)
      log(b.user_id, '', '')
      return { ok: true }
    }
    const [id, num] = target.split('#')
    const n = num ? Number(num) : null
    const post = this.row(id)
    if (act === 'pin' || act === 'unpin') {
      if (!post || n !== null) return GONE
      if (act === 'pin') {
        if (!this.count('pins WHERE post = ?', id) && this.count('pins') >= MAX_PINS) return { error: '置顶的帖子太多了，先取消一个' }
        this.sql.exec('INSERT OR REPLACE INTO pins (post, at) VALUES (?, ?)', id, now)
      } else this.sql.exec('DELETE FROM pins WHERE post = ?', id)
      log(post.user_id, post.title, '')
      return { ok: true }
    }
    const c = n === null ? undefined : this.sql.exec<{ user_id: string; text: string }>('SELECT user_id, text FROM comments WHERE post = ? AND n = ?', id, n).toArray()[0]
    const user = n === null ? post?.user_id : c?.user_id
    if (!user || !post) return GONE
    if (act === 'promote') {
      if (this.isAdmin(user)) return { error: '已经是管理员了' }
      if (this.banned(user)) return { error: '这个人被封禁了，先解封' }
      this.sql.exec("INSERT INTO admins (user_id, at, role, key) VALUES (?, ?, 'admin', lower(hex(randomblob(6))))", user, now)
      log(user, '', '')
      return { ok: true, promoted: user }
    }
    if (act === 'ok') {
      this.sql.exec('DELETE FROM reports WHERE target = ?', target)
      if (n === null) this.sql.exec('UPDATE posts SET hidden = 0, checked = 1 WHERE id = ?', id)
      else this.sql.exec('UPDATE comments SET hidden = 0, checked = 1 WHERE post = ? AND n = ?', id, n)
      log(user, post.title, n === null ? post.text : c?.text ?? '')
      return { ok: true }
    }
    if (act === 'ban') {
      // 站长能封管理员（先撤掉管理员），站长谁也封不了
      const role = this.roleOf(user)
      if (role === 'owner' || (role === 'admin' && this.roleOf(by) !== 'owner')) return { error: '不能封禁管理员' }
      if (role) this.sql.exec('DELETE FROM admins WHERE user_id = ?', user)
      this.sql.exec('INSERT OR REPLACE INTO bans (user_id, at, key, reason) VALUES (?, ?, lower(hex(randomblob(6))), ?)', user, now, reason)
    }
    log(user, post.title, n === null ? post.text : c?.text ?? '')
    if (n === null) this.drop(id)
    else this.dropComment(id, n)
    return { ok: true, ...(user === by ? {} : { removed: { user, title: post.title, comment: n !== null, reason } }) }
  }

  /** 社区管理员处理；不是管理员的不收 */
  async act(adminId: string, action: string, target: string, reason: string): Promise<Result<{ ok: true; removed?: Removed; promoted?: string }>> {
    if (!this.isAdmin(adminId)) return { error: '你不是社区管理员' }
    if ((action === 'promote' || action === 'demote') && this.roleOf(adminId) !== 'owner') return { error: '只有站长能设、撤管理员' }
    return this.moderate(action, target, adminId, reason)
  }

  /** 管理员的“待处理”：账号编号由 handleMyCommunity 换成名字 */
  async adminView(adminId: string): Promise<RawView | null> {
    if (!this.isAdmin(adminId)) return null
    return {
      reported: (await this.reported()).map(({ target, title, text, user, hidden, reports }) => ({ target, post: target.split('#')[0], title, text, user, hidden, reports })),
      bans: this.sql.exec<{ key: string; user_id: string; at: number; reason: string }>('SELECT key, user_id, at, reason FROM bans ORDER BY at DESC LIMIT 200').toArray().map((b) => ({ key: b.key, user: b.user_id, at: b.at, reason: b.reason })),
      admins: this.sql.exec<{ key: string; user_id: string; at: number }>("SELECT key, user_id, at FROM admins ORDER BY role = 'owner' DESC, at").toArray().map((a) => ({ key: a.key, user: a.user_id, at: a.at })),
      ...(this.roleOf(adminId) === 'owner' ? { owner: true as const } : {}),
      log: this.sql.exec<{ at: number; admin_id: string; action: string; user_id: string; title: string; text: string; reason: string }>('SELECT at, admin_id, action, user_id, title, text, reason FROM mod_log ORDER BY n DESC LIMIT 50').toArray()
        .map((l) => ({ at: l.at, adminId: l.admin_id, action: l.action as ModAction, user: l.user_id, title: l.title, text: l.text, reason: l.reason })),
    }
  }

  /** 设、撤站长和管理员（管理口令） */
  async setAdmin(userId: string, on: boolean, role: CommunityRole = 'admin'): Promise<{ id: string; role: CommunityRole }[]> {
    if (on) {
      this.sql.exec("INSERT INTO admins (user_id, at, role, key) VALUES (?, ?, ?, lower(hex(randomblob(6)))) ON CONFLICT (user_id) DO UPDATE SET role = excluded.role", userId, Date.now(), role)
      this.sql.exec('DELETE FROM bans WHERE user_id = ?', userId)
    } else this.sql.exec('DELETE FROM admins WHERE user_id = ?', userId)
    return this.admins()
  }
  async admins(): Promise<{ id: string; role: CommunityRole }[]> {
    return this.sql.exec<{ user_id: string; role: string }>("SELECT user_id, role FROM admins ORDER BY role = 'owner' DESC, at").toArray().map((a) => ({ id: a.user_id, role: a.role === 'owner' ? 'owner' : 'admin' }))
  }

  /** 删账号时：他的帖子、回复、报名、举报都删掉 */
  async removeUser(userId: string): Promise<void> {
    for (const p of this.sql.exec<{ id: string }>('SELECT id FROM posts WHERE user_id = ?', userId).toArray()) this.drop(p.id)
    for (const c of this.sql.exec<{ post: string; n: number }>('SELECT post, n FROM comments WHERE user_id = ?', userId).toArray()) this.dropComment(c.post, c.n)
    this.sql.exec("UPDATE comments SET re_user = '' WHERE re_user = ?", userId)
    this.sql.exec('DELETE FROM joins WHERE user_id = ?', userId)
    this.sql.exec('DELETE FROM reports WHERE user_id = ?', userId)
    this.sql.exec('DELETE FROM admins WHERE user_id = ?', userId)
  }

  /** 每天一次：过了一周的局，联系方式和报名名单删掉 */
  async tidy(now = Date.now()): Promise<void> {
    this.sql.exec("DELETE FROM joins WHERE post IN (SELECT id FROM posts WHERE when_at < ?)", now - 7 * DAY)
    this.sql.exec("UPDATE posts SET contact = '' WHERE contact != '' AND when_at < ?", now - 7 * DAY)
  }

  async exportGz(): Promise<ArrayBuffer> { return gzip(JSON.stringify(dumpTables(this.sql, ['posts', 'comments', 'joins', 'reports', 'bans', 'admins', 'pins', 'mod_log']))) }
  async importGz(buf: ArrayBuffer): Promise<void> {
    const dump = JSON.parse(await gunzip(buf))
    this.ctx.storage.transactionSync(() => loadTables(this.sql, dump))
    this.keyBans()
  }
}

export const communityOf = (env: { COMMUNITY: DurableObjectNamespace<Community> }) => env.COMMUNITY.get(env.COMMUNITY.idFromName('global'))

const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
const reply = (r: object) => json(r, 'error' in r ? 400 : 200)
/** 删了账号的人（他的帖子、回复也一起删了，只是刚好同时在看） */
const NOBODY: PostAuthor = { name: '玩家' }

type People = Record<string, PostAuthor>
/** 名字旁边写上站长、管理员 */
async function withRoles(db: DurableObjectStub<Community>, people: People): Promise<People> {
  const roles = await db.rolesOf(Object.keys(people))
  return Object.fromEntries(Object.entries(people).map(([id, p]) => [id, roles[id] ? { ...p, role: roles[id] } : p]))
}
const named = <T extends { user: string }>(x: T, people: People): Omit<T, 'user'> & { author: PostAuthor } => {
  const { user, ...rest } = x
  return { ...rest, author: people[user] ?? NOBODY }
}

/** 不用登录的：一页帖子、一个帖子 */
export async function handleCommunity(request: Request, env: Env, parts: string[], viewer: () => Promise<AccountUser | null>): Promise<Response> {
  if (request.method !== 'GET' || parts.length > 2) return json({ error: 'not found' }, 404)
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')) as DurableObjectStub<Accounts>
  const db = communityOf(env)
  if (parts.length === 1) {
    const q = new URL(request.url).searchParams
    const kind = POST_KINDS.find((k) => k === q.get('kind')) ?? ''
    const before = Number(q.get('before'))
    // 带着口令的才问是谁：管理员在列表里多一个“待处理”
    const me = request.headers.get('Authorization') ? await viewer() : null
    const { list, more, admin, owner } = await db.list(kind, Number.isFinite(before) ? before : 0, me?.id)
    const people = await withRoles(db, await accounts.profiles(list.map((p) => p.user)))
    return json({ list: list.map((p) => named(p, people)), more, ...(admin ? { admin } : {}), ...(owner ? { owner } : {}) })
  }
  const me = await viewer()
  const d = await db.detail(parts[1].slice(0, 40), me?.id)
  if (!d) return json(GONE, 404)
  const people = await withRoles(db, await accounts.profiles([d.user, ...d.thread.flatMap((c) => (c.toUser ? [c.user, c.toUser] : [c.user])), ...(d.people ?? [])]))
  const { people: ids, thread, ...post } = d
  return json({ ...named(post, people), thread: thread.map(({ toUser, ...c }) => ({ ...named(c, people), ...(toUser ? { to: (people[toUser] ?? NOBODY).name } : {}) })), ...(ids ? { people: ids.map((id) => people[id] ?? NOBODY) } : {}) })
}

/** 登录了的：/me/community/… */
export async function handleMyCommunity(request: Request, env: Env, parts: string[], user: AccountUser): Promise<Response> {
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')) as DurableObjectStub<Accounts>
  const db = communityOf(env)
  const method = request.method
  const id = (parts[2] ?? '').slice(0, 40)
  const body = async () => {
    const text = await request.text()
    try { return text.length <= 40_000 ? JSON.parse(text) as Record<string, unknown> | null : null } catch { return null }
  }
  /** 告诉发帖的人、被回复的人（他开着通知的设备） */
  const tell = async (to: string | undefined, zh: string, en: string) => { if (to) await pushToUser(env, accounts, to, { zh, en }, `/community/?post=${id}`, 'community') }
  if (parts.length === 2) {
    if (method === 'GET') {
      const list = await db.mine(user.id)
      const me = await withRoles(db, { [user.id]: { name: user.username, ...(user.avatar ? { avatar: user.avatar } : {}) } })
      return json({ list: list.map((p) => named(p, me)), more: false })
    }
    if (method !== 'POST') return json({ error: 'not found' }, 404)
    const post = cleanPost(await body(), Date.now())
    return 'error' in post ? json(post, 400) : reply(await db.add(user.id, post))
  }
  if (parts[2] === 'admin' && parts.length === 3) {
    if (method === 'GET') {
      const v = await db.adminView(user.id)
      if (!v) return json({ error: '你不是社区管理员' }, 403)
      const people = await withRoles(db, await accounts.profiles([...v.reported.map((r) => r.user), ...v.bans.map((b) => b.user), ...v.admins.map((a) => a.user), ...v.log.flatMap((l) => [l.user, l.adminId])]))
      const name = (id: string) => (id === 'admin' ? '' : (people[id] ?? NOBODY).name)
      const out: ModView = {
        reported: v.reported.map((r) => named(r, people)),
        bans: v.bans.map((b) => named(b, people)),
        admins: v.admins.map((a) => named(a, people)),
        ...(v.owner ? { owner: v.owner } : {}),
        log: v.log.map(({ adminId, user: u, ...l }) => ({ ...l, admin: name(adminId), author: name(u) })),
      }
      return json(out)
    }
    if (method !== 'POST') return json({ error: 'not found' }, 404)
    const b = (await body()) ?? {}
    const target = typeof b.target === 'string' && b.target.length <= 60 ? b.target : ''
    const r = await db.act(user.id, String(b.action ?? ''), target, cleanLine(b.reason, MAX_REASON))
    if ('error' in r) return json(r, 400)
    const gone = r.removed
    if (gone) {
      const what = gone.comment ? { zh: `管理员删除了你在“${gone.title}”下的回复`, en: `A moderator removed your reply under “${gone.title}”` } : { zh: `管理员删除了你的帖子“${gone.title}”`, en: `A moderator removed your post “${gone.title}”` } // i18n-ignore
      await pushToUser(env, accounts, gone.user, what, '/community/', 'community', gone.reason)
    }
    if (r.promoted) await pushToUser(env, accounts, r.promoted, { zh: '你成为了三叉戟社区的管理员', en: 'You are now a moderator of the Trident community' }, '/community/', 'community') // i18n-ignore
    return json({ ok: true })
  }
  if (parts.length === 3 && method === 'DELETE') return reply(await db.remove(id, user.id))
  if (parts[3] === 'comments' && parts.length === 5 && method === 'DELETE') return reply(await db.removeComment(id, Number(parts[4]) || 0, user.id))
  if (parts.length !== 4 || method !== 'POST') return json({ error: 'not found' }, 404)
  const b = (await body()) ?? {}
  if (parts[3] === 'comments') {
    const text = cleanText(b.text, MAX_COMMENT)
    if (!text) return json({ error: '请写点什么' }, 400)
    const re = b.re === undefined ? 0 : Number(b.re)
    if (!Number.isInteger(re) || re < 0) return json({ error: '格式不对' }, 400)
    const r = await db.comment(id, user.id, text, re)
    if ('error' in r) return json(r, 400)
    await tell(r.notify, `${user.username} 回复了你的帖子`, `${user.username} replied to your post`) // i18n-ignore
    await tell(r.answered, `${user.username} 回复了你`, `${user.username} replied to you`) // i18n-ignore
    return json({ n: r.n })
  }
  if (parts[3] === 'join') {
    const r = await db.join(id, user.id, b.on === true)
    if ('error' in r) return json(r, 400)
    await tell(r.notify, `${user.username} 报名了你的局`, `${user.username} joined your game`) // i18n-ignore
    return json({ ok: true })
  }
  if (parts[3] === 'friend') {
    const n = b.n === undefined ? null : Number(b.n)
    if (n !== null && !Number.isInteger(n)) return json({ error: '格式不对' }, 400)
    const to = await db.authorOf(id, n, user.id)
    if (!to) return json(n === null ? GONE : { error: '这条回复已经不在了' }, 400)
    const r = await accounts.requestFriend(user.id, to)
    if ('error' in r) return json(r, 400)
    if (r.notify) await pushToUser(env, accounts, to, { zh: `${user.username} 想加你为好友`, en: `${user.username} wants to add you as a friend` }, '/me/', 'friend') // i18n-ignore
    if (r.state === 'added') await pushToUser(env, accounts, to, { zh: `${user.username} 同意了你的好友申请`, en: `${user.username} accepted your friend request` }, '/me/', 'friend') // i18n-ignore
    return json({ state: r.state })
  }
  if (parts[3] === 'report') {
    const kind = REPORT_KINDS.find((k) => k === b.kind)
    const n = b.n === undefined ? null : Number(b.n)
    if (!kind || (n !== null && !Number.isInteger(n))) return json({ error: '格式不对' }, 400)
    return reply(await db.report(id, n, user.id, kind, cleanLine(b.text, MAX_REPORT)))
  }
  return json({ error: 'not found' }, 404)
}
