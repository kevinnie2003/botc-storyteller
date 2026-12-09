// 界面语言：中文和英文。
// 写法：界面文字照旧写中文，外面包一层 t('中文')；英文模式下按中文原文去 en/*.ts 里查英文，查不到就显示中文。
// 带变量的写 t('{n}号', { n: 3 })，英文那边写 '#{n}'。
// 换语言要刷新页面（setLang 会自动刷新），所以模块里可以直接调用 t()，不用 hook。
// 英文字典另外打包（english.ts），英文界面才下载：入口（main.tsx、player/main.tsx）先 await loadDictionary() 再加载界面，
// 所以模块顶层的 t() 也能拿到英文。
// 剧本 JSON 不翻译：角色名、能力都照剧本里写的显示。

export * from './core'
import { lang, LANG_KEY, setDictionary, englishDictionary, type Lang } from './core'

/** 系统语言：首选语言是中文就用中文，其他一律英文。暂时不用（现在只有中国人用，默认中文），以后要跟系统就把 lang 换回 savedLang() ?? systemLang() */
export function systemLang(): Lang {
  // 规则测试按中文写（Node 自带的 navigator.language 是 en-US）
  if (import.meta.env.MODE === 'test') return 'zh'
  const list = typeof navigator !== 'undefined' ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : []
  const first = (list[0] ?? 'zh').toLowerCase()
  return first.startsWith('zh') ? 'zh' : 'en'
}

/** 下载英文字典（中文界面不用下载）。force：不管界面是什么语言都下载（测试用） */
export async function loadDictionary(force = false): Promise<void> {
  if ((lang !== 'en' && !force) || Object.keys(englishDictionary()).length) return
  setDictionary((await import('./english')).default)
}

/** 换语言（null 是用默认的中文），刷新页面生效 */
export function setLang(next: Lang | null) {
  try {
    if (next) localStorage.setItem(LANG_KEY, next)
    else localStorage.removeItem(LANG_KEY)
  } catch { /* 存不了就算了 */ }
  location.reload()
}

if (typeof document !== 'undefined') document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN'
