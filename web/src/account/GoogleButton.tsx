// Google 官方的“使用 Google 账号登录”按钮（Google Identity Services）。
// 点了以后 Google 弹出选账号的窗口，选好给一个 ID token，交给中转验证（net/account.ts 的 googleSignIn）
import { useEffect, useRef, useState } from 'react'
import { appleSignIn, GOOGLE_CLIENT_ID, googleSignIn, linkApple, linkGoogle } from '../net/account'
import { rounded } from '../ui/kit'
import { isDarkNow, useSettings } from '../settings/store'
import { isEnglish, t } from '../i18n'
import { isApp, nativeLogins, nativeSignIn } from '../native'

interface GoogleIdApi {
  initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: 'popup'; auto_select?: boolean }) => void
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void
}
declare global { interface Window { google?: { accounts?: { id?: GoogleIdApi } } } }

let loading: Promise<GoogleIdApi> | null = null
/** 当前要接收登录结果的按钮（页面上同时只会有一个账号页） */
let onCredential: ((credential: string) => void) | null = null

function loadGoogle(): Promise<GoogleIdApi> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id)
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => {
      const api = window.google?.accounts?.id
      if (!api) { loading = null; reject(new Error(t('Google 登录没有加载成功'))); return }
      api.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => onCredential?.(r.credential), ux_mode: 'popup', auto_select: false })
      resolve(api)
    }
    s.onerror = () => { loading = null; reject(new Error(t('Google 登录加载失败，请检查网络'))) }
    document.head.appendChild(s)
  })
  return loading
}

/** 这台设备上有没有 Google（App 里还有 Apple）登录：App 里要装好原生登录插件才有（见 app/README.md） */
export const hasThirdPartyLogin = (): boolean => !isApp() || nativeLogins().length > 0

/**
 * bind：给登录着的账号绑定 Google，不是登录。
 * App 里 Google 不让在 WebView 里登录，换成系统的登录（native.ts 的 nativeSignIn）；iPhone 上多一个“通过 Apple 登录”
 */
export function GoogleButton(props: { bind?: boolean; onDone?: () => void }) {
  return isApp() ? <NativeLogin {...props} providers={nativeLogins()} /> : <GoogleWebButton {...props} />
}

/** App 里的登录按钮。providers 只放一种时用来绑定那一种 */
export function NativeLogin({ bind = false, onDone, providers }: { bind?: boolean; onDone?: () => void; providers: ('google' | 'apple')[] }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'' | 'google' | 'apple'>('')
  if (!providers.length) return null
  const go = async (p: 'google' | 'apple') => {
    setBusy(p)
    setError('')
    try {
      const r = await nativeSignIn(p)
      if (!r) return
      if (p === 'google') await (bind ? linkGoogle(r.credential) : googleSignIn(r.credential))
      else await (bind ? linkApple(r.credential) : appleSignIn(r.credential, r.name))
      onDone?.()
    } catch (e) {
      setError((e as Error).message || t('登录没有成功，请再试一次'))
    } finally { setBusy('') }
  }
  // Apple 的按钮照苹果的要求：黑底白字（深色下白底黑字）、写“通过 Apple 登录”，和 Google 的一样大
  const btn = (p: 'google' | 'apple'): React.CSSProperties => ({
    ...rounded(17, 800), height: 46, width: 280, borderRadius: 23, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
    ...(p === 'apple' ? { background: 'var(--ink)', color: 'var(--paper)' } : { background: 'var(--paper)', color: 'var(--ink)', border: '1px solid var(--line)' }),
    opacity: busy && busy !== p ? 0.4 : 1,
  })
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
      {providers.map((p) => (
        <button key={p} disabled={!!busy} style={btn(p)} onClick={() => void go(p)}>
          {p === 'apple' ? <AppleMark /> : <GoogleMark />}
          {busy === p ? (bind ? t('请稍等…') : t('正在登录…')) : p === 'apple' ? (bind ? t('绑定 Apple') : t('通过 Apple 登录')) : (bind ? t('绑定 Google') : t('使用 Google 账号登录'))}
        </button>
      ))}
      {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
    </div>
  )
}

const AppleMark = () => (
  <svg width="17" height="20" viewBox="0 0 17 20" aria-hidden fill="currentColor"><path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4.1zM11.6 3c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3-1.5z" /></svg>
)
const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
    <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
  </svg>
)

function GoogleWebButton({ bind = false, onDone }: { bind?: boolean; onDone?: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  const dark = useSettings((s) => isDarkNow(s)) || (document.documentElement.dataset.theme === 'dark')

  useEffect(() => {
    let alive = true
    onCredential = (credential) => {
      setBusy(true)
      setError('')
      const work: Promise<unknown> = bind ? linkGoogle(credential).then(() => done.current?.()) : googleSignIn(credential)
      work.catch((e: Error) => { if (alive) setError(e.message) }).finally(() => { if (alive) setBusy(false) })
    }
    loadGoogle().then((api) => {
      if (!alive || !box.current) return
      box.current.innerHTML = ''
      api.renderButton(box.current, { type: 'standard', theme: dark ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: bind ? 'continue_with' : 'signin_with', locale: isEnglish ? 'en' : 'zh_CN', width: 280 })
    }).catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false; onCredential = null }
  }, [dark, bind])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
      <div ref={box} style={{ minHeight: 44, opacity: busy ? 0.4 : 1 }} />
      {busy ? <div style={{ ...rounded(14, 700) }}>{bind ? t('请稍等…') : t('正在登录…')}</div> : null}
      {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
    </div>
  )
}
