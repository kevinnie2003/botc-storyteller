import { describe, expect, it } from 'vitest'
import { OFFICIAL_IDS } from './officialIds'
import { normalizeRoleId, officialRoles } from './officialRoles'

describe('官方角色 id 名单', () => {
  it('和英文官方角色库一样', () => {
    expect([...OFFICIAL_IDS].sort()).toEqual(officialRoles.map((r) => normalizeRoleId(r.id)).sort())
  })
})
