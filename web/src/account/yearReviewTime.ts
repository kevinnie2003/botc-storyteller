// 年度总结是哪一年、什么时候能打开。网页和中转（relay/src/yearPush.ts 到点推送）共用，所以这个文件不能引用别的文件
/** 今年的年度总结 */
export const REVIEW_YEAR = 2026
/** 美西时间 2026-12-31 18:00（太平洋标准时间 UTC-8）才能打开，中转同一刻推送通知（用户定的）。改了要一起改 relay/wrangler.jsonc 的 cron */
export const REVIEW_OPENS = Date.UTC(2027, 0, 1, 2, 0)
