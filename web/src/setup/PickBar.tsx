// 选牌页底下的操作条：写选了几张，“玩家盲选”和“玩家开抽”。剧本里有会改配置的角色（男爵这类）时，
// 右上角多一个“设置调整”，点开列出这些角色的能力。开着 AI 时多一个输入框，没选够时主按钮是让 AI 配（AISetup.tsx）
import { useState } from 'react'
import { useGame } from '../game/store'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { ActionBar } from './ActionBar'
import { AISetupAsk, AISetupBusy, AISetupButtons } from './aiParts'
import { clearPicks, dealCards, undoClear, useAISetup, useSetupJob } from './setupDraft'
import { askBlindPick, bagCount, cardsNeeded, cardsShort, useSetupFlow } from './flowState'
import { barButton } from './styles'
import { t } from '../i18n'

export function PickBar() {
  const playerCount = useGame((s) => s.playerCount)
  const adjusters = useGame((s) => s.playableCharacters).filter((c) => c.setup)
  const count = useSetupFlow(bagCount)
  const [open, setOpen] = useState(false)
  const ai = useAISetup((s) => s.on)
  const cleared = useAISetup((s) => !!s.cleared)
  const busy = !!useSetupJob()?.busy
  // 没选够、选多了时按钮直接写差几张（点了会说明为什么还不能开抽）
  const off = cardsShort(count, playerCount)
  const dealLabel = off > 0 ? t('还差 {n} 张', { n: off }) : off < 0 ? t('多了 {n} 张', { n: -off }) : t('玩家开抽')
  const dealStyle: React.CSSProperties = { ...barButton(true), ...(off ? { background: 'color-mix(in srgb, var(--accent) 45%, var(--mainbg))' } : {}) }

  const pill: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 4, height: 36, padding: '0 12px', borderRadius: 18, flexShrink: 0, background: 'var(--panel2)', color: 'var(--ink)', ...rounded(14, 800), whiteSpace: 'nowrap' }
  // 选的牌关掉再打开都留着，想从头选就点“全部取消”；点错了能恢复
  const clear = count > 0 ? <button style={pill} onClick={clearPicks}>{t('全部取消')}</button> : cleared ? <button style={pill} onClick={undoClear}>{t('恢复')}</button> : null
  const toggle = adjusters.length > 0 ? (
    <button onClick={() => setOpen(!open)} style={pill}>
      <span>{t('设置调整')} {adjusters.length}</span>
      <SFIcon name={open ? 'chevron.down' : 'chevron.up'} size={14} weight="bold" />
    </button>
  ) : null
  const list = open && adjusters.length > 0 ? (
    <div className="scroll-hidden" style={{ maxHeight: '38vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', background: 'var(--paper)', borderRadius: 14 }}>
      {adjusters.map((c, i) => (
        <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
          <CachedImage url={c.imageURL} size={44} />
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={rounded(16, 800)}>{c.name}</div>
            <div style={{ ...rounded(14, 600), lineHeight: 1.35 }}>{c.ability}</div>
          </div>
        </div>
      ))}
    </div>
  ) : null

  // AI 正在配：整条换成进度和“停止”
  if (busy) return <ActionBar><AISetupBusy /></ActionBar>
  const deal = <button style={dealStyle} onClick={dealCards}>{dealLabel}</button>
  return (
    <ActionBar buttonsTour="setup.deal" status={t('已选 {n} / {total} 张', { n: count, total: Math.max(cardsNeeded(playerCount), off ? 0 : count) })} accessory={<>{clear}{toggle}</>} panel={ai ? <>{list}<AISetupAsk /></> : list}>
      {ai ? <AISetupButtons deal={deal} /> : <>
        <button style={{ ...barButton(), flex: '0 0 108px' }} onClick={askBlindPick}>{t('玩家盲选')}</button>
        {deal}
      </>}
    </ActionBar>
  )
}
