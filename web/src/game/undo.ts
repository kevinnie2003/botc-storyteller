// 屏幕底部的“撤销”：最近一次操作，5 秒内可以撤销
import { create } from 'zustand'
import { settings } from '../settings/store'

interface UndoState { message: string | null; action: (() => void) | null; token: number; overMenu: boolean }

export const useUndo = create<UndoState>(() => ({ message: null, action: null, token: 0, overMenu: false }))

/** overMenu：手机上盖在齿轮菜单上面（在菜单里加减人，要能直接点撤销）；别的不盖，免得挡住菜单底下的“设置” */
export function registerUndo(message: string, undo: () => void, overMenu = false) {
  if (!settings().undoEnabled) return
  const token = useUndo.getState().token + 1
  useUndo.setState({ message, action: undo, token, overMenu })
  window.setTimeout(() => {
    if (useUndo.getState().token === token) clearUndo()
  }, 5000)
}

export function performUndo() {
  useUndo.getState().action?.()
  clearUndo()
}

export function clearUndo() {
  useUndo.setState({ message: null, action: null })
}
