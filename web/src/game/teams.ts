// 阵营颜色
import { t } from '../i18n'

const TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveler'] as const
const cap = (team: string) => team[0].toUpperCase() + team.slice(1)
const known = (team: string) => (TEAMS as readonly string[]).includes(team)

/** 整块填色用的阵营色（theme.css 的 --townsfolk 这些），传奇角色和别的都算传奇色 */
export const teamColor = (team: string): string => `var(--${known(team) ? team : 'fabled'})`
/** 同上，按标签记的角色类型编号（镇民 0 到旅行者 4） */
export const teamIdColor = (team: number): string => teamColor(TEAMS[team] ?? 'fabled')

/** 写在卡片、面板上的阵营色（字、细圈、标签），见 theme.css 的 --ink*；不是角色类型的用次要字的颜色 */
export const teamInk = (team: string): string =>
  known(team) || team === 'fabled' ? `var(--ink${cap(team)})` : 'var(--muted)'
export const teamIdInk = (team: number): string => teamInk(TEAMS[team] ?? 'fabled')
/** 整块填色的阵营色（teamColor、teamIdColor 给的）换成写字用的那一套；隐藏阵营颜色时的灰色换成次要字的颜色 */
export const inkOf = (color: string): string =>
  ({
    'var(--townsfolk)': 'var(--inkTownsfolk)', 'var(--outsider)': 'var(--inkOutsider)', 'var(--minion)': 'var(--inkMinion)',
    'var(--demon)': 'var(--inkDemon)', 'var(--traveler)': 'var(--inkTraveler)', 'var(--fabled)': 'var(--inkFabled)', 'var(--neutralTeam)': 'var(--muted)',
  } as Record<string, string>)[color] ?? color

export const isPlayerTeam = (team: string) => ['townsfolk', 'outsider', 'minion', 'demon', 'traveler'].includes(team)

/** 隐藏阵营颜色时卡片上的小字 */
export const teamShortName = (team: string) =>
  ({ townsfolk: t('民'), outsider: t('外'), minion: t('爪'), demon: t('恶'), traveler: t('旅') } as Record<string, string>)[team] ?? ''

/** 词块里“不在场的角色”：没人拿着的角色名，旅行者、传奇角色排最后（以前乞丐、枪手排在最前面） */
export function absentNames(all: { name: string; team: string }[], inPlay: Set<string>): string[] {
  const last = (c: { team: string }) => (c.team === 'traveler' || !isPlayerTeam(c.team) ? 1 : 0)
  return all.filter((c) => c.name && !inPlay.has(c.name)).sort((a, b) => last(a) - last(b)).map((c) => c.name)
}

export const isEvilTeam = (team: string) => team === 'minion' || team === 'demon'
