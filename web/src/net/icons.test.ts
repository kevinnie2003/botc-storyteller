// 剧本里嵌着的小图：挑哪些传、编号、玩家手机上按角色名补
import { describe, expect, it } from 'vitest'
import { embeddedIcons, fillIcons, iconsKey, MAX_ICONS_TEXT } from './icons'

const img = (n: number, c = 'A') => `data:image/png;base64,${c.repeat(n)}`
const role = (name: string, imageURL: string) => ({ name, imageURL })

describe('嵌着的小图', () => {
  it('只挑嵌着的小图：网址不用传，太大的不传；加起来也有上限', () => {
    expect(embeddedIcons([role('亚瑟', img(7000)), role('梅林', 'https://x/a.png'), role('刺客', img(90_000)), role('', img(10)), role('亚瑟', img(5))])).toEqual({ 亚瑟: img(7000) })
    const many = embeddedIcons(Array.from({ length: 300 }, (_, i) => role(`角色${i}`, img(9900))))
    expect(Object.keys(many).length).toBe(100)
    expect(JSON.stringify(many).length).toBeLessThanOrEqual(MAX_ICONS_TEXT)
  })
  it('编号：图一样编号一样，图变了编号变，没有图是空的', () => {
    expect(iconsKey({})).toBe('')
    expect(iconsKey({ 亚瑟: img(50) })).toBe(iconsKey({ 亚瑟: img(50) }))
    expect(iconsKey({ 亚瑟: img(50) })).not.toBe(iconsKey({ 亚瑟: img(50, 'B') }))
  })
  it('图标空着的按角色名补：剧本、角色牌、魔典、夜晚顺序；有网址的、没有小图的不动', () => {
    const icons = { 亚瑟: img(9) }
    const msg = [{ id: 'm', kind: 'role', role: { ...role('亚瑟', ''), ability: '能力' } }, { id: 'n', grimoire: { seats: [{ role: role('亚瑟', '') }, { role: role('刺客', '') }], bluffs: [role('梅林', 'https://x/a.png')] } }, { id: 'o' }]
    const out = fillIcons(msg, icons)
    expect(out[0].role!.imageURL).toBe(icons.亚瑟)
    expect(out[1].grimoire!.seats.map((s) => s.role.imageURL)).toEqual([icons.亚瑟, ''])
    expect(out[1].grimoire!.bluffs[0].imageURL).toBe('https://x/a.png')
    expect(out[2]).toEqual({ id: 'o' })
    expect(fillIcons({ night: [{ characterName: '亚瑟', imageURL: '', playerID: 3 }] }, icons).night[0].imageURL).toBe(icons.亚瑟)
    // 收到的不改；null、没有小图原样返回
    expect(msg[0].role!.imageURL).toBe('')
    expect(fillIcons(null, icons)).toBeNull()
    expect(fillIcons(msg, {})).toBe(msg)
  })
})
