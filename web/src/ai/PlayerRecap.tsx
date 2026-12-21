// 说书人没设 AI、没生成复盘时，房间里坐着的玩家（结束后才坐下的也行）用自己的 AI Key 代替生成（玩家结算页“AI 复盘”那一页）。
// 生成好传给中转（net/player.ts 的 uploadRecap），大家手机上都会显示，说书人那边也存一份；中转只在还没有复盘时收。
// 生成要一两分钟，进度存在这个文件的 store 里：切到“时间线”再切回来（卡片被拿掉又放回来）还接着显示，不会重新来
import { useState } from 'react'
import { ensureAIConsent } from './consent'
import { create } from 'zustand'
import type { GameSaveData } from '../game/types'
import type { FinalInfo } from '../net/protocol'
import { uploadRecap } from '../net/player'
import { rounded } from '../ui/kit'
import { aiErrorText } from './client'
import { contextFromSave } from './context'
import { recapSystem, recapUser } from './prompts'
import { AIButton, AIBusy, aiCard, AIErrorText, aiRequestJSON, useAIReady } from './common'
import { AISettingsView } from './AISettingsView'
import { recapFrom } from './RecapPoster'
import { t } from '../i18n'

/** 正在生成的那一次（key 是哪一局）；同一时间只生成一次 */
const useJob = create<{ key: string; busy: boolean; startedAt: number; progress: string; error: string }>(() => ({
  key: '', busy: false, startedAt: 0, progress: '', error: '',
}))

let controller = new AbortController()

const keyOf = (final: FinalInfo) => String((final.game as { gameID?: unknown } | null)?.gameID ?? '') + '|' + final.winner

async function generate(final: FinalInfo) {
  if (useJob.getState().busy) return
  if (!(await ensureAIConsent()) || useJob.getState().busy) return
  const key = keyOf(final)
  useJob.setState({ key, busy: true, error: '', startedAt: Date.now(), progress: t('正在确认能不能传…') })
  const { signal } = controller = new AbortController()
  // 点了停止：界面已经收拾好了，后面的都不算
  const fail = (error: string) => { if (!signal.aborted) useJob.setState({ busy: false, error }) }
  const say = (progress: string) => { if (!signal.aborted) useJob.setState({ progress }) }
  try {
    // 先问中转能不能传（没坐在这个房间、已经有复盘了），免得 AI 白花钱
    const blocked = await uploadRecap()
    if (blocked) { fail(blocked === '已经有 AI 复盘了' ? '' : t(blocked)); return } // i18n-ignore 中转的错误文字
    if (signal.aborted) return
    say(t('正在思考…'))
    // 和说书人那边一样的提示词（不加说书人的本店规矩：那是说书人设置里的）
    const object = await aiRequestJSON(recapSystem, recapUser(contextFromSave(final.game as GameSaveData)), t('正在写复盘…'), { progress: say, signal })
    if (signal.aborted) return
    const recap = recapFrom(object)
    // 胜负以说书人结束游戏时选的为准
    recap.winner = final.winner === 'evil' ? '邪恶' : '善良' // i18n-ignore 存下的数据值，提示词也要求这么填
    say(t('正在发给大家…'))
    const failed = await uploadRecap(recap)
    // 别人先传上去了：中转会发新的复盘过来，这里不算出错
    fail(failed && failed !== '已经有 AI 复盘了' ? t(failed) : '') // i18n-ignore 中转的错误文字
  } catch (e) {
    fail(aiErrorText(e))
  }
}

function stop() {
  controller.abort()
  useJob.setState({ busy: false, error: '' })
}

export function PlayerRecapMaker({ final }: { final: FinalInfo }) {
  const ready = useAIReady()
  const job = useJob()
  const mine = job.key === keyOf(final)
  const [showSettings, setShowSettings] = useState(false)

  return (
    <div style={{ ...aiCard, padding: 14, display: 'flex', flexDirection: 'column', gap: 12, flexShrink: 0 }}>
      {job.busy && mine ? <AIBusy since={job.startedAt} text={job.progress} onStop={stop} note={t('可以切去看时间线，生成好会自己显示')} /> : <>
        <div style={{ ...rounded(15), lineHeight: 1.5 }}>{t('等一两分钟还没有的话，说书人多半没设 AI。可以用你自己的 AI Key 生成，大家都能看到。')}</div>
        {mine ? <AIErrorText text={job.error} /> : null}
        <div style={{ display: 'flex' }}>
          {ready ? <AIButton filled text={t('用我的 AI 生成')} onClick={() => { void generate(final) }} /> : <AIButton filled text={t('先填 AI Key')} onClick={() => setShowSettings(true)} />}
        </div>
        {ready ? <button onClick={() => setShowSettings(true)} style={{ ...rounded(14, 700), alignSelf: 'center', color: 'var(--ai-secondary)', textDecoration: 'underline' }}>{t('AI 设置')}</button> : null}
      </>}
      <AISettingsView open={showSettings} onClose={() => setShowSettings(false)} />
    </div>
  )
}
