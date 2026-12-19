// 选牌页点 ⊕ 打开：剧本里的角色都列出来，点一个就多加一张进抽卡堆（同一个角色要两张时）
import type { Character } from '../game/types'
import { useGame } from '../game/store'
import { MobilePage } from '../mobile/MobilePage'
import { CardFront, CardGrid } from './cards'
import { setFlow, TEAM_ORDER, teamFill, useSetupFlow } from './flowState'
import { phoneHint, useCardWidth, usePagePad } from './styles'
import { t } from '../i18n'

export function AddDuplicate({ shown, onClose }: { shown: boolean; onClose: () => void }) {
  const characters = useGame((s) => s.playableCharacters)
  const width = useCardWidth(79)
  const pad = usePagePad()
  if (!shown) return null
  const add = (c: Character) => {
    const f = useSetupFlow.getState()
    setFlow({ extras: [...f.extras, c], extrasPicked: [...f.extrasPicked, true] })
    onClose()
  }
  return (
    <MobilePage title={t('添加重复角色')} onClose={onClose} zIndex={118} bodyStyle={{ padding: pad, gap: 12 }}>
      <div style={phoneHint}>{t('点一个角色，把它再加一张进抽卡堆')}</div>
      <CardGrid target={width} style={{ padding: 2 }}>
        {TEAM_ORDER.flatMap((team) => characters.flatMap((c, i) => (c.team !== team ? [] : [
          <div key={`${team}-${i}`} onClick={() => add(c)} style={{ width: 200, height: 300, cursor: 'pointer' }}>
            <CardFront character={c} cardColor={teamFill(team)} />
          </div>,
        ])))}
      </CardGrid>
    </MobilePage>
  )
}
