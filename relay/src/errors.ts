// 网页出错的报告（web/src/errorReport.ts 发来的）：POST /errors {page, msg, stack, ua, ver}
// 不用登录（没登录的玩家出错也要知道）；按 IP 限流，字段截短，记在 Accounts 的 client_errors 表，站长后台“出错”里看（owner.ts）
import type { Env } from './index'
import type { Accounts } from './accounts'

const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
const str = (v: unknown, n: number) => (typeof v === 'string' ? v : '').slice(0, n)

export async function handleErrors(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { headers: { ...headers, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' } })
  const ok = new Response('{"ok":true}', { headers })
  if (request.method !== 'POST') return new Response('{"error":"只收 POST"}', { status: 405, headers })
  const ip = request.headers.get('CF-Connecting-IP') ?? ''
  // 和开房间共用一个限流（各算各的次数）；超了也回 ok，网页不用管
  if (env.ROOM_LIMIT && ip && !(await env.ROOM_LIMIT.limit({ key: `errors:${ip}` })).success) return ok
  const text = await request.text()
  if (text.length > 8000) return ok
  let raw: Record<string, unknown>
  try { raw = JSON.parse(text) as Record<string, unknown> } catch { return new Response('{"error":"格式不正确"}', { status: 400, headers }) }
  const e = { page: str(raw.page, 60), msg: str(raw.msg, 300), stack: str(raw.stack, 1500), ua: str(raw.ua, 200), ver: str(raw.ver, 40) }
  if (!e.msg) return new Response('{"error":"格式不正确"}', { status: 400, headers })
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')) as DurableObjectStub<Accounts>
  await accounts.addClientError(e)
  return ok
}
