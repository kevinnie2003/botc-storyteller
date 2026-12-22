// 顶栏“更多”弹下来的菜单：玩家人数，配版时的随机分配、开始游戏（开始后换成结束游戏、结束后是看复盘），
// 隐藏阵营颜色、联机房间、说书记录、设置。手机和大屏一样
import { setGame, useGame } from '../game/store'
import { settings, useSettings } from '../settings/store'
import { addPlayer, canRemoveLastPlayer, randomAssign, removeLastPlayer } from '../game/actions'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { changedRoleSeats, useHost } from '../net/host'
import { beginGame } from './beginGame'
import { confirmEndGame } from '../online/endGame'
import { t } from '../i18n'

type Tone = 'plain' | 'primary' | 'danger'

/** 菜单里的一项：图标和文字。primary 是黑白的主要按钮，danger 是浅红底的红字 */
function Item({ icon, label, onClick, tone = 'plain', disabled, tour }: {
  icon: string
  label: string
  onClick: () => void
  tone?: Tone
  disabled?: boolean
  tour?: string
}) {
  const look: Record<Tone, React.CSSProperties> = {
    plain: { color: 'var(--ink)' },
    primary: { color: 'var(--accentInk)', background: 'var(--accent)' },
    danger: { color: 'var(--warningRed)', background: 'color-mix(in srgb, var(--warningRed) 12%, var(--paper))' },
  }
  return (
    <button
      data-tour={tour}
      onClick={onClick}
      disabled={disabled}
      style={{
        display: 'flex', alignItems: 'center', gap: 12, width: tone === 'plain' ? '100%' : 'calc(100% - 12px)', margin: tone === 'plain' ? 0 : 6,
        padding: '11px 14px', borderRadius: tone === 'plain' ? 0 : 12, textAlign: 'left', opacity: disabled ? 0.4 : 1, ...look[tone],
      }}
    >
      <span style={{ width: 24, display: 'flex', justifyContent: 'center' }}><SFIcon name={icon} size={20} weight="bold" /></span>
      <span style={{ ...rounded(18, tone === 'plain' ? 700 : 900), lineHeight: 1.2 }}>{label}</span>
    </button>
  )
}

const line = <div style={{ height: 1, background: 'var(--line)', flexShrink: 0 }} />

/** 玩家人数：− 数字 + */
function PlayerCount() {
  const count = useGame((s) => s.playerCount)
  const canRemove = useGame((s) => canRemoveLastPlayer(s))
  const step = (off: boolean): React.CSSProperties => ({
    width: 56, height: 46, borderRadius: 12, color: 'var(--ink)', background: 'var(--panel2)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: off ? 0.3 : 1,
  })
  return (
    <div data-tour="gear.players" style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '8px 8px 8px 14px' }}>
      <span style={{ ...rounded(18, 700), flex: 1 }}>{t('玩家')}</span>
      <button onClick={removeLastPlayer} disabled={!canRemove} style={step(!canRemove)}><SFIcon name="minus" size={22} weight="bold" /></button>
      <span style={{ ...rounded(24, 900), minWidth: 44, textAlign: 'center' }}>{count}</span>
      <button onClick={addPlayer} disabled={count >= 20} style={step(count >= 20)}><SFIcon name="plus" size={22} weight="bold" /></button>
    </div>
  )
}

/** 联机房间那一行：没开写“开联机房间”，开着写房间号、未读私信、有几个人的角色变了还没发 */
function useRoomLabel(): string {
  const code = useHost((s) => s.code)
  const unread = useHost((s) => s.whispers.filter((w) => !w.readAt).length)
  const dealt = useHost((s) => s.dealt)
  const room = useHost((s) => s.room)
  const seats = useGame((s) => s.playersAssignedCharacters)
  if (!code) return t('开联机房间')
  const changed = changedRoleSeats(dealt, seats, room).length
  return [`${t('联机房间')} · ${code}`, unread ? t('{n}条私信', { n: unread }) : '', changed ? t('{n}人角色变了', { n: changed }) : '']
    .filter(Boolean).join(' · ')
}

export function MoreMenu() {
  const compact = useCompact()
  const gameState = useGame((s) => s.gameState)
  const seatCount = useGame((s) => s.playersAssignedCharacters.length)
  const winner = useGame((s) => s.gameWinner)
  const hideColors = useSettings((s) => s.hideTeamColors)
  const roomLabel = useRoomLabel()
  const close = () => setGame({ showMenu: false })

  return (
    <>
      {/* 点外面收起 */}
      <div onClick={close} style={{ position: 'fixed', inset: 0 }} />
      <div style={{
        position: 'fixed', zIndex: 1, right: compact ? 10 : 16, top: compact ? 'calc(env(safe-area-inset-top) + 58px)' : 104,
        width: compact ? 'min(280px, calc(100vw - 20px))' : 300, display: 'flex', flexDirection: 'column',
        background: 'var(--paper)', color: 'var(--ink)', borderRadius: 16, boxShadow: '0 10px 30px rgba(0,0,0,0.25)',
        // 横着拿手机时比屏幕高，能往下滑
        maxHeight: compact ? 'calc(100dvh - env(safe-area-inset-top) - 58px - max(10px, env(safe-area-inset-bottom)))' : 'calc(100dvh - 120px)',
        overflowX: 'hidden', overflowY: 'auto', overscrollBehavior: 'contain',
        transformOrigin: 'top right', animation: 'st-submenu-in .2s ease-in-out',
      }}>
        <PlayerCount />
        {line}
        {gameState === 0 ? (
          <>
            <Item icon="shuffle" label={t('随机分配角色')} onClick={() => { randomAssign(); close() }} />
            <Item icon="play.fill" label={t('开始游戏')} tone="primary" tour="gear.start" disabled={seatCount < 5} onClick={beginGame} />
          </>
        ) : winner ? (
          <Item icon="flag.fill" label={winner === 'evil' ? t('邪恶胜利 · 看复盘') : t('善良胜利 · 看复盘')} onClick={() => setGame({ showMenu: false, showEndReview: true })} />
        ) : (
          <Item icon="flag.fill" label={t('结束游戏')} tone="danger" tour="gear.end" onClick={confirmEndGame} />
        )}
        {line}
        <Item
          icon={hideColors ? 'eye' : 'eye.slash'}
          label={hideColors ? t('显示阵营颜色') : t('隐藏阵营颜色')}
          onClick={() => settings().set('hideTeamColors', !hideColors)}
        />
        <Item icon="person.2" label={roomLabel} tour="gear.room" onClick={() => { close(); useHost.setState({ showPanel: true }) }} />
        <Item icon="tray.full" label={t('说书记录')} onClick={() => setGame({ showMenu: false, showArchive: true })} />
        <Item icon="gearshape" label={t('设置')} onClick={() => setGame({ showMenu: false, showSettings: true })} />
      </div>
    </>
  )
}
