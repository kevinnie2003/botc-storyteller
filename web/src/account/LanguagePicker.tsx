// 语言设置：说书人页放在设置里（设置页直接用，不带上账号页），玩家页放在账号页里
import { useState } from 'react'
import { rounded, STChoice, STSection } from '../ui/kit'
import { savedLang, setLang, type Lang } from '../i18n'

/** 语言：中文、English（默认中文，不跟系统）。标题中英都写，看不懂当前语言的人也找得到。说书人页放在设置里，玩家页放在账号页里 */
export function LanguagePicker() {
  const [current] = useState<Lang>(() => savedLang() ?? 'zh')
  const option = (value: Lang, label: string) => (
    <STChoice selected={current === value} onClick={() => { if (current !== value) setLang(value) }}>
      <span style={rounded(16, 800)}>{label}</span>
    </STChoice>
  )
  return (
    <STSection title="语言 · Language"> {/* i18n-ignore */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {option('zh', '中文')} {/* i18n-ignore */}
        {option('en', 'English')}
      </div>
    </STSection>
  )
}
