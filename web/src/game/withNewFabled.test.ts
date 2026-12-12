import { describe, expect, it } from 'vitest'
import { withNewFabled } from './loadScript'
import { fabledCharactersGlobal } from './builtins'
import type { Character, Reminder } from './types'

const old = fabledCharactersGlobal.filter((c) => !['失败的上帝', '园丁', '腹语师', '诡诈杰克', '讷神'].includes(c.name)) // i18n-ignore
const reminder = (from: string, effect: string): Reminder => ({ from, effect, team: 5, isGlobal: false, playerId: -2, isReversed: false })

describe('withNewFabled', () => {
  it('以前的存档补上后来加的传奇角色和标记，原有的不变', () => {
    const chars: Character[] = [...old]
    const rems = [reminder('天使', '庇护')] // i18n-ignore
    const out = withNewFabled(chars, rems)
    const names = out.characters.map((c) => c.name)
    expect(names.slice(0, old.length)).toEqual(old.map((c) => c.name))
    expect(names).toContain('失败的上帝') // i18n-ignore
    expect(names).toContain('讷神') // i18n-ignore
    expect(new Set(names).size).toBe(names.length)
    expect(out.allReminders.map((r) => `${r.from}:${r.effect}`)).toEqual(expect.arrayContaining(['天使:庇护', '失败的上帝:哎呀', '腹语师:疯狂'])) // i18n-ignore
    expect(out.allReminders.filter((r) => r.from === '天使')).toHaveLength(1) // i18n-ignore
  })
  it('已经齐了、或者存档里没有这种语言的内置传奇角色，不动', () => {
    const full = withNewFabled([...fabledCharactersGlobal], [])
    expect(full.characters).toHaveLength(fabledCharactersGlobal.length)
    const other: Character[] = [{ ...old[0], id: 'angel', name: 'Angel' }]
    expect(withNewFabled(other, []).characters).toHaveLength(1)
  })
})
