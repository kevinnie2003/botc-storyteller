// 齿轮面板：玩家人数、随机分配、开始游戏、隐藏阵营颜色、存档、设置。手机和大屏都从右上角的齿轮弹下来
import { useGame, setGame } from '../game/store'
import { useSettings, settings } from '../settings/store'
import { addPlayer, canRemoveLastPlayer, randomAssign, removeLastPlayer } from '../game/actions'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { changedRoleSeats, useHost } from '../net/host'
import { beginGame } from './beginGame'
import { confirmEndGame } from '../online/endGame'
import { t } from '../i18n'

function Row({ title, icon, onClick, tour }: { title: string; icon: string; onClick: () => void; tour?: string }) {
  return (
    <button
      data-tour={tour}
      onClick={onClick}
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', color: 'var(--ink)', width: '100%', textAlign: 'left' }}
    >
      <span style={{ width: 24, display: 'flex', justifyContent: 'center' }}><SFIcon name={icon} size={20} weight="bold" /></span>
      <span style={{ ...rounded(18, 700), lineHeight: 1.2 }}>{title}</span>
    </button>
  )
}

const stepButton = (disabled: boolean): React.CSSProperties => ({
  width: 56, height: 46, borderRadius: 12, color: 'var(--ink)', background: 'var(--panel2)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1,
  cursor: disabled ? 'default' : 'pointer',
})

const Divider = () => <div style={{ height: 1, background: 'var(--line)', flexShrink: 0 }} />

export function SubMenuView() {
  const playerCount = useGame((s) => s.playerCount)
  const gameState = useGame((s) => s.gameState)
  const seatCount = useGame((s) => s.playersAssignedCharacters.length)
  const canRemove = useGame((s) => canRemoveLastPlayer(s))
  const hideTeamColors = useSettings((s) => s.hideTeamColors)
  const close = () => setGame({ showMenu: false })
  const compact = useCompact()
  const roomCode = useHost((s) => s.code)
  const unread = useHost((s) => s.whispers.filter((w) => !w.readAt).length)
  const dealt = useHost((s) => s.dealt)
  const room = useHost((s) => s.room)
  const players = useGame((s) => s.playersAssignedCharacters)
  const changed = roomCode ? changedRoleSeats(dealt, players, room).length : 0
  const winner = useGame((s) => s.gameWinner)

  return (
    <>
      {/* 点面板外面收起 */}
      <div onClick={close} style={{ position: 'fixed', inset: 0 }} />
      <div style={{
        // 从右上角的齿轮弹下来
        position: 'fixed', right: compact ? 10 : 16, top: compact ? 'calc(env(safe-area-inset-top) + 58px)' : 104, width: compact ? 'min(280px, calc(100vw - 20px))' : 300,
        background: 'var(--paper)', borderRadius: 16, overflow: 'hidden',
        display: 'flex', flexDirection: 'column', transformOrigin: 'top right', animation: 'st-submenu-in .2s ease-in-out',
        boxShadow: '0 10px 30px rgba(0,0,0,0.25)', zIndex: 1,
      }}>
        <div data-tour="gear.players" style={{ display: 'flex', alignItems: 'center', padding: '8px 8px 8px 0', color: 'var(--ink)' }}>
          <span style={{ ...rounded(18, 700), paddingLeft: 14, lineHeight: 1.2 }}>{t('玩家')}</span>
          <div style={{ flex: 1 }} />
          <button onClick={removeLastPlayer} disabled={!canRemove} style={stepButton(!canRemove)}>
            <SFIcon name="minus" size={22} weight="bold" />
          </button>
          <span style={{ ...rounded(24, 900), minWidth: 44, textAlign: 'center', lineHeight: 1.2 }}>{playerCount}</span>
          <button onClick={addPlayer} disabled={playerCount >= 20} style={stepButton(playerCount >= 20)}>
            <SFIcon name="plus" size={22} weight="bold" />
          </button>
        </div>
        {gameState === 0 ? (
          <>
            <Divider />
            <Row title={t('随机分配角色')} icon="shuffle" onClick={() => { randomAssign(); close() }} />
            <button
              data-tour="gear.start"
              onClick={beginGame}
              disabled={seatCount < 5}
              style={{ padding: '0 6px 6px', opacity: seatCount < 5 ? 0.4 : 1, cursor: seatCount < 5 ? 'default' : 'pointer' }}
            >
              <div style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', color: 'var(--accentInk)',
                background: 'var(--accent)', borderRadius: 12,
              }}>
                <span style={{ width: 24, display: 'flex', justifyContent: 'center' }}><SFIcon name="play.fill" size={20} weight="bold" /></span>
                <span style={{ ...rounded(18, 900), lineHeight: 1.2 }}>{t('开始游戏')}</span>
              </div>
            </button>
          </>
        ) : winner ? (
          <>
            <Divider />
            <Row title={winner === 'evil' ? t('邪恶胜利 · 看复盘') : t('善良胜利 · 看复盘')} icon="flag.fill" onClick={() => setGame({ showMenu: false, showEndReview: true })} />
          </>
        ) : (
          <>
            <Divider />
            {/* 开始游戏以后，同一个位置换成“结束游戏” */}
            <button data-tour="gear.end" onClick={confirmEndGame} style={{ padding: '6px 6px' }}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', color: 'var(--warningRed)',
                borderRadius: 12, background: 'color-mix(in srgb, var(--warningRed) 12%, var(--paper))',
              }}>
                <span style={{ width: 24, display: 'flex', justifyContent: 'center' }}><SFIcon name="flag.fill" size={20} weight="bold" /></span>
                <span style={{ ...rounded(18, 900), lineHeight: 1.2 }}>{t('结束游戏')}</span>
              </div>
            </button>
          </>
        )}
        <Divider />
        <Row
          title={hideTeamColors ? t('显示阵营颜色') : t('隐藏阵营颜色')}
          icon={hideTeamColors ? 'eye' : 'eye.slash'}
          onClick={() => settings().set('hideTeamColors', !hideTeamColors)}
        />
        <Row title={roomCode ? `${t('联机房间')} · ${roomCode}${unread ? ` · ${t('{n}条私信', { n: unread })}` : ''}${changed ? ` · ${t('{n}人角色变了', { n: changed })}` : ''}` : t('开联机房间')} icon="person.2" tour="gear.room" onClick={() => { setGame({ showMenu: false }); useHost.setState({ showPanel: true }) }} />
        <Row title={t('说书记录')} icon="tray.full" onClick={() => setGame({ showMenu: false, showArchive: true })} />
        <Row title={t('设置')} icon="gearshape" onClick={() => setGame({ showMenu: false, showSettings: true })} />
      </div>
    </>
  )
}
