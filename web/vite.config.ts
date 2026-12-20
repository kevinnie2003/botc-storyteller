import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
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

/**
 * 同一份代码打包两次（页面的位置在 src/site.ts）：
 * - 新网站 tridentbotc.com（npm run build → dist/）：/ 是入口页，魔典 /grimoire/，联机 /online/，剧本工坊 /maker/
 * - 旧网站 GitHub Pages（npm run build:old → dist-old/）：部署流程传 BASE_PATH=/botc-storyteller/，
 *   魔典一直在根目录，所以打包好以后把 grimoire/ 挪上来，盖掉入口页
 */
const OLD_SITE = process.env.OLD_SITE === '1'
const BASE = process.env.BASE_PATH || '/'

function siteLayout(): Plugin {
  let out = ''
  return {
    name: 'site-layout',
    apply: 'build',
    configResolved(c) { out = resolve(c.root, c.build.outDir) },
    closeBundle() {
      const file = (p: string) => resolve(out, p)
      const grimoire = OLD_SITE ? '' : 'grimoire/'
      if (OLD_SITE) {
        rmSync(file('index.html'), { force: true })
        rmSync(file('manifest.webmanifest'), { force: true })
        for (const f of readdirSync(file('grimoire'))) renameSync(file(`grimoire/${f}`), file(f))
        rmSync(file('grimoire'), { recursive: true })
        writeFileSync(file('index.html'), readFileSync(file('index.html'), 'utf8').replaceAll(`"${BASE}grimoire/`, `"${BASE}`))
      } else {
        // Cloudflare 的响应头：assets/ 文件名带哈希，永远不变；版本号每次都重新取
        writeFileSync(file('_headers'), '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n/version.json\n  Cache-Control: no-store\n')
      }
      // 每个 app 的 id 写死成它的网址：浏览器靠它认是不是同一个 app，以后改 start_url 也不会变成另一个。
      // 没写过 id 的等于 start_url，所以旧网站上装过的还是同一个
      for (const dir of [grimoire, 'online/', 'maker/', ...(OLD_SITE ? [] : [''])]) {
        const path = file(`${dir}manifest.webmanifest`)
        writeFileSync(path, JSON.stringify({ id: BASE + dir, ...JSON.parse(readFileSync(path, 'utf8')) }, null, 2))
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: BASE,
  plugins: [woff2Only(), react(), preloadBoot(), buildVersion(), siteLayout()],
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(BUILD_ID), 'import.meta.env.VITE_OLD_SITE': JSON.stringify(OLD_SITE ? '1' : '') },
  build: {
    rolldownOptions: {
      input: Object.fromEntries(['index.html', 'grimoire/index.html', 'online/index.html', 'maker/index.html'].map((p) => [p.split('/')[0].replace('.html', ''), resolve(import.meta.dirname, p)])),
    },
  },
})
