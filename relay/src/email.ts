// 登录验证码的邮件：用 Resend 发（https://resend.com ，免费版一天 100 封、一个月 3000 封）。
// 密钥是 secret RESEND_API_KEY，没设就没有邮箱登录；本地开发在 .dev.vars 里写 EMAIL_DEV=1，不真的发，验证码印在中转的日志里
import type { Env } from './index'

/** 能不能用邮箱登录（网页先问一下，不能用就不显示） */
export const emailOn = (env: Env) => !!env.RESEND_API_KEY || env.EMAIL_DEV === '1'

/** 整理邮箱：去掉两头的空格、换成小写；不像邮箱的返回空的 */
export function cleanEmail(v: unknown): string {
  const s = String(v ?? '').normalize('NFKC').trim().toLowerCase()
  return s.length <= 254 && /^[^\s@<>,;:"()[\]\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) ? s : ''
}

/* eslint-disable -- 邮件里的字按发请求那台设备的语言写，不走 t() */
function mail(code: string, kind: 'login' | 'bind', en: boolean) {
  const subject = en ? `Your Trident verification code: ${code}` : `三叉戟验证码：${code}` // i18n-ignore
  const lead = en
    ? (kind === 'login' ? 'Use this verification code to sign in to Trident:' : 'Use this verification code to link this email address to your Trident account:')
    : (kind === 'login' ? '用于登录三叉戟的验证码：' : '用于绑定三叉戟账号邮箱的验证码：') // i18n-ignore
  const note = en
    ? 'This code expires in 10 minutes. Do not share it with anyone. If you did not request it, you may ignore this email.'
    : '验证码 10 分钟内有效，请勿泄露给他人。如非本人操作，请忽略此邮件。' // i18n-ignore
  return {
    subject,
    text: `${lead}\n\n${code}\n\n${note}\n\ntridentbotc.com`,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;max-width:420px;margin:0 auto;padding:28px 20px;color:#2a2122">
<p style="margin:0 0 18px;font-size:16px">${lead}</p>
<p style="margin:0 0 18px;padding:18px 0;background:#efe8e6;border-radius:16px;text-align:center;font-size:34px;font-weight:700;letter-spacing:8px">${code}</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#7a6c6c">${note}</p>
<p style="margin:0;font-size:13px;color:#7a6c6c">tridentbotc.com</p></div>`,
  }
}

/** 发一封验证码。发出去了返回 null，没发出去返回给用户看的原因 */
export async function sendCode(env: Env, to: string, code: string, kind: 'login' | 'bind', en: boolean): Promise<string | null> {
  if (!env.RESEND_API_KEY) {
    if (env.EMAIL_DEV === '1') { console.log('email code', to, code); return null }
    return '暂未开启邮箱登录'
  }
  const m = mail(code, kind, en)
  let status = 0
  let why = ''
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_FROM || 'Trident <login@tridentbotc.com>', to: [to], ...m }),
    })
    if (res.ok) return null
    status = res.status
    why = String(((await res.json().catch(() => null)) as { name?: string } | null)?.name ?? '')
  } catch (e) { why = String(e) }
  // 日志里不写邮箱
  console.error('email failed', status, why)
  return why.includes('quota') ? '今日验证码发送次数已达上限，请明天再试，或使用 Google 账号登录' : '邮件发送失败，请稍后再试'
}
