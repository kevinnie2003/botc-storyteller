import { beforeAll, describe, expect, it } from 'vitest'
import { englishDictionary, loadDictionary, t, tIn } from './index'

beforeAll(() => loadDictionary(true))

describe('中英文', () => {
  it('测试里是中文', () => {
    expect(t('取消')).toBe('取消')
  })
  it('英文：变量和单复数', () => {
    expect(tIn('en', '{n}号', { n: 3 })).toBe('#3')
    expect(tIn('en', '{n} 局', { n: 1 })).toBe('1 game')
    expect(tIn('en', '{n} 局', { n: 4 })).toBe('4 games')
    expect(tIn('zh', '{n} 局', { n: 4 })).toBe('4 局')
  })
  it('“##说明”只用来区分英文，中文不显示', () => {
    expect(tIn('zh', '发角色##单个座位')).toBe('发角色')
    expect(tIn('en', '发角色##单个座位')).toBe('Deal')
  })
  it('查不到英文就显示中文', () => {
    expect(tIn('en', '这句没有翻译')).toBe('这句没有翻译')
  })
  it('英文里没有漏掉变量', () => {
    for (const [zh, en] of Object.entries(englishDictionary())) {
      const vars = (s: string) => [...s.matchAll(/\{(\w+)(?::[^}]*)?\}/g)].map((m) => m[1]).sort().join(',')
      expect(vars(en), zh).toBe(vars(zh))
    }
  })
  // 代码里 t() 的每一句有没有英文，npm test 最后会跑 scripts/i18n-check.mjs --quiet
})
