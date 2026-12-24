import { describe, expect, it } from 'vitest'
import { cleanScript, cleanTags, hasTag, matchedRoles, scriptKey, scriptSummary, searchLibrary, UPLOAD_TAGS, type LibraryEntry } from './scriptLibrary'

const entry = (name: string, author: string, roles: string[], more: Partial<LibraryEntry> = {}): LibraryEntry => ({ id: name, name, author, roles, counts: [0, 0, 0, 0], demonIcons: [], tags: [], at: 0, ...more })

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

  it('整理剧本：写在角色身上的相克留着，另一个角色不在剧本里的、没写内容的不要', () => {
    const out = cleanScript([
      { id: 'a', name: '甲', team: 'minion', ability: '能力', jinxes: [{ id: 'b', reason: ' 规则 ', extra: 1 }, { id: 'imp', reason: '官方角色只写编号' }, { id: 'nobody', reason: '不在剧本里' }, { id: 'b' }, null] },
      { id: 'b', name: '乙', team: 'demon', ability: '能力', jinxes: [] }, 'imp',
    ], '名字', '作者')
    expect(out.slice(1)).toEqual([
      { id: 'a', name: '甲', team: 'minion', ability: '能力', jinxes: [{ id: 'b', reason: '规则' }, { id: 'imp', reason: '官方角色只写编号' }] },
      { id: 'b', name: '乙', team: 'demon', ability: '能力' }, 'imp',
    ])
    expect(cleanScript(out, '名字', '作者')).toEqual(out)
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

  it('特点：几个都留，不认得的去掉；角色少的自动算小型局；大家上传看是不是上传的', () => {
    expect(cleanTags(['fun', 'prize', '乱写', 'fun'])).toEqual(['prize', 'fun'])
    expect(cleanTags('starter,prize')).toEqual(['starter', 'prize'])
    expect(cleanTags('folk')).toEqual([])
    expect(cleanTags(['official', 'starter'], UPLOAD_TAGS)).toEqual(['starter'])
    const small = entry('小', '', [], { counts: [6, 2, 2, 1] }), big = entry('大', '', [], { counts: [13, 4, 4, 4], tags: ['prize', 'brawl'], uploaded: true })
    expect(hasTag(small, 'small')).toBe(true)
    expect(hasTag(big, 'small')).toBe(false)
    expect(['prize', 'brawl', 'user', 'fun'].filter((t) => hasTag(big, t))).toEqual(['prize', 'brawl', 'user'])
  })
})
