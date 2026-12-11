import { describe, expect, it } from 'vitest'
import { defaultInfoOrder } from '../game/nightOrder'
import type { LibraryEntry } from '../game/scriptLibrary'
import type { Character } from '../game/types'
import { addKnown, alike, buildScript, fillWritten, matchLibrary, parseRead, partialNames, scriptsFor, type KnownRoles } from './imageScript'

const entry = (id: string, roles: string[], tag = ''): LibraryEntry => ({ id, name: id, author: '', roles, counts: [roles.length, 0, 0, 0], demonIcons: [], tags: tag ? [tag] : [], at: 0 })
const names = (s: string) => s.split('')

describe('图片生成剧本', () => {
  it('名单写完了才拿来对；引号里的括号不算写完', () => {
    expect(partialNames('{"name":"自由落体","names":["调查员","赌')).toBeNull()
    expect(partialNames('{"names": ["调查员", "赌徒"],"roles":[')).toEqual(['调查员', '赌徒'])
  })
  it('对剧本库：读错、漏读几个也认得出，差得多的不认', () => {
    const lib = [entry('甲', names('一二三四五六七八九十')), entry('乙', names('一二三四五甲乙丙丁戊'))]
    expect(matchLibrary(names('一二三四五六七八九'), lib)).toMatchObject({ entry: { id: '甲' }, extra: [], missing: ['十'] })
    expect(matchLibrary(names('一二三四五六七八九错'), lib)).toMatchObject({ entry: { id: '甲' }, extra: ['错'], missing: ['十'] })
    expect(matchLibrary(names('一二三四五六子丑寅卯'), lib)).toBeNull()
    expect(matchLibrary(names('一二'), lib)).toBeNull()
  })
  it('挑要读的剧本：尽量少，一样多时先用官方的', () => {
    const lib = [entry('民间', names('一二三')), entry('官方', names('一二三'), 'official'), entry('另一份', names('四')), entry('没用', names('九'))]
    expect(scriptsFor(names('一二三四五'), lib, 8).map((e) => e.id)).toEqual(['官方', '另一份'])
    expect(scriptsFor(names('一二三四五'), lib, 1)).toHaveLength(1)
  })
  it('能力有多像：标点不算，带不带 * 算', () => {
    expect(alike('每个夜晚*，你要选择一名玩家：他死亡。', '每个夜晚＊,你要选择一名玩家:他死亡')).toBe(1)
    const star = alike('每个夜晚*，你要选择一名玩家：他死亡。', '每个夜晚，你要选择一名玩家：他死亡。')
    expect(star).toBeLessThan(1)
    expect(star).toBeGreaterThan(0.8)
    expect(alike('每个夜晚，你会得知与你邻近的两名存活的玩家中邪恶玩家的数量。', '一名恶魔醉酒。')).toBeLessThan(0.3)
  })

  // 照 test-assets 的《自由落体》抄的几条
  const read = parseRead({
    name: '自由落体', author: '叮当', names: [],
    roles: [
      { name: '共情者', team: 'townsfolk', ability: '每个夜晚,你会得知与你邻近的两名存活的玩家中邪恶玩家的数量' },
      { name: '半兽人', team: 'townsfolk', ability: '每个夜晚*，你要选择一名存活的玩家：如果他是善良的，他死亡，并且当晚恶魔不会造成死亡。会有一名善良玩家始终被当作邪恶阵营。' },
      { name: '守钥人', team: 'townsfolk', ability: '一名恶魔醉酒。每个夜晚*，首个被恶魔选择的玩家死亡。' },
      { name: '提线木偶', team: 'minion', ability: '你以为你是一个善良角色，但其实你不是。恶魔会知道你是提线木偶。[提线木偶会与恶魔邻座]' },
      { name: '重力', team: 'demon', ability: '每个夜晚*，你要选择两名玩家：他们死亡。[一名爪牙失去能力]' },
      { name: '共情者', team: 'townsfolk', ability: '重复的不要' },
    ],
    first: ['爪牙信息', '恶魔信息', '提线木偶', '共情者'], other: ['半兽人', '重力', '守钥人', '共情者'],
    rules: [{ name: '可能', skill: '代表说书人决定' }], jinxes: [{ a: '共情者', b: '重力', text: '不能同时在场' }], notes: ['a', 'b', 'c', 'd', 'e', 'f'],
  })!
  const known: KnownRoles = new Map()
  addKnown(known, [
    { id: '_meta', name: 'x' },
    { id: '1', name: '共情者', team: 'townsfolk', ability: '每个夜晚，你会得知与你邻近的两名存活的玩家中邪恶玩家的数量。', image: 'https://x/empath.png', firstNightReminder: '给数字', reminders: [], firstNight: 36, otherNight: 53 },
    { id: '2', name: '半兽人', team: 'townsfolk', ability: '每个夜晚*，你要选择一名存活的玩家：如果他是善良的，他死亡，且当晚恶魔不会造成死亡。会有一名善良玩家始终被当作邪恶阵营。', image: 'https://x/lycan.png', otherNightReminder: '唤醒半兽人', reminders: ['死亡', '被当作邪恶'] },
    { id: '3', name: '提线木偶', team: 'minion', ability: '你以为你是一个善良角色，但其实你不是。恶魔会知道你是提线木偶。[提线木偶会与恶魔邻座]', setup: true, remindersGlobal: ['是提线木偶'] },
    { id: '4', name: '重力', team: 'demon', ability: '所有人都会飞。', image: 'https://x/other-gravity.png' },
  ])
  const { items, differ, check, unknown } = buildScript(read, known)
  const item = (n: string) => items.find((i) => i.name === n)!

  it('认识的角色从库里补图标、提示、标记；能力只差标点的用库里的，差了字的留图上的、标出来', () => {
    expect(item('共情者')).toMatchObject({ ability: '每个夜晚，你会得知与你邻近的两名存活的玩家中邪恶玩家的数量。', image: 'https://x/empath.png', firstNightReminder: '给数字' })
    expect(items.filter((i) => i.name === '共情者')).toHaveLength(1)
    expect(item('半兽人')).toMatchObject({ otherNightReminder: '唤醒半兽人', reminders: ['死亡', '被当作邪恶'] })
    expect(item('半兽人').ability).toContain('并且当晚')
    expect(Object.keys(differ)).toEqual([item('半兽人').id])
    expect(differ[item('半兽人').id as string]).toContain('且当晚')
    // 一字不差的不用看，库里没有的要对着图看
    expect(check).toEqual([item('守钥人').id, item('重力').id])
    expect(item('提线木偶')).toMatchObject({ setup: true, remindersGlobal: ['是提线木偶'] })
  })
  it('作者整段重写过的不算读错：提示和标记照用，只请说书人看一眼', () => {
    const lib: KnownRoles = new Map()
    addKnown(lib, [{ id: '1', name: '半兽人', team: 'townsfolk', ability: '每个夜晚*，你要选择一名存活的玩家，如果他是善良的，他死亡，并且当晚不会再有其他玩家死亡。', otherNightReminder: '唤醒' }])
    const one = buildScript({ ...read, roles: read.roles.filter((r) => r.name === '半兽人') }, lib)
    expect(one).toMatchObject({ differ: {}, check: ['pic_1'], unknown: [] })
    expect(one.items[1]).toMatchObject({ otherNightReminder: '唤醒' })
  })
  it('库里没有的、同名但能力完全不一样的，让 AI 补；补完填进去', () => {
    expect(unknown).toEqual([item('守钥人').id, item('重力').id])
    expect(item('重力')).toMatchObject({ otherNightReminder: '', setup: true })
    const left = fillWritten(items, unknown, { roles: [{ name: '重力', officialId: '', setup: false, reminders: ['死亡'], otherNightReminder: '唤醒重力' }] })
    expect(item('重力')).toMatchObject({ reminders: ['死亡'], otherNightReminder: '唤醒重力', setup: true })
    expect(left).toEqual([item('守钥人').id])
    expect(fillWritten(items, unknown, null)).toEqual(unknown)
  })
  it('夜晚顺序照图：爪牙、恶魔信息在前时，角色都排在它们后面', () => {
    expect([item('提线木偶').firstNight, item('共情者').firstNight, item('重力').firstNight]).toEqual([3010, 3020, 0])
    expect(['半兽人', '重力', '守钥人', '共情者'].map((n) => item(n).otherNight)).toEqual([100, 200, 300, 400])
    const early = buildScript({ ...read, first: ['共情者', '爪牙信息', '重力', '恶魔信息', '提线木偶'] }, known).items
    const order = ['共情者', '重力', '提线木偶'].map((n) => early.find((i) => i.name === n)!.firstNight as number)
    const [minions, demon] = defaultInfoOrder(order.map((firstNightOrder) => ({ team: 'townsfolk', firstNightOrder }) as Character))
    expect([order[0] < minions, order[1] > minions, order[1] < demon, order[2] > demon]).toEqual([true, true, true, true])
  })
  it('特殊规则、相克照抄；问题最多 5 条；没读出角色是 null', () => {
    expect(items[0]).toMatchObject({ id: '_meta', name: '自由落体', author: '叮当', status: [{ name: '可能', skill: '代表说书人决定' }] })
    expect(items.at(-1)).toMatchObject({ name: '共情者 & 重力', team: 'a jinxed', ability: '不能同时在场' })
    expect(read.notes).toHaveLength(5)
    expect(parseRead({ roles: [] })).toBeNull()
    expect(parseRead('乱写')).toBeNull()
  })
})
