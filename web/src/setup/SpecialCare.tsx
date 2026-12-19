// 抽卡前给某个座位提前定好角色（例如照顾新手）
import { useState } from 'react'
import type { Character } from '../game/types'
import { teamInk } from '../game/teams'
import { CachedImage } from '../ui/CachedImage'
import { MobilePage } from '../mobile/MobilePage'
import { useCompact } from '../ui/compact'
import { rounded } from '../ui/kit'
import { MobileBar } from './MobileBar'
import { barButton, phoneHint } from './mobileStyles'
import { t } from '../i18n'

function SpecialCareCharacterCard({ character }: { character: Character }) {
  return (
    <div style={{ padding: '5px 10px' }}>
      {/* 2026-12-19 改版：浅底卡片，角色名用阵营色，左边一道阵营色 */}
      <div style={{ display: 'flex', alignItems: 'stretch', width: '100%', background: 'var(--paper)', borderRadius: 18, overflow: 'hidden', boxShadow: `inset 4px 0 0 ${teamInk(character.team)}` }}>
        <div style={{ padding: '0 14px 0 20px', display: 'flex', alignItems: 'center' }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--disc)', boxShadow: `inset 0 0 0 2px ${teamInk(character.team)}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <CachedImage url={character.imageURL} size={54} />
          </div>
        </div>
        <div style={{
          flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center',
          gap: 4, padding: '12px 18px 12px 0', color: 'var(--ink)',
        }}>
          <div style={{ ...rounded(20, 800), color: teamInk(character.team) }}>{character.name}</div>
          <div style={{ ...rounded(15, 600), lineHeight: 1.4 }}>{character.ability}</div>
        </div>
      </div>
    </div>
  )
}

const spring = 'transform .35s cubic-bezier(.25,.9,.35,1), opacity .35s cubic-bezier(.25,.9,.35,1)'

export function SpecialCare({ shown, merged, selectedCardIndices, specialCarePlayerChoices, setSpecialCarePlayerChoices, currentSelectingPlayerIndex, onClose }: {
  shown: boolean
  merged: Character[]
  selectedCardIndices: Set<number>
  specialCarePlayerChoices: Map<number, number>
  setSpecialCarePlayerChoices: (m: Map<number, number>) => void
  currentSelectingPlayerIndex: number
  onClose: () => void
}) {
  // onAppear：这个座位之前定过就先选中
  const [preSelectedIndex, setPreSelectedIndex] = useState(() => specialCarePlayerChoices.get(currentSelectingPlayerIndex) ?? -1)
  const values = new Set(specialCarePlayerChoices.values())

  const tap = (index: number) => {
    const next = new Map(specialCarePlayerChoices)
    const cur = currentSelectingPlayerIndex
    if (preSelectedIndex === index) {
      next.set(cur, -1)
      setSpecialCarePlayerChoices(next)
      setPreSelectedIndex(-1)
    } else {
      if (selectedCardIndices.has(index) || values.has(index)) return
      setPreSelectedIndex(index)
      if (next.has(cur)) {
        const previouslySelectedIndex = next.get(cur)!
        next.set(cur, previouslySelectedIndex === index ? -1 : index)
      } else {
        next.set(cur, index)
      }
      setSpecialCarePlayerChoices(next)
    }
  }

  const list = ['townsfolk', 'outsider', 'minion', 'demon'].map((team) => merged.map((c, index) => c.team === team ? (
    <div
      key={`${team}-${index}`}
      onClick={() => tap(index)}
      style={{
        transform: `scale(${preSelectedIndex === index ? 1 : 0.95})`,
        opacity: selectedCardIndices.has(index) || values.has(index) ? 0.5 : 1,
        transition: spring, cursor: 'pointer', flexShrink: 0,
      }}
    >
      <SpecialCareCharacterCard character={c} />
    </div>
  ) : null))

  const compact = useCompact()
  if (compact) {
    // 手机：全屏一页，底下确认/返回
    if (!shown) return null
    return (
      <MobilePage
        title={t('为{n}号提前选角色', { n: currentSelectingPlayerIndex + 1 })}
        onClose={onClose}
        zIndex={118}
        scroll={false}
        bodyStyle={{ paddingBottom: 0 }}
      >
        <div className="scroll-hidden" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 4, padding: '12px 4px 20px' }}>
          <div style={{ ...phoneHint, padding: '0 10px 6px' }}>{t('点一张牌指定给这个座位，再点一下取消。变淡的牌已被抽走或指定')}</div>
          {list}
        </div>
        <MobileBar>
          <button style={barButton()} onClick={onClose}>{t('返回')}</button>
          <button style={barButton(true)} onClick={onClose}>{t('确认')}</button>
        </MobileBar>
      </MobilePage>
    )
  }

  const btn: React.CSSProperties = {
    ...rounded(20, 700), color: 'var(--ink)', padding: '7px 19px', border: '1px solid var(--line)', borderRadius: 20, // 描边不占位置，减掉 1
    margin: '20px 30px', whiteSpace: 'nowrap',
  }

  return (
    <div style={{
      position: 'absolute', inset: 0, zIndex: 2, display: 'flex', justifyContent: 'center',
      opacity: shown ? 1 : 0, transition: 'opacity .35s cubic-bezier(.25,.9,.35,1)',
    }}>
      <div style={{ position: 'absolute', inset: 0, background: 'color-mix(in srgb, var(--mainbg) 30%, transparent)' }} />
      <div style={{
        position: 'relative', width: 600, margin: '50px 0', display: 'flex', flexDirection: 'column',
        // 描边是 overlay，不占里面的位置
        background: 'var(--mainbg)', borderRadius: 20, outline: '1px solid var(--line)', outlineOffset: -1.5, overflow: 'hidden',
      }}>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ ...rounded(25, 700), padding: '25px 0', textAlign: 'center', flexShrink: 0 }}>{t('为{n}号玩家提前选择角色', { n: currentSelectingPlayerIndex + 1 })}</div>
          {list}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
          <button style={btn} onClick={onClose}>{t('确认')}</button>
          <button style={btn} onClick={onClose}>{t('返回')}</button>
        </div>
      </div>
    </div>
  )
}
