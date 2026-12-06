import { describe, expect, it } from 'vitest'
import { teamCounts } from './builtins'
import { defaultSetup } from './defaultSetup'

describe('默认配置', () => {
  it('5 到 15 人和说书人那边的表一样', () => {
    for (let n = 5; n <= 15; n++) expect(defaultSetup(n)).toEqual(teamCounts[n].slice(0, 4))
  })
  it('不到 5 人没有，超过 15 人按 15 人算', () => {
    expect(defaultSetup(4)).toBeNull()
    expect(defaultSetup(18)).toEqual(defaultSetup(15))
  })
})
