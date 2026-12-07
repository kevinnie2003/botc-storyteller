// 说书人没设 AI、没生成复盘时，坐在桌上的玩家用自己的 AI Key 代替生成（玩家结算页“AI 复盘”那一页）。
// 生成好传给中转（net/player.ts 的 uploadRecap），大家手机上都会显示，说书人那边也存一份；中转只在还没有复盘时收
import { useState } from 'react'
import type { GameSaveData } from '../game/types'
import type { FinalInfo } from '../net/protocol'
import { uploadRecap } from '../net/player'
import { rounded } from '../ui/kit'
import { aiErrorText } from './client'
import { contextFromSave } from './context'
import { recapSystem, recapUser } from './prompts'
import { AIProgressLine, aiRequestJSON } from './common'
import { AISettingsView } from './AISettingsView'
import { AISettings, useAISettings } from './providers'
import { recapFrom } from './RecapPoster'
import { t } from '../i18n'

const button: React.CSSProperties = {
  ...rounded(17, 900), width: '100%', padding: '13px 0', borderRadius: 16, textAlign: 'center',
  background: 'var(--ink)', color: 'var(--paper)', border: 'none', flexShrink: 0,
}

export function PlayerRecapMaker({ final }: { final: FinalInfo }) {
  // 设置里改了 Key、模型就重画
  useAISettings((s) => s.version)
  const ready = AISettings.isConfigured
  const [busy, setBusy] = useState(false)
  const [startedAt, setStartedAt] = useState(Date.now())
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [showSettings, setShowSettings] = useState(false)

  const generate = async () => {
    const game = final.game as GameSaveData
    setBusy(true)
    setError('')
    setStartedAt(Date.now())
    setProgress(t('正在思考…'))
    try {
      // 和说书人那边一样的提示词（不加说书人的本店规矩：那是说书人设置里的）
      const object = await aiRequestJSON(recapSystem, recapUser(contextFromSave(game)), t('正在写复盘…'), setProgress)
      const recap = recapFrom(object)
      // 胜负以说书人结束游戏时选的为准
      recap.winner = final.winner === 'evil' ? '邪恶' : '善良' // i18n-ignore 存下的数据值，提示词也要求这么填
      setProgress(t('正在发给大家…'))
      const failed = await uploadRecap(recap)
      // 别人先传上去了：中转会发新的复盘过来，这里不算出错
      if (failed && failed !== '已经有 AI 复盘了') setError(t(failed)) // i18n-ignore 中转的错误文字
    } catch (e) {
      setError(aiErrorText(e))
    }
    setBusy(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 18, border: '3px solid var(--ink)', background: 'var(--paper)', flexShrink: 0 }}>
      <div style={rounded(17, 900)}>{t('你来生成 AI 复盘')}</div>
      <div style={{ ...rounded(14, 600), opacity: 0.7, lineHeight: 1.45 }}>
        {t('说书人没设 AI 的话，可以用你自己的 AI Key 生成，生成好同桌的人和说书人都能看到。说书人设了 AI 的话会自动生成，等一两分钟还没有再点。')}
      </div>
      {busy ? <AIProgressLine since={startedAt} text={progress} /> : ready ? (
        <button style={button} onClick={() => { void generate() }}>{t('用我的 AI 生成')}</button>
      ) : (
        <button style={button} onClick={() => setShowSettings(true)}>{t('设置 AI Key')}</button>
      )}
      {ready && !busy ? (
        <button onClick={() => setShowSettings(true)} style={{ ...rounded(14, 700), alignSelf: 'center', color: 'var(--ink)', opacity: 0.7, textDecoration: 'underline' }}>{t('AI 设置')}</button>
      ) : null}
      {error ? <div style={{ ...rounded(14, 600), color: 'var(--ai-red, #b3261e)', lineHeight: 1.4 }}>{error}</div> : null}
      <AISettingsView open={showSettings} onClose={() => setShowSettings(false)} />
    </div>
  )
}
