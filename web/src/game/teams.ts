// 阵营颜色
import { t } from '../i18n'

export const teamColor = (team: string): string => {
  switch (team) {
    case 'townsfolk': return 'var(--townsfolk)'
    case 'outsider': return 'var(--outsider)'
    case 'minion': return 'var(--minion)'
    case 'demon': return 'var(--demon)'
    case 'traveler': return 'var(--traveler)'
    default: return 'var(--fabled)'
  }
}

export const teamIdColor = (team: number): string =>
  ['var(--townsfolk)', 'var(--outsider)', 'var(--minion)', 'var(--demon)', 'var(--traveler)'][team] ?? 'var(--fabled)'

/** 写在卡片、面板上的阵营色（字、细圈、标签），见 theme.css 的 --ink* */
export const teamInk = (team: string): string => {
  switch (team) {
    case 'townsfolk': return 'var(--inkTownsfolk)'
    case 'outsider': return 'var(--inkOutsider)'
    case 'minion': return 'var(--inkMinion)'
    case 'demon': return 'var(--inkDemon)'
    case 'traveler': return 'var(--inkTraveler)'
    case 'fabled': return 'var(--inkFabled)'
    default: return 'var(--muted)'
  }
}
export const teamIdInk = (team: number): string =>
  ['var(--inkTownsfolk)', 'var(--inkOutsider)', 'var(--inkMinion)', 'var(--inkDemon)', 'var(--inkTraveler)'][team] ?? 'var(--inkFabled)'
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

export const isEvilTeam = (team: string) => team === 'minion' || team === 'demon'
