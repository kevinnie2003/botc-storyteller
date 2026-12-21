// 社区 2026-12-21 删掉了（自己做的公开社区在国内要实名、审核、留日志，不合规），完整的代码在分支 archive/community。
// Durable Object 的类不能删：删了要在 wrangler.jsonc 加 deleted_classes，里面的数据跟着就没了。所以留一个小壳：
// - 站长是谁（admins 表里 role 是 owner 的，站长后台 owner.ts 用）。用管理口令设、撤：
//     GET  /admin/owners            站长的账号编号
//     POST /admin/owners {id, on}   设、撤站长（账号编号在 /admin/users 里找）
// - 删账号时把他以前发的帖子、回复、报名、举报删掉
// - 每天把过了一周的组局的联系方式、报名名单删掉（和以前一样）
// 以前的帖子还在这个 Durable Object 里，只是没有地方能看了，也不再备份。
import { DurableObject } from 'cloudflare:workers'

export class Community extends DurableObject<object> {
  constructor(ctx: DurableObjectState, env: object) {
    super(ctx, env)
    // 以前就有这张表（列是后来一列一列加的），新环境（测试、本机）里没有就建一个一样的
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS admins (user_id TEXT PRIMARY KEY, at INTEGER NOT NULL, role TEXT NOT NULL DEFAULT 'admin', key TEXT)")
  }

  private get sql() { return this.ctx.storage.sql }
  private has(table: string): boolean {
    return this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", table).toArray().length > 0
  }

  isOwner(userId?: string): boolean {
    return !!userId && this.sql.exec("SELECT 1 FROM admins WHERE user_id = ? AND role = 'owner'", userId).toArray().length > 0
  }
  owners(): string[] {
    return this.sql.exec<{ user_id: string }>("SELECT user_id FROM admins WHERE role = 'owner' ORDER BY at").toArray().map((a) => a.user_id)
  }
  setOwner(userId: string, on: boolean): string[] {
    if (on) this.sql.exec("INSERT INTO admins (user_id, at, role) VALUES (?, ?, 'owner') ON CONFLICT (user_id) DO UPDATE SET role = 'owner'", userId, Date.now())
    else this.sql.exec("DELETE FROM admins WHERE user_id = ? AND role = 'owner'", userId)
    return this.owners()
  }

  /** 删账号时：他以前的帖子（连同下面的回复）、回复、报名、举报都删掉 */
  removeUser(userId: string): void {
    if (this.has('posts')) {
      const mine = "SELECT id FROM posts WHERE user_id = ?"
      if (this.has('comments')) this.sql.exec(`DELETE FROM comments WHERE post IN (${mine}) OR user_id = ?`, userId, userId)
      if (this.has('joins')) this.sql.exec(`DELETE FROM joins WHERE post IN (${mine}) OR user_id = ?`, userId, userId)
      if (this.has('pins')) this.sql.exec(`DELETE FROM pins WHERE post IN (${mine})`, userId)
      this.sql.exec('DELETE FROM posts WHERE user_id = ?', userId)
    }
    if (this.has('reports')) this.sql.exec('DELETE FROM reports WHERE user_id = ?', userId)
    this.sql.exec('DELETE FROM admins WHERE user_id = ?', userId)
  }

  /** 每天一次：过了一周的局，联系方式和报名名单删掉 */
  tidy(now = Date.now()): void {
    if (!this.has('posts')) return
    const weekAgo = now - 7 * 24 * 3600_000
    if (this.has('joins')) this.sql.exec('DELETE FROM joins WHERE post IN (SELECT id FROM posts WHERE when_at < ?)', weekAgo)
    this.sql.exec("UPDATE posts SET contact = '' WHERE contact != '' AND when_at < ?", weekAgo)
  }
}

export const communityOf = (env: { COMMUNITY: DurableObjectNamespace<Community> }) => env.COMMUNITY.get(env.COMMUNITY.idFromName('global'))
