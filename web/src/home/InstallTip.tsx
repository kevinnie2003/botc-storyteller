// “加到主屏幕”的教程：手机上第一次打开首页时从底部弹出来一次，“我的”里能再打开（2026-12-19 用户要的）
import { useEffect, useState } from 'react'
import { APP_ICON } from '../site'
import { AccentButton } from '../ui/HomeKit'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { t } from '../i18n'
import { currentWay, markTipSeen, OPEN_INSTALL, promptInstall, tipSeen, type InstallWay } from './install'

type Step = { icon: string; text: string }
function stepsOf(way: InstallWay): Step[] {
  const add = { icon: 'plus.app', text: t('往下找到“添加到主屏幕”') }
  const done = { icon: 'checkmark', text: t('点右上角的“添加”') }
  switch (way) {
    case 'in-app': return [
      { icon: 'ellipsis', text: t('点右上角的“···”') },
      { icon: 'safari', text: t('选“在浏览器打开”') },
      { icon: 'plus.app', text: t('在浏览器里再添加到主屏幕') },
    ]
    case 'safari-26': return [
      // iOS 26 的 Safari 有三种标签栏：“底部”共享按钮就在底栏上，“紧凑”“顶部”收在地址栏旁边的 ··· 里，网页分不出是哪种，两种都写（2026-12-20 用户发来的截图）
      { icon: 'square.and.arrow.up', text: t('点共享按钮，没有的话先点“···”再点“共享”') },
      add,
      done,
    ]
    case 'safari': return [{ icon: 'square.and.arrow.up', text: t('点 Safari 的共享按钮') }, add, done]
    case 'ios-other': return [{ icon: 'square.and.arrow.up', text: t('点地址栏旁边的共享按钮') }, add, done]
    case 'android': return [
      { icon: 'ellipsis', text: t('打开浏览器的菜单') },
      { icon: 'plus.app', text: t('选“添加到主屏幕”或“安装应用”') },
    ]
    case 'prompt': return []
  }
}

/** auto：现在停在首页，可以自动弹 */
export function InstallTip({ auto }: { auto: boolean }) {
  const [way, setWay] = useState<InstallWay | null>(null)
  useEffect(() => {
    const open = () => setWay(currentWay())
    window.addEventListener(OPEN_INSTALL, open)
    return () => window.removeEventListener(OPEN_INSTALL, open)
  }, [])
  useEffect(() => {
    if (!auto || tipSeen()) return
    // 先让人看一眼首页再弹；电脑上不自动弹
    const timer = window.setTimeout(() => { if (matchMedia('(pointer: coarse)').matches) setWay(currentWay()) }, 1200)
    return () => clearTimeout(timer)
  }, [auto])
  if (!way) return null
  const close = () => { markTipSeen(); setWay(null) }
  const install = () => { void promptInstall().finally(close) }
  return (
    <div onClick={close} className="install-dim" style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(0,0,0,.4)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div
        role="dialog" aria-label={t('把三叉戟添加到主屏幕')} onClick={(e) => e.stopPropagation()} className="install-card"
        style={{ width: '100%', maxWidth: 480, margin: '0 10px calc(10px + env(safe-area-inset-bottom))', background: 'var(--paper)', color: 'var(--ink)', borderRadius: 28, padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <img src={APP_ICON} alt="" width={56} height={56} style={{ display: 'block', borderRadius: 14, flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={rounded(19, 900)}>{t('把三叉戟添加到主屏幕')}</div>
            <div style={{ ...rounded(13.5, 600), color: 'var(--muted)', marginTop: 3, lineHeight: 1.45 }}>{t('全屏打开，能收到说书人的提醒')}</div>
          </div>
        </div>
        {way === 'prompt' ? null : (
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', background: 'var(--mainbg)', borderRadius: 18 }}>
            {stepsOf(way).map((s, i) => (
              <li key={s.text} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderTop: i ? '1px solid var(--line)' : undefined }}>
                <span style={{ ...rounded(15, 900), width: 16, flexShrink: 0, textAlign: 'center', color: 'var(--muted)' }}>{i + 1}</span>
                <span style={{ ...rounded(15.5, 700), flex: 1, minWidth: 0 }}>{s.text}</span>
                <span style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--paper)' }}><SFIcon name={s.icon} size={19} /></span>
              </li>
            ))}
          </ol>
        )}
        {way === 'prompt' ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 10 }}>
            <button onClick={close} style={{ ...rounded(16, 800), height: 48, borderRadius: 14, background: 'var(--panel2)', color: 'var(--ink)' }}>{t('暂时不用')}</button>
            <AccentButton onClick={install} style={{ height: 48, borderRadius: 14 }}>{t('添加')}</AccentButton>
          </div>
        ) : <AccentButton onClick={close} style={{ height: 48, borderRadius: 14 }}>{t('知道了')}</AccentButton>}
      </div>
    </div>
  )
}

/** “我的”里那一行要不要显示：已经从主屏幕打开、装不了的不显示 */
export function useCanInstall(): boolean {
  const [can, setCan] = useState(() => !!currentWay())
  useEffect(() => {
    const on = () => setCan(!!currentWay())
    window.addEventListener('install-ready', on)
    return () => window.removeEventListener('install-ready', on)
  }, [])
  return can
}
