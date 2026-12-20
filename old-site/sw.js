// 旧网址只剩跳转。以前打开过的浏览器里还装着旧的 service worker，会一直给缓存里的旧网页，所以换成这个只做清理的：
// 一装上就删掉缓存、注销自己，再刷新还开着的旧页面（刷新后就跳到新网址）。
// sw.js、online/sw.js、maker/sw.js 三份一样，要改一起改；不能删，删了旧的就不会更新。
// 只删这个网站自己的缓存：kevinnie2003.github.io 下面别的项目共用同一份缓存空间。存档在 IndexedDB 里，不动
const OURS = ['st-', 'online-', 'maker-']

self.addEventListener('install', () => { self.skipWaiting() })

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (OURS.some((p) => name.startsWith(p))) await caches.delete(name)
    }
    // 只有原来归这个 service worker 管的页面，不去接管别的，免得来回刷新
    const pages = await self.clients.matchAll({ type: 'window' })
    await self.registration.unregister()
    // 不等它刷新完：新页面可能要等这里结束才打开
    for (const p of pages) p.navigate(p.url).catch(() => {})
  })())
})
