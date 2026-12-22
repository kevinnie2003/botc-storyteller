// 点“开始游戏”（小镇上的大按钮、齿轮面板里的都走这里）
import { startGame } from '../game/actions'
import { game, setGame } from '../game/store'
import type { Character } from '../game/types'
import { reportPlay } from '../net/library'
import { lastRoleFor, roleInfo, sendRoles, useHost } from '../net/host'
import { cancelAIJob } from '../ai/jobs'
import { useNav } from '../nav'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

/** 开始前先看一眼（2026-12-21）：有座位没角色、开着房间却没发角色，都问一句，免得玩家只看到“入夜了”、不知道自己是谁 */
export function beginGame() {
  // 新手教程、演示不问
  if (useNav.getState().demo) { startGame(); return }
  askUnassigned(() => askRoles(begin))
}

function begin() {
  // 还在生成的配版用不上了
  cancelAIJob('setup')
  startGame()
  // 剧本库的“最热”按开过几局算，教程不算
  void reportPlay(game().playableCharacters)
}

const seatList = (seats: number[]) => seats.map((i) => t('{n}号', { n: i + 1 })).join(t('、'))

function askUnassigned(next: () => void) {
  const players = game().playersAssignedCharacters
  const empty = players.flatMap((c, i) => (c.name ? [] : [i]))
  if (!empty.length) { next(); return }
  setGame({ showMenu: false })
  showAlert({
    title: empty.length === players.length ? t('还没有分配角色') : t('还有座位没有角色'),
    message: empty.length === players.length ? t('每个座位都还是空的。') : t('{who} 还没有角色。', { who: seatList(empty) }),
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('仍然开始'), action: next }],
  })
}

function askRoles(next: () => void) {
  const { room, messages, status } = useHost.getState()
  const players = game().playersAssignedCharacters
  // 坐着人、有角色、还没发过的座位
  const missing = players.flatMap((c, i) => (c.name && room?.seats[i]?.taken && !lastRoleFor(messages, i) ? [i] : []))
  if (!missing.length || status !== 'online') { next(); return }
  setGame({ showMenu: false })
  const all = players.every((_, i) => !room?.seats[i]?.taken || missing.includes(i))
  showAlert({
    title: t('还没发角色到玩家手机'),
    message: all ? t('玩家现在不知道自己是什么角色。') : t('{who} 还没收到角色。', { who: seatList(missing) }),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      { label: t('发角色并开始'), action: () => { if (sendRoles(missing.map((seat) => ({ seat, role: roleInfo(players[seat]), actual: players[seat].name })))) next() } },
      { label: t('直接开始'), action: next },
    ],
  })
}

/** 配好了：五个人以上，每个座位都有角色 */
export const allDealt = (players: Character[]) => players.length >= 5 && players.every((c) => c.name !== '')
