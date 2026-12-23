// 玩家卡片：手机和大屏都是 SeatCardView 的 CompactSeatCard，大屏大一号、写着能力
import { game, useGame } from '../game/store'
import { useSettings } from '../settings/store'
import type { Reminder } from '../game/types'
import { teamIdColor } from '../game/teams'
import { getImageURL, openCharacterSelection, openTagPicker, toggleAlive } from '../game/actions'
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

/** 点号码、点角色名都弹这个：能力，开局后加上“3号死亡 / 复活”（2026-12-23 用户定的，两处一样） */
export function showSeat(index: number, nickname: string) {
  const s = game()
  const character = s.playersAssignedCharacters[index]
  const life = s.gameState !== 0 && index < s.playersIsAlive.length
  // 还没有角色的座位：开局后照样能改死活，配版时没什么可看
  if (!character || (!character.name && !life)) return
  const alive = s.playersIsAlive[index]
  showAlert({
    title: `${t('{n}号', { n: index + 1 })}${nickname ? ` ${nickname}` : ''} ${character.name || t('未分配')}`,
    message: character.name ? character.ability || t('这个角色没有能力描述') : undefined,
    buttons: [
      ...(life ? [{ label: alive ? t('{n}号死亡', { n: index + 1 }) : t('{n}号复活', { n: index + 1 }), role: 'destructive' as const, action: () => toggleAlive(index) }] : []),
      { label: t('知道了'), role: 'cancel' },
    ],
  })
}

export function PlayerCard({ index }: { index: number }) {
  const compact = useCompact()
  if (compact) return <CompactPlayerCard index={index} />
  return <FullPlayerCard index={index} />
}

/**
 * 手机版卡片：一行座位号、角色名、图标、⊕，有标签才多一行，夜里底下拉着夜晚顺序也看得到大半个魔典。
 * 点号码、点角色名都是看能力、改死活，点图标换角色，点 ⊕ 加标签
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
      onNumber={() => showSeat(index, nickname)}
      onName={() => showSeat(index, nickname)}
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
      onNumber={() => showSeat(index, nickname)}
      onName={() => showSeat(index, nickname)}
      onIcon={() => openCharacterSelection(index)}
      extra={<PlusButton index={index} size={32} />}
      chips={(reminders ?? []).map((r, i) => (
        <ReminderChip key={`${i}-${r.from}-${r.effect}`} index={index} reminderIndex={i} reminder={r} fontScale={fontScale} compact />
      ))}
    />
  )
}
