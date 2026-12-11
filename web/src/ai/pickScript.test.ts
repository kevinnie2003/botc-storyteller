import { describe, expect, it } from 'vitest'
import type { LibraryEntry } from '../game/scriptLibrary'
import { customAbilities, entryText, parsePicks, parseWants, shortlist } from './pickScript'

const base = '洗衣妇 厨师 共情者 占卜师 僧侣 守鸦人 贞洁者 猎手 士兵 镇长 管家 酒鬼 圣徒 陌客 投毒者 间谍 男爵'.split(' ')
const entry = (id: string, extra: Partial<LibraryEntry> & { demon?: string } = {}): LibraryEntry => ({
  id, name: `剧本${id}`, author: '', roles: [...base, extra.demon ?? '小恶魔'], counts: [10, 4, 3, 1], demonIcons: [], tags: [], at: 0, ...extra,
})
const none = { must: [], avoid: [], like: [], dislike: [], tags: [], sets: [] }
const ids = (l: LibraryEntry[]) => l.map((e) => e.id)

describe('AI 选剧本', () => {
  it('条件里只留库里有的角色和认得的分类', () => {
    const w = parseWants({ must: ['小恶魔', '不存在'], avoid: ['小恶魔', '间谍'], tags: ['starter', 'user', '乱写'], sets: ['official', 'x'], like: '厨师' }, [entry('a')])
    expect(w).toEqual({ must: ['小恶魔'], avoid: ['间谍'], like: [], dislike: [], tags: ['starter'], sets: ['official'] })
    expect(parseWants(null, [])).toEqual(none)
  })
  it('点名要的角色、分类排在前面，最近用过的不给', () => {
    const lib = [entry('a'), entry('b', { demon: '普卡' }), entry('c', { tags: ['starter'] }), entry('d', { demon: '普卡', tags: ['starter'] }), entry('e', { demon: '普卡', tags: ['starter'] })]
    expect(ids(shortlist(lib, { ...none, must: ['普卡'], tags: ['starter'] }, new Set(['e']), 3))).toEqual(['d', 'b', 'c'])
  })
  it('要适合新手的，官方剧本一定在里面', () => {
    const lib = [entry('a', { tags: ['starter'] }), entry('b', { tags: ['starter'] }), entry('tb', { tags: ['official'] })]
    expect(ids(shortlist(lib, { ...none, tags: ['starter'] }, new Set(), 1))).toEqual(['tb'])
  })
  it('不要的排到最后，合适的角色多的靠前', () => {
    const lib = [entry('a', { demon: '利维坦' }), entry('b'), entry('c', { demon: '涡流' })]
    expect(ids(shortlist(lib, { ...none, avoid: ['利维坦'], like: ['涡流'] }, new Set(), 3, () => 0))).toEqual(['c', 'b', 'a'])
  })
  it('没说要什么时不给特别玩法的', () => {
    const lib = [entry('fun', { tags: ['fun'] }), entry('a'), entry('b')]
    expect(ids(shortlist(lib, null, new Set(), 2)).sort()).toEqual(['a', 'b'])
    expect(ids(shortlist(lib, { ...none, tags: ['fun'] }, new Set(), 1))).toEqual(['fun'])
  })
  it('读 AI 选的：编号从 1 开始，编号不对、重复的去掉，最多三份', () => {
    const lib = ['a', 'b', 'c', 'd'].map((x) => entry(x))
    expect(parsePicks({ picks: [{ n: 2, why: ' 好玩 ' }, { n: 9, why: '' }, { n: '2' }, { n: 1 }, null, { n: 3 }, { n: 4 }] }, lib)).toEqual([{ id: 'b', why: '好玩' }, { id: 'a', why: '' }, { id: 'c', why: '' }])
    expect(parsePicks('x', lib)).toEqual([])
  })
  it('不是官方的角色才写能力，同一个只写一次', () => {
    const script = [{ id: '_meta', name: '某剧本' }, 'imp', { name: '厨师', team: 'townsfolk', ability: '官方的' }, { name: '道士', team: 'townsfolk', ability: '甲\n乙' }, { name: '旅行的', team: 'traveler', ability: '丙' }]
    expect(customAbilities([script, script], (n) => n === '厨师')).toEqual(['道士：甲 乙'])
  })
  it('发给 AI 的写法', () => {
    expect(entryText(entry('a', { tags: ['prize'] }), 1)).toMatch(/^1\. 剧本a（官方角色，比赛优选.*）\n镇民：洗衣妇、.*；外来者：管家、酒鬼、圣徒、陌客；爪牙：投毒者、间谍、男爵；恶魔：小恶魔$/)
  })
})
