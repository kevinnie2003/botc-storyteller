import { describe, expect, it } from 'vitest'
import { libraryOrder, roleSet, scriptSet, setOf, sortLibrary } from './librarySets'
import type { LibraryEntry } from './scriptLibrary'

const entry = (name: string, more: Partial<LibraryEntry> = {}): LibraryEntry => ({ id: name, name, author: '', roles: ['洗衣妇', '小恶魔'], counts: [0, 0, 0, 0], demonIcons: [], tags: [], at: 0, ...more })
const base = '洗衣妇 图书管理员 调查员 厨师 共情者 占卜师 送葬者 僧侣 守鸦人 贞洁者 猎手 士兵 镇长 管家 酒鬼 陌客 圣徒 投毒者 间谍 小恶魔'.split(' ')
const made = (n: number) => Array.from({ length: n }, (_, i) => `自创${i}`)

describe('用了哪一套角色', () => {
  it('官方、华灯初上、山雨欲来：看用到的最新的一套', () => {
    expect(scriptSet(base)).toBe('official')
    expect(scriptSet(['washerwoman', 'Imp', 'Fortune Teller'])).toBe('official')
    expect(scriptSet([...base, '钦天监', '混沌'])).toBe('lanterns')
    expect(scriptSet([...base, '钦天监', '巡察'])).toBe('storm')
    // 改过名字的也认
    expect(scriptSet([...base, '侍女▲', '旅店老板（改）', '蛊雕·旧'])).toBe('storm')
  })

  it('一个角色是哪一套的：写法不一样、作者改过能力的都算原来那一套', () => {
    expect(['诺-达鲺', '诺·达鲺', '占卜师↧', '寡妇※', '【魔术师】', '炼金术师'].map(roleSet)).toEqual(Array(6).fill('official'))
    expect(roleSet('西西弗斯*')).toBe(roleSet('西西弗斯'))
    expect(roleSet('自创甲')).toBe('custom')
  })

  it('万象星启要有三个以上，只有一两个多半是别人原创的重名', () => {
    expect(scriptSet([...base, '内奸', '箍桶匠', '窥私者'])).toBe('stars')
    expect(scriptSet([...base, '商人'])).toBe('partial')
    expect(scriptSet([...base, '内奸', '箍桶匠', '窥私者', ...made(4)])).toBe('partial')
  })

  it('奥德赛五个以上，群星三个以上，两样都有算奥德赛', () => {
    const odyssey = ['捕虫少年', '纹章官', '死眠少女', '双生花', '骷髅王']
    expect(scriptSet([...base, ...odyssey])).toBe('odyssey')
    expect(scriptSet([...base, ...odyssey, '阿努比斯', '领航员', '羽信使'])).toBe('odyssey')
    expect(scriptSet([...base, '阿努比斯', '领航员', '羽信使'])).toBe('cluster')
    expect(scriptSet([...base, '猎人', '画家'])).toBe('partial')
  })

  it('有别人原创的是部分原创，六成以上是全原创', () => {
    expect(scriptSet([...base, ...made(1)])).toBe('partial')
    expect(scriptSet([...base.slice(0, 8), ...made(12)])).toBe('custom')
    const e = entry('甲', { roles: made(20) })
    expect(setOf(e)).toBe('custom')
    expect(setOf(e)).toBe('custom')
  })
})

describe('剧本库怎么排', () => {
  it('没在搜时官方剧本在前，再是新上传的、新手、比赛优选，其余按角色，特别玩法在最后', () => {
    const list = [
      entry('怪玩法', { tags: ['prize', 'fun'] }), entry('原创', { roles: made(9) }), entry('普通'), entry('优选', { tags: ['prize'] }), entry('入门', { tags: ['starter', 'prize'] }),
      entry('旧的', { uploaded: true, at: 1 }), entry('新的', { tags: ['fun'], uploaded: true, at: 2 }), entry('暗流涌动', { tags: ['official'] }),
    ]
    expect(list.sort(libraryOrder).map((e) => e.name)).toEqual(['暗流涌动', '新的', '旧的', '入门', '优选', '普通', '原创', '怪玩法'])
  })

  it('评分：人少的往中间靠，一个 5 星排不过很多人打的 4.6；没人打的最后', () => {
    const list = [entry('没人打', { tags: ['official'] }), entry('一个五星', { rating: { avg: 5, n: 1 } }), entry('很多人', { rating: { avg: 4.6, n: 12 } }), entry('低分', { rating: { avg: 1, n: 1 } })]
    expect(sortLibrary(list, 'rating').map((e) => e.name)).toEqual(['很多人', '一个五星', '低分', '没人打'])
  })

  it('最新：同一批导入的不分先后；最热：开过的局数多的在前，没开过的照默认', () => {
    const day = 24 * 60 * 60 * 1000
    const list = [
      entry('乙', { at: day + 1000 }), entry('甲', { at: day, plays: 2 }), entry('暗流涌动', { tags: ['official'], at: day + 60_000 }),
      entry('新加的', { at: day * 2 }), entry('热门', { at: day, plays: 9 }),
    ]
    const names = (by: 'default' | 'new' | 'hot') => sortLibrary(list, by).map((e) => e.name)
    expect(names('new')).toEqual(['新加的', '暗流涌动', '甲', '热门', '乙'])
    expect(names('hot')).toEqual(['热门', '甲', '暗流涌动', '新加的', '乙'])
    expect(names('default')[0]).toBe('暗流涌动')
    expect(list[0].name).toBe('乙')
  })
})
