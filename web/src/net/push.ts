// 手机上的通知：玩家这边是说书人找你，说书人这边是玩家私信、回复你；切到别的 app 时系统弹一条提醒
// iPhone 要先“添加到主屏幕”、从主屏幕打开才能收；安卓和电脑的浏览器直接就能收
import { relayURL } from './relay'
import type { PushSub } from './protocol'
import { t } from '../i18n'
import { activeWorker } from '../offline'
import { GRIMOIRE, ONLINE } from '../site'
import { askNativePush, isApp, nativePushAvailable, nativePushPermission, nativePushToken } from '../native'

export type PushState =
  /** 这个浏览器不支持 */
  | 'unsupported'
  /** iPhone 的 Safari：要先添加到主屏幕 */
  | 'ios-install'
  /** 还没问过 */
  | 'default'
  | 'granted'
  | 'denied'

export function isIOS(): boolean {
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function isStandalone(): boolean {
  // App 里和从主屏幕打开的一样：没有标签页、不用教怎么加到主屏幕
  return isApp() || matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

// App 里不用网页推送，用 FCM（native.ts）：装了推送插件才有
const supported = () => !isApp() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export function pushState(): PushState {
  if (isApp()) {
    if (!nativePushAvailable()) return 'unsupported'
    const p = nativePushPermission()
    return p === 'prompt' ? 'default' : p
  }
  if (!supported()) return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported'
  return Notification.permission === 'granted' ? 'granted' : Notification.permission === 'denied' ? 'denied' : 'default'
}

/** 玩家页面用 online/sw.js，说书人的魔典用 grimoire/sw.js：各订各的，权限是整个网站一份，在哪边开过另一边就不用再问 */
const registration = (scope?: string) => activeWorker(scope ?? (location.pathname.startsWith(ONLINE) ? ONLINE : GRIMOIRE))

let keyCache: Uint8Array | null = null
async function publicKey(): Promise<Uint8Array> {
  if (keyCache) return keyCache
  const res = await fetch(`${relayURL()}/push-key`)
  if (!res.ok) throw new Error(t('联机服务没有开通知功能'))
  const { key } = await res.json() as { key: string }
  const bin = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((key.length + 3) % 4))
  keyCache = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return keyCache
}

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) =>
  !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i])

/** 拿到推送订阅：没有就订一个（服务器换了公钥也重新订）。scope 不填就按这一页是玩家页还是魔典 */
export async function getSubscription(scope?: string): Promise<PushSub | null> {
  if (pushState() !== 'granted') return null
  if (isApp()) {
    // App 一台设备一个 FCM token，说书人、玩家都用它
    const token = await nativePushToken()
    return token ? { endpoint: `fcm:${token}`, fcm: token, keys: { p256dh: '', auth: '' } } : null
  }
  const reg = await registration(scope)
  const key = await publicKey()
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe().catch(() => {})
    sub = null
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource })
  return sub.toJSON() as PushSub
}

/** 玩家页这台设备现在的推送地址（不新订、不问权限），退出登录时让中转从账号上摘掉 */
export async function playerPushEndpoint(): Promise<string | undefined> {
  try {
    if (isApp()) return nativePushAvailable() && pushState() === 'granted' ? `fcm:${await nativePushToken()}` : undefined
    if (!supported()) return undefined
    const reg = await navigator.serviceWorker.getRegistration(ONLINE)
    return (await reg?.pushManager.getSubscription())?.endpoint
  } catch { return undefined }
}

/** 玩家点“开启通知”：先问权限（必须在点击里直接问），再订阅 */
export async function askPermission(): Promise<PushState> {
  if (isApp() && nativePushAvailable()) { await askNativePush().catch(() => {}); return pushState() }
  if (!supported()) return pushState()
  await Notification.requestPermission()
  return pushState()
}
