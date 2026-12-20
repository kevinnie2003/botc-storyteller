// 剧本工坊里的 AI 按钮：补全角色的提示和标记、画图标和 logo
import { useState } from 'react'
import { t } from '../i18n'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { showAlert } from '../ui/Alert'
import { showToast } from '../ui/Toasts'
import { useAIJob, cancelAIJob } from '../ai/jobs'
import { Spinner, useAIReady, useSeconds } from '../ai/common'
import { AISettingsView } from '../ai/AISettingsView'
import { uuid } from '../game/uuid'
import { aiDraw, aiFillRoles, canDraw, copyText, fillJobName, imageJobName } from './ai'
import { SmallButton } from './parts'
import type { Draft } from './draft'

/** 正在生成：转圈、几秒、停止；出错：红字 */
function JobLine({ name, keyOf }: { name: string; keyOf: string }) {
  const job = useAIJob(name, keyOf)
  if (job?.busy) return <Busy since={job.startedAt} text={job.progress} onStop={() => cancelAIJob(name)} />
  if (job?.error) return <div style={{ ...rounded(13.5, 700), color: 'var(--ai-red)', lineHeight: 1.45, wordBreak: 'break-word' }}>{job.error}</div>
  return null
}

function Busy({ since, text, onStop }: { since: number; text: string; onStop: () => void }) {
  const seconds = useSeconds(since)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <Spinner size={18} />
      <span style={{ ...rounded(14, 700), flex: 1, minWidth: 0 }}>{t('{text}（{seconds} 秒）', { text, seconds })}</span>
      <SmallButton onClick={onStop}>{t('停止')}</SmallButton>
    </div>
  )
}

/** “AI 补全”：没填 AI Key 先打开设置 */
export function AIFillButton({ draft, keys, label }: { draft: Draft; keys: string[]; label: string }) {
  const ready = useAIReady()
  const [settings, setSettings] = useState(false)
  const name = fillJobName(draft.id)
  const job = useAIJob(name, draft.id)
  const run = () => {
    if (!ready) { setSettings(true); return }
    void aiFillRoles(draft, keys).then((n) => {
      if (n) showToast({ id: uuid(), title: t('AI 补全了 {n} 个角色', { n }), message: t('只填了空着的地方，看一下对不对') })
    })
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
      {job?.busy ? null : <SmallButton disabled={!keys.length} onClick={run}><SFIcon name="sparkles" size={15} />{label}</SmallButton>}
      <JobLine name={name} keyOf={draft.id} />
      <AISettingsView open={settings} onClose={() => setSettings(false)} />
    </div>
  )
}

/**
 * “AI 画”：填了 OpenAI 的 Key 就直接画，不然给提示词让作者拿到别的画图工具里画，画好再上传。
 * done 在画好时调用（关掉了页面也照样存）
 */
export function AIDrawButton({ draftId, target, prompt, logo, done }: { draftId: string; target: string; prompt: string; logo: boolean; done: (url: string) => void }) {
  const name = imageJobName(draftId, target)
  const job = useAIJob(name, prompt)
  const copy = () => {
    void copyText(prompt).then((ok) => showToast(ok
      ? { id: uuid(), title: t('提示词已复制'), message: t('到 ChatGPT、即梦这类画图工具里画好，再点“上传”') }
      : { id: uuid(), title: t('复制失败，请再试一次') }))
  }
  const ask = () => showAlert({
    title: logo ? t('AI 画 logo') : t('AI 画图标'),
    message: canDraw()
      ? t('用 AI 设置里填的 OpenAI Key 画，一张大约花几毛钱。也可以复制提示词，到别的画图工具里画好再上传。')
      : t('直接画要在 AI 设置里填 OpenAI 的 Key（别家的 Key 画不了图）。也可以复制提示词，到 ChatGPT、即梦这类画图工具里画好，再点“上传”。'),
    sheet: true,
    buttons: [
      ...(canDraw() ? [{ label: t('用 OpenAI 画'), action: () => { void aiDraw(draftId, target, prompt, logo).then((url) => { if (url) done(url) }) } }] : []),
      { label: t('复制提示词'), action: copy },
      { label: t('取消'), role: 'cancel' as const },
    ],
  })
  return (
    <>
      {job?.busy ? null : <SmallButton onClick={ask}><SFIcon name="sparkles" size={15} />{t('AI 画')}</SmallButton>}
      <div style={{ flexBasis: '100%' }}><JobLine name={name} keyOf={prompt} /></div>
    </>
  )
}
