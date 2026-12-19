// 选牌页（打开配版就是这一页）：四类角色的牌全部翻开，点一下选中、再点取消；同一个角色要两张时加重复角色。
// 底下的操作条在 PickBar（玩家盲选、玩家开抽、设置调整）
import { useState } from 'react'
import type { Character } from '../game/types'
import { useGame } from '../game/store'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { AddDuplicate } from './AddDuplicate'
import { cardColorOf, CardFront, CardGrid, usePresence } from './cards'
import { defaultTeamCounts, pickedCounts, setFlow, TEAM_ORDER, teamFill, teamNames, useSetupFlow } from './flowState'
import { PickBar } from './PickBar'
import { useCardWidth, usePagePad } from './styles'
import { t } from '../i18n'

/** 一类牌的标题：阵营色圆点、名字、选了几张 / 应有几张 */
function Heading({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 6 }}>
      <span style={{ width: 14, height: 14, borderRadius: 7, background: color, flexShrink: 0 }} />
      <span style={{ ...rounded(19, 900), flex: 1, minWidth: 0 }}>{children}</span>
    </div>
  )
}

/** 一张能点的牌，选中的放大一点 */
function Toggle({ character, color, on, onTap }: { character: Character; color: string; on: boolean; onTap: () => void }) {
  return (
    <div onClick={onTap} style={{ width: 200, height: 300, cursor: 'pointer', transform: `scale(${on ? 1.05 : 0.95})`, transition: 'transform .3s ease-in-out' }}>
      <CardFront character={character} cardColor={color} selected={on} />
    </div>
  )
}

const flip = (list: boolean[], i: number) => list.map((v, k) => (k === i ? !v : v))

export function PickCards() {
  const playerCount = useGame((s) => s.playerCount)
  const flow = useSetupFlow()
  const [adding, setAdding] = useState(false)
  const addSheet = usePresence(adding, 300)
  const need = defaultTeamCounts(playerCount)
  const have = pickedCounts(flow)
  const width = useCardWidth(79)

  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', height: '100%' }}>
      {addSheet.mounted ? <AddDuplicate shown={addSheet.shown} onClose={() => setAdding(false)} /> : null}
      <div data-tour="setup.check" className="scroll-hidden" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 12, padding: usePagePad() }}>
        {TEAM_ORDER.map((team, i) => (
          <section key={team} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Heading color={teamFill(team)}>{`${teamNames[i]} ${have[i]} / ${need[i]}`}</Heading>
            <CardGrid target={width} style={{ padding: 2 }}>
              {flow.deck.flatMap((c, k) => (c.team !== team ? [] : [
                <Toggle key={k} character={c} color={teamFill(team)} on={!!flow.picked[k]} onTap={() => setFlow({ picked: flip(useSetupFlow.getState().picked, k) })} />,
              ]))}
            </CardGrid>
          </section>
        ))}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Heading color="var(--ink)">{t('添加重复角色')}</Heading>
          <CardGrid target={width} style={{ padding: 2 }}>
            {flow.extras.map((c, k) => (
              <Toggle key={k} character={c} color={cardColorOf(c.team, 'var(--ink)')} on={!!flow.extrasPicked[k]} onTap={() => setFlow({ extrasPicked: flip(useSetupFlow.getState().extrasPicked, k) })} />
            ))}
            <button
              key="add"
              aria-label={t('添加重复角色')}
              onClick={() => setAdding(true)}
              style={{ width: 200, height: 300, borderRadius: 24, border: '2px dashed var(--muted)', color: 'var(--muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <SFIcon name="plus" size={72} weight="bold" />
            </button>
          </CardGrid>
        </section>
      </div>
      <PickBar />
    </div>
  )
}
