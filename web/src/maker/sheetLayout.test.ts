import { describe, expect, it } from 'vitest'
import { noteFontSize, sectionRows, STRIP, stripTop } from './sheetLayout'
import { titleStyleOf } from './sheetTitle'
import { blankRole, type DraftRole } from './draft'
import { draftToScript, scriptToDraft } from './convert'
import { newDraft } from './draft'

const roles = (spec: Partial<Record<DraftRole['team'], number>>) =>
  Object.entries(spec).flatMap(([team, n]) => Array.from({ length: n }, (_, i) => ({ ...blankRole(team as DraftRole['team'], []), name: `${team}${i}`, key: `${team}${i}` })))

describe('剧本图的排法（和 botc-script-sheet 一致）', () => {
  it('只有一个恶魔、紧跟一个传奇角色时并排', () => {
    expect(sectionRows(roles({ townsfolk: 3, outsider: 1, minion: 1, demon: 1, fabled: 1 }))).toEqual([['townsfolk'], ['outsider'], ['minion'], ['demon', 'fabled']])
  })
  it('中间隔着旅行者、或者恶魔不止一个，不并排', () => {
    expect(sectionRows(roles({ demon: 1, traveler: 2, fabled: 1 }))).toEqual([['demon'], ['traveler'], ['fabled']])
    expect(sectionRows(roles({ demon: 2, fabled: 1 }))).toEqual([['demon'], ['fabled']])
  })
  it('奇遇和传奇都在时放到最后并排，奇遇在左', () => {
    expect(sectionRows(roles({ demon: 2, traveler: 1, fabled: 2, loric: 1 }))).toEqual([['demon'], ['traveler'], ['loric', 'fabled']])
  })
  it('特殊规则短的放右上角纸卷，长的放到正文末尾', () => {
    expect(noteFontSize([])).toBe(0)
    expect(noteFontSize([{ name: '负伤', text: '受伤的人不能提名。' }])).toBe(12.5)
    expect(noteFontSize([{ name: '长规则', text: '很长的规则'.repeat(80) }])).toBe(0)
  })
  it('两侧夜晚顺序从同一高度起排，图标多的一侧上下居中；太多时从最上面起', () => {
    expect(stripTop([10, 6])).toBe(416)
    expect(stripTop([6, 10])).toBe(416)
    expect(stripTop([14, 12])).toBe(314)
    expect(stripTop([18, 14])).toBe(STRIP.y)
    expect(stripTop([26, 20])).toBe(STRIP.y)
  })
  it('标题样式按剧本名挑，和那边的 crc32 一样；写了编号用编号', () => {
    expect(['暗流涌动', '股掌之上', '穷境求生 V1.0', '测试剧本'].map((n) => titleStyleOf(n))).toEqual([0, 5, 2, 8])
    expect(titleStyleOf('暗流涌动', 3)).toBe(2)
  })
  it('剧本里写的英文名留着，导出时写回去', () => {
    const d = scriptToDraft([{ id: '_meta', name: 'x' }, { id: 'a', name: '洗衣妇', englishName: 'Washerwoman', team: 'townsfolk', ability: '能力' }], newDraft())
    expect(d.roles[0].englishName).toBe('Washerwoman')
    expect(draftToScript(d).find((x) => x.name === '洗衣妇')?.englishName).toBe('Washerwoman')
  })
})
