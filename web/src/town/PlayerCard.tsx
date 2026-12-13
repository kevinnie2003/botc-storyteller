// 玩家卡片，对应 iPad 版 SubViews/playersView/PlayersCard.swift
import { useGame } from '../game/store'
import { useSettings } from '../settings/store'
import type { Reminder } from '../game/types'
import { isPlayerTeam, teamIdColor, teamShortName } from '../game/teams'
import { getImageURL, openCharacterSelection, openTagPicker, requestToggleAlive } from '../game/actions'
import { CachedImage } from '../ui/CachedImage'
import { SFIcon } from '../ui/SFIcon'
import { useChipPress } from './chipMenu'
import { rounded } from '../ui/kit'
import { FitText } from './FitText'
import { CompactSeatCard, Nickname, ReminderChipView, mainColor, secondaryColor } from './SeatCardView'
import { showAlert } from '../ui/Alert'
import { useCompact } from '../ui/compact'
import { useSeatNickname } from '../net/host'
import { t } from '../i18n'

/** 卡片下方的一个标签：点一下出菜单（拿掉、倒置） */
function ReminderChip({ index, reminderIndex, reminder, fontScale, compact = false }: {
  index: number
  reminderIndex: number
  reminder: Reminder
  fontScale: number
  /** 手机版的小标签 */
  compact?: boolean
}) {
  const characters = useGame((s) => s.characters)
  const hide = useSettings((s) => s.hideTeamColors)
  const tagColor = hide ? 'var(--neutralTeam)' : teamIdColor(reminder.team)
  const imageURL = getImageURL(reminder.from, characters)
  const press = useChipPress(index, reminderIndex)
  return (
    <ReminderChipView
      {...press}
      effect={reminder.effect} imageURL={imageURL} color={tagColor} number={reminder.playerId} reversed={reminder.isReversed}
      fontScale={fontScale} compact={compact} grayscale={hide}
    />
  )
}
export function PlayerCard({ index }: { index: number }) {
  const compact = useCompact()
  if (compact) return <CompactPlayerCard index={index} />
  return <FullPlayerCard index={index} />
}

/**
 * 手机版卡片：一行座位号、角色名、图标、⊕，有标签才多一行，夜里底下拉着夜晚顺序也看得到大半个魔典。
 * 点座位号切换死活，点角色名看能力，点图标换角色，点 ⊕ 加标签
 */
function CompactPlayerCard({ index }: { index: number }) {
  const character = useGame((s) => s.playersAssignedCharacters[index])
  const nickname = useSeatNickname(index)
  const reminders = useGame((s) => s.playersStates[index])
  const aliveKnown = useGame((s) => index < s.playersIsAlive.length)
  const alive = useGame((s) => s.playersIsAlive[index])
  const hide = useSettings((s) => s.hideTeamColors)
  const fontScale = useSettings((s) => s.cardFontScale)
  if (!character) return <div style={{ flex: 1 }} />
  const secondary = secondaryColor(character.team)
  return (
    <CompactSeatCard
      index={index} name={character.name} nickname={nickname} team={character.team} imageURL={character.imageURL}
      alive={!!alive} aliveKnown={aliveKnown} hide={hide} fontScale={fontScale} first={index === 0}
      onNumber={() => requestToggleAlive(index)}
      onName={() => { if (character.name) showAlert({ title: `${t('{n}号', { n: index + 1 })}${nickname ? ` ${nickname}` : ''} ${character.name}`, message: character.ability || t('这个角色没有能力描述'), buttons: [{ label: t('知道了') }] }) }}
      onIcon={() => openCharacterSelection(index)}
      extra={(
        <button
          aria-label={t('加标签')}
          onClick={() => openTagPicker(index)}
          data-tour={index === 0 ? 'card.plus' : undefined}
          style={{ width: 30, height: 48, color: secondary, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
        >
          <SFIcon name="plus" size={24} weight="bold" />
        </button>
      )}
      chips={(reminders ?? []).map((r, i) => (
        <ReminderChip key={`${i}-${r.from}-${r.effect}`} index={index} reminderIndex={i} reminder={r} fontScale={fontScale} compact />
      ))}
    />
  )
}

function FullPlayerCard({ index }: { index: number }) {
  const character = useGame((s) => s.playersAssignedCharacters[index])
  const nickname = useSeatNickname(index)
  const reminders = useGame((s) => s.playersStates[index])
  const aliveKnown = useGame((s) => index < s.playersIsAlive.length)
  const alive = useGame((s) => s.playersIsAlive[index])
  const hide = useSettings((s) => s.hideTeamColors)
  const cardsPerRow = useSettings((s) => s.cardsPerRow)
  const fontScale = useSettings((s) => s.cardFontScale)
  if (!character) return <div style={{ flex: 1 }} />
  const fs = (b: number) => Math.round(b * fontScale)
  const main = mainColor(character.team, hide)
  const secondary = secondaryColor(character.team)
  const small = cardsPerRow >= 4
  const iconSize = small ? 40 : 50
  const first = index === 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%' }} data-tour={first ? 'card' : undefined}>
      {/* 同一行的卡片一样高，多出来的高度给能力那块 */}
      <div style={{
        display: 'flex', flexDirection: 'column', gap: 8, background: main, borderRadius: '20px 20px 0 0', flex: '1 0 auto',
        opacity: !aliveKnown ? 0 : alive ? 1 : 0.5, transition: 'opacity .3s ease-in-out, background .3s ease-in-out',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 20 }}>
          <div
            onClick={() => requestToggleAlive(index)}
            data-tour={first ? 'card.number' : undefined}
            style={{
              position: 'relative', marginLeft: 5, width: iconSize, height: iconSize, flexShrink: 0, borderRadius: '50%',
              background: secondary, color: main, display: 'flex', alignItems: 'center', justifyContent: 'center',
              ...rounded(fs(25), 900), cursor: 'pointer',
            }}
          >
            {index + 1}
            <div style={{
              position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              opacity: !aliveKnown ? 0 : alive ? 0 : 1, transition: 'opacity .3s ease-in-out', pointerEvents: 'none',
            }}>
              <SFIcon name="xmark" size={45} weight="black" color="var(--demon)" />
            </div>
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <FitText
              text={character.name}
              fontSize={fs(22)}
              minScale={0.5}
              style={{ ...rounded(fs(22), 700), color: secondary, padding: '0 5px', lineHeight: 1.2 }}
            />
            <Nickname name={nickname} color={secondary} size={fs(14)} />
          </div>
          {hide && isPlayerTeam(character.team) ? (
            <div style={{ ...rounded(15, 700), width: 18, flexShrink: 0, textAlign: 'center', color: secondary, opacity: 0.45 }}>
              {teamShortName(character.team)}
            </div>
          ) : null}
          <div
            onClick={() => openCharacterSelection(index)}
            data-tour={first ? 'card.icon' : undefined}
            style={{ width: iconSize, height: iconSize, marginRight: 5, flexShrink: 0, borderRadius: '50%', background: secondary, cursor: 'pointer' }}
          >
            <CachedImage url={character.imageURL} size={iconSize} grayscale={hide} />
          </div>
        </div>
        <div style={{
          ...rounded(fs(18), 600), color: secondary, padding: '5px 5px 20px', lineHeight: 1.2,
          whiteSpace: 'pre-wrap', wordBreak: 'break-word',
        }}>{character.ability || <div style={{ height: 15 }} /> /* 没分角色时 iPad 上这一块还占 15 高（模拟器量的） */}</div>
      </div>
      <div
        data-tour={first ? 'card.tags' : undefined}
        style={{
          // HFlow 默认居中，标签和 ⊕ 在卡片底部居中排
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '10px 5px',
          background: 'var(--mainbg)', borderRadius: '0 0 20px 20px',
        }}
      >
        {(reminders ?? []).map((r, i) => (
          <ReminderChip key={`${i}-${r.from}-${r.effect}`} index={index} reminderIndex={i} reminder={r} fontScale={fontScale} />
        ))}
        <button
          onClick={() => openTagPicker(index)}
          data-tour={first ? 'card.plus' : undefined}
          style={{
            width: 35, height: 35, borderRadius: '50%', border: '3px solid var(--ink)', color: 'var(--ink)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}
        >
          <SFIcon name="plus" size={32} weight="semibold" />
        </button>
      </div>
    </div>
  )
}
