// 刚做的事能撤销时，屏幕底部浮一条黑底的提示：写着做了什么，右边“撤销”
import { performUndo, useUndo } from '../game/undo'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

export function UndoToast() {
  const { message, token } = useUndo()
  if (!message) return null
  return (
    <div key={token} style={{
      display: 'flex', alignItems: 'center', gap: 14, padding: '6px 6px 6px 20px', borderRadius: 999,
      background: 'var(--ink)', color: 'var(--paper)', boxShadow: '0 8px 24px rgba(0,0,0,.22)', animation: 'st-toast-in .2s ease-out',
    }}>
      <span style={{ ...rounded(17, 700), lineHeight: 1.2 }}>{message}</span>
      <button onClick={performUndo} style={{
        ...rounded(17, 900), lineHeight: 1.2, padding: '8px 16px', borderRadius: 999,
        color: 'var(--ink)', background: 'var(--paper)',
      }}>{t('撤销')}</button>
    </div>
  )
}
