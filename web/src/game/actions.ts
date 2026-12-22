// 小镇里需要组合几个状态的操作
import { noDeathVoteOnDeath } from './traveler'
import type { Character, OrderInfo, Reminder } from './types'
import { noDraft } from './voting'
import { nightRowKey, tonight } from './nightOrder'
import { isNight } from './rules'
import { game, setGame, type GameState } from './store'
import { makeLog } from './log'
import { aliveLog, deathVotesAfterToggle, tagLog, type ReminderTarget } from './seatLogs'
import { addSeat, canDropLastSeat, dropLastSeat, openingLogs, randomDeal, restoreLastSeat } from './seats'
import { clearUndo, registerUndo } from './undo'
import { team2Int } from './loadScript'
import { settings } from '../settings/store'
import { cancelAIJob, clearAIJob } from '../ai/jobs'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'
import { offerSourceTags } from '../overlays/SourceTags'

const dropLog = (id: string) => setGame((s) => ({ allLogs: s.allLogs.filter((l) => l.id !== id) }))

/** 切换某名玩家的死亡/复活，写记录，并登记撤销 */
export function toggleAlive(index: number) {
  const s = game()
  const character = s.playersAssignedCharacters[index]
  if (!character || index >= s.playersIsAlive.length) return
  const nowAlive = !s.playersIsAlive[index]
  const hadDeathVote = s.playersHasDeathVote[index] ?? true
  const entry = aliveLog(index, character, nowAlive)
  const flip = (alive: boolean) => (st: GameState) => {
    if (index >= st.playersIsAlive.length) return {}
    return {
      playersIsAlive: st.playersIsAlive.map((a, i) => (i === index ? alive : a)),
      aliveCount: st.aliveCount + (alive ? 1 : -1),
    }
  }
  setGame((st) => ({
    ...flip(nowAlive)(st),
    // 旅行者今天被流放（处决）死了，没有死人票
    playersHasDeathVote: deathVotesAfterToggle(st.playersHasDeathVote, index, nowAlive, !nowAlive && noDeathVoteOnDeath(st, index)),
    allLogs: [...st.allLogs, entry],
  }))
  // 死了的人放在别人身上的标签（“受保护”“中毒”这类）问一下要不要移除、倒置
  if (!nowAlive) offerSourceTags(index)
  registerUndo(nowAlive ? t('{n}号已复活', { n: index + 1 }) : t('{n}号已死亡', { n: index + 1 }), () => {
    setGame((st) => {
      if (index >= st.playersIsAlive.length) return {}
      return {
        ...flip(!nowAlive)(st),
        playersHasDeathVote: st.playersHasDeathVote.map((v, i) => (i === index ? hadDeathVote : v)),
        allLogs: st.allLogs.filter((l) => l.id !== entry.id),
      }
    })
  })
}

export type { ReminderTarget }

const tagsAt = (target: ReminderTarget): Reminder[] =>
  (target === 'global' ? game().globalStates : game().playersStates[target]) ?? []

function setTags(target: ReminderTarget, list: Reminder[]) {
  if (target === 'global') setGame({ globalStates: list })
  else setGame((s) => ({ playersStates: s.playersStates.map((l, i) => (i === target ? list : l)) }))
}

/** 点号码切换死亡/复活：配版阶段不行；按设置先确认 */
export function requestToggleAlive(index: number) {
  const s = game()
  if (s.gameState === 0 || index >= s.playersIsAlive.length) return
  if (!settings().confirmDeath) return toggleAlive(index)
  showAlert({
    title: s.playersIsAlive[index] ? t('让 {n}号死亡吗？', { n: index + 1 }) : t('让 {n}号复活吗？', { n: index + 1 }),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      { label: t('确定'), role: 'destructive', action: () => toggleAlive(index) },
    ],
  })
}

/** 移除或倒置一个标签（座位上的或全局的），写记录，能撤销 */
function changeTag(op: 'remove' | 'reverse', target: ReminderTarget, position: number) {
  const tag = tagsAt(target)[position]
  const character = target === 'global' ? undefined : game().playersAssignedCharacters[target]
  if (!tag || (target !== 'global' && !character)) return
  const entry = tagLog(op, target, tag, character)
  const flip = () => {
    const now = tagsAt(target)
    if (position >= now.length) return false
    setTags(target, now.map((r, i) => (i === position ? { ...r, isReversed: !r.isReversed } : r)))
    return true
  }
  if (op === 'remove') setTags(target, tagsAt(target).filter((_, i) => i !== position))
  else flip()
  setGame((s) => ({ allLogs: [...s.allLogs, entry] }))
  const message = target === 'global'
    ? (op === 'remove' ? t('已移除全局标记“{effect}”', { effect: tag.effect }) : t('已倒置全局标记“{effect}”', { effect: tag.effect }))
    : (op === 'remove' ? t('已移除 {n}号 的标记“{effect}”', { n: target + 1, effect: tag.effect }) : t('已倒置“{effect}”', { effect: tag.effect }))
  registerUndo(message, () => {
    if (op === 'remove') {
      const now = [...tagsAt(target)]
      now.splice(Math.min(position, now.length), 0, tag)
      setTags(target, now)
    } else if (!flip()) return
    dropLog(entry.id)
  })
}

export const removePlayerReminder = (index: number, at: number) => changeTag('remove', index, at)
export const reversePlayerReminder = (index: number, at: number) => changeTag('reverse', index, at)
export const removeGlobalReminder = (at: number) => changeTag('remove', 'global', at)
export const reverseGlobalReminder = (at: number) => changeTag('reverse', 'global', at)

/** 打开标签选择：座位号，-2 是全局标签 */
export function openTagPicker(playerIndex: number) {
  setGame({ currentSelectedPlayerIDForReminder: playerIndex, selectNewReminder: true, selectedReminderIndex: -1 })
}

/** 打开角色选择：座位号；恶魔伪装是 21、22、23 */
export function openCharacterSelection(playerIndex: number) {
  setGame({ currentSelectedPlayerID: playerIndex, selectNewCharacter: true })
}

// MARK: 左边菜单：入夜、天亮

export function goNight() {
  const s = game()
  if (s.gameState !== 2) return
  setGame({
    gameState: 3,
    firstNightOrder: false,
    // 新的一晚从头叫起，不留着上一晚最后叫的那个人
    currentlyAwakePlayerIndex: -666,
    allLogs: [...s.allLogs, makeLog({ message: '夜晚', messager: 0, source: '说书人', type: 11, characterName: '' })], // i18n-ignore 记录的字段是数据
  })
}

export function goDay() {
  const s = game()
  if (s.gameState !== 1 && s.gameState !== 3) return
  setGame({
    gameState: 2,
    firstNightOrder: false,
    currentlyAwakePlayerIndex: -666,
    allLogs: [...s.allLogs, makeLog({ message: '白天', messager: 0, source: '说书人', type: 10, characterName: '' })], // i18n-ignore 记录的字段是数据
    votingPhase: 0,
    nominationPhase: 0,
    voteDraft: noDraft,
  })
}

// MARK: 更多面板：加减人、随机分配、开始游戏（规则在 seats.ts）

/** 能不能减少玩家：配版阶段随时可以；游戏开始后只能去掉最后一个、还没分配角色的玩家（比如中途误加的人） */
export function canRemoveLastPlayer(s = game()): boolean {
  return canDropLastSeat(s)
}

export function removeLastPlayer() {
  const s = game()
  if (!canDropLastSeat(s)) return
  const { next, removed } = dropLastSeat(s)
  setGame(next)
  registerUndo(t('已删除 {n}号', { n: s.playersAssignedCharacters.length }), () => {
    setGame((st) => restoreLastSeat(st, removed))
  }, true)
}

export function addPlayer() {
  const s = game()
  if (s.playerCount >= 20) return
  const { joinLog, ...next } = addSeat(s)
  setGame(next)
  const added = s.playerCount + 1
  registerUndo(t('已加入 {n}号', { n: added }), () => {
    const st = game()
    // 只在最后一位还是刚加的空位时撤销
    if (st.playersAssignedCharacters.length !== added || st.playersAssignedCharacters.at(-1)?.name !== '') return
    const { next: back } = dropLastSeat(st)
    setGame({ ...back, allLogs: joinLog ? st.allLogs.filter((l) => l.id !== joinLog.id) : st.allLogs })
  }, true)
}

export function randomAssign() {
  const s = game()
  if (s.playerCount < 5) return
  const { seats, bluffs } = randomDeal(s.playableCharacters, s.playerCount)
  // 标记是上一套角色的，跟着清掉；AI 没应用的方案也不能再套上来
  setGame({ playersAssignedCharacters: seats, notPresentedGoodCharacters: bluffs, playersStates: s.playersStates.map(() => []), globalStates: [], aiSetupNotes: '' })
  cancelAIJob('postDraw')
  clearAIJob('postDraw')
  // 已经配好的版会被换掉，点错了能撤销（中间加减过人就不退了）
  registerUndo(t('已随机分配角色'), () => {
    if (game().playersAssignedCharacters !== seats) return
    setGame({ playersAssignedCharacters: s.playersAssignedCharacters, notPresentedGoodCharacters: s.notPresentedGoodCharacters, playersStates: s.playersStates, globalStates: s.globalStates, aiSetupNotes: s.aiSetupNotes })
  })
}

export function startGame() {
  const s = game()
  if (s.playersAssignedCharacters.length < 5) return
  // “已随机分配角色 · 撤销”还亮着的话收掉：开始了再撤销，发好的角色就全空了
  clearUndo()
  const logs = [...s.allLogs, ...openingLogs(s.playersAssignedCharacters, s.playersStates, s.notPresentedGoodCharacters)]
  setGame({ allLogs: logs, gameState: s.gameState === 0 ? 1 : s.gameState, showMenu: false, startedAt: s.startedAt || Date.now() })
}

// MARK: AI 补完配版

export interface AIPostDrawTagLike { playerIndex: number; from: string; effect: string }

/** 把 AI 建议的开局标记和恶魔伪装写进魔典 */
export function applyAIPostDraw(tags: AIPostDrawTagLike[], bluffs: Character[]) {
  const s = game()
  const states = s.playersStates.map((l) => [...l])
  for (const tag of tags) {
    if (tag.playerIndex < 0 || tag.playerIndex >= states.length) continue
    const template = s.allReminders.find((r) => r.from === tag.from && r.effect === tag.effect)
    const sourceTeam = s.characters.find((c) => c.name === tag.from)?.team ?? ''
    const sourcePlayer = s.playersAssignedCharacters.findIndex((c) => c.name === tag.from)
    const reminder: Reminder = {
      from: tag.from, effect: tag.effect, team: template?.team ?? team2Int(sourceTeam),
      isGlobal: template?.isGlobal ?? false, playerId: sourcePlayer, isReversed: false,
    }
    if (!states[tag.playerIndex].some((r) => r.from === reminder.from && r.effect === reminder.effect)) {
      states[tag.playerIndex].push(reminder)
    }
  }
  setGame({ playersStates: states, ...(bluffs.length === 3 ? { notPresentedGoodCharacters: bluffs } : {}) })
}

/** 按名字找角色图标 */
export function getImageURL(name: string, characters: Character[]): string {
  return characters.find((c) => c.name === name)?.imageURL ?? ''
}

/** 夜晚顺序里唤醒一行：标成正在唤醒的人，记进记录。今晚已经唤醒过他的（回头再点）只是移过去，不再记一条 */
export function wake(info: OrderInfo) {
  const s = game()
  if (tonight(s.allLogs).woken.has(nightRowKey(info))) {
    setGame({ currentlyAwakePlayerIndex: info.playerID })
    return
  }
  setGame({
    allLogs: [...s.allLogs, makeLog({
      message: info.reminder, messager: info.playerID + 1, source: '', type: 2,
      characterName: info.characterName, playerTeams: [team2Int(info.team)],
    })],
    currentlyAwakePlayerIndex: info.playerID,
  })
}

/**
 * 从夜晚顺序的某一行“让他选”：夜里、看的是今晚的顺序，就顺便算唤醒了这一行（以前常常先发了才回头点唤醒，
 * “下一个”跟不上，2026-12-13 用户要的）。白天、看的不是今晚那张时不动
 */
export function wakeIfTonight(info: OrderInfo) {
  const s = game()
  if (!isNight(s.gameState) || s.firstNightOrder !== (s.gameState === 1)) return
  if (s.currentlyAwakePlayerIndex === info.playerID && tonight(s.allLogs).woken.has(nightRowKey(info))) return
  wake(info)
}
