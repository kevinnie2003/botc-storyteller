// 玩家卡片：手机和大屏都是 SeatCardView 的 CompactSeatCard，大屏大一号、写着能力
import { useGame } from '../game/store'
import { useSettings } from '../settings/store'
import type { Reminder } from '../game/types'
import { teamIdColor } from '../game/teams'
import { getImageURL, openCharacterSelection, openTagPicker, requestToggleAlive } from '../game/actions'
import { SFIcon } from '../ui/SFIcon'
import { useChipPress } from './chipMenu'
import { CompactSeatCard, ReminderChipView } from './SeatCardView'
import { showAlert } from '../ui/Alert'
import { useCompact } from '../ui/compact'
import { useSeatNickname } from '../net/host'
import { t } from '../i18n'

/** 卡片下方的一个标签：点一下出菜单（移除、倒置） */
export function ReminderChip({ index, reminderIndex, reminder, fontScale, compact = false }: {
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
/** 手机上加标签的 ⊕（卡片、名册、圆桌都用） */
export function PlusButton({ index, size = 26 }: { index: number; size?: number }) {
  return (
    <button
      aria-label={t('加标记')}
      onClick={() => openTagPicker(index)}
      data-tour={index === 0 ? 'card.plus' : undefined}
      style={{
        width: size, height: size, borderRadius: '50%', color: 'var(--muted)', boxShadow: 'inset 0 0 0 1.5px var(--line)', flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <SFIcon name="plus" size={Math.round(size * 0.55)} weight="bold" />
    </button>
  )
}

/** 点角色名：看能力 */
export function showAbility(index: number, nickname: string, name: string, ability: string) {
  if (name) showAlert({ title: `${t('{n}号', { n: index + 1 })}${nickname ? ` ${nickname}` : ''} ${name}`, message: ability || t('这个角色没有能力描述'), buttons: [{ label: t('知道了') }] })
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
  const awake = useGame((s) => s.currentlyAwakePlayerIndex === index && (s.gameState === 1 || s.gameState === 3))
  if (!character) return <div style={{ flex: 1 }} />
  return (
    <CompactSeatCard
      index={index} name={character.name} nickname={nickname} team={character.team} imageURL={character.imageURL}
      alive={!!alive} aliveKnown={aliveKnown} hide={hide} fontScale={fontScale} first={index === 0} awake={awake}
      onNumber={() => requestToggleAlive(index)}
      onName={() => showAbility(index, nickname, character.name, character.ability)}
      onIcon={() => openCharacterSelection(index)}
      extra={<PlusButton index={index} />}
      chips={(reminders ?? []).map((r, i) => (
        <ReminderChip key={`${i}-${r.from}-${r.effect}`} index={index} reminderIndex={i} reminder={r} fontScale={fontScale} compact />
      ))}
    />
  )
}

/** 大屏卡片：和手机一样的卡片，大一号，能力直接写在卡片上 */
function FullPlayerCard({ index }: { index: number }) {
  const character = useGame((s) => s.playersAssignedCharacters[index])
  const nickname = useSeatNickname(index)
  const reminders = useGame((s) => s.playersStates[index])
  const aliveKnown = useGame((s) => index < s.playersIsAlive.length)
  const alive = useGame((s) => s.playersIsAlive[index])
  const hide = useSettings((s) => s.hideTeamColors)
  const fontScale = useSettings((s) => s.cardFontScale)
  const awake = useGame((s) => s.currentlyAwakePlayerIndex === index && (s.gameState === 1 || s.gameState === 3))
  if (!character) return <div style={{ flex: 1 }} />
  return (
    <CompactSeatCard
      big ability={character.ability}
      index={index} name={character.name} nickname={nickname} team={character.team} imageURL={character.imageURL}
      alive={!!alive} aliveKnown={aliveKnown} hide={hide} fontScale={fontScale} first={index === 0} awake={awake}
      onNumber={() => requestToggleAlive(index)}
      onName={() => showAbility(index, nickname, character.name, character.ability)}
      onIcon={() => openCharacterSelection(index)}
      extra={<PlusButton index={index} size={32} />}
      chips={(reminders ?? []).map((r, i) => (
        <ReminderChip key={`${i}-${r.from}-${r.effect}`} index={index} reminderIndex={i} reminder={r} fontScale={fontScale} compact />
      ))}
    />
  )
}
