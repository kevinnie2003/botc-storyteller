// 定时任务（wrangler.jsonc 的 triggers.crons，每小时一次）：
// - 清掉 90 天没用过的登录口令
// - PERF_VERSION、HOSTED_VERSION 加一后，在后台把每个人的战绩表现、说书人摘要重算存好（不用等他打开账号页才算）
// - 每天把账号数据、剧本库备份到 R2（绑定了 BACKUP 才备份），留 30 天；恢复用管理接口 POST /admin/restore
// R2 超出免费额度会扣钱（Cloudflare 没有硬性的花费上限），所以这里自己设上限：备份总大小超过 MAX_BYTES、
// 这个月写入次数超过 MAX_WRITES 就停止备份（远低于免费的 10 GB、100 万次），记下原因，/admin/stats 能看到，日志里也有报错
// 每次只处理一小批用户（免费版每次调用能发的子请求有限），一天里每小时接着上次的往下做，做完这一天的就歇着
import type { Env } from './index'
import { communityOf } from './community'
import { libraryOf } from './library'
import { HOSTED_VERSION, PERF_VERSION } from '../../web/src/net/playMetrics'

/** 每次处理几个用户：一天 24 次，按人数定，留一点余量（一次最多 40 个，再多一次调用的子请求不够用） */
export const batchOf = (users: number) => Math.min(40, Math.max(10, Math.ceil(users / 20)))
/** 备份留几天 */
const KEEP_DAYS = 30
/** 备份总大小上限（免费 10 GB） */
export const MAX_BYTES = 2 * 1024 ** 3
/** 每个月写入（put、list）次数上限（免费 100 万次） */
export const MAX_WRITES = 200_000

/** 这个月用了几次写入；备份停了的话为什么停 */
export interface BackupUsage { month: string; writes: number; bytes: number; blocked?: string }

/**
 * 今天做到哪了：done 是第几个，total 是一共几个，failed 是没备份成的。人太多一天做不完时，last 是最后做的那个，
 * 第二天从他后面接着做（以前每天都从头开始，排在后面的人一直备份不到，2026-12-22）
 */
export interface Progress { day: string; done: number; total?: number; failed?: number; start?: string; last?: string }

export interface DailyReport { day: string; sessions: number; users: number; warmed: number; backedUp: number; finished: boolean; blocked?: string }

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export async function runDaily(env: Env, now = Date.now()): Promise<DailyReport> {
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  const day = dayOf(now)
  let prog = ((await accounts.getMeta('dailyProgress')) as Progress | undefined) ?? { day: '', done: 0 }
  const report: DailyReport = { day, sessions: 0, users: 0, warmed: 0, backedUp: 0, finished: false }

  const month = day.slice(0, 7)
  const old = (await accounts.getMeta('backupUsage')) as BackupUsage | undefined
  const usage: BackupUsage = old?.month === month ? old : { month, writes: 0, bytes: old?.bytes ?? 0 }
  const bucket = env.BACKUP
  /** 这次还能不能写 R2：超了上限就停，记下原因 */
  const canWrite = (n = 1) => {
    if (!bucket) return false
    if (usage.bytes > MAX_BYTES) usage.blocked = `备份总大小 ${(usage.bytes / 1024 ** 3).toFixed(2)} GB，超过上限`
    else if (usage.writes + n > MAX_WRITES) usage.blocked = `这个月写入 ${usage.writes} 次，到了上限`
    else { delete usage.blocked; return true }
    return false
  }

  // 新的一天：清口令、删掉太旧的备份、量一下总大小、备份账号表，从头开始
  if (prog.day !== day) {
    const unfinished = prog.total !== undefined && prog.done < prog.total
    prog = { day, done: 0, failed: 0, ...(unfinished && prog.last ? { start: prog.last } : {}) }
    report.sessions = await accounts.cleanSessions(now)
    try { await communityOf(env).tidy(now) } catch (e) { console.error('community tidy failed', String(e)) }
    if (bucket) {
      // 删旧的、量大小每天都做：停了备份也要做，不然总大小一直停在超了上限的那个数，再也恢复不了
      usage.writes += await pruneBackups(bucket, now)
      const size = await bucketSize(bucket)
      usage.writes += size.lists
      usage.bytes = size.bytes
      if (canWrite()) {
        const gz = await accounts.exportGz()
        await bucket.put(`${day}/accounts.json.gz`, gz)
        usage.writes++
        usage.bytes += gz.byteLength
      }
      if (canWrite()) {
        try {
          const gz = await libraryOf(env).exportGz()
          await bucket.put(`${day}/library.json.gz`, gz)
          usage.writes++
          usage.bytes += gz.byteLength
        } catch (e) { console.error('library backup failed', String(e)) }
      }
    }
  }

  const sorted = (await accounts.allUsers()).map((u) => u.id).sort()
  const start = prog.start ?? ''
  const users = [...sorted.filter((id) => id > start), ...sorted.filter((id) => id <= start)]
  report.users = users.length
  prog.total = users.length
  const versions = `${PERF_VERSION}:${HOSTED_VERSION}`
  const warmedFor = (await accounts.getMeta('warmedVersions')) as string | undefined
  // 版本变了：今天的这一轮顺便重算；这一轮做完才记下
  const warm = warmedFor !== versions
  for (const id of users.slice(prog.done, prog.done + batchOf(users.length))) {
    const data = env.USERDATA.get(env.USERDATA.idFromName(id))
    try {
      if (warm) { await data.warm(); report.warmed++ }
      if (bucket && canWrite()) {
        const gz = await data.exportGz()
        await bucket.put(`${day}/users/${id}.json.gz`, gz)
        usage.writes++
        usage.bytes += gz.byteLength
        report.backedUp++
      }
    } catch (e) { prog.failed = (prog.failed ?? 0) + 1; console.error('daily user failed', id, String(e)) }
    prog.last = id
    prog.done++
  }
  if (prog.done >= users.length) {
    report.finished = true
    if (warm) await accounts.setMeta('warmedVersions', versions)
  }
  await accounts.setMeta('dailyProgress', prog)
  if (bucket) await accounts.setMeta('backupUsage', usage)
  if (usage.blocked) { report.blocked = usage.blocked; console.error('backup blocked', usage.blocked) }
  console.log('daily', JSON.stringify(report))
  return report
}

/** 删掉超过 KEEP_DAYS 天的备份（按日期目录），返回用了几次 list */
async function pruneBackups(bucket: R2Bucket, now: number): Promise<number> {
  const oldest = dayOf(now - KEEP_DAYS * 24 * 60 * 60 * 1000)
  const days = await backupDays(bucket)
  let lists = 1
  for (const d of days.filter((x) => x < oldest)) {
    let cursor: string | undefined
    do {
      const list = await bucket.list({ prefix: `${d}/`, cursor })
      lists++
      if (list.objects.length) await bucket.delete(list.objects.map((o) => o.key))
      cursor = list.truncated ? list.cursor : undefined
    } while (cursor)
  }
  return lists
}

/** 存储桶里一共多大（list 一次最多 1000 个） */
async function bucketSize(bucket: R2Bucket): Promise<{ bytes: number; lists: number }> {
  let bytes = 0, lists = 0
  let cursor: string | undefined
  do {
    const list = await bucket.list({ cursor })
    lists++
    for (const o of list.objects) bytes += o.size
    cursor = list.truncated ? list.cursor : undefined
  } while (cursor)
  return { bytes, lists }
}

/** 有备份的日期（从新到旧） */
export async function backupDays(bucket: R2Bucket): Promise<string[]> {
  const out: string[] = []
  let cursor: string | undefined
  do {
    const list = await bucket.list({ delimiter: '/', cursor })
    out.push(...list.delimitedPrefixes.map((p) => p.replace(/\/$/, '')))
    cursor = list.truncated ? list.cursor : undefined
  } while (cursor)
  return out.sort().reverse()
}
