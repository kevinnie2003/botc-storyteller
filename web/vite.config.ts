import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { roundGameIcons } from './scripts/roundPaths.mjs'
import { resolve } from 'node:path'

/**
 * 入口（main.tsx）先下载英文字典再用 import() 加载界面（boot.tsx），见 src/i18n/index.ts。
 * 这样浏览器要等入口跑起来才知道要下载界面，多等一轮。这里在 html 里加上 modulepreload，
 * 打开页面时就和入口一起下载界面的代码（只下载，等字典好了才执行）
 */
function preloadBoot(): Plugin {
  return {
    name: 'preload-boot',
    apply: 'build',
    transformIndexHtml(_html, ctx) {
      const bundle = ctx.bundle
      const entry = ctx.chunk
      if (!bundle || !entry) return
      const boot = entry.dynamicImports.map((f) => bundle[f]).find((c) => c?.type === 'chunk' && /boot\.tsx$/.test(c.facadeModuleId ?? ''))
      if (!boot || boot.type !== 'chunk') return
      const files = new Set<string>()
      const walk = (name: string) => {
        const c = bundle[name]
        if (!c || c.type !== 'chunk' || files.has(name) || name === entry.fileName || entry.imports.includes(name)) return
        files.add(name)
        c.imports.forEach(walk)
      }
      walk(boot.fileName)
      const base = process.env.BASE_PATH || '/'
      return [...files].map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: base + f }, injectTo: 'head' as const }))
    },
  }
}

/** 这次打包的编号：GitHub 上是提交的 sha，本机打包用时间 */
const BUILD_ID = process.env.GITHUB_SHA?.slice(0, 12) || String(Date.now())

/** 打包时在网站根目录放一个 version.json，开着的页面拿它比对有没有发新版本（src/ui/UpdateBanner.tsx） */
function buildVersion(): Plugin {
  return {
    name: 'build-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID }) })
    },
  }
}

/** 停在图标画面太久时显示“没连上 · 再试一次”（src/bootWait.html.js），四个页面都写进 html */
function bootWait(): Plugin {
  return {
    name: 'boot-wait',
    transformIndexHtml() {
      const code = readFileSync(resolve(import.meta.dirname, 'src/bootWait.html.js'), 'utf8').replace(/^\s*\/\/.*\n/gm, '')
      return [
        { tag: 'style', children: `#boot-logo { flex-direction: column; gap: 14px; font: 700 16px ui-rounded, system-ui, sans-serif; color: #1e191a; }
:root[data-theme="dark"] #boot-logo { color: #efe8e6; }
#boot-logo button { font: inherit; font-weight: 800; border: 0; border-radius: 12px; padding: 10px 22px; background: #1e191a; color: #fff; }
:root[data-theme="dark"] #boot-logo button { background: #efe8e6; color: #1e191a; }`, injectTo: 'head' },
        { tag: 'script', children: code, injectTo: 'body-prepend' },
      ]
    },
  }
}

// 剧本图的网页字体（@fontsource）每段都写了 woff2 和 woff 两种，浏览器都认 woff2，woff 只会白白多打包 7MB
function woff2Only(): Plugin {
  return {
    name: 'woff2-only',
    enforce: 'pre',
    transform(code, id) {
      if (!/@fontsource\/.*\.css$/.test(id)) return null
      return code.replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g, '')
    },
  }
}

/** 主网站的几块各有自己的网址（src/home/HomeApp.tsx 的 PATHS），都是同一个 index.html */
// community 是以前社区的网址（2026-12-21 删了），留着让旧的帖子链接打开后回到首页
const HOME_PAGES = ['library', 'roles', 'community', 'me', 'rules']

/** 打包完补两样东西：Cloudflare 的响应头、主网站几个网址的 html。页面的位置在 src/site.ts */
const BASE = process.env.BASE_PATH || '/'

function siteFiles(): Plugin {
  let out = ''
  return {
    name: 'site-files',
    apply: 'build',
    configResolved(c) { out = resolve(c.root, c.build.outDir) },
    closeBundle() {
      const file = (p: string) => resolve(out, p)
      // assets/ 文件名带哈希，永远不变；版本号每次都重新取
      writeFileSync(file('_headers'), '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n/version.json\n  Cache-Control: no-store\n')
      for (const dir of HOME_PAGES) {
        mkdirSync(file(dir), { recursive: true })
        copyFileSync(file('index.html'), file(`${dir}/index.html`))
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: BASE,
  plugins: [woff2Only(), roundGameIcons(), react(), preloadBoot(), bootWait(), buildVersion(), siteFiles()],
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(BUILD_ID) },
  build: {
    rolldownOptions: {
      input: Object.fromEntries(['index.html', 'grimoire/index.html', 'online/index.html', 'maker/index.html'].map((p) => [p.split('/')[0].replace('.html', ''), resolve(import.meta.dirname, p)])),
    },
  },
})
