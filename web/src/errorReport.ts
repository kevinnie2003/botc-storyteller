// 网页出错时告诉站长（2026-12-20 用户要的，以前 iPhone 上出了错只能等玩家来说）：
// 只发哪一页、什么错、在哪一行、什么浏览器和这次打包的编号，不带存档、房间、昵称这些内容；
// 网址只留路径。一次打开最多发 5 条，同一个错只发一次。中转收在 /errors（relay/src/errors.ts），站长后台“出错”里看
import { relayURL } from './net/relayURL'

const MAX = 5
const sent = new Set<string>()
// 浏览器、插件自己的，和我们的代码无关
const IGNORE = /ResizeObserver loop|^Script error\.?$|Non-Error promise rejection|AbortError|The user aborted|cancelled|取消/i // i18n-ignore 比较浏览器给的文字
// 断网、网络一时不通：fetch 失败的原话（Safari、Chrome、Firefox），不是程序的错
const OFFLINE = /^TypeError: (Load failed|Failed to fetch|NetworkError when attempting to fetch resource\.?|cancelled|网络连接已中断。?)$/ // i18n-ignore 比较浏览器给的文字

const clean = (s: string, n: number) => s.replace(/https?:\/\/[^\s)]+/g, (u) => u.replace(/[?#].*$/, '')).slice(0, n)

function report(msg: string, stack: string) {
  const base = relayURL()
  if (!base || import.meta.env.DEV || sent.size >= MAX || !msg || IGNORE.test(msg) || OFFLINE.test(msg)) return
  const key = msg.slice(0, 200)
  if (sent.has(key)) return
  sent.add(key)
  const body = JSON.stringify({
    page: location.pathname.slice(0, 60), msg: clean(msg, 300), stack: clean(stack, 1500),
    ua: navigator.userAgent.slice(0, 200), ver: String(import.meta.env.VITE_BUILD_ID ?? '').slice(0, 40),
  })
  try { void fetch(`${base}/errors`, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(() => {}) } catch { /* 发不出去就算了 */ }
}

function fromValue(v: unknown): [string, string] {
  if (v instanceof Error) return [`${v.name}: ${v.message}`, v.stack ?? '']
  return [typeof v === 'string' ? v : (() => { try { return JSON.stringify(v) } catch { return String(v) } })(), '']
}

// 正在后台提前下载几个、用户自己点开在等的有几个
let quiet = 0
let opening = 0
/** 后台提前下载：失败了不刷新页面，等用到时再下载 */
export async function quietly<T>(load: () => Promise<T>): Promise<T> {
  quiet++
  try { return await load() } finally { quiet-- }
}
/** 用户点开、马上要用的（和后台下载同时失败时照样刷新） */
export async function opened<T>(load: () => Promise<T>): Promise<T> {
  opening++
  try { return await load() } finally { opening-- }
}

/** 程序文件没下载下来的报错（Chrome、Safari、Firefox 的原话，和 Vite 自己的） */
export const isDownloadError = (err: unknown) => /dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(err instanceof Error ? err.message : String(err))

/** 各页入口一开始就装上（main.tsx），连后面的程序文件下载不下来也能报 */
export function installErrorReport() {
  window.addEventListener('error', (e) => {
    // 图片、脚本下载失败也会走这里（没有 message）：只报脚本的
    if (!e.message && e.target && e.target !== window) {
      const el = e.target as HTMLScriptElement
      // 别人的脚本（Cloudflare 自己加的统计这类，国内常常下载不了）不报
      if (el.tagName === 'SCRIPT' && el.src.startsWith(location.origin)) report(`脚本下载失败 ${clean(el.src, 120)}`, '') // i18n-ignore 只给站长看
      return
    }
    const [msg, stack] = e.error ? fromValue(e.error) : [e.message, `${e.filename}:${e.lineno}:${e.colno}`]
    report(msg, stack)
  }, true)
  // 按需加载的程序文件一时没下载下来（网络抖了一下，2026-12-21 后台里看到的）：刷新一次再试；
  // 10 秒内又失败就不刷了，照常报错，免得一直刷新。后台提前下载的（quietly）失败了不刷，玩家可能正在打字
  window.addEventListener('vite:preloadError', (e) => {
    if (quiet > 0 && !opening) return
    const last = Number(sessionStorage.getItem('PreloadReload') ?? 0)
    if (Date.now() - last < 10_000) return
    sessionStorage.setItem('PreloadReload', String(Date.now()))
    e.preventDefault()
    location.reload()
  })
  window.addEventListener('unhandledrejection', (e) => { const [msg, stack] = fromValue(e.reason); report(msg, stack) })
}

/** React 画界面出错（ErrorBoundary 接住的）也报 */
export function reportError(err: unknown, where = '') {
  const [msg, stack] = fromValue(err)
  report(msg, `${stack}${where ? `\n${where}` : ''}`)
}
