import { describe, expect, it } from 'vitest'
import { expandOfficialRoles, officialRole } from './officialRoles'
import { loadGameData } from './loadScript'

describe('英文官方角色库', () => {
  it('只写 id 的官方剧本能补全', () => {
    const script = [{ id: '_meta', name: 'Trouble Brewing', author: 'TPI' }, 'washerwoman', { id: 'fortune_teller' }, 'imp', 'poisoner', 'drunk']
    const { items, expanded } = expandOfficialRoles(script)
    expect(expanded).toBe(true)
    expect(items.map((x) => x.name)).toEqual(['Trouble Brewing', 'Washerwoman', 'Fortune Teller', 'Imp', 'Poisoner', 'Drunk'])
    const loaded = loadGameData(items)
    expect(loaded.alertMessage).toBe('')
    expect(loaded.playName).toBe('Trouble Brewing')
    const imp = loaded.playableCharacters.find((c) => c.name === 'Imp')!
    expect(imp.team).toBe('demon')
    expect(imp.otherNightOrder).toBeGreaterThan(0)
    // 投毒者在洗衣妇之前醒
    const order = (n: string) => loaded.playableCharacters.find((c) => c.name === n)!.firstNightOrder
    expect(order('Poisoner')).toBeLessThan(order('Washerwoman'))
    expect(loaded.allReminders.some((r) => r.from === 'Drunk' && r.effect === 'Is The Drunk')).toBe(true)
  })

  it('自己写了字段的照它写的来', () => {
    const { items } = expandOfficialRoles([{ id: 'imp', name: 'Imp', team: 'demon', ability: '改版' }])
    expect(items[0].ability).toBe('改版')
  })

  it('中文剧本不受影响', () => {
    const item = { id: '1_22', name: '洗衣妇', team: 'townsfolk', ability: '首个夜晚……' }
    const { items, expanded } = expandOfficialRoles([item])
    expect(expanded).toBe(false)
    expect(items[0]).toBe(item)
    expect(officialRole('1_22')).toBeUndefined()
  })
})
