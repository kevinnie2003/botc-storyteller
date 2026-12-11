// 左边的图标栏，对应 iPad 版 SubViews/menus/MenuView.swift
import { useGame, setGame } from '../game/store'
import { askGoDay, askGoNight } from './phaseSwitch'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { openWhisperList, useHost } from '../net/host'
import { t } from '../i18n'

function MenuButton({ icon, label, tour, onClick, style, badge }: {
  icon: string
  label?: string
  tour: string
  onClick: () => void
  style?: React.CSSProperties
  badge?: number
}) {
  return (
    <button
      data-tour={tour}
      aria-label={label}
      onClick={onClick}
      style={{ width: 64, color: 'var(--ink)', display: 'flex', justifyContent: 'center', flexShrink: 0, position: 'relative', ...style }}
    >
      <SFIcon name={icon} size={30} />
      {badge ? (
        <span style={{
          position: 'absolute', top: -6, left: '50%', marginLeft: 8, minWidth: 20, height: 20, padding: '0 5px', borderRadius: 10,
          background: 'var(--warningRed)', color: '#fff', ...rounded(12, 900), display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>{badge}</span>
      ) : null}
    </button>
  )
}

export function MenuView({ onExit }: { onExit: () => void }) {
  const gameState = useGame((s) => s.gameState)
  const night = gameState === 1 || gameState === 3
  // 开着联机房间时“记事本”换成“私信”（带未读数）：私信里也能拼字、能全屏展示
  const online = useHost((s) => !!s.code)
  const unread = useHost((s) => s.whispers.filter((w) => !w.readAt).length + s.groupAsks.length)
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, flexShrink: 0, width: 70, height: '100%',
      background: 'var(--mainbg)', borderRadius: 10, outline: '3px solid var(--ink)', outlineOffset: -1.5,
    }}>
      <MenuButton icon={night ? 'moon.fill' : 'moon'} tour="menu.moon" onClick={askGoNight} style={{ marginTop: 30, marginBottom: 35 }} />
      <MenuButton icon={gameState === 2 ? 'sun.min.fill' : 'sun.min'} tour="menu.sun" onClick={askGoDay} />
      <div style={{ flex: 1 }} />
      <MenuButton icon="sparkles" tour="menu.ai" onClick={() => setGame({ showAIAdvisor: true })} style={{ marginBottom: 35 }} />
      <MenuButton icon="person.2.crop.square.stack" tour="menu.infos" onClick={() => setGame({ showAllCharacterInfos: true })} style={{ marginBottom: 35 }} />
      <MenuButton icon="list.bullet.clipboard" tour="menu.log" onClick={() => setGame({ showConversation: true })} style={{ marginBottom: 35 }} />
      {online
        ? <MenuButton icon="bubble.left.and.bubble.right" tour="menu.whispers" onClick={openWhisperList} badge={unread} style={{ marginBottom: 35 }} />
        : <MenuButton icon="rectangle.and.pencil.and.ellipsis" tour="menu.notepad" onClick={() => setGame({ showNotepad: true })} style={{ marginBottom: 35 }} />}
      <MenuButton icon="gearshape" tour="menu.gear" onClick={() => setGame((s) => ({ showMenu: !s.showMenu }))} style={{ marginBottom: 35 }} />
      <MenuButton icon="chevron.left" label={t('离开小镇')} tour="menu.exit" onClick={onExit} style={{ marginBottom: 30 }} />
    </div>
  )
}
