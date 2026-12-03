// 全部英文字典合成一份（单独打包，英文界面才下载，见 index.ts 的 loadDictionary）
const dictModules = import.meta.glob<{ default: Record<string, string> }>('./en/*.ts', { eager: true })
const en: Record<string, string> = Object.assign({}, ...Object.values(dictModules).map((m) => m.default))
export default en
