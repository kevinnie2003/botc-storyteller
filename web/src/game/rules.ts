// 游戏规则里的判断，写成不碰界面、不碰 store 的纯函数，方便测试（见 rules.test.ts）。
// 规则的约定写在仓库的 CLAUDE.md“游戏规则上的约定”一节
import type { Character, GameSaveData, Reminder } from './types'
import { normalizeRoleId } from './officialRoles'
import { t } from '../i18n'
import { isMarkerTarget, markedRoleName, namesOf, ROLES } from './roleNames'
export { isMarkerTarget, isRoleName } from './roleNames'

/** 这张牌是不是这个角色（只看牌，不看标记） */
export function cardIs(c: Character | undefined, name: string): boolean {
  if (!c) return false
  if (namesOf(name).includes(c.name)) return true
  const role = ROLES[name]
  return !!role && !!c.id && normalizeRoleId(c.id) === role[0]
}

/**
 * 这个座位“是不是”某个角色。两种记法都认：
 * - 座位上直接是这张牌
 * - 拿着别的牌，挂着“是某某”标记：可以是那个角色自己的标记，也可以是说书人自己加的“是某某”
 */
export function seatIs(c: Character | undefined, states: Reminder[] | undefined, name: string): boolean {
  if (cardIs(c, name)) return true
  const names = namesOf(name)
  const lower = names.map((n) => n.toLowerCase())
  return (states ?? []).some((r) => {
    const target = isMarkerTarget(r.effect)
    if (target && lower.includes(target.toLowerCase())) return true
    return names.includes(r.from) && names.some((n) => r.effect.includes(n))
  })
}

/**
 * 这个座位真正是什么角色（记战绩用）：挂着“是某某”、某某是这个剧本里的角色，就是那个角色（比如拿着镇民牌、挂“是酒鬼”的是酒鬼），
 * 否则就是手里的牌。“是恶魔”这类不是角色名的标记不算。
 * 角色给自己放的同名标记（双生花）也算，只要没人直接拿着这张牌（held：场上的牌名；有人拿着就是他放在别人身上的效果）
 */
export function trueRoleName(c: Character | undefined, states: Reminder[] | undefined, roleNames: Set<string>, held?: Set<string>): string {
  const byLower = new Map([...roleNames].map((n) => [n.toLowerCase(), n]))
  for (const r of states ?? []) {
    const m = markedRoleName(r.effect, r.from)
    const name = m ? byLower.get(m.name.toLowerCase()) : undefined
    if (!name || name === c?.name) continue
    if (m?.same && held?.has(name)) continue
    return name
  }
  return c?.name ?? ''
}

/**
 * 复盘的座位一行、时间线、AI 复盘长图上显示的角色：挂着“是酒鬼”这类标记的显示真实身份（酒鬼的名字、类型、图标），不显示手上那张镇民牌。
 * roles 是结束游戏时算好的真实身份（玩家页、战绩里的复盘只有这个，存档精简过没有标记）；没有就按存档里的标记现算
 */
export function withTrueRoles(game: GameSaveData, roles?: { name: string; team?: string; icon?: string }[] | null): GameSaveData {
  const all = [...(game.playableCharacters ?? []), ...(game.travelers ?? []), ...(game.characters ?? [])]
  const names = new Set(all.map((c) => c.name).filter(Boolean))
  const held = new Set((game.playersAssignedCharacters ?? []).map((c) => c?.name).filter(Boolean))
  let changed = false
  const seats = (game.playersAssignedCharacters ?? []).map((c, i) => {
    const r = roles?.[i]
    const name = r?.name || trueRoleName(c, game.playersStates?.[i], names, held)
    if (!name || name === c.name) return c
    const real = all.find((x) => x.name === name)
    changed = true
    return { ...c, name, team: r?.team || real?.team || c.team, imageURL: r?.icon || real?.imageURL || c.imageURL }
  })
  return changed ? { ...game, playersAssignedCharacters: seats } : game
}

/**
 * 标记写的是不是“这个人现在是善良（邪恶）的”：整个标记就是这两个字，或者写着变过去了（转为邪恶、加入邪恶、变成善良阵营）。
 * 只是提到阵营的不算（2026-12-21）：罂粟种植者的“唤醒邪恶”、利维坦的“善良被处决”、混沌的“善良中毒”、半兽人的“当做邪恶”
 */
const SIDE = {
  善良: [/^(?:是|为)?善良(?:阵营|方|的|玩家)?$|(?:转|变|改|加入|融入|归入|投靠|成为)[^，。、（）()]{0,3}善良(?:阵营|方|的|玩家)?(?=$|[，。、（）()\s])/, /^(?:is |are )?good(?: player| team)?$|\b(?:turns?|turned|becomes?|became|now|joins?|joined)(?: to)?(?: the)? good\b/i], // i18n-ignore
  邪恶: [/^(?:是|为)?邪恶(?:阵营|方|的|玩家)?$|(?:转|变|改|加入|融入|归入|投靠|成为)[^，。、（）()]{0,3}邪恶(?:阵营|方|的|玩家)?(?=$|[，。、（）()\s])/, /^(?:is |are )?evil(?: player| team)?$|\b(?:turns?|turned|becomes?|became|now|joins?|joined)(?: to)?(?: the)? evil\b/i], // i18n-ignore
} // i18n-ignore 比较的是剧本里的字
const NOT = /不会|不能|不再|无法|禁止|no more|\bnot\b|can.?t/i // i18n-ignore 同上
const marked = (states: Reminder[] | undefined, word: keyof typeof SIDE) =>
  (states ?? []).some((r) => !NOT.test(r.effect) && SIDE[word].some((re) => re.test(r.effect.trim())))

/**
 * 这个座位最后算不算邪恶：
 * - 爪牙、恶魔（包括拿着好人牌、挂“是提线木偶”的提线木偶）是邪恶，除非挂了“善良”标记
 * - 其他角色（镇民、外来者、旅行者）是善良，除非挂了“邪恶”标记。
 *   拿着恶魔牌、挂“是疯子”的疯子，拿着爪牙牌、挂“是炼金术士”的炼金术士，也是善良的
 */
export function isEvil(c: Character, states: Reminder[] = [], trueTeam?: string): boolean {
  const secretlyGood = seatIs(c, states, '疯子') || seatIs(c, states, '炼金术士')
  // trueTeam：真实身份（trueRoleName）的类型，拿着镇民牌的双生花是爪牙
  const evilTeam = (team?: string) => team === 'minion' || team === 'demon'
  const evilCharacter = !secretlyGood && (evilTeam(c.team) || evilTeam(trueTeam) || seatIs(c, states, '提线木偶'))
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
export const LUNATIC_BLUFFS = t('不在场的角色：')
/** 恶魔伪装还没选时写在那一行的，带着它不让发（不然恶魔就知道说书人忘了选） */
export const NO_BLUFFS = t('（还没选恶魔伪装）')
export const bluffLine = (bluffs: Character[]) => LUNATIC_BLUFFS + (bluffs.map((c) => c.name).filter(Boolean).join(t('、')) || NO_BLUFFS)

/** 有一行写到冒号就没了（比如疯子的伪装还没填） */
export const hasBlankLine = (text: string) => text.split('\n').some((l) => /[：:]\s*$/.test(l))

const sorted = (list: number[]) => [...new Set(list)].sort((a, b) => a - b)
const seatsText = (list: number[]) => list.map((i) => t('{n}号', { n: i + 1 })).join(t('、'))

/**
 * 首夜的爪牙信息（kind = 'minion'）和恶魔信息（kind = 'demon'），按场上情况预先写好：
 * - 爪牙得知恶魔和其他爪牙，恶魔得知爪牙和三个不在场的角色
 * - 提线木偶以为自己是好人，不收爪牙信息，但恶魔知道他是提线木偶
 * - 疯子以为自己是恶魔，不算真恶魔：爪牙只得知真恶魔；真恶魔得知谁是疯子（罂粟种植者在场也一样）；
 *   疯子也收一条恶魔信息，格式和真恶魔一样，爪牙先写真爪牙，伪装留空给说书人填
 * - 炼金术士拿着爪牙牌（挂“是炼金术士”）其实是善良的，不算爪牙：不收信息，恶魔的名单里也没有他
 * - 挂着“善良”标记的爪牙也一样，不算爪牙
 * - 罂粟种植者在场（活着）：爪牙和恶魔互相不知道，恶魔只得知伪装
 * - 魔术师在场：爪牙看到的恶魔、恶魔看到的爪牙里都多一个魔术师（按座位号排，看不出是谁）
 */
export function firstNightInfo(kind: 'minion' | 'demon', table: FirstNightTable): FirstNightDraft {
  const { players, states, alive, bluffs } = table
  const is = (i: number, name: string) => seatIs(players[i], states[i], name)
  const seats = players.map((_, i) => i)
  const marionettes = seats.filter((i) => is(i, '提线木偶'))
  const lunatics = seats.filter((i) => is(i, '疯子'))
  // 拿着爪牙牌的炼金术士（真拿着炼金术士牌的本来就是镇民，不用管）
  const alchemists = seats.filter((i) => is(i, '炼金术士') && players[i].team === 'minion')
  // 挂着“善良”的爪牙
  const goodMinions = seats.filter((i) => players[i].team === 'minion' && !alchemists.includes(i) && marked(states[i], '善良'))
  const demons = seats.filter((i) => players[i].team === 'demon' && !lunatics.includes(i))
  const minions = seats.filter((i) => (players[i].team === 'minion' || marionettes.includes(i)) && !alchemists.includes(i) && !goodMinions.includes(i))
  const awake = minions.filter((i) => !marionettes.includes(i))
  const poppy = seats.some((i) => cardIs(players[i], '罂粟种植者') && alive[i] !== false)
  const magicians = seats.filter((i) => is(i, '魔术师'))
  const minionsText = sorted([...minions, ...magicians]).map((i) => t('{n}号', { n: i + 1 }) + (marionettes.includes(i) ? t('（提线木偶）') : '')).join(t('、'))
  const bluffText = bluffLine(bluffs)
  // 真恶魔得知谁是疯子（这是疯子的能力，罂粟种植者在场也照样得知）
  const lunaticText = lunatics.length ? t('疯子：{seats}', { seats: seatsText(lunatics) }) : ''
  const lines = (...list: string[]) => list.filter(Boolean).join('\n')
  const items = kind === 'minion'
    ? (poppy ? [] : awake.map((seat) => ({
      seat,
      text: t('恶魔是 {seats}', { seats: seatsText(sorted([...demons, ...magicians])) })
        + (awake.length > 1 ? '\n' + t('你的爪牙同伴：{seats}', { seats: seatsText(awake.filter((m) => m !== seat)) }) : ''),
    })))
    : [
      ...demons.map((seat) => ({ seat, text: lines(poppy ? '' : t('你的爪牙：{seats}', { seats: minionsText || t('没有') }), lunaticText, bluffText) })),
      // 疯子以为自己是恶魔：格式和真恶魔一样，爪牙先写真爪牙（说书人可以改），伪装留给说书人填（一般和真恶魔的不一样）
      ...lunatics.map((seat) => ({ seat, text: lines(poppy ? '' : t('你的爪牙：{seats}', { seats: seatsText(sorted(minions)) || t('没有') }), LUNATIC_BLUFFS) })),
    ]
  const notMinion = (list: number[]) => (kind === 'minion' ? t('，不会收到爪牙信息') : list.length > 1 ? t('，恶魔不会看到他们') : t('，恶魔不会看到他'))
  const notes = [
    marionettes.length ? t('提线木偶（{seats}）以为自己是善良的，不会收到爪牙信息', { seats: seatsText(marionettes) }) + (kind === 'demon' && !poppy ? t('，恶魔会看到他是提线木偶') : '') + t('。') : '',
    lunatics.length ? (kind === 'minion'
      ? t('疯子（{seats}）不算恶魔，爪牙只会得知真恶魔。', { seats: seatsText(lunatics) })
      : t('疯子（{seats}）以为自己是恶魔，也收一条恶魔信息，请填上给他的不在场角色，一般和真恶魔的不一样。真恶魔会得知谁是疯子。', { seats: seatsText(lunatics) })) : '',
    alchemists.length ? t('炼金术士（{seats}）是善良的，没算进爪牙', { seats: seatsText(alchemists) }) + notMinion(alchemists) + t('。') : '',
    goodMinions.length ? t('{seats}挂着“善良”，没算进爪牙', { seats: seatsText(goodMinions) }) + notMinion(goodMinions) + t('。') : '',
    poppy && kind === 'demon' ? t('罂粟种植者在场：恶魔不知道爪牙是谁，只得知不在场的角色。') : '',
    magicians.length && !poppy ? t('名单里已经加上魔术师（{seats}），按座位号排，看不出谁是魔术师。', { seats: seatsText(magicians) }) : '',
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
