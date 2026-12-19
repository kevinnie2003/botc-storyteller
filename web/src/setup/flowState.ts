// 配版的状态（zustand）：现在在哪一页、桌上有哪些牌、选了哪些、谁抽了哪张。
// 新手教程读它看到哪一步了，也能直接换页、塞一套抽卡堆
import { create } from 'zustand'
import type { Character } from '../game/types'
import { game, setGame } from '../game/store'
import { teamCounts } from '../game/builtins'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

/** 配版页上四类牌的顺序：恶魔、爪牙、外来者、镇民 */
export const TEAM_ORDER = ['demon', 'minion', 'outsider', 'townsfolk'] as const
export const teamNames = [t('恶魔'), t('爪牙'), t('外来者'), t('镇民')]
export const teamFill = (team: string) => `var(--${team})`

/** pick 选牌（一打开就是），blind 把设备递给玩家盲选某一类（blindTeam），deal 玩家一个一个抽 */
export type SetupStep = 'pick' | 'blind' | 'deal'

export interface SetupFlow {
  step: SetupStep
  /** 正在盲选哪一类（TEAM_ORDER 的第几个） */
  blindTeam: number
  /** 盲选时每一类让玩家选几张，一开始是默认配置，按 TEAM_ORDER */
  blindCounts: number[]
  /** 剧本里的角色洗过一遍摆在桌上，picked[i] 是第 i 张选了没有 */
  deck: Character[]
  picked: boolean[]
  /** 同一个角色要两张时另加的牌 */
  extras: Character[]
  extrasPicked: boolean[]
  /** 抽卡时每个座位抽了第几张，-1 是还没抽 */
  drawn: number[]
}

export const useSetupFlow = create<SetupFlow>(() => ({
  step: 'pick', blindTeam: 0, blindCounts: [0, 0, 0, 0], deck: [], picked: [], extras: [], extrasPicked: [], drawn: [],
}))

const flow = () => useSetupFlow.getState()
export const setFlow = (partial: Partial<SetupFlow>) => useSetupFlow.setState(partial)

/** 洗牌（Fisher–Yates） */
export function shuffled<T>(items: readonly T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** 默认配置里每一类几张，按 TEAM_ORDER（teamCounts 是镇民、外来者、爪牙、恶魔、旅行者） */
export const defaultTeamCounts = (playerCount: number) => {
  const [townsfolk, outsiders, minions, demons] = teamCounts[playerCount] ?? [0, 0, 0, 0]
  return [demons, minions, outsiders, townsfolk]
}

/** 抽卡堆里现在几张牌 */
export const bagCount = (f: Pick<SetupFlow, 'picked' | 'extrasPicked'>) =>
  f.picked.filter(Boolean).length + f.extrasPicked.filter(Boolean).length

/** 抽卡堆里的牌：选中的牌加上选中的重复角色 */
export const bagOf = (f: Pick<SetupFlow, 'deck' | 'picked' | 'extras' | 'extrasPicked'>) =>
  [...f.deck.filter((_, i) => f.picked[i]), ...f.extras.filter((_, i) => f.extrasPicked[i])]

/** 每一类选了几张（按 TEAM_ORDER） */
export const pickedCounts = (f: Pick<SetupFlow, 'deck' | 'picked' | 'extras' | 'extrasPicked'>) =>
  TEAM_ORDER.map((team) => bagOf(f).filter((c) => c.team === team).length)

const KEYS = ['id', 'name', 'ability', 'firstNightOrder', 'otherNightOrder', 'firstNightReminder', 'otherNightReminder', 'setup', 'team', 'imageURL'] as const
/** 角色所有字段都一样才算同一个 */
export const sameCharacter = (a: Character, b: Character) => KEYS.every((k) => a[k] === b[k])

/** 打开配版时：洗牌，清空选择 */
export function startSetupFlow() {
  const { playableCharacters, playerCount } = game()
  const deck = shuffled(playableCharacters)
  setFlow({
    step: 'pick',
    blindTeam: 0,
    blindCounts: defaultTeamCounts(playerCount),
    deck,
    picked: deck.map(() => false),
    extras: [],
    extrasPicked: [],
    drawn: Array.from({ length: playerCount }, () => -1),
  })
}

/** 换到某一页。抽卡堆的牌数要等于人数才能开抽，不然没有牌可抽 */
export function setSetupStep(step: SetupStep, blindTeam = 0) {
  if (step === flow().step) return
  if (step === 'deal') {
    const count = bagCount(flow())
    const players = game().playerCount
    if (count !== players) {
      showAlert({
        title: t('牌数不对，还不能开抽'),
        message: t('抽卡堆现在有 {count} 张牌，玩家有 {players} 人。点牌选中或取消，让牌数和人数一样再开抽。', { count, players }),
        buttons: [{ label: t('好'), role: 'cancel' }],
      })
      return
    }
  }
  setFlow({ step, blindTeam: step === 'blind' ? blindTeam : flow().blindTeam })
}

/** 说书人不想自己选的：挑一类，把设备递给玩家，让他在背面朝上的牌里点 */
export function askBlindPick() {
  showAlert({
    title: t('让玩家盲选哪一类？'),
    message: t('玩家看不到牌面，选好回到这一页接着配。'),
    sheet: true,
    buttons: [
      ...teamNames.map((label, i) => ({ label, action: () => setSetupStep('blind', i) })),
      { label: t('取消'), role: 'cancel' as const },
    ],
  })
}

/** 把 AI（或者新手教程）给的抽卡堆填进配版，回到选牌页让说书人确认 */
export function fillSetupBag(bag: Character[], notes = '') {
  const { deck } = flow()
  const picked = deck.map(() => false)
  const extras: Character[] = []
  for (const character of bag) {
    const i = deck.findIndex((c, k) => !picked[k] && sameCharacter(c, character))
    // 桌上这张已经用掉了（同一个角色要两张）就加成重复角色
    if (i === -1) extras.push(character)
    else picked[i] = true
  }
  setFlow({ picked, extras, extrasPicked: extras.map(() => true) })
  setGame({ aiSetupNotes: notes })
  setSetupStep('pick')
}
