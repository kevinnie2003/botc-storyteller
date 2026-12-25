// Google 官方的“使用 Google 账号登录”按钮（Google Identity Services）。
// 点了以后 Google 弹出选账号的窗口，选好给一个 ID token，交给中转验证（net/account.ts 的 googleSignIn）
import { useEffect, useRef, useState } from 'react'
import { GOOGLE_CLIENT_ID, googleSignIn, linkGoogle } from '../net/account'
import { rounded } from '../ui/kit'
import { isDarkNow, useSettings } from '../settings/store'
import { isEnglish, t } from '../i18n'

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
      if (!api) { loading = null; reject(new Error(t('Google 登录加载失败'))); return }
      api.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => onCredential?.(r.credential), ux_mode: 'popup', auto_select: false })
      resolve(api)
    }
    s.onerror = () => { loading = null; reject(new Error(t('Google 登录加载失败，请检查网络连接。'))) }
    document.head.appendChild(s)
  })
  return loading
}

/** bind：给登录着的账号绑定 Google，不是登录 */
export function GoogleButton({ bind = false, onDone }: { bind?: boolean; onDone?: () => void }) {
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
      {/* 按钮是 Google 的 iframe，里面是浅色的：外面也标成浅色，不然深色下浏览器会给它垫一块白底 */}
      <div ref={box} style={{ minHeight: 44, opacity: busy ? 0.4 : 1, colorScheme: 'light' }} />
      {busy ? <div style={{ ...rounded(14, 700) }}>{bind ? t('请稍等…') : t('正在登录…')}</div> : null}
      {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
    </div>
  )
}
