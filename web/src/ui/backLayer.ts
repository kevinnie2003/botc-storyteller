// 滑动返回（浏览器的返回键）只退一层（2026-12-22 用户要的）：主网站里点开一份剧本、战绩里的一局，玩家页里打开的私信、笔记，这些只是在同一个网址上盖一层，
// 不告诉浏览器的话，从屏幕左边一滑就退到了上一个网址（首页，玩家页是直接离开了房间）。这里每盖一层加一条历史，滑回去就关最上面那一层，和点左上角的“返回”一样；
// 点“返回”关掉的，那条历史也跟着退掉。只在主网站和玩家页开（home/HomeApp.tsx、player/boot.tsx 的 startBackLayers），魔典和工坊里 useBackLayer 什么都不做。
// 历史的 state 里记着这个网址上盖了几层（layers），每次对一下：历史比开着的层少就补，多就退，所以同时关一层开一层、连着关几层都对得上
import { useLayoutEffect, useRef } from 'react'

interface Layer { path: string; close: () => void; leave?: () => void }
type Win = Pick<Window, 'location' | 'history' | 'addEventListener' | 'setTimeout'>

export function backLayers(win: Win) {
  const stack: Layer[] = []
  const here = () => ({ path: win.location.pathname, depth: Number((win.history.state as { layers?: number } | null)?.layers) || 0 })
  let at = here()
  let queued = false
  // 自己退的历史，还没到：到了只当对上了，不关东西
  let going = false

  const run = () => {
    queued = false
    if (going) return
    at = here()
    const open = stack.filter((l) => l.path === at.path)
    for (let i = at.depth; i < open.length; i++) {
      const url = win.location.href
      open[i].leave?.()
      win.history.pushState({ layers: i + 1 }, '', url)
    }
    const extra = at.depth - open.length
    at = { ...at, depth: open.length }
    if (extra > 0) { going = true; win.history.go(-extra) }
  }
  /** 等这一轮界面都更新完了再对 */
  const sync = () => { if (!queued) { queued = true; win.setTimeout(run) } }

  win.addEventListener('popstate', () => {
    const was = at
    at = here()
    if (going) { going = false; sync(); return }
    const open = stack.filter((l) => l.path === at.path)
    if (at.depth < open.length) {
      for (const l of open.slice(at.depth).reverse()) l.close()
      // 没关成的（换成了另一层、先问要不要关）再补一条历史
      sync()
    } else if (at.depth > open.length) sync()
    // 刷新过的页面，上一条历史里的那一层已经不在了：这一下什么都没变，再退一条
    else if (was.path === at.path && at.depth < was.depth) win.history.back()
  })

  return {
    sync,
    add(close: () => void, leave?: () => void, path = win.location.pathname) {
      const layer: Layer = { path, close, leave }
      stack.push(layer)
      sync()
      return () => { stack.splice(stack.indexOf(layer), 1); sync() }
    },
  }
}

let layers: ReturnType<typeof backLayers> | null = null
export function startBackLayers() { layers ??= backLayers(window) }
/** 自己换了网址（点标签栏）以后叫一次：那一栏里还开着的层也要能一层层退 */
export const syncBackLayers = () => layers?.sync()

/**
 * open 时算盖了一层，滑动返回就调用 close。leave：盖上之前收拾下面那一页的网址（比如去掉 ?script=）。
 * path：盖在哪个网址上，不写就是现在这个；取到东西才打开的要写，等的时候人可能已经去了别的栏
 */
export function useBackLayer(open: boolean, close: () => void, leave?: () => void, path?: string) {
  const latest = useRef({ close, leave })
  useLayoutEffect(() => { latest.current = { close, leave } })
  useLayoutEffect(() => (open ? layers?.add(() => latest.current.close(), () => latest.current.leave?.(), path) : undefined), [open, path])
}
