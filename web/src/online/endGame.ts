// 结束游戏：说书人确认两次（真的要结束？哪一方赢？），记进整局记录，开着联机房间时告诉所有玩家谁赢谁输，再打开复盘
import { game, setGame } from '../game/store'
import { makeLog } from '../game/log'
import { archiveSave, makeSaveData, saveLastGame } from '../game/persistence'
import { isEvil, trueRoleName } from '../game/rules'
import type { RecapData } from '../ai/RecapPoster'
import type { SeatRole, Winner } from '../net/protocol'
import { showAlert } from '../ui/Alert'
import { uploadFinal } from '../net/host'
import { t } from '../i18n'
import { stopTimersAtEnd } from '../town/timer'
import { settings } from '../settings/store'

export const winnerText = (w: string) => (w === 'evil' ? t('邪恶阵营胜利') : t('善良阵营胜利'))

/** 每个座位赢没赢（谁算邪恶见 game/rules.ts 的 isEvil） */
export function seatResults(winner: Winner): boolean[] {
  return seatRoles().map((r) => r.evil === (winner === 'evil'))
}

/** 每个座位的真实身份和阵营：登录了账号的玩家，记进他的战绩 */
export function seatRoles(): SeatRole[] {
  const s = game()
  const names = new Set([...s.playableCharacters, ...s.travelers, ...s.characters].map((c) => c.name).filter(Boolean))
  const all = [...s.playableCharacters, ...s.travelers, ...s.characters]
  const held = new Set(s.playersAssignedCharacters.map((c) => c?.name).filter(Boolean))
  return s.playersAssignedCharacters.map((c, i) => {
    const name = trueRoleName(c, s.playersStates[i], names, held)
    // 挂着“是酒鬼”：类型和图标用剧本里酒鬼的，不用手上那张镇民牌的
    const real = name === c.name ? c : all.find((x) => x.name === name) ?? c
    return { name, evil: isEvil(c, s.playersStates[i], real.team), team: real.team, icon: real.imageURL }
  })
}

/** 齿轮面板里的“结束游戏”：先确认，再选胜利方 */
export function confirmEndGame() {
  showAlert({
    title: t('结束游戏？'),
    message: t('结束后无法撤销。下一步选择胜利方。'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      { label: t('结束游戏'), role: 'destructive', action: chooseWinner },
    ],
  })
}

function chooseWinner() {
  showAlert({
    title: t('哪一方胜利？'),
    message: t('所有玩家会收到输赢结果，然后打开复盘。'),
    sheet: true,
    buttons: [
      { label: t('善良阵营胜利'), action: () => { void finish('good') } },
      { label: t('邪恶阵营胜利'), action: () => { void finish('evil') } },
      { label: t('取消'), role: 'cancel' },
    ],
  })
}

async function finish(winner: Winner) {
  const log = makeLog({
    // source 写 end：sendFinal 按它找这次结束的记录编号（endId）
    message: t('游戏结束：{winner}', { winner: winnerText(winner) }), messager: 21, type: 3, characterName: t('说书人'), source: 'end',
    playerCharacters: [t('说书人')], playerTeams: [5],
  })
  setGame((s) => ({ gameWinner: winner, allLogs: [...s.allLogs, log], showMenu: false, endedAt: log.timestamp }))
  // 游戏结束了，计时都停下（玩家手机上同步的计时也跟着停）
  stopTimersAtEnd(log.timestamp, settings().countdownSeconds)
  // 复盘页从存档里读，先存好
  const data = makeSaveData()
  if (data.gameID !== 'demo') {
    saveLastGame(data)
    await archiveSave(data)
  }
  void sendFinal(null)
  setGame({ showEndReview: true })
}

/** 把结果（和 AI 复盘）发到玩家手机上；没开联机房间就什么都不做 */
export function sendFinal(recap: RecapData | null) {
  const s = game()
  if (s.gameWinner !== 'good' && s.gameWinner !== 'evil') return Promise.resolve(false)
  const winner = s.gameWinner as Winner
  const endId = [...s.allLogs].reverse().find((l) => l.source === 'end')?.id
  return uploadFinal({ winner, results: seatResults(winner), game: makeSaveData(), recap, roles: seatRoles(), ...(endId ? { endId } : {}) })
}
