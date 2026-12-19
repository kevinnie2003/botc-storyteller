// 玩家盲选某一类：选牌页点“玩家盲选”挑一类进来，牌背朝上，玩家点几张，选好回到选牌页，说书人看得到选了什么再接着配
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { ActionBar } from './ActionBar'
import { CardBack, CardGrid } from './cards'
import { setFlow, setSetupStep, TEAM_ORDER, teamFill, teamNames, useSetupFlow } from './flowState'
import { barButton, phoneHint, useCardWidth, usePagePad } from './styles'
import { t } from '../i18n'

const roundButton: React.CSSProperties = {
  width: 40, height: 40, borderRadius: '50%', background: 'var(--panel2)', color: 'var(--ink)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
}

export function BlindPick({ team: index }: { team: number }) {
  const team = TEAM_ORDER[index]
  const deck = useSetupFlow((s) => s.deck)
  const picked = useSetupFlow((s) => s.picked)
  const want = useSetupFlow((s) => s.blindCounts[index])
  const width = useCardWidth(110)
  const mine = deck.flatMap((c, i) => (c.team === team ? [i] : []))
  const chosen = mine.filter((i) => picked[i]).length

  // 选满了就不能再选，只能先取消一张
  const tap = (i: number) => {
    const now = useSetupFlow.getState().picked
    if (!now[i] && chosen >= want) return
    setFlow({ picked: now.map((v, k) => (k === i ? !v : v)) })
  }
  // 让玩家选几张：一开始是默认配置，场上有男爵这类角色时说书人自己加减
  const change = (delta: number) => {
    const counts = [...useSetupFlow.getState().blindCounts]
    counts[index] = Math.min(Math.max(counts[index] + delta, 0), mine.length)
    setFlow({ blindCounts: counts })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="scroll-hidden" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 12, padding: usePagePad() }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button aria-label={t('减一')} style={roundButton} onClick={() => change(-1)}><SFIcon name="minus" size={20} weight="bold" /></button>
            <div style={{ ...rounded(22, 900), minWidth: 150 }}>{t('请选 {n} 张{team}', { n: want, team: teamNames[index] })}</div>
            <button aria-label={t('加一')} style={roundButton} onClick={() => change(1)}><SFIcon name="plus" size={20} weight="bold" /></button>
          </div>
          <div style={phoneHint}>{t('定好张数，把手机递给玩家点背面的牌，选完还给你')}</div>
        </div>
        <CardGrid target={width} center data-tour="setup.pickCards" style={{ padding: '6px 4px' }}>
          {mine.map((i) => (
            <div key={i} onClick={() => tap(i)} style={{ width: 200, height: 300, cursor: 'pointer', transform: `scale(${picked[i] ? 1.06 : 0.94})`, transition: 'transform .3s ease-in-out' }}>
              <CardBack cardColor={teamFill(team)} dim={picked[i] ? 1 : 0.7} />
            </div>
          ))}
        </CardGrid>
      </div>
      <ActionBar status={t('已选 {n} / {total} 张', { n: chosen, total: want })} buttonsTour="setup.pickButtons">
        <button style={barButton(true)} onClick={() => setSetupStep('pick')}>{t('选好了')}</button>
      </ActionBar>
    </div>
  )
}
