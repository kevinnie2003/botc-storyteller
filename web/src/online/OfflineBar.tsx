// 说书人这边房间断线时，小镇顶上写一条“断线，正在重连”（2026-12-21，以前昵称和按钮直接消失，像房间没了）。
// 一两秒就连回来的不显示，免得手机切回来时闪一下
import { useEffect, useState } from 'react'
import { useHostOffline } from '../net/host'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { t } from '../i18n'

const WAIT_MS = 2000

export function OfflineBar({ style }: { style?: React.CSSProperties }) {
  const offline = useHostOffline()
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (!offline) { setShow(false); return }
    const timer = window.setTimeout(() => setShow(true), WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [offline])
  if (!show) return null
  return (
    <div role="status" style={{
      ...rounded(14.5, 800), display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, flexShrink: 0, minHeight: 34, padding: '6px 12px', borderRadius: 12,
      background: 'color-mix(in srgb, var(--warningRed) 14%, var(--paper))', color: 'var(--warningRed)', ...style,
    }}>
      <SFIcon name="wifi.slash" size={16} weight="bold" />{t('连接已断开，正在重连，暂无法发送消息')}
    </div>
  )
}
