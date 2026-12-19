// 下拉选一项：用浏览器自带的选择框（手机上弹系统的滚轮或列表），外面画成 app 的样子
import { rounded } from './kit'
import { SFIcon } from './SFIcon'

export function SelectField<T extends string | number>({ options, value, onChange, style }: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  style?: React.CSSProperties
}) {
  const current = options.find((o) => o.value === value)?.label ?? ''
  return (
    <label style={{
      position: 'relative', display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, minHeight: 44, padding: '0 12px',
      borderRadius: 12, background: 'var(--panel2)', color: 'var(--ink)', cursor: 'pointer', ...style,
    }}>
      <span style={{ ...rounded(16, 700), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{current}</span>
      <SFIcon name="chevron.up.chevron.down" size={14} weight="semibold" />
      <select
        value={String(value)}
        onChange={(e) => {
          const picked = options.find((o) => String(o.value) === e.target.value)
          if (picked) onChange(picked.value)
        }}
        // 盖在上面、看不见，点哪里都是在点它
        style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer', fontSize: 16 }}
      >
        {options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
      </select>
    </label>
  )
}
