// 加到主屏幕：这台设备该怎么加。步骤画在 InstallTip.tsx
import { isIOS, isStandalone } from '../net/push'

export type InstallWay =
  /** 微信、QQ 里打开的：先换到浏览器 */
  | 'in-app'
  /** iPhone 的 Safari：iOS 26 起共享按钮可能在底栏上，也可能收在 ··· 里（看标签栏选的哪种） */
  | 'safari-26' | 'safari'
  /** iPhone 上别的浏览器 */
  | 'ios-other'
  /** 安卓（和电脑上的 Chrome）能直接弹安装框 */
  | 'prompt'
  /** 安卓别的浏览器，从菜单里加 */
  | 'android'

/** 怎么加；已经从主屏幕打开、电脑上不能装的是 null。参数只在测试里传 */
export function installWay(ua: string, ios: boolean, standalone: boolean, canPrompt: boolean): InstallWay | null {
  if (standalone) return null
  const mobile = ios || /Android/i.test(ua)
  if (mobile && /MicroMessenger|QQ\/|Weibo/i.test(ua)) return 'in-app'
  if (canPrompt) return 'prompt'
  if (!mobile) return null
  if (!ios) return 'android'
  if (/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua)) return 'ios-other'
  // iPadOS 的共享按钮一直在右上角
  const iPad = !/iPhone/.test(ua)
  return !iPad && Number(/Version\/(\d+)/.exec(ua)?.[1]) >= 26 ? 'safari-26' : 'safari'
}

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let saved: InstallEvent | null = null
// Chrome 打开页面后很快就发，要尽早接住（boot.tsx 一开始就加载这个文件）
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); saved = e as InstallEvent; window.dispatchEvent(new Event('install-ready')) })
window.addEventListener('appinstalled', () => { saved = null })

export const currentWay = () => installWay(navigator.userAgent, isIOS(), isStandalone(), !!saved)

/** 弹系统的安装框，装了返回 true */
export async function promptInstall(): Promise<boolean> {
  const e = saved
  if (!e) return false
  saved = null
  await e.prompt()
  return (await e.userChoice).outcome === 'accepted'
}

const SEEN = 'InstallTip'
/** 教程只自动弹一次 */
export const tipSeen = () => { try { return localStorage.getItem(SEEN) === '1' } catch { return true } }
export const markTipSeen = () => { try { localStorage.setItem(SEEN, '1') } catch { /* 存不了就下次再弹 */ } }
export const OPEN_INSTALL = 'open-install-tip'
