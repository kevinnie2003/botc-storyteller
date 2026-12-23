// 选牌页（打开配版就是这一页）：四类角色的牌全部翻开，点一下选中、再点取消，长按看能力；同一个角色要两张时加重复角色。
// 底下的操作条在 PickBar（玩家盲选、玩家开抽、设置调整）
import { useEffect, useRef, useState } from 'react'
import type { Character } from '../game/types'
import { useGame } from '../game/store'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { showAlert } from '../ui/Alert'
import { usePress } from '../ui/gestures'
import { AddDuplicate } from './AddDuplicate'
import { AISetupNotes } from './aiParts'
import { useAISetup, useSetupJob } from './setupDraft'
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

/** 一张能点的牌，选中的放大一点，长按看能力。locked 是 AI 正在配：点不了，没选的变淡 */
function Toggle({ character, color, on, locked, onTap }: { character: Character; color: string; on: boolean; locked: boolean; onTap: () => void }) {
  const press = usePress({ onTap: locked ? () => {} : onTap, onLongPress: () => showAlert({ title: character.name, message: character.ability, buttons: [{ label: t('好'), role: 'cancel' }] }), longPressSeconds: 0.4 })
  return (
    <div {...press} style={{ width: 200, height: 300, cursor: 'pointer', touchAction: 'pan-y', opacity: locked && !on ? 0.4 : 1, transform: `scale(${on ? 1.05 : 0.95})`, transition: 'transform .3s ease-in-out, opacity .3s' }}>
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
  const ai = useAISetup((s) => s.on)
  // AI 正在配时先别点牌：选着的是会留着的
  const busy = !!useSetupJob()?.busy
  // AI 给了新的一套、写好点评、翻到另一套：回到最上面看写了什么
  const list = useRef<HTMLDivElement>(null)
  const news = useAISetup((s) => s.review ?? s.bags[s.at]?.reasoning)
  const at = useAISetup((s) => s.at)
  useEffect(() => { list.current?.scrollTo({ top: 0, behavior: 'smooth' }) }, [news, at, busy])

  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', height: '100%' }}>
      {addSheet.mounted ? <AddDuplicate shown={addSheet.shown} onClose={() => setAdding(false)} /> : null}
      <div ref={list} data-tour="setup.check" className="scroll-hidden" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 12, padding: usePagePad() }}>
        {ai ? <AISetupNotes /> : null}
        {TEAM_ORDER.map((team, i) => (
          <section key={team} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Heading color={teamFill(team)}>{`${teamNames[i]} ${have[i]} / ${need[i]}`}</Heading>
            <CardGrid target={width} style={{ padding: 2 }}>
              {flow.deck.flatMap((c, k) => (c.team !== team ? [] : [
                <Toggle key={k} character={c} color={teamFill(team)} on={!!flow.picked[k]} locked={busy} onTap={() => setFlow({ picked: flip(useSetupFlow.getState().picked, k) })} />,
              ]))}
            </CardGrid>
          </section>
        ))}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Heading color="var(--ink)">{t('添加重复角色')}</Heading>
          <CardGrid target={width} style={{ padding: 2 }}>
            {flow.extras.map((c, k) => (
              <Toggle key={k} character={c} color={cardColorOf(c.team, 'var(--ink)')} on={!!flow.extrasPicked[k]} locked={busy} onTap={() => setFlow({ extrasPicked: flip(useSetupFlow.getState().extrasPicked, k) })} />
            ))}
            <button
              key="add"
              aria-label={t('添加重复角色')}
              disabled={busy}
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
