// 成就徽章的底色：分级的按级换金属色（铜、银、金，四级的最高一级是彩色），
// 按阵营算的（恶魔、爪牙、外来者得胜等）用阵营色，其他的黑底。稀有的外面再套一圈金边。
// 账号页、成就详情、结算页、说书人结算页、战绩分享图都用这一份。
import type React from 'react'
import { isRare } from './achievements'

type Metal = 'bronze' | 'silver' | 'gold' | 'diamond'

/** 金属色：斜着打光（左上亮、右下暗），fg 是图标颜色，edge 是描边 */
const METALS: Record<Metal, { bg: string; fg: string; edge: string }> = {
  bronze: { bg: 'linear-gradient(145deg, #f3bb86 0%, #c77a3a 52%, #8c4b1d 100%)', fg: '#fff4e6', edge: '#6e3812' },
  silver: { bg: 'linear-gradient(145deg, #ffffff 0%, #c9ced6 50%, #8a919c 100%)', fg: '#262b33', edge: '#5f6670' },
  gold: { bg: 'linear-gradient(145deg, #fff3b0 0%, #f5c533 50%, #b67e06 100%)', fg: '#4a2a00', edge: '#855900' },
  diamond: { bg: 'linear-gradient(145deg, #d2f8ff 0%, #a8c4ff 34%, #dcb2ff 68%, #ffc4e4 100%)', fg: '#2c2168', edge: '#5446ad' },
}

/**
 * 和某类角色有关的成就用这类角色的颜色：角色专属的按那个角色（猎手是镇民、珀是恶魔），
 * 按阵营算的（恶魔得胜、在善良阵营赢 10 局）、中途变成恶魔或善良、邪恶的也算
 */
const TEAM_IDS: Record<string, string> = {
  townsfolk: 'slayerShot virginSword snakeCharmer mayorStandoff professorRevive philosopher farmerPass ravenkeeper sage teaLady alchemist banshee princess huntsman choirboy minstrel grandmother engineer cultLeader pacifist fool atheist gnome goodWin10 redeemed f4Day1 f4Plays empathFlanked undertaker monk innkeeper exorcist redHerring ftBoth courtier cannibal villageIdiot sailor alsaahir townCrier flowergirl bountyHunter king gossip preacher lycanthrope soldier nightwatchman pixie oracle juggler mathematician acrobat poppyGrower evilOnlyVotes insight',
  outsider: 'outsiderWin drunk lunatic saintMartyr golemPunch politician recluse mutant goon damsel tinker klutz barber hatter ogre moonchild lunaticExecuted f4Drunk butler sweetheart zealot plagueDoctor heretic',
  minion: 'minionWin marionette scarletHeir hagChef witchCurse mastermind grimoirePeek psychopath psychoCalm goblin vizier boomdandy summoner godfather cerenovus devilsAdvocate mezepheles harpy scapegoat fallen disguise baron fearmonger evilTwin poisoner assassin wizard organGrinder lilMonsta framer',
  demon: 'demonWin evilWin10 demonTwice charmedAway possessed leviathan starPass fangJump vortox poBurst riot shabaloth hadikhia vigormortis lleech zombuul yaggababble crowned heir demonDown1 goldenCicada invisible ojo pukka legion noDashii lordOfTyphon evilRun',
  traveler: 'traveler exiled gunKill butcher scapegoatTraveler harlot gangster judge voudon deviant beggar cacklejack boneCollector bishop thief bureaucrat barista',
}
/** 角色成就在“全部成就”里按镇民、外来者、爪牙、恶魔、旅行者的顺序排，和哪类角色都无关的（千面人、剧本通）放最前 */
const TEAM_RANK: Record<string, number> = Object.fromEntries(Object.values(TEAM_IDS).flatMap((ids, rank) => ids.split(' ').map((id) => [id, rank])))
export const teamRank = (id: string): number => TEAM_RANK[id] ?? -1
const TEAM_TONE: Record<string, string> = Object.fromEntries(Object.entries(TEAM_IDS).flatMap(([team, ids]) => ids.split(' ').map((id) => [id, `var(--${team})`])))

/** 没达成时用的颜色：恶魔、爪牙的底色太暗，深色模式下看不见，用写字的那个颜色 */
const FAINT_TEAM: Record<string, string> = { 'var(--demon)': 'var(--demonInk)', 'var(--minion)': 'var(--minionInk)' }
const FAINT_METAL: Record<Metal, string> = { bronze: '#c77a3a', silver: '#8a919c', gold: '#c99a10', diamond: '#8a6fe0' }
function faintTone(id: string, level: number, levels: number): string {
  const team = TEAM_TONE[id]
  if (team) return FAINT_TEAM[team] ?? team
  if (levels > 1) return FAINT_METAL[metalOf(level, levels)]
  return 'color-mix(in srgb, var(--ink) 60%, transparent)'
}

/** 第几级用什么金属：最高一级是金（四级的是彩色），往下银、铜 */
function metalOf(level: number, levels: number): Metal {
  const list: Metal[] = levels >= 4 ? ['bronze', 'silver', 'gold', 'diamond'] : levels === 3 ? ['bronze', 'silver', 'gold'] : ['silver', 'gold']
  return list[Math.max(0, Math.min(level, list.length) - 1)]
}

/**
 * 徽章圆的样式（背景、图标色、描边、外圈）。level 是要画的那一级（没达成的按第一级算颜色，但画成虚线框）；
 * edge 是描边粗细。稀有的金圈另外画（rareRing），不用 box-shadow：分享图里徽章放大了（zoom），html-to-image 画出来的外圈会歪
 */
export function badgeFace(id: string, level: number, levels: number, done: boolean, edge = 2.5): React.CSSProperties {
  const lv = Math.max(1, level)
  if (!done) {
    // 没达成：虚线框，框和图标淡淡带上达成后的颜色（黑底的那些还是灰色）
    const tone = faintTone(id, lv, levels)
    return {
      background: 'transparent',
      color: `color-mix(in srgb, ${tone} 55%, transparent)`,
      border: `${edge}px dashed color-mix(in srgb, ${tone} 50%, transparent)`,
    }
  }
  const team = TEAM_TONE[id]
  if (team) {
    return {
      background: `linear-gradient(145deg, color-mix(in srgb, ${team} 62%, #fff) 0%, ${team} 60%, color-mix(in srgb, ${team} 80%, #000) 100%)`,
      color: '#f6f1e2', border: `${edge}px solid color-mix(in srgb, ${team} 75%, #000)`,
      boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,0.28)',
    }
  }
  if (levels > 1) {
    const m = METALS[metalOf(lv, levels)]
    return { background: m.bg, color: m.fg, border: `${edge}px solid ${m.edge}`, boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,0.45)' }
  }
  return { background: 'var(--ink)', color: 'var(--paper)', border: `${edge}px solid var(--ink)` }
}

/** 稀有成就（达成了的）徽章外面的金圈：放在徽章圆里面、绝对定位的一个圈，和描边隔开 ring 那么宽（露出底色） */
export function rareRing(id: string, level: number, done: boolean, edge: number, ring: number): React.CSSProperties | null {
  if (!done || !isRare(id, Math.max(1, level))) return null
  const out = edge + ring * 2
  return { position: 'absolute', inset: -out, borderRadius: '50%', border: `${ring}px solid var(--fabled)`, pointerEvents: 'none' }
}
