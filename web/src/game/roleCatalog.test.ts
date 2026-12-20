import { describe, expect, it } from 'vitest'
import { buildRoleCatalog, firstNightZones, infoOrderOf, otherNightSpots } from './roleCatalog'

const role = (name: string, team: string, ability: string, extra: Record<string, unknown> = {}) => ({ id: name, name, team, ability, ...extra })

describe('角色总表', () => {
  it('首夜按段落算位置，编号不同的剧本也能比', () => {
    expect(firstNightZones([1, 30, 50, 90], [40, 60])).toEqual([0 + 1 / 3, 0 + 2 / 3, 1.5, 2.5])
    expect(otherNightSpots([5, 1, 9])).toEqual([0.5, 0.25, 0.75])
    expect(infoOrderOf([role('甲', 'townsfolk', 'x', { firstNight: 1010 }), role('乙', 'minion', 'y', { firstNight: 2010 }), role('丙', 'demon', 'z', { firstNight: 3010 })])).toEqual([2000, 3000])
    expect(infoOrderOf([{ id: '_meta', minionInfo: 12, demonInfo: 13 }])).toEqual([12, 13])
  })

  it('同名同类型的只留一个，能力取用得最多的写法，记几份剧本用过', () => {
    const { roles } = buildRoleCatalog([
      { id: 'a', items: [{ id: '_meta' }, role('洗衣妇', 'townsfolk', '你会得知一个镇民。', { firstNight: 1010, reminders: ['镇民', '错误'] }), role('投毒者', 'minion', '每晚毒一个人。', { firstNight: 2010, otherNight: 10 })] },
      { id: 'b', items: [role('洗衣妇', 'townsfolk', '你会得知 一个镇民。', { firstNight: 1, image: 'https://x/w.png' }), role('投毒者', 'minion', '改过的能力。', { firstNight: 9 })] },
      { id: 'c', items: [role('洗衣妇', 'townsfolk', '别的写法', { image: 'data:image/png;base64,AAAA' })] },
    ])
    const w = roles.find((r) => r.name === '洗衣妇')!
    expect(w.uses).toBe(3)
    expect(w.ability).toBe('你会得知一个镇民。')
    expect(w.image).toBe('https://x/w.png')
    expect(w.reminders).toEqual(['镇民', '错误'])
    expect(w.first).toBeGreaterThan(0)
    expect(w.first).toBeLessThan(1)
    const p = roles.find((r) => r.name === '投毒者')!
    expect(p.first).toBeGreaterThanOrEqual(1)
    expect(roles[0].name).toBe('洗衣妇')
  })

  it('嵌着的图记成剧本编号和第几项，只写英文的官方角色不收', () => {
    const { roles } = buildRoleCatalog([{ id: 'k', items: [{ id: '_meta' }, role('甲', 'demon', '能力', { image: 'data:image/png;base64,AA' }), role('Imp', 'demon', 'Each night*…')] }])
    expect(roles.map((r) => r.name)).toEqual(['甲'])
    expect(roles[0].image).toBe('@k/1')
  })

  it('收集相克，同一对只留一条', () => {
    const { jinxes } = buildRoleCatalog([
      { id: 'a', items: [{ id: 'j1', name: '甲 & 乙', team: 'a jinxed', ability: '规则一' }] },
      { id: 'b', items: [{ id: 'j2', name: '乙&甲', team: 'a jinxed', ability: '规则一' }, { id: 'j3', name: '丙 & 丁', team: 'a jinxed', ability: '规则二' }] },
    ])
    expect(jinxes).toEqual([{ a: '甲', b: '乙', text: '规则一', uses: 2 }, { a: '丙', b: '丁', text: '规则二', uses: 1 }])
  })
})
