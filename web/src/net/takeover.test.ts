// 说书人换设备接着带：对出哪些已经记过、发过什么角色；同步时跳过传不上去的
import { describe, expect, it } from 'vitest'
import { syncEach } from './accountSync'
import { dealtFrom, loggedResponses, loggedWhispers } from './takeover'
import type { GameLogEntry } from '../game/types'
import type { RoomMessage, Whisper } from './protocol'

const log = (messager: number, message: string, extra: Partial<GameLogEntry> = {}) => ({ type: 3, messager, message, playerNumbers: [], ...extra }) as unknown as GameLogEntry
const msg = (m: Partial<RoomMessage>) => ({ id: 'm', seat: 0, text: '', sentAt: 1, ...m }) as RoomMessage

describe('换设备接着带', () => {
  it('记过的私信认得出来，别人说的一样的话不算', () => {
    const ws = [{ id: 'a', seat: 0, kind: 'text', text: '在吗' }, { id: 'b', seat: 1, kind: 'text', text: '在吗' }] as Whisper[]
    expect(loggedWhispers([log(1, '私信：在吗')], ws, (w) => `私信：${w.text}`)).toEqual(['a'])
  })
  it('回了没记的要补记；没回的、记过的不补（文字不一样但选的座位一样也算记过）', () => {
    const list = [
      msg({ id: '没回', kind: 'choose', count: 1 }), msg({ id: '记过', kind: 'choose', count: 1, picks: [2] }),
      msg({ id: '没记', kind: 'choose', count: 1, picks: [4], seat: 1 }), msg({ id: '普通', kind: 'text' }), msg({ id: '回答', kind: 'ask', reply: '好' }),
    ]
    const known = loggedResponses([log(1, 'picked 3', { playerNumbers: [3] }), log(1, '好')], list, (m) => m.reply ?? '选了')
    expect(known.map((m) => m.id)).toEqual(['没回', '记过', '普通', '回答'])
  })
  it('发过的角色：和现在一样、另发了一张的算没变；换过角色的照发的那张算', () => {
    const role = (seat: number, name: string, extra = {}) => msg({ seat, kind: 'role', role: { name, ability: '', imageURL: '', team: '' }, ...extra })
    const list = [role(0, '厨师'), role(1, '镇长'), role(2, '僧侣'), role(3, '士兵', { cancelled: true }), role(0, '占卜师')]
    expect(dealtFrom(list, ['占卜师', '小恶魔', '投毒者', '士兵'], (seat) => seat === 1)).toEqual({ 0: '占卜师', 1: '小恶魔', 2: '僧侣' })
  })
})

describe('同步一项一项传', () => {
  it('一局传不上去，跳过它接着传；断网直接停', async () => {
    const sent: string[] = []
    const one = async (id: string) => { if (id.startsWith('坏')) throw new Error(id); sent.push(id) }
    expect(await syncEach(['a', '坏的', 'b'], one, () => false)).toEqual([{ id: '坏的', reason: '坏的' }])
    expect(sent).toEqual(['a', 'b'])
    await expect(syncEach(['坏网', 'c'], one, () => true)).rejects.toThrow('坏网')
    expect(sent).toEqual(['a', 'b'])
  })
})

describe('一条记录只对一条消息', () => {
  it('两晚选了同一个人，只记下了第一晚的：第二晚的要补记', () => {
    const list = [msg({ id: '第一晚', kind: 'choose', picks: [3] }), msg({ id: '第二晚', kind: 'choose', picks: [3] })]
    expect(loggedResponses([log(1, 'picked 4', { playerNumbers: [4] })], list, () => '选了 4号').map((m) => m.id)).toEqual(['第一晚'])
  })
  it('两句一样的私信，只记下了一句：另一句要补记', () => {
    const ws = [{ id: 'a', seat: 0, kind: 'text', text: '好' }, { id: 'b', seat: 0, kind: 'text', text: '好' }] as Whisper[]
    expect(loggedWhispers([log(1, '私信：好')], ws, (w) => `私信：${w.text}`)).toEqual(['a'])
  })
})
