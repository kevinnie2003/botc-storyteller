// 发了新版本的提示：页面一直开着（说书人整局不关网页、玩家锁屏又打开）就一直是旧版本。
// 打包时生成 version.json（vite.config.ts 的 buildVersion），页面回到前台、每隔一阵去看一眼，编号和自己的不一样就在顶上提示刷新。
// 刷新不影响这一局：说书人的小镇存在本机（ResumeTown），玩家刷新后回到原来的座位。
// version.json 放在网站根目录：两个 service worker 都不缓存它（玩家页的只管 online/，说书人页的跳过它）
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { rounded } from './kit'
import { t } from '../i18n'
import { isApp } from '../native'

const MINE = import.meta.env.VITE_BUILD_ID as string | undefined
const EVERY = 15 * 60_000
/** 点了 × 的那个版本不再提示（这次打开期间） */
const DISMISSED = 'UpdateDismissed'

async function latest(): Promise<string | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return null
    const v = (await res.json()) as { id?: unknown }
    return typeof v.id === 'string' ? v.id : null
  } catch { return null }
}

export function UpdateBanner() {
  const [next, setNext] = useState<string | null>(null)
  useEffect(() => {
    // 开发服务器上没有 version.json
    // App 里的网页跟着 App 更新，不提示刷新
    if (import.meta.env.DEV || !MINE || isApp()) return
    let last = 0
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 60_000) return
      last = Date.now()
      void latest().then((id) => { if (id && id !== MINE && sessionStorage.getItem(DISMISSED) !== id) setNext(id) })
    }
    const first = window.setTimeout(check, 30_000)
    const timer = window.setInterval(check, EVERY)
    document.addEventListener('visibilitychange', check)
    return () => { window.clearTimeout(first); window.clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [])
  if (!next) return null
  const dismiss = () => { sessionStorage.setItem(DISMISSED, next); setNext(null) }
  return createPortal(
    <div style={{
      position: 'fixed', top: 'calc(env(safe-area-inset-top) + 8px)', left: '50%', transform: 'translateX(-50%)', zIndex: 2000,
      display: 'flex', alignItems: 'center', gap: 4, maxWidth: 'calc(100vw - 24px)', padding: '4px 4px 4px 16px', borderRadius: 999,
      background: 'var(--ink)', color: 'var(--paper)', boxShadow: '0 4px 14px rgba(0,0,0,0.25)',
    }}>
      <span style={{ ...rounded(15, 800), whiteSpace: 'nowrap' }}>{t('有新版本')}</span>
      <button onClick={() => location.reload()} style={{ ...rounded(15, 900), padding: '6px 12px', borderRadius: 999, background: 'var(--paper)', color: 'var(--ink)', marginLeft: 6 }}>
        {t('刷新')}
      </button>
      <button aria-label={t('关闭')} onClick={dismiss} style={{ ...rounded(18, 800), width: 32, height: 32, color: 'var(--paper)' }}>×</button>
    </div>,
    document.body,
  )
}
