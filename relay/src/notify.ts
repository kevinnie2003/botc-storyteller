// 推送给某个账号开着通知的设备（社区回复、好友申请这类）。字按那台设备的语言
import type { Accounts } from './accounts'
import { sendPush } from './push'

export async function pushToUser(env: { VAPID_PUBLIC?: string; VAPID_PRIVATE_JWK?: string }, accounts: DurableObjectStub<Accounts>, userId: string, text: { zh: string; en: string }, url: string, tag: string, body = ''): Promise<void> {
  const { VAPID_PUBLIC: pub, VAPID_PRIVATE_JWK: priv } = env
  if (!userId || !pub || !priv) return
  await Promise.all((await accounts.pushSubs(userId)).map(async (sub) => {
    try { if (await sendPush(sub, { title: sub.lang === 'en' ? text.en : text.zh, body, url, tag }, pub, priv)) await accounts.dropPush(sub.endpoint) } catch { /* 推送服务一时不通，算了 */ }
  }))
}
