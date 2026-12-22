// 用到才下载的页面，没下载下来时只提示“连接失败”、能关掉，不动整个页面（2026-12-22）：
// React.lazy 下载失败会一路出错到最外面，魔典整个换成出错页，或者自动刷新；线下没网也要能带局，不能这样
import { useEffect, useState, type ComponentType } from 'react'
import { isDownloadError, quietly } from '../errorReport'
import { showAlert } from './Alert'
import { t } from '../i18n'

interface Options {
  /** 打开魔典、空闲下来就先下载好（prefetchParts）：断网了也打得开 */
  ahead?: boolean
  /** 没下载下来就空着，不提示（头像这类） */
  silent?: boolean
  /** 没下载好时画什么（占住位置） */
  fallback?: (props: { size?: number }) => React.ReactNode
}

const ahead: (() => Promise<unknown>)[] = []

/** load 返回那个组件。组件有 open 的，关着时不下载；提示里点“关闭”会调用它的 onClose */
export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>, o: Options = {}) {
  let Loaded: ComponentType<P> | null = null
  let loading: Promise<void> | null = null
  const get = () => {
    loading ??= quietly(load).then((c) => { Loaded = c }, (err: unknown) => { loading = null; throw err })
    return loading
  }
  if (o.ahead) ahead.push(get)

  return function Part(props: P) {
    const [, setTries] = useState(0)
    const [broken, setBroken] = useState<unknown>(null)
    const { open = true, onClose } = props as { open?: boolean; onClose?: () => void }
    useEffect(() => {
      if (Loaded || !open) return
      let live = true
      const attempt = (again: boolean) => {
        get().then(() => { if (live) setTries((n) => n + 1) }, async (err: unknown) => {
          if (!live) return
          // 下载下来了、程序自己出的错：照旧交给出错页
          if (!isDownloadError(err)) { setBroken(err ?? new Error('lazyPart')); return }
          if (o.silent) return
          // 有的浏览器同一个文件失败过一次就不再下载了：网是通的，刷新一次才拿得到
          if (again && await reachable()) { location.reload(); return }
          if (live) ask()
        })
      }
      const ask = () => showAlert({
        title: t('连接失败'),
        message: t('这一部分还没下载好，联网后再打开。魔典可以照常使用。'),
        buttons: [
          { label: t('关闭'), role: 'cancel', action: () => onClose?.() },
          { label: t('再试一次'), action: () => attempt(true) },
        ],
      })
      attempt(false)
      return () => { live = false }
      // 只看开没开：onClose 每次重画都是新的
      // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, [open])
    if (broken) throw broken
    if (Loaded) return <Loaded {...props} />
    return o.fallback?.(props as { size?: number }) ?? null
  }
}

const reachable = () => fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' }).then((r) => r.ok, () => false)

let prefetching = false
/** 打开魔典几秒后，趁空闲把 AI、复盘这几块先下载好（service worker 会存下来）。没下载下来的过一分钟再试 */
export function prefetchParts() {
  if (prefetching) return
  prefetching = true
  const run = () => {
    void Promise.all(ahead.map((get) => get())).catch(() => { window.setTimeout(() => { prefetching = false; prefetchParts() }, 60_000) })
  }
  window.setTimeout(() => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 8000 })
    else run()
  }, 5000)
}
