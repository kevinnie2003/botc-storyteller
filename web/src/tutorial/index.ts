// 新手教程：载入官方剧本《暗流涌动》（英文界面用英文官方剧本 Trouble Brewing），开一个演示小镇。
// 在主网站上点“新手教程”、选好带局方式（tutorial/ask.ts）后打开
import { useNav } from '../nav'
import { isEnglish } from '../i18n'
import { expandOfficialRoles } from '../game/officialRoles'
import { GRIMOIRE } from '../site'

/** 读不到演示剧本（断网）时抛错 */
export async function openTutorial(demoMode: 'hold' | 'phone') {
  // 英文的演示剧本是官方格式，角色只写 id，和读别的剧本一样从英文官方角色库补全
  const res = await fetch(`${GRIMOIRE}${isEnglish ? 'demo-trouble-brewing-en.json' : 'demo-trouble-brewing.json'}`)
  const items = expandOfficialRoles((await res.json()) as unknown[]).items
  useNav.setState({ playJSON: items, loadLast: false, demo: true, demoMode, viewNumber: 1 })
}
