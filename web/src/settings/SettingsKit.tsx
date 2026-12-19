// 设置页的小组件（2026-12-19 改版）：分组列表，一组一块，一行一项；开关是拨动开关，几个选项是一排分段按钮，选中的黑白
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'

/** 一组：上面小标题，下面一块圆角底，里面一行一项，行之间一条细线 */
export function SetGroup({ title, footer, children }: { title?: string; footer?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, minWidth: 0 }}>
      {title ? <div style={{ ...rounded(13.5, 800), color: 'var(--muted)', padding: '0 4px' }}>{title}</div> : null}
      <div className="set-group" style={{ background: 'var(--paper)', borderRadius: 16, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {children}
      </div>
      {footer ? <div style={{ ...rounded(12.5, 600), color: 'var(--muted)', padding: '0 4px', lineHeight: 1.4 }}>{footer}</div> : null}
    </div>
  )
}

/**
 * 一行：左边标题和说明，右边放开关、分段按钮或箭头。
 * children 放在标题下面（分段按钮太宽、示例卡片、输入框这些）
 */
export function SetRow({ title, hint, right, children, onClick, chevron = false, detail }: {
  title: React.ReactNode
  hint?: React.ReactNode
  right?: React.ReactNode
  children?: React.ReactNode
  /** 整行能点（打开下一页） */
  onClick?: () => void
  chevron?: boolean
  /** 箭头前面淡淡写的字 */
  detail?: React.ReactNode
}) {
  const head = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 32 }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ ...rounded(15.5, 700), lineHeight: 1.3 }}>{title}</div>
        {hint ? <div style={{ ...rounded(12.5, 600), color: 'var(--muted)', lineHeight: 1.35 }}>{hint}</div> : null}
      </div>
      {right}
      {detail ? <div style={{ ...rounded(13.5, 600), color: 'var(--muted)', flexShrink: 0 }}>{detail}</div> : null}
      {chevron ? <SFIcon name="chevron.right" size={14} color="var(--muted)" /> : null}
    </div>
  )
  const style: React.CSSProperties = {
    display: 'flex', flexDirection: 'column', gap: 10, padding: '11px 14px', textAlign: 'left', color: 'var(--ink)', width: '100%', minWidth: 0,
  }
  return (
    <>
      <div className="set-sep" style={{ height: 1, background: 'var(--line)', marginLeft: 14 }} />
      {onClick ? <button onClick={onClick} style={style}>{head}{children}</button> : <div style={style}>{head}{children}</div>}
    </>
  )
}

/** 拨动开关：开着是黑白（深色时白底），关着是灰底 */
export function SetSwitch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      style={{
        position: 'relative', width: 50, height: 30, borderRadius: 15, flexShrink: 0,
        background: on ? 'var(--ink)' : 'var(--panel2)', transition: 'background .2s',
      }}
    >
      <span style={{
        position: 'absolute', top: 3, left: on ? 23 : 3, width: 24, height: 24, borderRadius: '50%',
        background: on ? 'var(--paper)' : 'var(--muted)', transition: 'left .2s, background .2s',
      }} />
    </button>
  )
}

/** 一排分段按钮：灰色的槽，选中的那一格黑白。full：占满一行（放在标题下面时） */
export function SetSegments<T>({ options, value, onChange, full = false }: {
  options: [T, React.ReactNode][]
  value: T
  onChange: (v: T) => void
  full?: boolean
}) {
  return (
    <div style={{
      display: 'flex', gap: 2, padding: 3, borderRadius: 11, background: 'var(--panel2)', flexShrink: 0,
      ...(full ? { width: '100%' } : { maxWidth: '100%' }),
    }}>
      {options.map(([v, label], i) => {
        const on = v === value
        return (
          <button
            key={i}
            onClick={() => onChange(v)}
            style={{
              ...rounded(14, 800), flex: full ? '1 1 0' : '0 0 auto', minWidth: 0, padding: '6px 12px', borderRadius: 8, whiteSpace: 'nowrap',
              background: on ? 'var(--ink)' : 'transparent', color: on ? 'var(--paper)' : 'var(--ink)', transition: 'background .15s, color .15s',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
            }}
          >{label}</button>
        )
      })}
    </div>
  )
}

/** 减一、加一：中间写现在的值 */
export function SetStepper({ text, onMinus, onPlus, minusOff, plusOff }: { text: React.ReactNode; onMinus: () => void; onPlus: () => void; minusOff?: boolean; plusOff?: boolean }) {
  const btn = (icon: string, onClick: () => void, off?: boolean) => (
    <button onClick={onClick} disabled={off} style={{
      width: 34, height: 30, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: 'var(--ink)', opacity: off ? 0.3 : 1,
    }}><SFIcon name={icon} size={15} weight="bold" /></button>
  )
  return (
    <div style={{ display: 'flex', alignItems: 'center', padding: 3, borderRadius: 11, background: 'var(--panel2)', flexShrink: 0 }}>
      {btn('minus', onMinus, minusOff)}
      <span style={{ ...rounded(14, 800), minWidth: 54, textAlign: 'center' }}>{text}</span>
      {btn('plus', onPlus, plusOff)}
    </div>
  )
}

/** 行里的小按钮（清除、添加这些） */
export function SetButton({ children, onClick, disabled, danger = false }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{
      ...rounded(14, 800), padding: '7px 14px', borderRadius: 10, flexShrink: 0, background: 'var(--panel2)',
      color: danger ? 'var(--warningRed)' : 'var(--ink)', opacity: disabled ? 0.4 : 1,
    }}>{children}</button>
  )
}
