// 设置：存在浏览器 localStorage，键名不要改（用户的设置存在里面）
import { create } from 'zustand'
import { isEnglish } from '../i18n'

/** 记事本常用词的默认值。英文界面给一套英文的；用户存过的（settings.notepadTags）照旧，不改 */
/** 记事本和私信词块里的一排数字：共情者、厨师、调查员这类信息常常就是一个数字 */
export const NUMBER_WORDS = ['0', '1', '2', '3', '4', '5']

export const defaultNotepadTags: string[] = isEnglish
  ? [
    'You are', 'They are', 'Is', 'Alive', 'Dead', 'Evil', 'Good',
    'Townsfolk', 'Outsider', 'Minion', 'Traveller', 'Demon', 'Poisoned', 'Drunk', 'You were', 'Mad',
    'Use your ability?', 'Neighbours', 'Not neighbours', 'Left', 'Right', "Can't say", 'Not allowed', 'Not advised', 'Please choose', 'Choose', '?',
  ]
  : [
    '你是', '他是', '是', '活着', '死亡', '邪恶', '善良', // i18n-ignore 中文界面的默认常用词
    '镇民', '外来者', '爪牙', '旅行者', '恶魔', '中毒', '醉酒', '你被', '洗脑', // i18n-ignore
    '使用能力吗', '共边', '不共边', '左边', '右边', '不能说', '不可以', '不建议', '请选择', '选择', '?', // i18n-ignore
  ]

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* 隐私模式等写不进去就算了 */ }
}

export type SeatLayout = 'cards' | 'ring' | 'ledger'

export interface Settings {
  /** light 浅色、dark 深色、game 跟随游戏昼夜 */
  appearance: 'light' | 'dark' | 'game'
  /** 小镇里现在是不是夜晚，跟随昼夜用，不存 */
  gameIsNight: boolean
  cardsPerRow: number
  /** 座位上的字放大几倍，设置页按 5% 一格调（2026-12-25，以前是 0.85、1、1.15 三档） */
  cardFontScale: number
  confirmDeath: boolean
  undoEnabled: boolean
  /** 座位怎么排：卡片、圆桌、名册（2026-12-19 加的；以前只有网格、圆桌两种，存在 settings.circleLayout，没选过的照它） */
  seatLayout: SeatLayout
  defaultPlayerCount: number
  notepadTags: string[]
  houseRules: string
  savantBatchTotal: number
  /** 配版页上开不开 AI：在那一页右上角改，下次打开照旧（2026-12-22） */
  setupAI: boolean
  /** 入夜后自动让 AI 写好要发的信息：会花说书人的额度，第一次先问（ask） */
  nightAI: 'ask' | 'on' | 'off'
  hideTeamColors: boolean
  tutorialSeen: boolean
  countdownSeconds: number
  set: <K extends keyof Omit<Settings, 'set'>>(key: K, value: Settings[K]) => void
}

const keys: Record<string, string> = {
  appearance: 'settings.appearance',
  cardsPerRow: 'settings.cardsPerRow',
  cardFontScale: 'settings.cardFontScale',
  confirmDeath: 'settings.confirmDeath',
  undoEnabled: 'settings.undoEnabled',
  seatLayout: 'settings.seatLayout',
  defaultPlayerCount: 'settings.defaultPlayerCount',
  notepadTags: 'settings.notepadTags',
  houseRules: 'settings.houseRules',
  savantBatchTotal: 'settings.savantBatchTotal',
  setupAI: 'settings.setupAI',
  nightAI: 'settings.nightAI',
  hideTeamColors: 'hideTeamColors',
  tutorialSeen: 'tutorial.seen',
  countdownSeconds: 'timer.countdownSeconds',
}

export const useSettings = create<Settings>((set) => ({
  appearance: read('settings.appearance', 'game'),
  gameIsNight: false,
  cardsPerRow: read('settings.cardsPerRow', 3),
  cardFontScale: read('settings.cardFontScale', 1.0),
  confirmDeath: read('settings.confirmDeath', true),
  undoEnabled: read('settings.undoEnabled', true),
  seatLayout: read<SeatLayout>('settings.seatLayout', read('settings.circleLayout', false) ? 'ring' : 'cards'),
  defaultPlayerCount: read('settings.defaultPlayerCount', 0),
  notepadTags: read('settings.notepadTags', defaultNotepadTags),
  houseRules: read('settings.houseRules', ''),
  savantBatchTotal: read('settings.savantBatchTotal', 14),
  setupAI: read('settings.setupAI', false),
  nightAI: read<Settings['nightAI']>('settings.nightAI', 'ask'),
  hideTeamColors: read('hideTeamColors', false),
  tutorialSeen: read('tutorial.seen', false),
  countdownSeconds: read('timer.countdownSeconds', 0),
  set: (key, value) => {
    if (keys[key as string]) write(keys[key as string], value)
    set({ [key]: value } as never)
  },
}))

export const settings = () => useSettings.getState()

/** 现在该用深色吗 */
export function isDarkNow(s: Pick<Settings, 'appearance' | 'gameIsNight'>): boolean {
  return s.appearance === 'dark' || (s.appearance === 'game' && s.gameIsNight)
}

/** 设置里“卡片上的字”能调的范围（百分数） */
export const cardFontRange = { min: 80, max: 150, step: 5 }
