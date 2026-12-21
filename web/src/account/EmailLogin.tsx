// 登录的几种办法：Google 账号（GoogleButton）和邮箱验证码。绑定邮箱也用同一个表单。
// 邮箱登录要中转设了发邮件的密钥才有，所以先问一下，没有就只显示 Google
import { useEffect, useState } from 'react'
import { changeUsername, emailAvailable, sendEmailCode, verifyEmailCode } from '../net/account'
import { alertInputValue, showAlert } from '../ui/Alert'
import { AccentButton } from '../ui/HomeKit'
import { rounded } from '../ui/kit'
import { t } from '../i18n'
import { GoogleButton, hasThirdPartyLogin } from './GoogleButton'

const field: React.CSSProperties = {
  ...rounded(17, 700), width: '100%', boxSizing: 'border-box', height: 48, padding: '0 14px', borderRadius: 14, border: 'none',
  background: 'var(--panel2)', color: 'var(--ink)', outline: 'none',
}
const link: React.CSSProperties = { ...rounded(14, 700), color: 'var(--muted)', padding: '4px 0', textAlign: 'left' }
const CODE = 6

/** 中转能不能发验证码；还没问到是 false */
export function useEmailOn(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => { let alive = true; void emailAvailable().then((v) => { if (alive) setOn(v) }); return () => { alive = false } }, [])
  return on
}

export function LoginOptions() {
  const email = useEmailOn()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 400 }}>
      <GoogleButton />
      {email ? (
        <>
          {/* App 里还没装原生登录时上面是空的，不放“或” */}
          {hasThirdPartyLogin() ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, ...rounded(13, 700), color: 'var(--muted)' }}>
              <span style={{ flex: 1, height: 1, background: 'var(--line)' }} />{t('或')}<span style={{ flex: 1, height: 1, background: 'var(--line)' }} />
            </div>
          ) : null}
          <EmailForm />
          {hasThirdPartyLogin() ? <div style={{ ...rounded(13, 600), color: 'var(--muted)', lineHeight: 1.5 }}>{t('以前用 Google 登录过的，先用 Google 再登录一次，之后用同一个邮箱收验证码，进的就是同一个账号。')}</div> : null}
        </>
      ) : null}
    </div>
  )
}

/** 新账号的用户名是“玩家”，登录后问一下想叫什么（不用邮箱当名字，免得别人看到） */
function askName() {
  showAlert({
    title: t('取个用户名'),
    message: t('好友和同桌的人看到的是这个名字，2 到 20 个字，以后能改。'),
    input: { placeholder: t('用户名'), value: '' },
    buttons: [
      { label: t('以后再说'), role: 'cancel' },
      { label: t('好'), action: () => {
        const name = alertInputValue().trim()
        if (name) changeUsername(name).catch((e: Error) => showAlert({ title: t('没有改成'), message: e.message, buttons: [{ label: t('好') }] }))
      } },
    ],
  })
}

/** 填邮箱、收验证码、填验证码。bind：给登录着的账号绑定邮箱 */
export function EmailForm({ bind = false, onDone }: { bind?: boolean; onDone?: () => void }) {
  const [email, setEmail] = useState('')
  const [id, setId] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // 再发一封要等多久（秒）
  const [wait, setWait] = useState(0)
  useEffect(() => {
    if (!wait) return
    const timer = window.setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await work() } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  const send = () => run(async () => {
    setId(await sendEmailCode(email.trim(), bind))
    setCode(''); setWait(60)
  })
  const verify = (text: string) => run(async () => {
    try {
      const fresh = await verifyEmailCode(id, text, bind)
      onDone?.()
      if (fresh) askName()
    } catch (e) { setCode(''); throw e }
  })
  const type = (text: string) => {
    const digits = text.normalize('NFKC').replace(/\D/g, '').slice(0, CODE)
    setCode(digits); setError('')
    if (digits.length === CODE && !busy) void verify(digits)
  }
  const looksRight = /^\S+@\S+\.\S+$/.test(email.trim())

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (busy) return; if (!id) { if (looksRight) void send() } else if (code.length === CODE) void verify(code) }}
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      {id ? (
        <>
          <div style={{ ...rounded(14.5, 600), lineHeight: 1.5, overflowWrap: 'anywhere' }}>{t('验证码发到了 {email}，没看到的话找一下垃圾邮件。', { email: email.trim() })}</div>
          {/* one-time-code：iPhone 收到邮件后键盘上方能直接点验证码 */}
          <input
            key="code" autoFocus value={code} onChange={(e) => type(e.target.value)} disabled={busy} inputMode="numeric" autoComplete="one-time-code" aria-label={t('6 位验证码')} placeholder={t('6 位验证码')}
            style={{ ...field, height: 54, textAlign: 'center', ...(code ? { fontSize: 26, letterSpacing: '.3em', textIndent: '.3em' } : {}) }}
          />
        </>
      ) : (
        <>
          <input
            key="email" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError('') }} disabled={busy} autoComplete="email" autoCapitalize="none" spellCheck={false} aria-label={t('邮箱')} placeholder={t('邮箱')}
            style={field}
          />
          {/* 在表单里点它就是提交，上面 onSubmit 里发 */}
          <AccentButton onClick={() => {}} disabled={!looksRight || busy} style={{ height: 48, borderRadius: 14 }}>{busy ? t('请稍等…') : t('发送验证码')}</AccentButton>
        </>
      )}
      {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
      {id ? (
        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
          <button type="button" disabled={wait > 0 || busy} onClick={() => { void send() }} style={link}>{wait > 0 ? t('{n} 秒后能再发一封', { n: wait }) : t('再发一封')}</button>
          <button type="button" disabled={busy} onClick={() => { setId(''); setCode(''); setError('') }} style={link}>{t('换一个邮箱')}</button>
        </div>
      ) : null}
    </form>
  )
}
