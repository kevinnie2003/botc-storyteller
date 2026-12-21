// 注册各页自己的 service worker：主网站（public/sw.js）、玩家页（public/online/sw.js）、剧本工坊（public/maker/sw.js）缓存程序文件，
// 第二次打开不用重新下载；玩家页、魔典（public/grimoire/sw.js，离线缓存在 pwa.ts 里注册）的还收推送通知。开发服务器上不注册（net/push.ts 开通知时还是会注册）
import { GRIMOIRE } from './site'
import { isApp } from './native'

/**
 * 注册这个目录的 service worker，等它能用了再返回。
 * 不用 navigator.serviceWorker.ready：根目录也有一个，这一页自己的还没装好时 ready 给的是根目录那个，推送就订错了地方
 */
export async function activeWorker(scope: string): Promise<ServiceWorkerRegistration> {
  // 魔典的在开发服务器上只缓存图标，不缓存页面本身，免得改了代码看不到
  const reg = await navigator.serviceWorker.register(`${scope}sw.js${import.meta.env.DEV && scope === GRIMOIRE ? '?dev=1' : ''}`, { scope })
  const worker = reg.active ? null : reg.installing ?? reg.waiting
  if (worker) {
    await new Promise<void>((resolve, reject) => {
      const check = () => { if (worker.state === 'activated') resolve(); else if (worker.state === 'redundant') reject(new Error('service worker')) }
      worker.addEventListener('statechange', check)
      check()
    })
  }
  return reg
}

/** scope：这一页的目录（site.ts 的 HOME、ONLINE、MAKER），sw.js 就在里面 */
export function cachePage(scope: string) {
  // App 里的程序文件本来就在手机上，不用 service worker
  if (import.meta.env.DEV || isApp() || !('serviceWorker' in navigator)) return
  const register = () => {
    activeWorker(scope).then((reg) => {
      // 第一次打开时页面在 service worker 接管之前就加载完了：把已经用到的文件告诉它，一起存起来
      const urls = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin))
      reg.active?.postMessage({ type: 'cache-urls', urls })
    }).catch(() => { /* 不支持或者被禁了：每次都重新下载，照样能用 */ })
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}
