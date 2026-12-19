// 玩家盲选某一类的牌（卡背朝上）：选牌页点“玩家盲选”挑一类进来，选好回到选牌页，说书人看得到选了什么再接着配
import { useCompact } from '../ui/compact'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { boxButton, CardBack, CardGrid, HFlow } from './cards'
import { MobileBar } from './MobileBar'
import { barButton, phoneHint, phoneScroll } from './mobileStyles'
import { setFlow, setSetupStep, teamColors, teamNameEnglish, teamNames, useSetupFlow } from './flowState'
import { t } from '../i18n'

export function SetupBlindPick({ teamIndex }: { teamIndex: number }) {
  const teamName = teamNames[teamIndex]
  const teamEnglish = teamNameEnglish[teamIndex]
  const teamColor = teamColors[teamIndex]
  const deck = useSetupFlow((s) => s.playableCharactersShuffled)
  const cardSelected = useSetupFlow((s) => s.cardSelected)
  const total = useSetupFlow((s) => s.selectedTeamCounts[teamIndex])
  const deckSize = deck.filter((c) => c.team === teamEnglish).length
  const selectedCount = deck.filter((c, i) => c.team === teamEnglish && cardSelected[i]).length

  const tap = (index: number) => {
    const sel = [...useSetupFlow.getState().cardSelected]
    if (!sel[index] && selectedCount >= total) return
    sel[index] = !sel[index]
    setFlow({ cardSelected: sel })
  }
  /** 让玩家选几张：一开始是默认配置，场上有男爵这类角色时说书人自己加减 */
  const change = (delta: number) => {
    const next = [...useSetupFlow.getState().selectedTeamCounts]
    next[teamIndex] = Math.min(Math.max(next[teamIndex] + delta, 0), deckSize)
    setFlow({ selectedTeamCounts: next })
  }
  const round: React.CSSProperties = {
    width: 40, height: 40, borderRadius: '50%', border: '1px solid var(--line)', background: 'var(--mainbg)', color: 'var(--ink)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  }
  const heading = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <button aria-label={t('减一')} style={round} onClick={() => change(-1)}><SFIcon name="minus" size={20} weight="bold" /></button>
      <div style={{ ...rounded(22, 900), minWidth: 150 }}>{t('请选 {n} 张{team}', { n: total, team: teamName })}</div>
      <button aria-label={t('加一')} style={round} onClick={() => change(1)}><SFIcon name="plus" size={20} weight="bold" /></button>
    </div>
  )
  const back = () => setSetupStep('check')

  const compact = useCompact()
  if (compact) {
    // 手机：上面说明，中间一格一格的卡背，底下操作条
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <div className="scroll-hidden" style={phoneScroll}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'center' }}>
            {heading}
            <div style={phoneHint}>{t('定好张数，把手机递给玩家点背面的牌，选完还给你')}</div>
          </div>
          <CardGrid target={110} center data-tour="setup.pickCards" style={{ padding: '6px 4px' }}>
            {deck.map((c, index) => c.team === teamEnglish ? (
              <div key={index} onClick={() => tap(index)} style={{
                width: 200, height: 300, cursor: 'pointer',
                transform: `scale(${cardSelected[index] ? 1.06 : 0.94})`, transition: 'transform .3s ease-in-out',
              }}>
                <CardBack cardColor={teamColor} dim={cardSelected[index] ? 1 : 0.7} />
              </div>
            ) : null)}
          </CardGrid>
        </div>
        <MobileBar status={t('已选 {n} / {total} 张', { n: selectedCount, total })} buttonsTour="setup.pickButtons">
          <button style={barButton(true)} onClick={back}>{t('选好了')}</button>
        </MobileBar>
      </div>
    )
  }

  return (
    <div style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center',
        width: '100%', padding: '20px 0', flexShrink: 0,
      }}>
        {heading}
        <div style={{ ...rounded(20, 600), color: 'color-mix(in srgb, var(--ink) 60%, transparent)' }}>{t('定好张数，让玩家点背面的牌')}</div>
      </div>
      <div style={{ ...rounded(24, 700), paddingBottom: 10, flexShrink: 0 }}>{t('已选 {n} / {total} 张', { n: selectedCount, total })}</div>
      <HFlow center data-tour="setup.pickCards" style={{ flexShrink: 0 }}>
        {deck.map((c, index) => c.team === teamEnglish ? (
          <div key={index} style={{ padding: '40px 50px' }} onClick={() => tap(index)}>
            <div style={{
              transform: `scale(${cardSelected[index] ? 1.1 : 1})`,
              transition: 'transform .3s ease-in-out', cursor: 'pointer',
            }}>
              <CardBack cardColor={teamColor} dim={cardSelected[index] ? 1 : 0.7} />
            </div>
          </div>
        ) : null)}
      </HFlow>
      {/* iPad 上这里的 Spacer() 在 ScrollView 里不占地方 */}
      <div data-tour="setup.pickButtons" style={{ display: 'flex', gap: 60, marginTop: 40, flexShrink: 0 }}>
        <button style={boxButton(30, 30, 15, 4)} onClick={back}>{t('选好了')}</button>
      </div>
    </div>
  )
}
