// 玩家开抽：牌面朝下摆一桌，先选座位，玩家长按一张牌看自己的角色，看完换下一位。
// 长按座位号可以提前给他定好角色（ReserveSheet），一张张抽太慢可以一键随机发完。
// 抽到哪张、谁定了哪张的规则在 drawCards.ts
import { useLayoutEffect, useMemo, useState } from 'react'
import { defaultCharacter, type Character } from '../game/types'
import { game, setGame, useGame } from '../game/store'
import { useCompact } from '../ui/compact'
import { usePress } from '../ui/gestures'
import { rounded } from '../ui/kit'
import { showAlert } from '../ui/Alert'
import { SFIcon } from '../ui/SFIcon'
import { ActionBar } from './ActionBar'
import { cardColorOf, CardBack, CardFront, CardGrid, usePresence } from './cards'
import { dealRest } from './dealRest'
import { drawCard } from './drawCards'
import { bagOf, setFlow, setSetupStep, shuffled, useSetupFlow } from './flowState'
import { ReserveSheet } from './ReserveSheet'
import { barButton, phoneHint, useCardWidth } from './styles'
import { t } from '../i18n'

const FLIP = '.3s ease-in-out'

/** 一张能翻面的牌：faceUp 时转过来露出角色，taken（被抽走、没翻开）时盖一个“已抽”章 */
function FlipCard({ character, faceUp, taken, onLongPress }: {
  character: Character
  faceUp: boolean
  taken: boolean
  onLongPress: () => void
}) {
  const press = usePress({ onLongPress, longPressSeconds: 0.3 })
  const side = (front: boolean): React.CSSProperties => ({
    position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden',
    opacity: front === faceUp ? 1 : 0,
    transform: `perspective(300px) rotateY(${(faceUp ? 180 : 0) + (front ? 180 : 0)}deg)`,
    transition: `transform ${FLIP}, opacity ${FLIP}`,
  })
  return (
    <div {...press} style={{ touchAction: 'pan-y' }}>
      <div style={{ position: 'relative', width: 200, height: 300 }}>
        <div style={side(true)}><CardFront character={character} cardColor={cardColorOf(character.team)} /></div>
        <div style={side(false)}><CardBack cardColor="var(--ink)" stamp={taken && !faceUp ? t('已抽') : undefined} /></div>
      </div>
    </div>
  )
}

/** 座位按钮：点一下选中（选中的黑底），长按提前定角色；抽过的右边打勾 */
function SeatButton({ seat, drawn, current, onTap, onLongPress }: {
  seat: number
  drawn: boolean
  current: boolean
  onTap: () => void
  onLongPress: () => void
}) {
  const press = usePress({ onTap, onLongPress, longPressSeconds: 0.3 })
  return (
    <div {...press} style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3,
      height: 44, borderRadius: 12, cursor: 'pointer', touchAction: 'pan-y',
      border: '1px solid var(--line)', background: current ? 'var(--ink)' : 'var(--mainbg)', color: current ? 'var(--paper)' : 'var(--ink)',
      transition: `background ${FLIP}, color ${FLIP}`,
    }}>
      <span style={{ ...rounded(16, 800), whiteSpace: 'nowrap' }}>{t('{n}号', { n: seat + 1 })}</span>
      {drawn ? <span style={{ display: 'flex' }}><SFIcon name="checkmark" size={15} weight="bold" /></span> : null}
    </div>
  )
}

export function DealCards() {
  const seats = useGame((s) => s.playersAssignedCharacters.length)
  const choices = useSetupFlow((s) => s.drawn)
  // 抽卡堆：选中的牌加上重复角色，再洗一次
  const [deck, setDeck] = useState<Character[]>(() => shuffled(bagOf(useSetupFlow.getState())))
  const [reserved, setReserved] = useState<Map<number, number>>(() => new Map())
  const [current, setCurrent] = useState(-1)
  const [caring, setCaring] = useState(false)
  const care = usePresence(caring, 0)

  // 一进来每个座位都还没抽
  useLayoutEffect(() => {
    setFlow({ drawn: useSetupFlow.getState().drawn.map(() => -1) })
  }, [])

  const taken = useMemo(() => new Set(choices.filter((c) => c >= 0)), [choices])
  const choiceOf = (seat: number) => choices[seat] ?? -1
  // 翻开的只有选中的座位抽到的那张（换座位时别人的都盖上）
  const faceUp = current === -1 ? -1 : choiceOf(current)

  // 牌全抽完后还空着的座位（15 人以上只有 15 张牌）：重新配版时不留上一版的角色，旅行者照旧。没抽完时先不动
  const clearRest = (drawn: number[], cards: Character[], after: Character[]) => {
    if (drawn.filter((c) => c >= 0).length < cards.length) return after
    return after.map((c, seat) => ((drawn[seat] ?? -1) >= 0 || c.team === 'traveler' ? c : defaultCharacter))
  }

  const draw = (at: number) => {
    if (current === -1 || choiceOf(current) !== -1 || taken.has(at)) return
    const next = drawCard(deck, reserved, taken, current, at)
    setDeck(next.cards)
    setReserved(next.reserved)
    const drawn = choices.map((c, seat) => (seat === current ? at : c))
    setFlow({ drawn })
    setGame({ playersAssignedCharacters: clearRest(drawn, next.cards, game().playersAssignedCharacters.map((c, seat) => (seat === current ? next.cards[at] : c))) })
  }

  // 还没抽的座位一次随机发好，直接回小镇。抽过的、提前定好的都不变
  const dealAll = () => {
    const next = dealRest(choices, deck.length, reserved, shuffled)
    setFlow({ drawn: next })
    setGame({
      playersAssignedCharacters: clearRest(next, deck, game().playersAssignedCharacters.map((c, seat) => deck[next[seat] ?? -1] ?? c)),
      showSetup: false,
    })
  }

  // 抽过的座位再点会翻出他的牌：先问一下，免得玩家拿着设备点错、看到别人的角色
  const tapSeat = (seat: number) => {
    if (seat === current) { setCurrent(-1); return }
    if (choiceOf(seat) === -1) { setCurrent(seat); return }
    showAlert({
      title: t('再次查看 {n}号 的牌？', { n: seat + 1 }),
      message: t('该玩家已抽取过角色，确认后将重新显示其身份。'),
      buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('查看'), action: () => setCurrent(seat) }],
    })
  }
  const pressSeat = (seat: number) => {
    if (choiceOf(seat) !== -1) return
    setCurrent(seat)
    setCaring(true)
  }

  const drawnCount = taken.size
  // 16 人以上只有 15 张牌：抽完了还没抽的座位是旅行者，回小镇再给他们选
  const toDraw = Math.min(choices.length, deck.length)
  const allDrawn = drawnCount >= toDraw
  const spare = allDrawn ? choices.flatMap((c, seat) => (c === -1 ? [t('{n}号', { n: seat + 1 })] : [])).join(t('、')) : ''
  const dealLabel = drawnCount ? t('其余随机发') : t('一键随机发')
  const currentDrawn = current !== -1 && choiceOf(current) !== -1
  // 从选中的座位往后找第一个还没抽的
  const nextSeat = choices.map((_, k) => (current + 1 + k) % choices.length).find((s) => choiceOf(s) === -1) ?? -1

  // 主按钮：没选人时从第一个没抽的开始；抽好了换下一位；都抽好了先盖牌，再交回说书人确认
  let main: { label: string; run?: () => void }
  let status: string
  if (allDrawn) {
    main = current === -1 ? { label: t('确认'), run: () => setGame({ showSetup: false }) } : { label: t('盖牌'), run: () => setCurrent(-1) }
    status = current === -1 ? (spare ? t('已全部抽完。{who} 为旅行者，点击“确认”返回小镇分配角色。', { who: spare }) : t('已全部抽取，点击“确认”返回小镇。')) : t('已全部抽取。查看后点击“盖牌”，将设备交还说书人。')
  } else if (current === -1) {
    main = { label: t('{n}号 开始抽', { n: nextSeat + 1 }), run: () => setCurrent(nextSeat) }
    status = t('已抽 {dealt} / {total}', { dealt: drawnCount, total: toDraw })
  } else if (currentDrawn) {
    main = { label: t('下一位：{n}号', { n: nextSeat + 1 }), run: () => setCurrent(nextSeat) }
    status = t('{n}号 查看后点击“下一位”，将设备交给 {m}号。', { n: current + 1, m: nextSeat + 1 })
  } else {
    main = { label: t('下一位') }
    status = t('请 {n}号 长按一张牌', { n: current + 1 })
  }
  const back = () => setSetupStep('pick')
  const compact = useCompact()
  const width = useCardWidth(110)

  // 上面座位格子，中间一格一格的牌，底下操作条。退出用标题栏的 ✕
  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', height: '100%' }}>
      {care.mounted ? (
        <ReserveSheet shown={care.shown} deck={deck} taken={taken} reserved={reserved} onChange={setReserved} seat={current} onClose={() => setCaring(false)} />
      ) : null}
      <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8, padding: compact ? '12px 14px 10px' : '16px 36px 14px', background: 'var(--mainbg)', borderBottom: '1px solid var(--line)' }}>
        <div style={phoneHint}>{t('点击座位号后由玩家长按卡牌查看角色，长按座位号可预先指定角色。')}</div>
        <div data-tour="deal.seats" style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? 60 : 84}px, 1fr))`, gap: 6 }}>
          {Array.from({ length: seats }, (_, seat) => (
            <SeatButton key={seat} seat={seat} drawn={choiceOf(seat) !== -1} current={current === seat} onTap={() => tapSeat(seat)} onLongPress={() => pressSeat(seat)} />
          ))}
        </div>
      </div>
      <div data-tour="deal.cards" className="scroll-hidden" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: compact ? '16px 18px 24px' : '22px 36px 32px' }}>
        <CardGrid target={width} center>
          {deck.map((c, i) => <FlipCard key={i} character={c} faceUp={i === faceUp} taken={taken.has(i)} onLongPress={() => draw(i)} />)}
        </CardGrid>
      </div>
      <ActionBar status={status} buttonsTour="deal.buttons">
        <button style={barButton()} onClick={back}>{t('返回')}</button>
        {allDrawn ? null : <button style={{ ...barButton(), flex: '1.4 1 0' }} onClick={dealAll}>{dealLabel}</button>}
        <button style={{ ...barButton(true), flex: '1.6 1 0', opacity: main.run ? 1 : 0.35 }} disabled={!main.run} onClick={main.run}>{main.label}</button>
      </ActionBar>
    </div>
  )
}
