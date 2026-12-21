import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadOutbox, saveOutbox } from './outboxStore'
import type { ClientMessage } from './protocol'

const msg = (id: string): ClientMessage => ({ type: 'whisper', id, kind: 'text', text: '你好' } as ClientMessage)

describe('没确认送到的消息刷新后还在', () => {
  beforeEach(() => {
    const data = new Map<string, string>()
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) })
  })
  it('同一个房间、同一个座位取得回来，顺序不变', () => {
    saveOutbox('ABCD', 't1', new Map([['w:1', msg('1')], ['w:2', msg('2')]]))
    expect(loadOutbox('ABCD', 't1').map(([k]) => k)).toEqual(['w:1', 'w:2'])
  })
  it('换了房间、换了座位的不要；都送到了就清掉', () => {
    saveOutbox('ABCD', 't1', new Map([['w:1', msg('1')]]))
    expect(loadOutbox('ABCE', 't1')).toEqual([])
    expect(loadOutbox('ABCD', 't2')).toEqual([])
    expect(loadOutbox('ABCD', '')).toEqual([])
    saveOutbox('ABCD', 't1', new Map())
    expect(loadOutbox('ABCD', 't1')).toEqual([])
  })
})
