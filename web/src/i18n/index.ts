// 界面语言：中文和英文。
// 写法：界面文字照旧写中文，外面包一层 t('中文')；英文模式下按中文原文去 en/*.ts 里查英文，查不到就显示中文。
// 带变量的写 t('{n}号', { n: 3 })，英文那边写 '#{n}'。
// 换语言要刷新页面（setLang 会自动刷新），所以模块里可以直接调用 t()，不用 hook。
// 英文字典另外打包（english.ts），英文界面才下载：入口（main.tsx、player/main.tsx）先 await loadDictionary() 再加载界面，
// 所以模块顶层的 t() 也能拿到英文。
// 剧本 JSON 不翻译：角色名、能力都照剧本里写的显示。

export type Lang = 'zh' | 'en'

/** localStorage 里存用户选的语言；没有就用中文 */
const KEY = 'Language'

let en: Record<string, string> = {}

export function savedLang(): Lang | null {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'zh' || v === 'en' ? v : null
  } catch { return null }
}

/** 系统语言：首选语言是中文就用中文，其他一律英文。暂时不用（现在只有中国人用，默认中文），以后要跟系统就把 lang 换回 savedLang() ?? systemLang() */
export function systemLang(): Lang {
  // 规则测试按中文写（Node 自带的 navigator.language 是 en-US）
  if (import.meta.env.MODE === 'test') return 'zh'
  const list = typeof navigator !== 'undefined' ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : []
  const first = (list[0] ?? 'zh').toLowerCase()
  return first.startsWith('zh') ? 'zh' : 'en'
}

export const lang: Lang = savedLang() ?? 'zh'
export const isEnglish = lang === 'en'

/** 下载英文字典（中文界面不用下载）。force：不管界面是什么语言都下载（测试用） */
export async function loadDictionary(force = false): Promise<void> {
  if ((lang !== 'en' && !force) || Object.keys(en).length) return
  en = (await import('./english')).default
}

/** 换语言（null 是用默认的中文），刷新页面生效 */
export function setLang(next: Lang | null) {
  try {
    if (next) localStorage.setItem(KEY, next)
    else localStorage.removeItem(KEY)
  } catch { /* 存不了就算了 */ }
  location.reload()
}

/**
 * 填变量：{n} 换成值。英文的单复数写 {n:game|games}，n 是 1 时得到 "1 game"，否则 "3 games"
 */
function fill(s: string, vars?: Record<string, string | number>): string {
  if (!vars) return s
  return s
    .replace(/\{(\w+):([^|}]*)\|([^}]*)\}/g, (m, k: string, one: string, many: string) => (k in vars ? `${vars[k]} ${Number(vars[k]) === 1 ? one : many}` : m))
    .replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
}

/**
 * 同一个中文在不同地方英文不一样时，键后面加“##说明”区分，比如 t('发角色##单个座位')：
 * 中文显示“##”前面的部分，英文按整个键查
 */
const shown = (zh: string) => { const i = zh.indexOf('##'); return i < 0 ? zh : zh.slice(0, i) }

/** 翻译一句界面文字。zh 是中文原文（也是查英文的键） */
export function t(zh: string, vars?: Record<string, string | number>): string {
  return fill(lang === 'en' ? (en[zh] ?? shown(zh)) : shown(zh), vars)
}

/** 指定语言翻译（比如按玩家手机的语言生成文字） */
export function tIn(l: Lang, zh: string, vars?: Record<string, string | number>): string {
  return fill(l === 'en' ? (en[zh] ?? shown(zh)) : shown(zh), vars)
}

/** 给 toLocaleDateString 这类用的语言代码 */
export const locale = lang === 'en' ? 'en-US' : 'zh-CN'

/** 英文字典（先 loadDictionary），测试用来检查有没有漏翻 */
export const englishDictionary = (): Readonly<Record<string, string>> => en

if (typeof document !== 'undefined') document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN'
