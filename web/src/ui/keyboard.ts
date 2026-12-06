// 手机弹出屏幕键盘时，fixed 的面板要自己让开（AI 面板、玩家页的弹窗都用）
import { useEffect, useState } from 'react'

/**
 * 手机上屏幕键盘挡住的高度（bottom），以及系统为了露出输入框把页面往上推的距离（top）。
 * iOS 和安卓 Chrome 弹键盘时只缩小 visualViewport，fixed 的面板不会变矮，要自己让开
 */
export function useKeyboardInset(enabled: boolean): { top: number; bottom: number } {
  const [inset, setInset] = useState({ top: 0, bottom: 0 })
  useEffect(() => {
    const vv = window.visualViewport
    if (!enabled || !vv) return
    const update = () => {
      const layoutHeight = document.documentElement.clientHeight
      const top = Math.max(0, Math.round(vv.offsetTop))
      let bottom = Math.max(0, Math.round(layoutHeight - vv.height - vv.offsetTop))
      if (bottom < 2) bottom = 0
      setInset((o) => (o.top === top && o.bottom === bottom ? o : { top, bottom }))
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [enabled])
  return enabled ? inset : { top: 0, bottom: 0 }
}

/** 按键盘让开的外边距：顶上补回被推走的部分，底下让出键盘（键盘盖住了底部横条，Sheet 留的安全区要扣回来） */
export const keyboardMargins = (inset: { top: number; bottom: number }): React.CSSProperties => ({
  marginTop: inset.top,
  marginBottom: inset.bottom > 0 ? `calc(${inset.bottom}px - env(safe-area-inset-bottom))` : 0,
})
