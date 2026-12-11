import { describe, expect, it } from 'vitest'
import { cleanScript, guessTag, libraryOrder, matchedRoles, scriptKey, scriptSummary, searchLibrary, sortLibrary, type LibraryEntry } from './scriptLibrary'

const entry = (name: string, author: string, roles: string[], more: Partial<LibraryEntry> = {}): LibraryEntry => ({ id: name, name, author, roles, counts: [0, 0, 0, 0], demonIcons: [], tag: 'other', at: 0, ...more })

describe('剧本库', () => {
  it('整理剧本：只留用得到的字段，大图、奇怪的网址不要', () => {
    const out = cleanScript([
      { id: '_meta', name: '旧', author: '旧', logo: 'x', state: [{ stateName: '负伤', stateDescription: '受伤' }], minionInfo: '4.5' },
      { id: 'a', name: ' 萨满 ', team: 'minion', ability: '能力', image: ['', 'https://x/y.png'], firstNight: '12', otherNight: 0, reminders: ['中毒', 3], setup: 1, flavor: '废话' },
      { id: 'b', name: '乙', team: 'demon', ability: '能力', image: `data:image/png;base64,${'A'.repeat(20_000)}` },
      { id: 'c', name: '丙', team: 'demon', ability: '能力', image: 'javascript:alert(1)' },
      'imp', null, 3, { name: '没有编号' },
    ], '新名字', '作者')
    expect(out).toEqual([
      { id: '_meta', name: '新名字', author: '作者', status: [{ name: '负伤', skill: '受伤' }], minionInfo: 4.5 },
      { id: 'a', name: '萨满', team: 'minion', ability: '能力', image: 'https://x/y.png', firstNight: 12, reminders: ['中毒'], setup: true },
      { id: 'b', name: '乙', team: 'demon', ability: '能力' }, { id: 'c', name: '丙', team: 'demon', ability: '能力' }, 'imp',
    ])
    // 再整理一次不变
    expect(cleanScript(out, '新名字', '作者')).toEqual(out)
  })

  it('角色名按阵营排，相克规则、旅行者不算', () => {
    const items = [{ name: '恶', team: 'demon' }, { name: '民', team: 'townsfolk' }, { name: '旅', team: 'traveller' }, { name: '相克', team: 'a jinxed' }]
    expect(scriptSummary(items)).toEqual({ roles: ['民', '恶'], counts: [1, 0, 0, 1], demonIcons: [''] })
  })

  it('查重只看角色和能力', () => {
    const a = { id: '1', name: '甲', team: 'minion', ability: '每个 夜晚' }, b = { id: '2', name: '乙', team: 'demon', ability: '杀人' }
    expect(scriptKey([a, b])).toBe(scriptKey([{ ...b, id: '9', image: 'x' }, { ...a, ability: '每个夜晚' }]))
    expect(scriptKey([a, b])).not.toBe(scriptKey([a, { ...b, ability: '不杀人' }]))
  })

  it('搜剧本名、作者、角色，几个词都要对上，名字对上的在前', () => {
    const list = [entry('海底都市', '甲', ['萨满', '巫女']), entry('萨满之夜', '乙', ['占卜师']), entry('别的', '萨满爱好者', []), entry('Trouble Brewing', 'TPI', ['Imp'])]
    expect(searchLibrary(list, '萨满').map((e) => e.name)).toEqual(['萨满之夜', '别的', '海底都市'])
    expect(searchLibrary(list, '萨满 甲').map((e) => e.name)).toEqual(['海底都市'])
    expect(searchLibrary(list, 'trouble').map((e) => e.name)).toEqual(['Trouble Brewing'])
    expect(searchLibrary(list, '  ')).toBe(list)
    expect(matchedRoles(list[0], '萨满 海底')).toEqual(['萨满'])
    expect(matchedRoles(list[1], '萨满')).toEqual([])
  })

  it('没在搜时官方的在前，再是新上传的', () => {
    const list = [entry('普通', '', []), entry('旧的', '', [], { tag: 'user', uploaded: true, at: 1 }), entry('新的', '', [], { tag: 'folk', uploaded: true, at: 2 }), entry('暗流涌动', '', [], { tag: 'official' })]
    expect(list.sort(libraryOrder).map((e) => e.name)).toEqual(['暗流涌动', '新的', '旧的', '普通'])
  })

  it('最新：同一批导入的不分先后；最热：开过的局数多的在前，没开过的照默认', () => {
    const day = 24 * 60 * 60 * 1000
    const list = [
      entry('乙', '', [], { at: day + 1000 }), entry('甲', '', [], { at: day, plays: 2 }), entry('暗流涌动', '', [], { tag: 'official', at: day + 60_000 }),
      entry('新加的', '', [], { at: day * 2 }), entry('热门', '', [], { at: day, plays: 9 }),
    ]
    const names = (by: 'default' | 'new' | 'hot') => sortLibrary(list, by).map((e) => e.name)
    expect(names('new')).toEqual(['新加的', '暗流涌动', '甲', '热门', '乙'])
    expect(names('hot')).toEqual(['热门', '甲', '暗流涌动', '新加的', '乙'])
    expect(names('default')[0]).toBe('暗流涌动')
    expect(list[0].name).toBe('乙')
  })

  it('上传时猜分类：没见过的角色多是全原创，人少是小型局，有一两个没见过的是部分原创', () => {
    const common = Array.from({ length: 20 }, (_, i) => `常见${i}`)
    const list = [1, 2, 3].map((i) => entry(`剧本${i}`, '', common))
    expect(guessTag(common, list)).toBe('folk')
    expect(guessTag([...common, '新角色'], list)).toBe('partial')
    expect(guessTag(common.slice(0, 11), list)).toBe('small')
    expect(guessTag(Array.from({ length: 20 }, (_, i) => `自创${i}`), list)).toBe('custom')
  })
})
