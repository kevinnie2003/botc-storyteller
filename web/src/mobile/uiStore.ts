// 手机版小镇自己的界面状态：信息页开没开、流程面板拉没拉起来。放在外面，新手教程也能控制
import { create } from 'zustand'

interface MobileUI {
  info: boolean
  sheetExpanded: boolean
  /** 投票时流程面板至少要多高（像素）才看得到所有人，0 是不用拉高 */
  sheetNeed: number
}
export const useMobileUI = create<MobileUI>(() => ({ info: false, sheetExpanded: false, sheetNeed: 0 }))
export const setMobileUI = (patch: Partial<MobileUI>) => useMobileUI.setState(patch)
