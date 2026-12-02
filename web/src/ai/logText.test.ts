// 给 AI 看的整局记录文字：npm test
import { describe, expect, it } from 'vitest'
import { aiLogLines } from './logText'
import { makeLog } from '../game/log'

// 和界面里写记录的方式一样造几条（见 VotingView、actions、net/host）
const night1 = makeLog({ message: '第一夜', messager: 0, source: '说书人', type: 9 })
const day = makeLog({ message: '白天', messager: 0, source: '说书人', type: 10 })
const night = makeLog({ message: '夜晚', messager: 0, source: '说书人', type: 11 })
const nominate = (by: number, byName: string, target: number, targetName: string, targetTeam = 0) =>
  makeLog({ message: '', messager: by, type: 4, characterName: byName, playerNumbers: [by, target], playerCharacters: [byName, targetName], playerTeams: [0, targetTeam] })
const vote = (voters: [number, string][]) =>
  makeLog({ message: '', messager: 1, type: 5, playerNumbers: voters.map((v) => v[0]), playerCharacters: voters.map((v) => v[1]) })
const death = (seat: number, name: string) => makeLog({ message: '', messager: seat, type: 6, characterName: name, playerNumbers: [seat], playerCharacters: [name] })
const say = (seat: number, name: string, text: string) => makeLog({ message: text, messager: seat, type: 3, characterName: name, playerCharacters: [name] })

describe('aiLogLines：给 AI 看的整局记录', () => {
  it('白天黑夜带编号', () => {
    const lines = aiLogLines([night1, day, night, day, night])
    expect(lines).toEqual(['—— 第1夜 ——', '—— 第1天 ——', '—— 第2夜 ——', '—— 第2天 ——', '—— 第3夜 ——'])
  })

  it('说书人写成“说书人”，不是“21号玩家”', () => {
    const lines = aiLogLines([say(21, '说书人', '发给7号：恶魔是 6号'), say(2, '僧侣', '私信：我是保护4是吧')])
    expect(lines).toEqual(['说书人：发给7号：恶魔是 6号', '2号 僧侣：私信：我是保护4是吧'])
  })

  it('投票写出每个投票的人和票数（界面里的记录有，原来给 AI 的文字是空的）', () => {
    const lines = aiLogLines([day, nominate(5, '公主', 3, '贵族'), vote([[4, '忍者'], [5, '公主'], [6, '卡扎力']])])
    expect(lines.slice(1)).toEqual(['5号 公主 提名了 3号 贵族', '投票：4号 忍者、5号 公主、6号 卡扎力（共 3 票）'])
  })

  it('说书人票、额外票、负票', () => {
    const lines = aiLogLines([day, nominate(1, '洗衣妇', 2, '厨师'), vote([[1, '洗衣妇'], [21, '说'], [21, '正'], [21, '负']])])
    expect(lines.at(-1)).toBe('投票：1号 洗衣妇、说书人、额外的一票、负票（共 2 票）')
  })

  it('没人投票', () => {
    expect(aiLogLines([day, nominate(4, '忍者', 2, '僧侣'), vote([])]).at(-1)).toBe('投票：没有人投（共 0 票）')
  })

  it('白天得票最多的被提名者死了是“被处决”', () => {
    const lines = aiLogLines([day, nominate(4, '忍者', 1, '陌客'), vote([[3, '贵族'], [5, '公主'], [6, '卡扎力']]), nominate(5, '公主', 7, '女巫'), vote([[2, '僧侣']]), death(1, '陌客')])
    expect(lines.at(-1)).toBe('1号 陌客 被处决')
  })

  it('票数不是最多的被提名者死了，只写“死亡”', () => {
    const lines = aiLogLines([day, nominate(4, '忍者', 1, '陌客'), vote([[3, '贵族'], [5, '公主']]), nominate(5, '公主', 7, '女巫'), vote([[2, '僧侣']]), death(7, '女巫')])
    expect(lines.at(-1)).toBe('7号 女巫 死亡')
  })

  it('白天因为别的原因死的（比如被女巫诅咒后发起提名）只写“死亡”', () => {
    const lines = aiLogLines([day, death(4, '忍者'), nominate(4, '忍者', 1, '陌客'), vote([[3, '贵族']])])
    expect(lines[1]).toBe('4号 忍者 死亡')
  })

  it('夜里死的只写“死亡”', () => {
    const lines = aiLogLines([day, nominate(5, '公主', 3, '贵族'), vote([[4, '忍者']]), night, death(3, '贵族')])
    expect(lines.at(-1)).toBe('3号 贵族 死亡')
  })

  it('旅行者是“要流放”“被流放”', () => {
    const lines = aiLogLines([day, nominate(2, '僧侣', 8, '替罪羊', 4), vote([[1, '洗衣妇'], [2, '僧侣']]), death(8, '替罪羊')])
    expect(lines.slice(1)).toEqual(['2号 僧侣 要流放 8号 替罪羊', '投票：1号 洗衣妇、2号 僧侣（共 2 票）', '8号 替罪羊 被流放'])
  })

  it('拿着镇民牌、挂着“是学徒”的也是“要流放”“被流放”（提名时记下 exile）', () => {
    const exile = makeLog({ message: '', messager: 2, type: 4, characterName: '僧侣', playerNumbers: [2, 6], playerCharacters: ['僧侣', '厨师'], playerTeams: [0, 0], exile: true })
    expect(exile.logText).toBe('2号玩家 僧侣 要流放 6 号玩家 厨师')
    const lines = aiLogLines([day, exile, vote([[1, '洗衣妇'], [2, '僧侣']]), death(6, '厨师')])
    expect(lines.slice(1)).toEqual(['2号 僧侣 要流放 6号 厨师', '投票：1号 洗衣妇、2号 僧侣（共 2 票）', '6号 厨师 被流放'])
  })

  it('说书人可以被提名，也可以提名（无神论者这类局）', () => {
    const lines = aiLogLines([day, nominate(3, '无神论者', 21, '说书人'), vote([[3, '无神论者'], [4, '厨师']]), nominate(21, '说书人', 3, '无神论者'), vote([])])
    expect(lines.slice(1)).toEqual([
      '3号 无神论者 提名了 说书人', '投票：3号 无神论者、4号 厨师（共 2 票）',
      '说书人 提名了 3号 无神论者', '投票：没有人投（共 0 票）',
    ])
  })

  it('其他记录沿用原来的文字，被唤醒的带上提示', () => {
    const wake = makeLog({ message: '让占卜师选择两名玩家', messager: 2, type: 2, characterName: '占卜师' })
    const role = makeLog({ message: '获得角色：女巫', messager: 7, source: '说书人', type: 0, playerCharacters: ['女巫'], playerTeams: [2] })
    expect(aiLogLines([wake, role])).toEqual(['2号 占卜师 被唤醒了：让占卜师选择两名玩家', '7号玩家 获得角色 女巫'])
  })
})
