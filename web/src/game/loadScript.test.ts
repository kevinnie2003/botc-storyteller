import { describe, expect, it } from 'vitest'
import { demonInfo, minionInfo } from './builtins'
import { loadGameData, loricAsFabled } from './loadScript'
import { nightOrder } from './nightOrder'

const role = (name: string, team: string, firstNight = 0, more: object = {}) => ({ id: name, name, team, ability: '能力', firstNight, otherNight: 0, ...more })
const first = (items: Record<string, unknown>[]) => nightOrder([], loadGameData(items).playableCharacters, true).night.map((x) => x.characterName)

describe('读剧本', () => {
  it('旅行者写成 traveller 也认', () => {
    const s = loadGameData([role('洗衣妇', 'townsfolk'), role('自制旅行者', 'traveller')])
    expect(s.travelers.map((c) => c.name)).toEqual(['自制旅行者'])
    expect(s.travelers[0].team).toBe('traveler')
  })

  it('奇遇角色（loric）和传奇角色列在一起，不发给玩家，带的标记还在', () => {
    const s = loadGameData([role('洗衣妇', 'townsfolk'), role('哨兵', 'fabled'), role('忘川', 'loric', 0, { reminders: ['忘却'] })])
    expect(s.fabled.map((c) => [c.name, c.team])).toEqual([['哨兵', 'fabled'], ['忘川', 'fabled']])
    expect(s.playableCharacters.some((c) => c.name === '忘川')).toBe(false)
    expect(s.characters.filter((c) => c.name === '忘川').map((c) => c.team)).toEqual(['fabled'])
    expect(s.allReminders.some((r) => r.from === '忘川' && r.effect === '忘却' && r.team === 5)).toBe(true)
  })

  it('以前存下来的局里的奇遇角色，打开时归到传奇角色；没有的原样不动', () => {
    const now = loadGameData([role('洗衣妇', 'townsfolk'), role('哨兵', 'fabled'), role('忘川', 'loric')])
    const [sentinel, loric] = now.fabled
    const saved = { ...loric, team: 'loric' }
    const old = { characters: now.characters.map((c) => (c.name === '忘川' ? saved : c)), playableCharacters: [...now.playableCharacters, saved], fabled: [sentinel] }
    const out = loricAsFabled(old)
    expect(out.fabled).toEqual(now.fabled)
    expect(out.playableCharacters).toEqual(now.playableCharacters)
    expect(out.characters).toEqual(now.characters)
    expect(loricAsFabled(now).fabled).toBe(now.fabled)
  })

  it('剧本里自己写了标记的旅行者，不再补一份官方的；没写的照样补', () => {
    const own = loadGameData([
      { id: 'imp', name: '小恶魔', team: 'demon', ability: '' },
      { id: 'scapegoat', name: '替罪羊', team: 'traveler', ability: '', reminders: ['已被处决'] },
      { id: 'thief', name: '窃贼', team: 'traveler', ability: '', reminders: ['负票数'] },
    ])
    expect(own.allReminders?.filter((r) => r.from === '窃贼')).toHaveLength(1)
    expect(own.allReminders?.some((r) => r.from === '官员')).toBe(true)
  })

  it('相克规则不当成角色，带的标记还在；写了夜晚顺序的留在夜晚顺序里', () => {
    const s = loadGameData([
      role('洗衣妇', 'townsfolk', 32),
      role('方古&红唇女郎', 'a jinxed', 0, { remindersGlobal: ['受伤'] }),
      role('特殊规则：舞曲渐起', 'a jinxed', 5),
    ])
    expect(s.jinxList.map((j) => j.name)).toEqual(['方古&红唇女郎', '特殊规则：舞曲渐起'])
    const o = nightOrder([], s.playableCharacters, true)
    expect(o.idle.map((x) => x.characterName)).not.toContain('方古&红唇女郎')
    expect(o.night.map((x) => x.characterName)).toContain('特殊规则：舞曲渐起')
    expect(s.allReminders.some((r) => r.effect === '受伤')).toBe(true)
  })

  it('写在角色身上的相克（jinxes）也认；和单独一条的重复时只留一条', () => {
    const a = { ...role('浪人', 'townsfolk'), id: 'x_langren', jinxes: [{ id: 'x_zuolun', reason: '第一条' }, { id: 'x_meiyou', reason: '对不上的不要' }] }
    const b = { ...role('上膛左轮', 'demon'), id: 'x_zuolun', jinxes: [{ id: 'x_zhenjie', reason: '第二条' }] }
    const c = { ...role('贞洁者', 'townsfolk'), id: 'x_zhenjie' }
    expect(loadGameData([a, b, c]).jinxList).toEqual([
      { name: '浪人 & 上膛左轮', imageURL: '', type: 1, description: '第一条' },
      { name: '上膛左轮 & 贞洁者', imageURL: '', type: 1, description: '第二条' },
    ])
    // 两种写法都有：单独一条的在前，角色身上那条不再加（名字顺序反过来、文字不一样也算同一对）
    const both = loadGameData([a, b, c, role('上膛左轮&浪人', 'a jinxed', 0, { ability: '单独写的' })])
    expect(both.jinxList.map((j) => j.description)).toEqual(['单独写的', '第二条'])
    expect(both.playableCharacters.slice(0, 3).map((x) => x.name)).toEqual(['浪人', '上膛左轮', '贞洁者'])
  })

  it('所有爪牙、恶魔排在哪：一两位数的编号', () => {
    const names = ['哲学家', '所有爪牙', '告密者', '疯子', '恶魔', '国王', '投毒者']
    const roles = [role('投毒者', 'minion', 17), role('国王', 'townsfolk', 9), role('疯子', 'outsider', 7), role('告密者', 'outsider', 5), role('哲学家', 'townsfolk', 3)]
    expect(first([{ id: '_meta', name: '剧本' }, ...roles])).toEqual(names)
    expect(first(roles)).toEqual(names)
  })

  it('几百几千的编号', () => {
    const roles = [role('哲学家', 'townsfolk', 300), role('魔术师', 'townsfolk', 1100), role('告密者', 'outsider', 2100), role('疯子', 'outsider', 2300), role('国王', 'townsfolk', 3100), role('投毒者', 'minion', 4600)]
    expect(first([{ id: '_meta', name: '剧本' }, ...roles])).toEqual(['哲学家', '魔术师', '所有爪牙', '告密者', '疯子', '恶魔', '国王', '投毒者'])
  })

  it('剧本自己写了位置就照它的，写成字符串也认', () => {
    const s = loadGameData([{ id: '_meta', name: '剧本', minionInfo: '20', demonInfo: 30 }, role('洗衣妇', 'townsfolk', 32)])
    expect(s.infoOrder).toEqual([20, 30])
    expect([minionInfo.order, demonInfo.order]).toEqual([20, 30])
  })

  it('剧本自带的特殊规则', () => {
    const s = loadGameData([{
      id: '_meta', name: '剧本',
      status: [{ name: '变幻之神', skill: '本局有两名说书人。' }],
      state: [{ stateName: '负伤', stateDescription: '第一条<br>第二条' }, { stateName: '天气事件', stateDesc: '每晚公开宣布。' }, { stateName: '', stateDescription: '没有名字' }, { stateName: '空的', stateDescription: '' }],
      bootlegger: ['摆渡人的能力改了。'],
    }, role('洗衣妇', 'townsfolk')])
    expect(s.jinxList.map((j) => [j.name, j.description, j.type])).toEqual([
      ['变幻之神', '本局有两名说书人。', 0], ['负伤', '第一条\n第二条', 0], ['天气事件', '每晚公开宣布。', 0], ['特殊规则', '没有名字', 0], ['私货商人', '摆渡人的能力改了。', 0],
    ])
  })
})
