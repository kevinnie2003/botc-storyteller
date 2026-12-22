// 配版：盖住小镇的一整页，标题栏写现在是哪一步，右上角 AI 配版的开关和 ✕（回小镇）。
// 一打开是选牌页（PickCards），某一类可以让玩家盲选（BlindPick），牌数够了玩家开抽（DealCards）。
// 说书人自己配、AI 配是同一页（2026-12-22 用户要的，以前 AI 配版是浮在上面的窗口，关了又回到说书人配版）：
// 开着 AI 时底下多一个输入框，AI 直接把牌选好，说书人接着点（aiSetup.ts、AISetup.tsx）。
// 手机和 iPad 是同一种排法，状态在 flowState.ts
import { useLayoutEffect, useState } from 'react'
import { setGame, useGame } from '../game/store'
import { HeaderButton, MobilePage } from '../mobile/MobilePage'
import { keepEdits, startAISetup, toggleAISetup, useAISetup, useSetupJob } from './aiSetup'
import { BlindPick } from './BlindPick'
import { DealCards } from './DealCards'
import { startSetupFlow, teamNames, useSetupFlow, type SetupStep } from './flowState'
import { PickCards } from './PickCards'
import { t } from '../i18n'

const titleOf = (step: SetupStep, team: number) =>
  step === 'blind' ? t('{team}盲选', { team: teamNames[team] }) : step === 'deal' ? t('玩家开抽') : t('配版')

function Setup() {
  const step = useSetupFlow((s) => s.step)
  const team = useSetupFlow((s) => s.blindTeam)
  const ai = useAISetup((s) => s.on)
  // 这一页开着时，AI 配好了直接选在牌上，不弹通知
  const busy = !!useSetupJob()?.busy
  const [ready, setReady] = useState(false)

  // 每次打开都重新洗牌、清空选择；AI 开不开照上次选的（aiSetup.ts 的 openSetup）
  useLayoutEffect(() => {
    startSetupFlow()
    startAISetup()
    setReady(true)
  }, [])

  return (
    <MobilePage
      title={titleOf(step, team)}
      onClose={() => { keepEdits(); setGame({ showSetup: false }) }}
      zIndex={117}
      scroll={false}
      typing={step === 'pick' && ai}
      right={step === 'pick' ? <HeaderButton icon="sparkles" label={t('AI 配版')} on={ai} disabled={busy} onClick={toggleAISetup} /> : null}
      bodyStyle={{ paddingBottom: 0, paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)' }}
    >
      {/* 换一步时新的一页淡入 */}
      <div key={step} style={{ position: 'relative', flex: '1 1 0', minHeight: 0, lineHeight: 1.2, animation: 'st-fade .4s ease-in-out' }}>
        {!ready ? null : step === 'blind' ? <BlindPick team={team} /> : step === 'deal' ? <DealCards /> : <PickCards />}
      </div>
    </MobilePage>
  )
}

/** useGame 的 showSetup 为真时打开配版 */
export function SetupView() {
  const showSetup = useGame((s) => s.showSetup)
  return showSetup ? <Setup /> : null
}
