// 配版：盖住小镇的一整页，标题栏写现在是哪一步，右上角 AI 配版和 ✕（退出）。
// 一打开是选牌页（PickCards），某一类可以让玩家盲选（BlindPick），牌数够了玩家开抽（DealCards）。
// 手机和 iPad 是同一种排法，状态在 flowState.ts
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AI_ON } from '../ai/enabled'
import { useOpened } from '../ui/useOpened'
import { game, setGame, useGame } from '../game/store'
import { HeaderButton, MobilePage } from '../mobile/MobilePage'
import { BlindPick } from './BlindPick'
import { DealCards } from './DealCards'
import { fillSetupBag, startSetupFlow, teamNames, useSetupFlow, type SetupStep } from './flowState'
import { PickCards } from './PickCards'
import { t } from '../i18n'
// AI 配版带着很长的提示词，用到才下载
const AISetupSheet = lazy(() => import('../ai/AISetupSheet').then((m) => ({ default: m.AISetupSheet })))

const titleOf = (step: SetupStep, team: number) =>
  step === 'blind' ? t('{team}盲选', { team: teamNames[team] }) : step === 'deal' ? t('玩家开抽') : t('说书人配版')

function Setup() {
  const playableCharacters = useGame((s) => s.playableCharacters)
  const playerCount = useGame((s) => s.playerCount)
  const step = useSetupFlow((s) => s.step)
  const team = useSetupFlow((s) => s.blindTeam)
  const [ready, setReady] = useState(false)
  const [aiOpen, setAIOpen] = useState(false)
  const aiUsed = useOpened(aiOpen)
  // 从小镇点“AI 配版”进来的，打开后直接弹出 AI 配版
  const openAI = useRef(game().openAISetupOnAppear)

  // 每次打开都重新洗牌、清空选择
  useLayoutEffect(() => {
    startSetupFlow()
    setReady(true)
  }, [])
  useEffect(() => {
    if (!openAI.current) return
    setGame({ openAISetupOnAppear: false })
    if (!AI_ON) return
    const timer = window.setTimeout(() => setAIOpen(true), 600)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <>
      <MobilePage
        title={titleOf(step, team)}
        onClose={() => setGame({ showSetup: false })}
        zIndex={117}
        scroll={false}
        right={AI_ON && step === 'pick' ? <HeaderButton icon="sparkles" label={t('AI 配版')} onClick={() => setAIOpen(true)} /> : null}
        bodyStyle={{ paddingBottom: 0, paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)' }}
      >
        {/* 换一步时新的一页淡入 */}
        <div key={step} style={{ position: 'relative', flex: '1 1 0', minHeight: 0, lineHeight: 1.2, animation: 'st-fade .4s ease-in-out' }}>
          {!ready ? null : step === 'blind' ? <BlindPick team={team} /> : step === 'deal' ? <DealCards /> : <PickCards />}
        </div>
      </MobilePage>
      {aiUsed ? <Suspense fallback={null}><AISetupSheet
        open={aiOpen}
        onClose={() => setAIOpen(false)}
        playableCharacters={playableCharacters}
        playerCount={playerCount}
        onApply={(bag, notes) => { setAIOpen(false); fillSetupBag(bag, notes) }}
      /></Suspense> : null}
    </>
  )
}

/** useGame 的 showSetup 为真时打开配版 */
export function SetupView() {
  const showSetup = useGame((s) => s.showSetup)
  return showSetup ? <Setup /> : null
}
