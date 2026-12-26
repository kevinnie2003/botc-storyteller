// 结束游戏：说书人确认两次（真的要结束？哪一方赢？），记进整局记录，开着联机房间时告诉所有玩家谁赢谁输，再打开复盘
import { game, setGame } from '../game/store'
import { makeLog } from '../game/log'
import { archiveSave, makeSaveData, recapLoad, saveLastGame } from '../game/persistence'
import { resultsOf, rolesOf } from '../game/seatRoles'
import type { RecapData } from '../ai/recapData'
import type { RoomInfo, SeatRole, Winner } from '../net/protocol'
import { showAlert } from '../ui/Alert'
import { showToast } from '../ui/Toasts'
import { uploadFinal } from '../net/host'
import { reportPlay } from '../net/library'
import { t } from '../i18n'
import { stopTimersAtEnd } from '../town/timer'
import { settings } from '../settings/store'

export const winnerText = (w: string) => (w === 'evil' ? t('邪恶阵营胜利') : t('善良阵营胜利'))

/** 每个座位赢没赢（谁算邪恶见 game/rules.ts 的 isEvil） */
export const seatResults = (winner: Winner): boolean[] => resultsOf(seatRoles(), winner)

/** 每个座位的真实身份和阵营：登录了账号的玩家，记进他的战绩 */
export const seatRoles = (): SeatRole[] => rolesOf(game())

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
    message: t('确认后进入复盘页；联机房间内将同步公布胜负。'),
    sheet: true,
    buttons: [
      { label: t('善良阵营胜利'), action: () => { void finish('good') } },
      { label: t('邪恶阵营胜利'), action: () => { void finish('evil') } },
      { label: t('取消'), role: 'cancel' },
    ],
  })
}

async function finish(winner: Winner) {
  // 结束后接着玩、又结束一次的，胜负一直在
  const again = !!game().gameWinner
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
    // 剧本库的“最热”按结束了的局数算：测试开局、教程不算，同一个存档只算一次
    if (!again) void reportPlay(data.playableCharacters)
    // 没存上（设备空间满了）也要接着发结果、打开复盘，不然玩家那边一直不结束
    try { await archiveSave(data) } catch (e) {
      console.error('archive failed', e)
      showToast({ id: `archive-failed-${Date.now()}`, title: t('本局未保存至说书记录'), message: t('设备存储空间可能已满，清理后重新打开本局即可自动保存。') })
    }
  }
  void sendFinal(null)
  setGame({ showEndReview: true })
}

/** 没送到时隔多久再发一次，之后一直按最后一个 */
const RETRY_MS = [2_000, 5_000, 10_000, 20_000, 30_000]
/** 最新一次 sendFinal 的编号：后发的（比如 AI 复盘好了）顶掉还在重试的 */
let sendSeq = 0
/** 正在发、正在重试 */
let busy = false
/** 已经送到（或者中转不收）的是哪一局的哪一次结束 */
let settled = ''
const endIdOf = () => [...game().allLogs].reverse().find((l) => l.source === 'end')?.id
const endKey = () => `${game().gameID}|${endIdOf() ?? ''}`

/**
 * 把结果（和 AI 复盘）发到玩家手机上；没开联机房间就什么都不做。
 * 没送到就一直重试，第二次还不行时告诉说书人（2026-12-19，以前只发一次、失败了也不说，玩家一直停在原来的页面，战绩也没记）。
 * 同一次结束再发一遍中转认得出来（endId），不会记两局
 */
export async function sendFinal(recap: RecapData | null): Promise<boolean> {
  const seq = ++sendSeq
  const key = endKey()
  busy = true
  try {
    for (let tries = 0; ; tries++) {
      const winner = game().gameWinner
      // 重试的时候换到别的局了、又发了新的：不发了
      if (seq !== sendSeq || endKey() !== key || (winner !== 'good' && winner !== 'evil')) return false
      const endId = endIdOf()
      const res = await uploadFinal({ winner, results: seatResults(winner), game: makeSaveData(), recap, roles: seatRoles(), ...(endId ? { endId } : {}) })
      if (res === 'ok' || res === 'refused') settled = key
      if (res === 'none' || seq !== sendSeq) return res === 'ok'
      if (res === 'ok') {
        if (tries > 1) showToast({ id: `final-sent-${Date.now()}`, group: 'final', title: t('结算已发到玩家手机') })
        return true
      }
      if (res === 'refused') {
        showToast({ id: `final-refused-${Date.now()}`, group: 'final', title: t('结算未送达玩家手机'), message: t('房间已过期，或已被其他设备接管。') })
        return false
      }
      if (tries === 1) showToast({ id: `final-retry-${Date.now()}`, group: 'final', title: t('结算暂未送达玩家手机'), message: t('正在重试，请勿关闭页面。') })
      await new Promise((r) => window.setTimeout(r, RETRY_MS[Math.min(tries, RETRY_MS.length - 1)]))
    }
  } finally {
    if (seq === sendSeq) busy = false
  }
}

/** 连上房间，发现这一局已经结束、中转却不知道（当时没送到，说书人又关了页面）：补发，带上已经生成的 AI 复盘 */
export async function resendFinal(room: RoomInfo | null) {
  const key = endKey()
  const missing = () => !busy && settled !== key && endKey() === key && !!game().gameWinner
  if (!room || room.ended || !missing()) return
  const recap = await recapLoad<RecapData>(game().gameID).catch(() => null)
  if (missing()) await sendFinal(recap)
}
