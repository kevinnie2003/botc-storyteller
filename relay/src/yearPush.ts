// 年度总结的推送（2026-12-18 用户要的）：美西时间 12 月 31 日晚上 10 点（web/src/account/yearReviewTime.ts）给开着通知、
// 登录了账号的玩家推“你的 2026 年度总结来了”，点开打开玩家页的年度总结（?review=）。
// 定时任务（wrangler.jsonc 的 crons）到点那一刻有一次，之后每小时那次也看一眼，发过就不再发；
// 一次调用能发的子请求有限，所以由 Accounts 用 alarm 一批批发（accounts.ts 的 startYearPush、alarm）
import type { Env } from './index'
import type { PushSub } from '../../web/src/net/protocol'
import { REVIEW_OPENS, REVIEW_YEAR } from '../../web/src/account/yearReviewTime'

/** 推送的字，按订阅时那台设备的语言 */
export function yearPushMessage(sub: Pick<PushSub, 'lang'>, year: number) {
  return sub.lang === 'en'
    ? { title: `Your ${year} in Review is here`, body: 'See your year in the clocktower', url: `?review=${year}`, tag: 'year-review' }
    : { title: `你的 ${year} 年度总结来了`, body: '点开看看你在钟楼里的这一年', url: `?review=${year}`, tag: 'year-review' } // i18n-ignore
}

/** 定时任务里调：到点了、还没发过就开始发 */
export async function yearPushIfDue(env: Env, now = Date.now()): Promise<boolean> {
  if (now < REVIEW_OPENS) return false
  return env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')).startYearPush(REVIEW_YEAR)
}
