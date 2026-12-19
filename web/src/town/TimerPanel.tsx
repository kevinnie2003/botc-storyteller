// 点一下计时器弹出的按钮：暂停、归零、倒计时几分钟
import { createPortal } from 'react-dom'
import { alertInputValue, showAlert } from '../ui/Alert'
import { useCompact } from '../ui/compact'
import { mono, rounded } from '../ui/kit'
import { t } from '../i18n'

const button = (main = false): React.CSSProperties => ({
  ...rounded(17, 800), flex: '1 1 0', minWidth: 0, minHeight: 46, padding: '8px 6px', borderRadius: 14, border: '1px solid var(--line)',
  background: main ? 'var(--ink)' : 'var(--panel2)', color: main ? 'var(--paper)' : 'var(--ink)',
})
const row: React.CSSProperties = { display: 'flex', gap: 10 }

export function TimerPanel({ value, running, started, countdown, onRun, onClear, onCountdown, onCountUp, onClose }: {
  /** 现在显示的时间 */
  value: string
  running: boolean
  /** 走过一会儿了（停着时按钮写“继续”） */
  started: boolean
  /** 正在用的倒计时秒数，0 是正计时 */
  countdown: number
  onRun: () => void
  onClear: () => void
  onCountdown: (seconds: number) => void
  onCountUp: () => void
  onClose: () => void
}) {
  const compact = useCompact()
  // 点一个就做、就关掉
  const then = (fn: () => void) => () => { onClose(); fn() }
  const custom = () => showAlert({
    title: t('倒计时多久？'),
    message: t('输入分钟数，可以带小数'),
    input: { placeholder: t('分钟，比如 1.5'), value: '', inputMode: 'decimal' },
    buttons: [
      { label: t('取消'), role: 'cancel' },
      {
        label: t('开始'),
        action: () => {
          const seconds = Math.round((Number(alertInputValue().replace(/[，。]/g, '.')) || 0) * 60)
          if (seconds > 0) onCountdown(Math.min(seconds, 99 * 60))
        },
      },
    ],
  })
  return createPortal(
    // 点击不冒泡回计时器那一块（portal 里的事件会顺着组件往上传）
    <div
      data-alert-host
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'fixed', inset: 0, zIndex: 3000, background: 'var(--sheetdim)', display: 'flex', justifyContent: 'center',
        alignItems: compact ? 'flex-end' : 'center', animation: 'st-fade .15s ease-out',
      }}
    >
      <div style={{ position: 'absolute', inset: 0 }} onClick={onClose} />
      <div
        data-tour="timer.panel"
        style={{
          position: 'relative', width: compact ? 'auto' : 380, flex: compact ? 1 : undefined, boxSizing: 'border-box',
          margin: compact ? '8px 8px calc(8px + env(safe-area-inset-bottom))' : 0,
          display: 'flex', flexDirection: 'column', gap: 12, padding: 16, borderRadius: 20,
          background: 'var(--paper)', color: 'var(--ink)', border: '1px solid var(--line)', boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
          animation: compact ? 'st-rise .22s cubic-bezier(.2,.8,.2,1)' : 'st-pop .2s ease-out',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
          <span style={rounded(18, 900)}>{countdown > 0 ? t('倒计时') : t('计时器')}</span>
          <span style={mono(30, 800)}>{value}</span>
        </div>
        <div style={row}>
          <button style={button(true)} onClick={then(onRun)}>{running ? t('暂停') : started ? t('继续') : t('开始')}</button>
          <button style={button()} onClick={then(onClear)}>{t('归零')}</button>
        </div>
        <div style={{ ...rounded(15, 800), paddingTop: 4 }}>{t('倒计时（分钟），选择后立即开始')}</div>
        <div style={row}>
          {[1, 2, 3, 5, 10].map((n) => <button key={n} style={{ ...button(), borderWidth: countdown === n * 60 ? 4 : 2.5 }} onClick={then(() => onCountdown(n * 60))}>{n}</button>)}
        </div>
        <div style={row}>
          <button style={button()} onClick={then(custom)}>{t('自定义')}</button>
          {countdown > 0 ? <button style={button()} onClick={then(onCountUp)}>{t('切换为正计时')}</button> : null}
        </div>
        <button style={button()} onClick={onClose}>{t('取消')}</button>
      </div>
    </div>,
    document.body,
  )
}
