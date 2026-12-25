// 名册摆法（2026-12-19 加的）：一人一行，号码、角色、昵称、标签一行看全；大屏一人一整行，中间多写能力
import { useGame } from '../game/store'
import { useSettings } from '../settings/store'
import { cardFont } from './SeatCardView'
import { isPlayerTeam, teamInk, teamShortName } from '../game/teams'
import { openCharacterSelection } from '../game/actions'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { useSeatNickname } from '../net/host'
import { FitText } from './FitText'
import { PlusButton, ReminderChip, showSeat } from './PlayerCard'
import { t } from '../i18n'

function LedgerRow({ index, wide }: { index: number; wide: boolean }) {
  const character = useGame((s) => s.playersAssignedCharacters[index])
  const nickname = useSeatNickname(index)
  const reminders = useGame((s) => s.playersStates[index]) ?? []
  const aliveKnown = useGame((s) => index < s.playersIsAlive.length)
  const alive = useGame((s) => s.playersIsAlive[index])
  const awake = useGame((s) => s.currentlyAwakePlayerIndex === index && (s.gameState === 1 || s.gameState === 3))
  const hide = useSettings((s) => s.hideTeamColors)
  const fontScale = useSettings((s) => s.cardFontScale)
  if (!character) return null
  const ink = hide && isPlayerTeam(character.team) ? 'var(--muted)' : teamInk(character.team)
  const dead = aliveKnown && !alive
  const first = index === 0
  return (
    <div
      data-tour={first ? 'card' : undefined}
      data-seat={index}
      style={{
        display: 'flex', alignItems: 'stretch', minHeight: 54, borderRadius: 13, overflow: 'hidden',
        background: awake ? 'color-mix(in srgb, var(--accent) 9%, var(--paper))' : 'var(--paper)',
        boxShadow: awake ? '0 0 0 2.5px var(--accent)' : undefined, opacity: aliveKnown ? 1 : 0,
      }}
    >
      {/* 号码：点一下看能力、改死活 */}
      <button
        onClick={() => showSeat(index, nickname)}
        data-tour={first ? 'card.number' : undefined}
        style={{
          ...rounded(20, 800), width: 42, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: awake ? 'var(--accent)' : `color-mix(in srgb, ${ink} 14%, var(--paper))`, color: awake ? 'var(--accentInk)' : ink,
          textDecoration: dead ? 'line-through' : undefined,
        }}
      >{index + 1}</button>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px 8px', padding: '7px 10px 7px 8px' }}>
        <div style={{ flex: wide ? '0 0 190px' : '1 1 120px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, opacity: dead ? 0.45 : 1 }}>
          <div
            onClick={() => openCharacterSelection(index)}
            data-tour={first ? 'card.icon' : undefined}
            style={{
              width: 36, height: 36, flexShrink: 0, borderRadius: '50%', background: 'var(--disc)', boxShadow: `inset 0 0 0 2px ${ink}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
            }}
          >
            <CachedImage url={character.imageURL} size={30} grayscale={hide || dead} />
          </div>
          <div
            onClick={() => showSeat(index, nickname)}
            data-tour={first ? 'card.name' : undefined}
            style={{ flex: 1, minWidth: 0, cursor: character.name ? 'pointer' : undefined }}
          >
            <FitText
              text={character.name || t('未分配')}
              fontSize={cardFont(16, fontScale)}
              minScale={0.6}
              style={{ ...rounded(cardFont(16, fontScale), 800), color: character.name ? ink : 'var(--muted)', lineHeight: 1.2 }}
            />
            {nickname || dead ? (
              <div style={{ ...rounded(cardFont(11, fontScale), 600), color: 'var(--muted)', lineHeight: 1.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {[nickname, dead ? t('已死亡') : ''].filter(Boolean).join('　')}
              </div>
            ) : null}
          </div>
          {hide && isPlayerTeam(character.team) ? <div style={{ ...rounded(13, 700), color: 'var(--muted)', flexShrink: 0 }}>{teamShortName(character.team)}</div> : null}
        </div>
        {/* 大屏一行放得下能力 */}
        {wide && character.ability ? (
          <div style={{
            ...rounded(cardFont(14, fontScale), 500), flex: '1 1 220px', minWidth: 0, color: 'var(--muted)', lineHeight: 1.35,
            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', opacity: dead ? 0.6 : 1,
          }}>{character.ability}</div>
        ) : null}
        <div data-tour={first ? 'card.tags' : undefined} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 5, marginLeft: 'auto', maxWidth: '100%' }}>
          {reminders.map((r, i) => <ReminderChip key={`${i}-${r.from}-${r.effect}`} index={index} reminderIndex={i} reminder={r} fontScale={fontScale} compact />)}
          <PlusButton index={index} />
        </div>
      </div>
    </div>
  )
}

/** wide：大屏一人一整行，中间写能力 */
export function LedgerView({ columns = 1, wide = false }: { columns?: number; wide?: boolean }) {
  const count = useGame((s) => Math.min(s.playersAssignedCharacters.length, s.playersStates.length, s.playersIsAlive.length))
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 6 }}>
      {Array.from({ length: count }, (_, i) => <LedgerRow key={i} index={i} wide={wide} />)}
    </div>
  )
}
