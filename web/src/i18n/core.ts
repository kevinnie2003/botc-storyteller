// 翻译的核心：t()、当前语言。不碰 DOM、不用 Vite 的东西，中转算成就时也引用（account/achievements.ts、stats.ts 从这里拿 t）。
// 界面代码照旧从 i18n/index.ts 引用，那里多了下载英文字典、换语言

export type Lang = 'zh' | 'en'

/** localStorage 里存用户选的语言；没有就用中文 */
export const LANG_KEY = 'Language'

let en: Record<string, string> = {}
/** 下载好的英文字典（index.ts 的 loadDictionary） */
export const setDictionary = (d: Record<string, string>) => { en = d }

type KV = { getItem(k: string): string | null }
export function savedLang(): Lang | null {
  try {
    const v = (globalThis as { localStorage?: KV }).localStorage?.getItem(LANG_KEY) ?? null
    return v === 'zh' || v === 'en' ? v : null
  } catch { return null }
}

export const lang: Lang = savedLang() ?? 'zh'
export const isEnglish = lang === 'en'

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
