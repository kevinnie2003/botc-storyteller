import { describe, expect, it } from 'vitest'
import { draftToScript, scriptToDraft } from './convert'
import { blankRole, endOfNight, moveInNight, newDraft, nightSteps, type DraftRole } from './draft'
import { loadGameData } from '../game/loadScript'

const role = (name: string, team: DraftRole['team'], extra: Partial<DraftRole> = {}): DraftRole => ({ ...blankRole(team, []), key: name, id: `id_${name}`, name, ability: `${name}的能力`, custom: false, ...extra })

describe('剧本工坊：草稿和剧本 JSON', () => {
  const draft = () => ({
    ...newDraft(), name: '测试剧本', author: '作者',
    roles: [
      role('洗衣妇', 'townsfolk', { firstAt: 2.5, reminders: ['镇民', '错误'], firstNightReminder: '展示镇民' }),
      role('哲学家', 'townsfolk', { firstAt: 0.5, otherAt: 0.2 }),
      role('投毒者', 'minion', { firstAt: 1.5, otherAt: 0.1 }),
      role('小恶魔', 'demon', { otherAt: 0.6, custom: true }),
    ],
    rules: [{ name: '负伤', text: '受伤的人不能提名' }],
    jinxes: [{ a: '投毒者', b: '小恶魔', text: '一条相克' }],
  })

  it('夜晚顺序按段落编号，“所有爪牙”2000、“恶魔”3000', () => {
    const items = draftToScript(draft())
    const by = (n: string) => items.find((x) => x.name === n)!
    expect(items[0]).toMatchObject({ id: '_meta', name: '测试剧本', author: '作者', minionInfo: 2000, demonInfo: 3000, status: [{ name: '负伤', skill: '受伤的人不能提名' }] })
    expect(by('哲学家').firstNight).toBe(1010)
    expect(by('投毒者').firstNight).toBe(2010)
    expect(by('洗衣妇').firstNight).toBe(3010)
    expect(by('洗衣妇').firstNightReminder).toBe('展示镇民')
    expect(by('小恶魔').firstNight).toBe(0)
    expect([by('投毒者').otherNight, by('哲学家').otherNight, by('小恶魔').otherNight]).toEqual([100, 200, 300])
    expect(by('小恶魔').edition).toBe('custom')
    // 相克写两遍
    expect(by('投毒者').jinxes).toEqual([{ id: 'id_小恶魔', reason: '一条相克' }])
    expect(items.at(-1)).toEqual({ id: 'jinx_1', name: '投毒者 & 小恶魔', team: 'a jinxed', ability: '一条相克' })
  })

  it('魔典读得出来，相克只算一条', () => {
    const loaded = loadGameData(draftToScript(draft()))
    expect(loaded.playName).toBe('测试剧本')
    expect(loaded.jinxList.filter((j) => j.type === 1)).toHaveLength(1)
    expect(loaded.infoOrder).toEqual([2000, 3000])
  })

  it('写出去再读回来，内容和顺序不变', () => {
    const d = draft()
    const back = scriptToDraft(draftToScript(d), newDraft())
    expect(back.name).toBe('测试剧本')
    expect(back.rules).toEqual(d.rules)
    expect(back.jinxes).toEqual(d.jinxes)
    const order = (x: typeof d, first: boolean) => nightSteps(x.roles, first).map((s) => (s.kind === 'role' ? s.role.name : s.kind))
    expect(order(back, true)).toEqual(order(d, true))
    expect(order(back, false)).toEqual(order(d, false))
    expect(back.roles.find((r) => r.name === '洗衣妇')!.reminders).toEqual(['镇民', '错误'])
    expect(back.roles.find((r) => r.name === '小恶魔')!.custom).toBe(true)
  })

  it('拖动夜晚顺序：放到前后两项中间，能拖过“所有爪牙”', () => {
    const d = draft()
    // 首夜现在是：哲学家、所有爪牙、投毒者、恶魔、洗衣妇。把洗衣妇移到最前
    const moved = moveInNight(d.roles, '洗衣妇', 0, true)
    expect(nightSteps(moved, true).map((s) => (s.kind === 'role' ? s.role.name : s.kind))).toEqual(['洗衣妇', '哲学家', 'minion', '投毒者', 'demon'])
    const toEnd = moveInNight(d.roles, '哲学家', 4, true)
    expect(nightSteps(toEnd, true).map((s) => (s.kind === 'role' ? s.role.name : s.kind))).toEqual(['minion', '投毒者', 'demon', '洗衣妇', '哲学家'])
    expect(endOfNight(d.roles, true)).toBeGreaterThan(2.5)
    expect(endOfNight(d.roles, false)).toBeGreaterThan(0.6)
  })
})
