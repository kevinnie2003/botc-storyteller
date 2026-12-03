// 玩家页的 service worker（public/online/sw.js）：缓存程序文件，第二次打开不用重新下载；推送通知也是它
// 开发服务器上不注册（net/push.ts 开通知时还是会注册）

export function cachePlayerPage() {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return
  const scope = `${import.meta.env.BASE_URL}online/`
  const register = () => {
    navigator.serviceWorker.register(`${scope}sw.js`, { scope }).then(async (reg) => {
      await navigator.serviceWorker.ready
      // 第一次打开时页面在 service worker 接管之前就加载完了：把已经用到的文件告诉它，一起存起来
      const urls = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin))
      ;(reg.active ?? navigator.serviceWorker.controller)?.postMessage({ type: 'cache-urls', urls })
    }).catch(() => { /* 不支持或者被禁了：每次都重新下载，照样能用 */ })
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}
