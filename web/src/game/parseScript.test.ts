// 剧本 JSON 读不出来时说清楚原因
import { describe, expect, it } from 'vitest'
import { parseScriptJSON } from './parseScript'

const role = { id: 'a', name: '洗衣妇', team: 'townsfolk', ability: '能力' }
const error = (text: string) => { const r = parseScriptJSON(text); return 'error' in r ? r.error : '' }

describe('读剧本 JSON', () => {
  it('正常的读得出来：带 BOM、夹着不认得的编号、只写官方编号的', () => {
    const r = parseScriptJSON(`﻿${JSON.stringify([{ id: '_meta', name: '剧本' }, role, 3, null])}`)
    expect('items' in r && r.items.length).toBe(2)
    expect(error('["washerwoman"]')).toBe('')
  })
  it('不是 JSON、没下载完整', () => {
    expect(error('<html></html>')).toMatch('不是有效的剧本 JSON')
    expect(error('')).toMatch('不是有效的剧本 JSON')
    expect(error(JSON.stringify([role]).slice(0, -5))).toMatch('不是有效的剧本 JSON')
  })
  it('是 JSON 但里面没有角色', () => {
    for (const v of [{}, [], [{ id: '_meta', name: '剧本' }], [{ id: 'a', name: '没写阵营' }], { roles: [role] }]) expect(error(JSON.stringify(v))).toMatch('未检测到有效角色')
  })
})
