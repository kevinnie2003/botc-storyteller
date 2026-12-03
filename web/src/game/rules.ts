// 游戏规则里的判断，写成不碰界面、不碰 store 的纯函数，方便测试（见 rules.test.ts）。
// 规则的约定写在仓库的 CLAUDE.md“游戏规则上的约定”一节
import type { Character, Reminder } from './types'

/**
 * 这个座位“是不是”某个角色。两种记法都认：
 * - 座位上直接是这张牌
 * - 拿着别的牌，挂着“是某某”标记：可以是那个角色自己的标记，也可以是说书人自己加的“是某某”
 */
export function seatIs(c: Character | undefined, states: Reminder[] | undefined, name: string): boolean {
  if (c?.name === name) return true
  return (states ?? []).some((r) => r.effect === `是${name}` || (r.from === name && r.effect.includes(name)))
}

/**
 * 这个座位真正是什么角色（记战绩用）：挂着“是某某”、某某是这个剧本里的角色，就是那个角色（比如拿着镇民牌、挂“是酒鬼”的是酒鬼），
 * 否则就是手里的牌。“是恶魔”这类不是角色名的标记不算
 */
export function trueRoleName(c: Character | undefined, states: Reminder[] | undefined, roleNames: Set<string>): string {
  for (const r of states ?? []) {
    const m = /^是(.+)$/.exec(r.effect)
    if (m && roleNames.has(m[1]) && m[1] !== c?.name) return m[1]
  }
  return c?.name ?? ''
}

/** 挂着含这个词的标记，比如“善良”“邪恶” */
const marked = (states: Reminder[] | undefined, word: string) => (states ?? []).some((r) => r.effect.includes(word))

/**
 * 这个座位最后算不算邪恶：
 * - 爪牙、恶魔（包括拿着好人牌、挂“是提线木偶”的提线木偶）是邪恶，除非挂了“善良”标记
 * - 其他角色（镇民、外来者、旅行者）是善良，除非挂了“邪恶”标记。
 *   拿着恶魔牌、挂“是疯子”的疯子，拿着爪牙牌、挂“是炼金术师”的炼金术师，也是善良的
 */
export function isEvil(c: Character, states: Reminder[] = []): boolean {
  const secretlyGood = seatIs(c, states, '疯子') || seatIs(c, states, '炼金术师')
  const evilCharacter = !secretlyGood && (c.team === 'minion' || c.team === 'demon' || seatIs(c, states, '提线木偶'))
  return evilCharacter ? !marked(states, '善良') : marked(states, '邪恶')
}

export interface FirstNightTable {
  /** 每个座位的牌 */
  players: Character[]
  /** 每个座位挂的标记 */
  states: Reminder[][]
  /** 每个座位活没活着（没有记录的算活着） */
  alive: boolean[]
  /** 恶魔伪装（三个不在场的角色） */
  bluffs: Character[]
}

export interface FirstNightDraft {
  /** 发给谁、发什么 */
  items: { seat: number; text: string }[]
  /** 给说书人看的提醒 */
  notes: string[]
  /** 罂粟种植者在场（活着） */
  poppy: boolean
}

/** 疯子那条信息里留给说书人填的伪装：后面是空的，没填就不让发（见 hasBlankLine） */
export const LUNATIC_BLUFFS = '不在场的角色：'

/** 有一行写到冒号就没了（比如疯子的伪装还没填） */
export const hasBlankLine = (text: string) => text.split('\n').some((l) => /[：:]\s*$/.test(l))

const sorted = (list: number[]) => [...new Set(list)].sort((a, b) => a - b)
const seatsText = (list: number[]) => list.map((i) => `${i + 1}号`).join('、')

/**
 * 首夜的爪牙信息（kind = 'minion'）和恶魔信息（kind = 'demon'），按场上情况预先写好：
 * - 爪牙得知恶魔和其他爪牙，恶魔得知爪牙和三个不在场的角色
 * - 提线木偶以为自己是好人，不收爪牙信息，但恶魔知道他是提线木偶
 * - 疯子以为自己是恶魔，不算真恶魔：爪牙只得知真恶魔；真恶魔得知谁是疯子（罂粟种植者在场也一样）；
 *   疯子也收一条恶魔信息，格式和真恶魔一样，爪牙先写真爪牙，伪装留空给说书人填
 * - 炼金术师拿着爪牙牌（挂“是炼金术师”）其实是善良的，不算爪牙：不收信息，恶魔的名单里也没有他
 * - 挂着“善良”标记的爪牙也一样，不算爪牙
 * - 罂粟种植者在场（活着）：爪牙和恶魔互相不知道，恶魔只得知伪装
 * - 魔术师在场：爪牙看到的恶魔、恶魔看到的爪牙里都多一个魔术师（按座位号排，看不出是谁）
 */
export function firstNightInfo(kind: 'minion' | 'demon', t: FirstNightTable): FirstNightDraft {
  const { players, states, alive, bluffs } = t
  const is = (i: number, name: string) => seatIs(players[i], states[i], name)
  const seats = players.map((_, i) => i)
  const marionettes = seats.filter((i) => is(i, '提线木偶'))
  const lunatics = seats.filter((i) => is(i, '疯子'))
  // 拿着爪牙牌的炼金术师（真拿着炼金术师牌的本来就是镇民，不用管）
  const alchemists = seats.filter((i) => is(i, '炼金术师') && players[i].team === 'minion')
  // 挂着“善良”的爪牙
  const goodMinions = seats.filter((i) => players[i].team === 'minion' && !alchemists.includes(i) && marked(states[i], '善良'))
  const demons = seats.filter((i) => players[i].team === 'demon' && !lunatics.includes(i))
  const minions = seats.filter((i) => (players[i].team === 'minion' || marionettes.includes(i)) && !alchemists.includes(i) && !goodMinions.includes(i))
  const awake = minions.filter((i) => !marionettes.includes(i))
  const poppy = seats.some((i) => players[i].name === '罂粟种植者' && alive[i] !== false)
  const magicians = seats.filter((i) => is(i, '魔术师'))
  const minionsText = sorted([...minions, ...magicians]).map((i) => `${i + 1}号${marionettes.includes(i) ? '（提线木偶）' : ''}`).join('、')
  const bluffText = `不在场的角色：${bluffs.map((c) => c.name).filter(Boolean).join('、') || '（还没选恶魔伪装）'}`
  // 真恶魔得知谁是疯子（这是疯子的能力，罂粟种植者在场也照样得知）
  const lunaticText = lunatics.length ? `疯子：${seatsText(lunatics)}` : ''
  const lines = (...list: string[]) => list.filter(Boolean).join('\n')
  const items = kind === 'minion'
    ? (poppy ? [] : awake.map((seat) => ({
      seat,
      text: `恶魔是 ${seatsText(sorted([...demons, ...magicians]))}${awake.length > 1 ? `\n你的爪牙同伴：${seatsText(awake.filter((m) => m !== seat))}` : ''}`,
    })))
    : [
      ...demons.map((seat) => ({ seat, text: lines(poppy ? '' : `你的爪牙：${minionsText || '没有'}`, lunaticText, bluffText) })),
      // 疯子以为自己是恶魔：格式和真恶魔一样，爪牙先写真爪牙（说书人可以改），伪装留给说书人填（一般和真恶魔的不一样）
      ...lunatics.map((seat) => ({ seat, text: lines(poppy ? '' : `你的爪牙：${seatsText(sorted(minions)) || '没有'}`, LUNATIC_BLUFFS) })),
    ]
  const notMinion = (list: number[]) => (kind === 'minion' ? '，不会收到爪牙信息' : `，恶魔不会看到${list.length > 1 ? '他们' : '他'}`)
  const notes = [
    marionettes.length ? `提线木偶（${seatsText(marionettes)}）以为自己是好人，不会收到爪牙信息${kind === 'demon' && !poppy ? '，恶魔会看到他是提线木偶' : ''}。` : '',
    lunatics.length ? (kind === 'minion'
      ? `疯子（${seatsText(lunatics)}）不算恶魔，爪牙只会得知真恶魔。`
      : `疯子（${seatsText(lunatics)}）以为自己是恶魔，也有一条，请填上给他的不在场角色（一般和真恶魔的不一样）。真恶魔会得知谁是疯子。`) : '',
    alchemists.length ? `炼金术师（${seatsText(alchemists)}）是善良的，没算进爪牙${notMinion(alchemists)}。` : '',
    goodMinions.length ? `${seatsText(goodMinions)}挂着“善良”，没算进爪牙${notMinion(goodMinions)}。` : '',
    poppy && kind === 'demon' ? '罂粟种植者在场：恶魔不知道爪牙是谁，只得知不在场的角色。' : '',
    magicians.length && !poppy ? `魔术师（${seatsText(magicians)}）已经混进去了，按座位号排，看不出谁是魔术师。` : '',
  ].filter(Boolean)
  return { items, notes, poppy }
}

/** 第一夜（1）和之后的夜晚（3）是夜里 */
export const isNight = (gameState: number) => gameState === 1 || gameState === 3

/**
 * 谁死了、谁还有死人票，现在能不能同步给玩家。
 * 夜里的死亡要等天亮说书人宣布：夜里不同步（返回 null），白天和配版时同步
 */
export function shareableStatus(gameState: number, alive: boolean[], deadVote: boolean[]): { alive: boolean[]; deadVote: boolean[] } | null {
  return isNight(gameState) ? null : { alive, deadVote }
}
