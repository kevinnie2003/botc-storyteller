import { describe, expect, it } from 'vitest'
import { buildRoleCatalog, commonCatalog, firstNightZones, infoOrderOf, otherNightSpots } from './roleCatalog'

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

  it('名字只差圆点、短横线的合成一个，相克也是', () => {
    const one = (name: string, jinx: string) => [{ id: 'x', name, team: 'demon', ability: '能力' }, { id: 'j', name: jinx, team: 'a jinxed', ability: '规则' }]
    const { roles, jinxes } = buildRoleCatalog([
      { id: 'a', items: one('诺·达鲺', '诺·达鲺 & 甲') },
      { id: 'b', items: one('诺-达鲺', '诺-达鲺 & 甲') },
      { id: 'c', items: one('诺-达鲺', '甲 & 诺-达鲺') },
    ])
    expect(roles.map((r) => [r.name, r.uses])).toEqual([['诺-达鲺', 3]])
    expect(jinxes).toEqual([{ a: '诺-达鲺', b: '甲', text: '规则', uses: 3 }])
  })
  it('图标取打得开的里面用得最多的，常失效的图床排在后面', () => {
    const role = (image: string) => [{ id: 'x', name: '僵怖', team: 'demon', ability: '能力', image }]
    const dead = new Set(['https://dead.com/1.png'])
    const pick = (...urls: string[]) => buildRoleCatalog(urls.map((u, i) => ({ id: `s${i}`, items: role(u) })), dead).roles[0].image
    expect(pick('https://a.com/1.png', 'https://b.com/2.png', 'https://b.com/2.png')).toBe('https://b.com/2.png')
    expect(pick('https://img.picui.cn/1.png', 'https://img.picui.cn/1.png', 'https://b.com/2.png')).toBe('https://b.com/2.png')
    expect(pick('https://img.picui.cn/1.png')).toBe('https://img.picui.cn/1.png')
    // 打不开的跳过，换别的网址，再不行用剧本里嵌的图
    expect(pick('https://dead.com/1.png', 'https://dead.com/1.png', 'https://img.picui.cn/1.png')).toBe('https://img.picui.cn/1.png')
    expect(pick('https://dead.com/1.png', 'data:image/png;base64,AA')).toBe('@s1/0')
    expect(pick('https://dead.com/1.png')).toBe('https://dead.com/1.png')
    // 自己的都打不开，借用别的类型里同名角色的
    const { roles } = buildRoleCatalog([{ id: 'a', items: role('https://b.com/2.png') }, { id: 'b', items: [{ ...role('https://dead.com/1.png')[0], team: 'townsfolk' }] }], dead)
    expect(roles.map((r) => r.image)).toEqual(['https://b.com/2.png', 'https://b.com/2.png'])
  })
  it('收集相克，同一对只留一条，一份剧本里写两遍算一份', () => {
    const { jinxes } = buildRoleCatalog([
      { id: 'a', items: [{ id: 'j1', name: '甲 & 乙', team: 'a jinxed', ability: '规则一' }] },
      { id: 'b', items: [{ id: 'j2', name: '乙&甲', team: 'a jinxed', ability: '规则一' }, { id: 'j3', name: '丙 & 丁', team: 'a jinxed', ability: '规则二' }, { id: 'j4', name: '丁 & 丙', team: 'a jinxed', ability: '规则二' }] },
    ])
    expect(jinxes).toEqual([{ a: '甲', b: '乙', text: '规则一', uses: 2 }, { a: '丙', b: '丁', text: '规则二', uses: 1 }])
  })

  it('常见的一份：官方这几套的和好几份剧本用过的留下，只出现过一两次的原创不要', () => {
    const { roles, jinxes } = commonCatalog({
      roles: [{ name: '洗衣妇', team: 'townsfolk', ability: 'a', uses: 1 }, { name: '自创甲', team: 'demon', ability: 'b', uses: 3 }, { name: '自创乙', team: 'demon', ability: 'c', uses: 2 }],
      jinxes: [{ a: '洗衣妇', b: '自创甲', text: 'x', uses: 1 }, { a: '洗衣妇', b: '自创乙', text: 'y', uses: 1 }, { a: '自创乙', b: '自创丙', text: 'z', uses: 1 }],
    })
    expect(roles.map((r) => r.name)).toEqual(['洗衣妇', '自创甲'])
    // 相克有一边是常见的就留下
    expect(jinxes.map((j) => j.b)).toEqual(['自创甲', '自创乙'])
  })
})
