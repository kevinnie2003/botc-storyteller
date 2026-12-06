// 成就清单的检查，并生成成就一览 docs/achievements.md：npm test
// 改了 achievements.ts 后跑 npx vitest run -u 更新文档（文档和清单对不上时这里会报错）
import { describe, expect, it } from 'vitest'
import { loadDictionary, tIn } from '../i18n'
import { ACHIEVEMENTS, achievementKind, CATEGORIES, type AchievementDef, type BadgeInfo } from './achievements'

const tiersOf = (d: AchievementDef) => (Array.isArray(d.badge) ? d.badge : [d.badge as BadgeInfo])
const KIND = { once: '一次', many: '多次', tier: '分级' } // i18n-ignore 文档里的字
// 表格里的竖线要转义
const cell = (s: string) => s.replace(/\|/g, '\\|')

function table(): string {
  const rare = ACHIEVEMENTS.filter((d) => d.rare).length
  const out = [
    '# 成就一览', // i18n-ignore
    '',
    '这个文件是自动生成的，不要手改。成就都写在 `web/src/account/achievements.ts`，改完在 `web` 目录跑 `npx vitest run -u` 更新这个文件，不更新的话测试（CI）会报错。', // i18n-ignore
    '',
    `一共 ${ACHIEVEMENTS.length} 个成就（分级的算一个），手挑的稀有成就 ${rare} 个。`, // i18n-ignore
    '',
    '- 一次：达成一次就算，进度写在成就上。', // i18n-ignore
    '- 多次：能多次达成，徽章上写次数。', // i18n-ignore
    '- 分级：同一个数到了更高的一级就升级换名字，到了最高一级（两级以上的）也算稀有。', // i18n-ignore
    '- 稀有：说书人结算页的“成就统计”里标出来、排在前面。按经验挑的，一个人碰巧才做得到的才算，一桌人一起达成的不算。', // i18n-ignore
  ]
  for (const [cat, title] of Object.entries(CATEGORIES)) {
    out.push('', `## ${title}`, '', '| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |', '| --- | --- | --- | --- | --- | --- | --- |') // i18n-ignore
    for (const d of ACHIEVEMENTS.filter((x) => x.cat === cat)) {
      const kind = achievementKind(d)
      const tiers = tiersOf(d)
      tiers.forEach((b, i) => {
        const name = b.name()
        const k = kind === 'tier' ? `${KIND.tier} ${i + 1}/${tiers.length}` : KIND[kind]
        const r = d.rare || (tiers.length >= 2 && i === tiers.length - 1) ? '★' : ''
        out.push(`| ${cell(name)} | ${cell(b.desc())} | ${k} | ${r} | ${cell(tIn('en', name))} | ${i === 0 ? `\`${d.id}\`` : ''} | ${b.icon.displayName ?? ''} |`)
      })
    }
  }
  return out.join('\n') + '\n'
}

describe('成就清单', () => {
  it('id 不重复；分级的每一级要的数从小到大；名字、说明不空，都有英文；中英文名字都不重复', async () => {
    await loadDictionary(true)
    expect(new Set(ACHIEVEMENTS.map((d) => d.id)).size).toBe(ACHIEVEMENTS.length)
    const names = ACHIEVEMENTS.flatMap((d) => tiersOf(d).map((b) => b.name()))
    const dup = (xs: string[]) => xs.filter((x, i) => xs.indexOf(x) !== i)
    expect(dup(names)).toEqual([])
    expect(dup(names.map((n) => tIn('en', n)))).toEqual([])
    for (const d of ACHIEVEMENTS) {
      const tiers = tiersOf(d)
      if (Array.isArray(d.badge)) {
        const needs = d.badge.map((b) => b.need)
        expect(needs, d.id).toEqual([...needs].sort((a, b) => a - b))
        expect(achievementKind(d), d.id).toBe('tier')
      } else expect(achievementKind(d), d.id).not.toBe('tier')
      for (const b of tiers) {
        expect(b.name(), d.id).toBeTruthy()
        expect(b.desc(), d.id).toBeTruthy()
        if (b.name() !== 'MVP') expect(tIn('en', b.name()), d.id).not.toBe(b.name())
        expect(tIn('en', b.desc()), d.id).not.toBe(b.desc())
      }
    }
  })
  it('成就一览 docs/achievements.md 和清单一致', async () => {
    await loadDictionary(true)
    await expect(table()).toMatchFileSnapshot('../../../docs/achievements.md')
  })
})
