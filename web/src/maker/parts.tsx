// 剧本工坊里几个页面共用的小部件：角色图标、输入框、选图片
import { useState } from 'react'
import { t } from '../i18n'
import { rounded } from '../ui/kit'
import { PlainTextArea } from '../ui/PlainTextArea'
import { CachedImage } from '../ui/CachedImage'
import { teamInk } from '../game/teams'
import { shrinkImage } from '../game/shrinkIcons'

/** 角色图标；没有图的写名字第一个字，用这类角色的颜色 */
export function RoleIcon({ image, name, team, size = 40 }: { image: string; name: string; team: string; size?: number }) {
  const [broken, setBroken] = useState('')
  const ink = teamInk(team)
  const letter = (
    <span style={{
      ...rounded(size * 0.42, 800), width: size, height: size, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: ink, background: `color-mix(in srgb, ${ink} 14%, var(--paper))`,
    }}>{[...name.trim()][0] ?? '?'}</span>
  )
  if (!image || image === broken) return letter
  if (image.startsWith('data:')) return <img src={image} alt="" onError={() => setBroken(image)} style={{ width: size, height: size, objectFit: 'contain', flexShrink: 0 }} />
  return <CachedImage url={image} size={size} fallback={letter} />
}

/** 一个带标题的输入框 */
export function Field({ label, hint, value, onChange, lines = 1, max = 60, placeholder, inset = !label }: {
  label: string
  hint?: string
  value: string
  onChange: (v: string) => void
  lines?: number
  max?: number
  placeholder?: string
  /** 放在白色的分组里（底色换成页面的灰） */
  inset?: boolean
}) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
      {label ? <span style={{ ...rounded(13.5, 800), color: 'var(--muted)', padding: '0 4px' }}>{label}</span> : null}
      <PlainTextArea singleLine={lines === 1} value={value} onChange={onChange} maxLength={max} placeholder={placeholder}
        style={{ ...rounded(16, lines === 1 ? 700 : 500), lineHeight: 1.5, minHeight: lines === 1 ? undefined : lines * 24, padding: '10px 12px', background: inset ? 'var(--mainbg)' : 'var(--paper)', borderRadius: 12, outline: 'none' }} />
      {hint ? <span style={{ ...rounded(12.5, 600), color: 'var(--muted)', padding: '0 4px', lineHeight: 1.4 }}>{hint}</span> : null}
    </label>
  )
}

/** 选一张图片，读成 data: 网址。icon：角色图标，缩到 1 万字以内（剧本里能嵌、手机上能传） */
export function pickImage(icon: boolean): Promise<string> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) { resolve(''); return }
      const reader = new FileReader()
      reader.onload = async () => {
        const url = String(reader.result ?? '')
        resolve(icon ? await shrinkImage(url).catch(() => '') : url)
      }
      reader.onerror = () => resolve('')
      reader.readAsDataURL(file)
    }
    input.click()
  })
}

/** 灰底小按钮 */
export function SmallButton({ children, onClick, danger = false, disabled = false }: { children: React.ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{
      ...rounded(14, 800), display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 13px', borderRadius: 10, background: 'var(--panel2)',
      color: danger ? 'var(--warningRed)' : 'var(--ink)', opacity: disabled ? 0.4 : 1, flexShrink: 0,
    }}>{children}</button>
  )
}

/** 提醒标记写成一串：顿号、逗号、空格隔开都认 */
export const splitList = (s: string) => s.split(/[、,，;；\n]+/).map((x) => x.trim()).filter(Boolean)
export const joinList = (xs: string[]) => xs.join(t('、'))
