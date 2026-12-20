// 玩家演示房间（/online/?tutorial）用：把 localStorage 换成一份只在内存里的副本。
// 演示里入座、锁身份、写笔记、开始游戏时清笔记这些都照常读写，但不会动到真的房间、笔记和设置；关掉页面就没了。
// 副本从真的复制一份（语言、深色模式、登录这些照旧）
export function swapToMemoryStorage(): boolean {
  try {
    const data = new Map<string, string>()
    const real = window.localStorage
    for (let i = 0; i < real.length; i++) {
      const k = real.key(i)
      if (k !== null) data.set(k, real.getItem(k) ?? '')
    }
    const mem: Storage = {
      get length() { return data.size },
      key: (i) => [...data.keys()][i] ?? null,
      getItem: (k) => (data.has(k) ? data.get(k)! : null),
      setItem: (k, v) => { data.set(k, String(v)) },
      removeItem: (k) => { data.delete(k) },
      clear: () => { data.clear() },
    }
    Object.defineProperty(window, 'localStorage', { value: mem, configurable: true })
    return window.localStorage === mem
  } catch {
    return false
  }
}
