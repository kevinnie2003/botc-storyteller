// 读剧本 JSON 文件的内容。读不出来时说清楚是哪种情况，导入的地方弹提示。测试在 parseScript.test.ts
import { expandOfficialRoles } from './officialRoles'
import { t } from '../i18n'

export type ParsedScript = { items: Record<string, unknown>[] } | { error: string }

/**
 * 最外层要是数组，里面不是对象的条目（比如官方剧本格式里只写角色 id 的字符串，不认得的）直接跳过，
 * 至少有一个写全了名字、阵营、能力的角色才能开局。
 */
export function parseScriptJSON(text: string): ParsedScript {
  let root: unknown
  try {
    // JSONSerialization 认得开头的 BOM，JSON.parse 不认
    root = JSON.parse(text.replace(/^﻿/, ''))
  } catch {
    return { error: t('文件不是有效的剧本 JSON 或未下载完整，请重新下载后重试。') }
  }
  // 英文官方剧本里官方角色只写 id（"washerwoman"），从英文官方角色库补全
  const items = Array.isArray(root) ? expandOfficialRoles(root).items : []
  const isRole = (it: Record<string, unknown>) => typeof it.id === 'string' && !it.id.includes('_meta') && typeof it.name === 'string' && typeof it.team === 'string' && typeof it.ability === 'string'
  if (!items.some(isRole)) return { error: t('未检测到有效角色。请确认文件格式标准，且每个角色均包含 id、name、team 与 ability 字段。') }
  return { items }
}
