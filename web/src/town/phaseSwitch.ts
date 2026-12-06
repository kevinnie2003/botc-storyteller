// 入夜、天亮按钮：先弹确认框，免得误点（开着联机房间时玩家手机会跟着弹入夜、天亮的卡片）。
// 新手教程里不问，教程要玩家点一下就切过去
import { goDay, goNight } from '../game/actions'
import { game } from '../game/store'
import { useNav } from '../nav'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

export function askGoNight() {
  if (game().gameState !== 2) return
  if (useNav.getState().demo) { goNight(); return }
  showAlert({ title: t('确定入夜？'), buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('入夜'), action: goNight }] })
}

export function askGoDay() {
  const s = game().gameState
  if (s !== 1 && s !== 3) return
  if (useNav.getState().demo) { goDay(); return }
  showAlert({ title: t('确定天亮？'), buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('天亮'), action: goDay }] })
}
