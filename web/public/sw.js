// 主网站（首页、剧本库、我的）的 service worker：断网时从主屏幕打开也能到首页，再进魔典。
// 放在根目录、范围是整个网站，但魔典、联机、工坊各有自己的，浏览器按范围最长的挑，轮不到它管；
// 那几页第一次打开、自己的还没装好时会先归它，所以这里只认主网站自己的几个网址，别的一律不碰。不收推送
// 1. 页面先上网取，取不到（断网、4 秒没回）才用存下的；打包出来的 assets/ 带哈希，存过就直接用，发新版时清掉旧的脚本
// 2. 角色图标和魔典存在同一份缓存里（st-icons-v1），在哪边看过的另一边不用再下载
const SHELL_CACHE = 'home-shell-v1'
const ICON_CACHE = 'st-icons-v1'
const SCOPE = self.registration.scope
/** 主网站自己的几个网址，都是同一个 index.html */
// community/ 是以前社区的网址，留着让旧的帖子链接打开后回到首页
const PAGES = ['', 'library/', 'roles/', 'community/', 'me/', 'rules/'].map((p) => new URL(p, SCOPE).pathname)
const ASSETS = new URL('./assets/', SCOPE).href
/** 按网址找，不看 Vary（有的服务器写 Vary: Origin，脚本请求带了 Origin 就对不上） */
const MATCH = { ignoreVary: true }

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(cachePage().catch(() => {}))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('home-') && name !== SHELL_CACHE) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

/** 只存打包出来的文件和全站的图标 */
function cacheable(url) {
  return url.href.startsWith(ASSETS) || url.href.startsWith(new URL('./icon-', SCOPE).href)
}

/** 页面里直接引用的文件（入口脚本、css、图标） */
function linkedFiles(html) {
  return [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((m) => new URL(m[1], SCOPE))
    .filter((u) => u.origin === self.location.origin && cacheable(u))
    .map((u) => u.href)
}

/** 存一份最新的页面和它引用的文件；发了新版本（入口脚本换了）就清掉旧的脚本和样式，字体留着（文件名不变） */
async function cachePage(res, keepOld = false) {
  const cache = await caches.open(SHELL_CACHE)
  const fresh = res ?? await fetch(new Request(SCOPE, { cache: 'reload' }))
  if (!fresh.ok || fresh.type !== 'basic') return
  const files = linkedFiles(await fresh.clone().text())
  const old = await cache.match(SCOPE, MATCH)
  const oldFiles = old ? linkedFiles(await old.text()) : []
  // 先把要的文件存齐再换上新页面：网差时页面下来了、文件没下来，换了就断网打不开（有一个没下来就出错，下次再存）
  await Promise.all(files.filter((f) => f.startsWith(ASSETS)).map(async (f) => { if (!(await cache.match(f, MATCH))) await cache.add(f) }))
  await cache.put(SCOPE, fresh)
  // 现在开着的是旧页面（新的到晚了），它还要用旧的脚本，等下一次发新版再清
  if (!keepOld && oldFiles.length && files.some((f) => f.startsWith(ASSETS) && !oldFiles.includes(f))) {
    for (const req of await cache.keys()) {
      if (req.url.startsWith(ASSETS) && /\.(js|css)$/.test(req.url) && !files.includes(req.url)) await cache.delete(req)
    }
  }
  await Promise.all(files.map(async (f) => { if (!(await cache.match(f, MATCH))) await cache.add(f).catch(() => {}) }))
}

// 页面告诉我们它第一次打开时（service worker 接管之前）用到的文件
self.addEventListener('message', (event) => {
  const data = event.data
  if (!data || data.type !== 'cache-urls' || !Array.isArray(data.urls)) return
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE)
    for (const u of data.urls) {
      try {
        const url = new URL(u)
        url.hash = ''
        if (url.origin !== self.location.origin || !cacheable(url) || await cache.match(url.href, MATCH)) continue
        await cache.add(url.href)
      } catch { /* 跳过 */ }
    }
  })())
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) {
    // 别的网站：只管 <img> 的图片。生成剧本图时要读内容的请求、中转、AI 直接走网络
    if (req.destination === 'image' && req.mode === 'no-cors' && url.protocol === 'https:') event.respondWith(icon(event, req))
    return
  }
  if (req.mode === 'navigate') {
    if (PAGES.includes(url.pathname)) event.respondWith(page(event, req))
    return
  }
  if (cacheable(url)) event.respondWith(file(req, url))
})

async function page(event, req) {
  const net = fetch(req)
  let late = false
  // 过了 4 秒才到的这次用不上，也存下来，下次打开就是新的（以前不存，网一直慢就一直停在旧版，2026-12-22）
  event.waitUntil(net.then((res) => (res.ok ? cachePage(res.clone(), late) : undefined)).catch(() => {}))
  try {
    return await withTimeout(net, 4000)
  } catch {
    late = true
    const cache = await caches.open(SHELL_CACHE)
    return (await cache.match(SCOPE, MATCH)) || Response.error()
  }
}

/** 程序文件：存过就直接用（不带哈希的图标、manifest 同时在后台更新） */
async function file(req, url) {
  const cache = await caches.open(SHELL_CACHE)
  const cached = await cache.match(req, MATCH)
  const update = () => fetch(req).then((res) => {
    if (res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {})
    return res
  })
  if (cached) {
    if (!url.href.startsWith(ASSETS)) update().catch(() => {})
    return cached
  }
  return update()
}

/** 不让读内容的网站（opaque）看不出下载成功没有，可能存下了坏的：每次打开后第一次用到时在后台再取一次 */
const refreshed = new Set()

async function icon(event, req) {
  const cache = await caches.open(ICON_CACHE)
  const cached = await cache.match(req.url, MATCH)
  if (cached) {
    if (cached.type === 'opaque' && !refreshed.has(req.url)) {
      refreshed.add(req.url)
      event.waitUntil(fetch(req).then((res) => (res.ok || res.type === 'opaque' ? cache.put(req.url, res) : undefined)).catch(() => {}))
    }
    return cached
  }
  refreshed.add(req.url)
  const res = await fetch(req)
  if (res.ok || res.type === 'opaque') event.waitUntil(cache.put(req.url, res.clone()).catch(() => {}))
  return res
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then((v) => { clearTimeout(t); resolve(v) }, (e) => { clearTimeout(t); reject(e) })
  })
}
