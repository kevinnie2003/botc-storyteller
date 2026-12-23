// 角色类型、哪一套角色的名字：剧本工坊挑角色和角色大全共用
import { t } from '../i18n'

export const teamTitle = (team: string) => ({
  townsfolk: t('镇民'), outsider: t('外来者'), minion: t('爪牙'), demon: t('恶魔'), traveler: t('旅行者'), fabled: t('传奇角色'), loric: t('奇遇角色'),
} as Record<string, string>)[team] ?? team

/** 能按哪几套角色筛 */
export const ROLE_SETS = ['official', 'lanterns', 'storm', 'stars', 'odyssey', 'cluster', 'custom'] as const
export const setTitle = (s: string) => ({ official: t('官方角色'), lanterns: t('华灯初上'), storm: t('山雨欲来'), stars: t('万象星启'), odyssey: t('奥德赛'), cluster: t('群星'), custom: t('原创') } as Record<string, string>)[s] ?? s
