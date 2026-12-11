// 配版流程的状态，对应 iPad 版 SetupView 里的 @State。放在 zustand 里，新手教程可以读现在到哪一步、直接跳步或者塞一套抽卡堆
import { create } from 'zustand'
import type { Character } from '../game/types'
import { game, setGame } from '../game/store'
import { teamCounts } from '../game/builtins'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

export const teamNames = [t('恶魔'), t('爪牙'), t('外来者'), t('镇民')]
export const teamNameEnglish = ['demon', 'minion', 'outsider', 'townsfolk']
export const teamColors = ['var(--demon)', 'var(--minion)', 'var(--outsider)', 'var(--townsfolk)']

/** check 选牌（一打开就是），blind 把设备递给玩家盲选某一类（blindTeam），deal 玩家一个一个抽卡 */
export type SetupStep = 'check' | 'blind' | 'deal'

export interface SetupFlow {
  step: SetupStep
  /** 正在盲选哪一类（teamNames 的第几个） */
  blindTeam: number
  /** 盲选时每一类让玩家选几张，一开始是默认配置 [demon, minion, outsider, townsfolk] */
  selectedTeamCounts: number[]
  cardSelected: boolean[]
  playableCharactersShuffled: Character[]
  extraRepeatedCharacters: Character[] // 重复角色
  extraRepeatedCardSelected: boolean[]
  playerChoices: number[] // 每个玩家抽了哪张牌
}

export const useSetupFlow = create<SetupFlow>(() => ({
  step: 'check',
  blindTeam: 0,
  selectedTeamCounts: [0, 0, 0, 0],
  cardSelected: [],
  playableCharactersShuffled: [],
  extraRepeatedCharacters: [],
  extraRepeatedCardSelected: [],
  playerChoices: [],
}))

const flow = () => useSetupFlow.getState()
export const setFlow = (partial: Partial<SetupFlow>) => useSetupFlow.setState(partial)

function shuffled<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
export { shuffled }

/** 默认配置里每一类几张，按 teamNames 的顺序（恶魔、爪牙、外来者、镇民） */
export const defaultTeamCounts = (playerCount: number) => [...(teamCounts[playerCount] ?? [0, 0, 0, 0, 0])].reverse().slice(1, 5)

/** 抽卡堆里现在几张牌 */
export const bagCount = (f: Pick<SetupFlow, 'cardSelected' | 'extraRepeatedCardSelected'>) =>
  f.cardSelected.filter(Boolean).length + f.extraRepeatedCardSelected.filter(Boolean).length

/** Swift 的 Character 是 Equatable，所有字段都一样才算同一个 */
export const sameCharacter = (a: Character, b: Character) =>
  a.id === b.id && a.name === b.name && a.ability === b.ability && a.firstNightOrder === b.firstNightOrder &&
  a.otherNightOrder === b.otherNightOrder && a.firstNightReminder === b.firstNightReminder &&
  a.otherNightReminder === b.otherNightReminder && a.setup === b.setup && a.team === b.team && a.imageURL === b.imageURL

/** 配版页出现时（SetupView.onAppear）：洗牌，清空选择 */
export function startSetupFlow() {
  const { playableCharacters, playerCount } = game()
  const deck = shuffled(playableCharacters)
  setFlow({
    step: 'check',
    blindTeam: 0,
    selectedTeamCounts: defaultTeamCounts(playerCount),
    cardSelected: deck.map(() => false),
    playableCharactersShuffled: deck,
    extraRepeatedCharacters: [],
    extraRepeatedCardSelected: [],
    playerChoices: Array.from({ length: playerCount }, () => -1),
  })
}

/** 换到某一步。抽卡堆的牌数要等于人数才能开抽，不然抽卡页没有牌可抽 */
export function setSetupStep(step: SetupStep, blindTeam = 0) {
  const old = flow().step
  if (step === old) return
  if (step === 'deal') {
    const count = bagCount(flow())
    const playerCount = game().playerCount
    if (count !== playerCount) {
      showAlert({
        title: t('牌数不对，还不能开抽'),
        message: t('抽卡堆现在有 {count} 张牌，玩家有 {players} 人。点牌选中或去掉，让牌数和人数一样再开抽。', { count, players: playerCount }),
        buttons: [{ label: t('好'), role: 'cancel' }],
      })
      return
    }
  }
  setFlow({ step, blindTeam: step === 'blind' ? blindTeam : flow().blindTeam })
}

/** 不想自己选的：挑一类，把设备递给玩家，让他在背面朝上的牌里点 */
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

/** 把 AI（或者新手教程）给的抽卡堆填进配版，然后回到选牌页让说书人确认（applyAIBag） */
export function fillSetupBag(bag: Character[], notes = '') {
  const f = flow()
  const cardSelected = f.cardSelected.map(() => false)
  const extraRepeatedCharacters: Character[] = []
  const extraRepeatedCardSelected: boolean[] = []
  for (const character of bag) {
    const index = f.playableCharactersShuffled.findIndex((c, i) => sameCharacter(c, character) && !cardSelected[i])
    if (index !== -1) {
      cardSelected[index] = true
    } else {
      // 同一个角色出现多次，走“重复角色”
      extraRepeatedCharacters.push(character)
      extraRepeatedCardSelected.push(true)
    }
  }
  setFlow({ cardSelected, extraRepeatedCharacters, extraRepeatedCardSelected })
  setGame({ aiSetupNotes: notes })
  setSetupStep('check')
}
