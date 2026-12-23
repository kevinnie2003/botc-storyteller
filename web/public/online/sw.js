// 三叉戟联机（玩家端）的 service worker
// 1. 缓存页面的程序文件，第二次打开不用重新下载（房间、消息这些照样走网络，要联网才能玩）
//    页面本身先上网取（拿到的总是最新版，程序文件按新的取），取不到（断网、4 秒没回）才用存下的
//    打包出来的 assets/ 带哈希，内容不会变，存过就直接用；发了新版本时把旧版本的清掉
// 2. 角色图标（别的网站的图片）存起来，打开“全部角色”、笔记圆盘不用每次重新下载；发新版也不清
// 3. 收推送、弹通知、点通知回到页面
const SHELL_CACHE = 'online-shell-v1'
const ICON_CACHE = 'online-icons'
/** 图标最多存几张，多了删最早存的 */
const ICON_LIMIT = 400
const SCOPE = self.registration.scope
const BASE = new URL('../', SCOPE).href
const ASSETS = BASE + 'assets/'
/** 按网址找，不看 Vary（有的服务器写 Vary: Origin，脚本请求带了 Origin 就对不上） */
const MATCH = { ignoreVary: true }

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(cachePage().catch(() => {}))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('online-') && name !== SHELL_CACHE && name !== ICON_CACHE) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

/** 页面里直接引用的文件（入口脚本、css、图标） */
function linkedFiles(html) {
  return [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((m) => new URL(m[1], SCOPE))
    .filter((u) => u.origin === self.location.origin && cacheable(u))
    .map((u) => u.href)
}

/** 只存打包出来的文件和全站的图标；sw.js 和开发服务器的路径不存 */
function cacheable(url) {
  if (url.href.startsWith(ASSETS) || url.href.startsWith(BASE + 'icon-')) return true
  return url.href.startsWith(SCOPE) && url.pathname !== new URL(SCOPE).pathname && !url.pathname.endsWith('/sw.js')
}

/** 存一份最新的页面和它引用的文件；发了新版本（入口脚本换了）就把旧版本的 assets 清掉 */
async function cachePage(res, keepOld = false) {
  const cache = await caches.open(SHELL_CACHE)
  const fresh = res ?? await fetch(new Request(SCOPE, { cache: 'reload' }))
  if (!fresh.ok || fresh.type !== 'basic') return
  const html = await fresh.clone().text()
  const old = await cache.match(SCOPE, MATCH)
  const oldFiles = old ? linkedFiles(await old.text()) : []
  const files = linkedFiles(html)
  // 先把要的文件存齐再换上新页面：网差时页面下来了、文件没下来，换了就断网打不开（有一个没下来就出错，下次再存）
  await Promise.all(files.filter((f) => f.startsWith(ASSETS)).map(async (f) => { if (!(await cache.match(f, MATCH))) await cache.add(f) }))
  await cache.put(SCOPE, fresh)
  // 现在开着的是旧页面（新的到晚了），它还要用旧的脚本，等下一次发新版再清
  if (!keepOld && oldFiles.length && files.some((f) => f.startsWith(ASSETS) && !oldFiles.includes(f))) {
    for (const req of await cache.keys()) {
      if (req.url.startsWith(ASSETS) && !files.includes(req.url)) await cache.delete(req)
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
  // 别的网站的图片（角色图标）：存过就用
  if (url.origin !== self.location.origin && req.destination === 'image' && url.protocol === 'https:') {
    event.respondWith(icon(event, req))
    return
  }
  // 中转（房间、账号）直接走网络
  if (url.origin !== self.location.origin) return
  if (req.mode === 'navigate') {
    if (url.href.startsWith(SCOPE)) event.respondWith(page(event, req))
    return
  }
  if (cacheable(url)) event.respondWith(file(req, url))
})

/** 页面：先上网取最新的，取不到再用存下的（网址里的 ?room= 不影响，页面自己读） */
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

/** 角色图标：存过就直接用；没存过上网取，取到了存一份（图床多半没开 CORS，存的是 opaque 的也能显示） */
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
  if (res.ok || res.type === 'opaque') {
    event.waitUntil(cache.put(req.url, res.clone()).then(() => trimIcons(cache)).catch(() => {}))
  }
  return res
}

async function trimIcons(cache) {
  const keys = await cache.keys()
  for (const k of keys.slice(0, Math.max(0, keys.length - ICON_LIMIT))) await cache.delete(k)
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then((v) => { clearTimeout(t); resolve(v) }, (e) => { clearTimeout(t); reject(e) })
  })
}

// ---------- 推送通知 ----------

self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { /* 不是 JSON 就用默认的字 */ }
  // 标题就是“说书人拍了拍你”，没有正文（iOS 会自己加一行“from 三叉戟”）
  // 中转按玩家页的语言写好了标题；没有标题时写中文（界面默认中文）
  // 好友邀请进房间：带着 url（?room=房间号），点开就进那个房间
  event.waitUntil(self.registration.showNotification(data.title || '说书人拍了拍你', {
    body: data.body ?? '',
    tag: data.tag || 'storyteller',
    renotify: true,
    icon: '/icon-192.png',
    data: data.url ? { url: new URL(data.url, self.registration.scope).href } : undefined,
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const url = event.notification.data?.url
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const page = list.find((c) => c.url.startsWith(self.registration.scope))
    if (page && url) {
      // 开着玩家页：换到邀请的房间
      const moved = await page.navigate(url).catch(() => null)
      return (moved ?? page).focus()
    }
    if (page) return page.focus()
    return self.clients.openWindow(url || self.registration.scope)
  })())
})
