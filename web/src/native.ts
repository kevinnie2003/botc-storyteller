// 在 iOS、安卓 App（app/ 目录，Capacitor 包的这份网页）里打开的时候，原生那边在页面加载前就放好了 window.Capacitor。
// 网页照旧一份代码：App 里只是少几样（加到主屏幕、service worker、浏览器通知），分享、存图、屏幕常亮、通知、Google 登录换成系统的。
// 不引用 @capacitor/core：原生插件用 window.Capacitor.nativePromise 调，网页上什么都不多下载
interface CapacitorGlobal {
  isNativePlatform?: () => boolean
  getPlatform?: () => string
  nativePromise?: <T>(plugin: string, method: string, options?: unknown) => Promise<T>
  nativeCallback?: (plugin: string, method: string, options: unknown, callback: (data: unknown, error?: unknown) => void) => string
  isPluginAvailable?: (name: string) => boolean
}
const cap = () => (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor

/** 在 App 里 */
export const isApp = (): boolean => !!cap()?.isNativePlatform?.()

/** App 是哪个平台，网页上是 web */
export const appPlatform = (): 'ios' | 'android' | 'web' => {
  const p = cap()?.getPlatform?.()
  return p === 'ios' || p === 'android' ? p : 'web'
}

/** 调一个原生插件（app/package.json 里装了的） */
export function callNative<T = unknown>(plugin: string, method: string, options?: unknown): Promise<T> {
  const c = cap()
  if (!c?.nativePromise) return Promise.reject(new Error('not in app'))
  return c.nativePromise<T>(plugin, method, options ?? {})
}

/** App 里装了这个原生插件（推送、Google/Apple 登录要等 Firebase 配好才装，见 app/README.md） */
export const hasPlugin = (name: string): boolean => isApp() && !!cap()?.isPluginAvailable?.(name)

/** 听原生插件的事件（推送收到、点开这类） */
export function onNative(plugin: string, event: string, fn: (data: unknown) => void) {
  cap()?.nativeCallback?.(plugin, 'addListener', { eventName: event }, (data) => fn(data))
}

/** 这次打开 App 后第一次进主网站（像从主屏幕打开的网页 ?app=1 一样，接上没结束的房间、没带完的局） */
export function appJustOpened(): boolean {
  if (!isApp()) return false
  try {
    if (sessionStorage.getItem('AppOpened')) return false
    sessionStorage.setItem('AppOpened', '1')
    return true
  } catch { return false }
}

/** 轻轻震一下（选人、投票这类确认的时候）。网页上什么都不做 */
export function haptic(style: 'LIGHT' | 'MEDIUM' = 'LIGHT') {
  if (isApp()) void callNative('Haptics', 'impact', { style }).catch(() => {})
}

const toBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''))
  r.onerror = () => reject(r.error)
  r.readAsDataURL(blob)
})

const abort = () => Object.assign(new Error('cancelled'), { name: 'AbortError' })

/** 用系统的分享面板分享文件（里面有“存储图像”“存到文件”）。文件先写进 App 的缓存目录 */
async function shareNative(data: ShareData): Promise<void> {
  const files: string[] = []
  // 每次一个新文件夹，文件名照原样（分享面板上显示的就是它）；上一次分享的先删掉
  await callNative('Filesystem', 'rmdir', { path: 'share', directory: 'CACHE', recursive: true }).catch(() => {})
  const dir = `share/${Date.now()}`
  for (const [i, f] of (data.files ?? []).entries()) {
    const name = (f.name || `trident-${i}`).replace(/[/\\:]/g, '_')
    const { uri } = await callNative<{ uri: string }>('Filesystem', 'writeFile', { path: `${dir}/${name}`, data: await toBase64(f), directory: 'CACHE', recursive: true })
    files.push(uri)
  }
  try {
    await callNative('Share', 'share', { title: data.title, text: data.text, url: data.url, files: files.length ? files : undefined })
  } catch (e) {
    // 用户关掉了分享面板
    if (/cancel/i.test(String((e as Error)?.message ?? e))) throw abort()
    throw e
  }
}

/** 屏幕常亮：网页的 navigator.wakeLock 在 App 里换成原生的，几处同时要常亮时都放开了才放 */
let holders = 0
function wakeLockNative(): WakeLock {
  return {
    request: async () => {
      await callNative('KeepAwake', 'keepAwake')
      holders++
      let released = false
      const sentinel = {
        released: false, type: 'screen' as const, onrelease: null,
        release: async () => {
          if (released) return
          released = true
          Object.assign(sentinel, { released: true })
          holders = Math.max(0, holders - 1)
          if (!holders) await callNative('KeepAwake', 'allowSleep').catch(() => {})
        },
        addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
      }
      return sentinel as unknown as WakeLockSentinel
    },
  }
}

/**
 * 每个页面的入口一开始就调用：App 里把浏览器做不到的几样换成原生的，网页上的代码不用改。
 * navigator.share / canShare 换成系统分享；<a download> 点了改成分享（App 里没有下载）；navigator.wakeLock 换成原生的
 */
export function installAppShims() {
  if (!isApp()) return
  document.documentElement.dataset.app = appPlatform()
  initNativePush()
  if (appPlatform() === 'android') watchAndroidKeyboard()
  openSiteLinks()
  const nav = navigator as Navigator & { share: Navigator['share']; canShare: Navigator['canShare'] }
  try {
    Object.defineProperty(nav, 'share', { configurable: true, value: shareNative })
    Object.defineProperty(nav, 'canShare', { configurable: true, value: () => true })
    Object.defineProperty(nav, 'wakeLock', { configurable: true, value: wakeLockNative() })
  } catch { /* 改不了就照旧用浏览器的 */ }
  const click = HTMLAnchorElement.prototype.click
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    if (!this.download || !/^(blob|data):/.test(this.href)) return click.call(this)
    const name = this.download
    void fetch(this.href).then((r) => r.blob()).then((b) => shareNative({ files: [new File([b], name, { type: b.type })] })).catch(() => {})
  }
}

/**
 * 点 tridentbotc.com 的链接（房间、剧本、帖子、好友）直接打开 App（iOS 通用链接、安卓 App Links，配置见 app/README.md）：
 * 系统把网址交给 @capacitor/app，这里换成 App 里同一个页面。冷启动的网址只认一次（sessionStorage 的 AppLaunchURL）
 */
function openSiteLinks() {
  const go = (raw: unknown) => {
    try {
      const url = new URL(String((raw as { url?: string } | null)?.url ?? ''))
      if (url.protocol !== 'https:' || (url.hostname !== 'tridentbotc.com' && url.hostname !== 'www.tridentbotc.com')) return
      const to = url.pathname + url.search + url.hash
      if (to !== location.pathname + location.search + location.hash) location.href = to
    } catch { /* 不是网址 */ }
  }
  onNative('App', 'appUrlOpen', go)
  try {
    if (sessionStorage.getItem('AppLaunchURL')) return
    sessionStorage.setItem('AppLaunchURL', '1')
  } catch { return }
  void callNative<{ url?: string }>('App', 'getLaunchUrl').then(go).catch(() => {})
}

/**
 * 安卓 App 弹键盘时 Capacitor 把整个网页压扁（SystemBars 给 WebView 垫了键盘那么高），底部标签栏就被顶到键盘上面；
 * Chrome 和 iOS 都是键盘盖住标签栏。所以键盘弹着时在 html 上记 data-keyboard，带 hide-on-keyboard 的栏先藏起来（index.css）
 */
function watchAndroidKeyboard() {
  let full = window.innerHeight, width = window.innerWidth
  const update = () => {
    if (window.innerWidth !== width) { width = window.innerWidth; full = window.innerHeight } // 转屏了
    full = Math.max(full, window.innerHeight)
    const el = document.activeElement
    const typing = el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
    const open = typing && window.innerHeight < full - 120
    if (open) document.documentElement.dataset.keyboard = 'open'
    else delete document.documentElement.dataset.keyboard
  }
  window.addEventListener('resize', update)
  document.addEventListener('focusin', () => setTimeout(update, 300))
  document.addEventListener('focusout', () => setTimeout(update, 50))
}

// ——— App 的通知：Firebase Cloud Messaging（@capacitor-firebase/messaging），中转用 FCM 发（relay/src/push.ts） ———
// 权限是同步要用的（pushState），所以打开 App 时先问一次存着
const FCM = 'FirebaseMessaging'
type Perm = 'granted' | 'denied' | 'prompt'
let pushPerm: Perm | null = null
let fcmToken = ''

/** App 能不能收通知：装了推送插件才能 */
export const nativePushAvailable = () => hasPlugin(FCM)

/** App 的通知权限（还没问到就当没问过） */
export const nativePushPermission = (): Perm => pushPerm ?? 'prompt'

async function refreshPushPermission() {
  const r = await callNative<{ receive: string }>(FCM, 'checkPermissions')
  const next: Perm = r.receive === 'granted' ? 'granted' : r.receive === 'denied' ? 'denied' : 'prompt'
  if (next === pushPerm) return
  pushPerm = next
  // 显示通知状态的几处（玩家页提醒条、“我的”）重新看一眼
  window.dispatchEvent(new Event('push-state'))
  window.dispatchEvent(new Event('trident-notify-changed'))
}

/** 点“开启通知”：问系统要权限 */
export async function askNativePush(): Promise<Perm> {
  const r = await callNative<{ receive: string }>(FCM, 'requestPermissions')
  pushPerm = r.receive === 'granted' ? 'granted' : r.receive === 'denied' ? 'denied' : 'prompt'
  return pushPerm
}

/** 这台设备的 FCM token（有权限才有），交给中转当推送订阅 */
export async function nativePushToken(): Promise<string> {
  if (!fcmToken) fcmToken = (await callNative<{ token: string }>(FCM, 'getToken')).token
  return fcmToken
}

function initNativePush() {
  if (!nativePushAvailable()) return
  void refreshPushPermission().catch(() => {})
  // 回到 App 时再看一眼（可能去系统设置里开了）
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshPushPermission().catch(() => {}) })
  onNative(FCM, 'tokenReceived', (d) => { fcmToken = String((d as { token?: string })?.token ?? fcmToken) })
  // 点开通知：带着网址的（邀请进房间）照玩家页的 service worker 那样打开，别的回到 App 原来的地方
  onNative(FCM, 'notificationActionPerformed', (d) => {
    const url = (d as { notification?: { data?: { url?: string } } })?.notification?.data?.url
    if (url) location.href = new URL(url, `${location.origin}/online/`).href
  })
}

// ——— App 里的 Google、Apple 登录（@capacitor-firebase/authentication，只拿 ID token、不登录 Firebase） ———
// 网页的 Google 登录按钮（Google Identity Services）在 App 的 WebView 里用不了，Google 不让
const AUTH = 'FirebaseAuthentication'

/** App 里能用哪几种第三方登录：Google 两边都有，Apple 只有 iOS（审核要求有 Google 就要有 Apple） */
export const nativeLogins = (): ('google' | 'apple')[] =>
  hasPlugin(AUTH) ? (appPlatform() === 'ios' ? ['apple', 'google'] : ['google']) : []

/** 弹出系统的登录，返回交给中转验证的 ID token；Apple 第一次登录还给名字。取消了返回 null */
export async function nativeSignIn(provider: 'google' | 'apple'): Promise<{ credential: string; name?: string } | null> {
  try {
    const r = await callNative<{ credential?: { idToken?: string }; user?: { displayName?: string | null } }>(AUTH, provider === 'google' ? 'signInWithGoogle' : 'signInWithApple', { skipNativeAuth: true, scopes: provider === 'apple' ? ['email', 'name'] : undefined })
    const credential = r.credential?.idToken
    if (!credential) return null
    return { credential, ...(r.user?.displayName ? { name: r.user.displayName } : {}) }
  } catch (e) {
    if (/cancel|1001|12501/i.test(String((e as Error)?.message ?? e))) return null
    throw e
  }
}
