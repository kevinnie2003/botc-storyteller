// 点一下标签弹出的菜单：移除、倒置。双击直接移除、长按直接倒置还留着，用惯的人照旧
import { useRef } from 'react'
import { removeGlobalReminder, removePlayerReminder, reverseGlobalReminder, reversePlayerReminder, type ReminderTarget } from '../game/actions'
import { game, setGame } from '../game/store'
import type { Character } from '../game/types'
import { registerUndo } from '../game/undo'
import { showAlert } from '../ui/Alert'
import { usePress } from '../ui/gestures'
import { t } from '../i18n'

const seat = (n: number) => t('{n}号', { n: n + 1 })

/** 这个标签放在谁身上、是谁的，比如“3号 共情者 · 来自 4号 投毒者” */
function whose(target: ReminderTarget, from: string, playerId: number): string {
  const on = target === 'global' ? t('全局标记') : `${seat(target)} ${game().playersAssignedCharacters[target]?.name ?? ''}`
  // 善良、邪恶、手写的标签来源是说书人，不用写来自谁
  if (playerId < 0 || !from) return on
  return t('{on}，来自 {from}', { on, from: `${seat(playerId)} ${from}` })
}

export function useChipPress(target: ReminderTarget, index: number) {
  const ref = useRef<HTMLDivElement>(null)
  const remove = () => (target === 'global' ? removeGlobalReminder(index) : removePlayerReminder(target, index))
  const reverse = () => (target === 'global' ? reverseGlobalReminder(index) : reversePlayerReminder(target, index))
  const press = usePress({
    onTap: () => {
      const s = game()
      const r = target === 'global' ? s.globalStates[index] : s.playersStates[target]?.[index]
      if (!r) return
      showAlert({
        title: r.effect,
        message: whose(target, r.from, r.playerId),
        sheet: true,
        anchor: ref.current,
        buttons: [
          { label: t('移除'), role: 'destructive', action: remove },
          { label: r.isReversed ? t('恢复生效') : t('倒置（暂不生效）'), action: reverse },
          { label: t('取消'), role: 'cancel' },
        ],
      })
    },
    onDoubleTap: remove,
    onLongPress: reverse,
    longPressSeconds: 1,
  })
  return { ref, ...press }
}

/** 点一下已选的传奇角色：看能力，或者移除 */
export function useFabledPress(character: Character) {
  const remove = () => {
    const at = game().selectedFabledCharacters.findIndex((c) => c.id === character.id)
    if (at < 0) return
    setGame((s) => ({ selectedFabledCharacters: s.selectedFabledCharacters.filter((c) => c.id !== character.id) }))
    registerUndo(t('已移除 {name}', { name: character.name }), () => setGame((s) => (
      s.selectedFabledCharacters.some((c) => c.id === character.id) ? {} : { selectedFabledCharacters: [...s.selectedFabledCharacters.slice(0, at), character, ...s.selectedFabledCharacters.slice(at)] }
    )))
  }
  return usePress({
    onTap: () => showAlert({
      title: character.name,
      message: character.ability,
      buttons: [{ label: t('移除'), role: 'destructive', action: remove }, { label: t('关闭'), role: 'cancel' }],
    }),
    onDoubleTap: remove,
  })
}
