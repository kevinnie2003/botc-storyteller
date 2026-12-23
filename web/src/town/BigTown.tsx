// 大屏（iPad、电脑）的小镇（2026-12-19 改版）：顶上一条和手机一样的顶栏（退出、剧本和第几天、昼夜、存活、计时，右边是常用的几个按钮），
// 左边是座位，右边一栏是局势、恶魔伪装、传奇角色、相克提示和这一阶段的面板（配版调整、夜晚顺序、提名投票）
import { useRef } from 'react'
import { setGame, useGame } from '../game/store'
import { useSettings } from '../settings/store'
import { useNav } from '../nav'
import { askGoDay, askGoNight } from './phaseSwitch'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { PlayersView } from './PlayersView'
import { useFollowAwake } from './followAwake'
import { SetupButtons } from './SetupButtons'
import { TimerView } from './TimerView'
import { TableInfo } from './TableInfo'
import { Bluffs, Fabled } from '../mobile/InfoPage'
import { ExtraCareView } from '../panels/ExtraCareView'
import { OrderView } from '../panels/OrderView'
import { VotingView } from '../panels/VotingView'
import { ExtraSetup } from '../panels/ExtraSetup'
import { townPhase } from '../game/phase'
import { openWhisperList, useHost } from '../net/host'
import { OfflineBar } from '../online/OfflineBar'
import { t } from '../i18n'

const card: React.CSSProperties = { background: 'var(--paper)', borderRadius: 18 }
const small: React.CSSProperties = { ...rounded(12, 700), color: 'var(--muted)', lineHeight: 1.2 }

/** 顶栏右边的按钮：图标下面一行小字。竖着的 iPad（820 宽）上收窄一点，都放得下 */
function BarButton({ icon, label, tour, onClick, badge, active }: { icon: string; label: string; tour: string; onClick: () => void; badge?: number; active?: boolean }) {
  return (
    <button
      data-tour={tour}
      onClick={onClick}
      style={{
        position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, minWidth: 'clamp(46px, 5.6vw, 58px)', padding: '6px clamp(2px, 0.6vw, 6px) 5px', borderRadius: 12,
        color: 'var(--ink)', background: active ? 'var(--panel2)' : undefined,
      }}
    >
      <SFIcon name={icon} size={22} />
      <span style={{ ...rounded(11.5, 700), lineHeight: 1.2, whiteSpace: 'nowrap' }}>{label}</span>
      {badge ? (
        <span style={{
          position: 'absolute', top: 0, left: '50%', marginLeft: 6, minWidth: 18, height: 18, padding: '0 5px', borderRadius: 9,
          background: '#d6452c', color: '#fff', ...rounded(11.5, 900), display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>{badge}</span>
      ) : null}
    </button>
  )
}

function TopBar({ onExit }: { onExit: () => void }) {
  const gameState = useGame((s) => s.gameState)
  const playName = useGame((s) => s.playName)
  const aliveCount = useGame((s) => s.aliveCount)
  const playerCount = useGame((s) => s.playerCount)
  const showMenu = useGame((s) => s.showMenu)
  const phase = useGame(townPhase)
  const night = gameState === 1 || gameState === 3
  // 开着联机房间时“记事本”换成“私信”（带未读数）
  const online = useHost((s) => !!s.code)
  const unread = useHost((s) => s.whispers.filter((w) => !w.readAt).length + s.groupAsks.length)
  const seg = (on: boolean): React.CSSProperties => ({
    width: 'clamp(40px, 5vw, 48px)', height: 36, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: on ? 'var(--accent)' : 'transparent', color: on ? 'var(--accentInk)' : 'var(--muted)',
  })
  return (
    <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 'clamp(6px, 1vw, 10px)', padding: '6px 8px 6px 6px', flexShrink: 0 }}>
      <button data-tour="menu.exit" aria-label={t('离开小镇')} onClick={onExit} style={{ width: 40, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink)', flexShrink: 0 }}>
        <SFIcon name="chevron.left" size={24} />
      </button>
      <div style={{ minWidth: 0, flex: '0 1 220px', lineHeight: 1.2 }}>
        <div style={{ ...rounded(18, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{playName || t('说书人')}</div>
        <div style={{ ...small, whiteSpace: 'nowrap' }}>{phase}</div>
      </div>
      <div style={{ display: 'flex', background: 'var(--panel2)', borderRadius: 13, padding: 3, flexShrink: 0 }}>
        <button data-tour="menu.moon" aria-label={t('入夜')} onClick={askGoNight} style={seg(night)}><SFIcon name={night ? 'moon.fill' : 'moon'} size={20} /></button>
        <button data-tour="menu.sun" aria-label={t('天亮')} onClick={askGoDay} style={seg(gameState === 2)}><SFIcon name={gameState === 2 ? 'sun.min.fill' : 'sun.min'} size={20} /></button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.2, flexShrink: 0, padding: '0 6px' }}>
        <span style={small}>{t('存活')}</span>
        <span style={{ ...rounded(17, 800), fontVariantNumeric: 'tabular-nums' }}>{aliveCount}/{playerCount}</span>
      </div>
      <div data-tour="timer" style={{ flex: '0 1 330px', minWidth: 'clamp(196px, 24vw, 230px)', display: 'flex' }}><TimerView /></div>
      <div style={{ flex: 1 }} />
      <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
        <BarButton icon="sparkles" label="AI" tour="menu.ai" onClick={() => setGame({ showAIAdvisor: true })} />
        <BarButton icon="person.2.crop.square.stack" label={t('角色能力##顶栏')} tour="menu.infos" onClick={() => setGame({ showAllCharacterInfos: true })} />
        <BarButton icon="list.bullet.clipboard" label={t('记录')} tour="menu.log" onClick={() => setGame({ showConversation: true })} />
        {online
          ? <BarButton icon="bubble.left.and.bubble.right" label={t('私信')} tour="menu.whispers" onClick={openWhisperList} badge={unread} />
          : <BarButton icon="rectangle.and.pencil.and.ellipsis" label={t('记事本')} tour="menu.notepad" onClick={() => setGame({ showNotepad: true })} />}
        <BarButton icon="gearshape" label={t('更多')} tour="menu.gear" active={showMenu} onClick={() => setGame((s) => ({ showMenu: !s.showMenu }))} />
      </div>
    </div>
  )
}

/** 右边一栏：局势、伪装和传奇、相克提示、这一阶段的面板 */
function SideColumn() {
  const gameState = useGame((s) => s.gameState)
  const panelKind = gameState === 0 ? 'setup' : gameState === 1 || gameState === 3 ? 'order' : gameState === 2 ? 'voting' : 'none'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: 360, flexShrink: 0, height: '100%', minHeight: 0 }}>
      {/* 局势、恶魔伪装、传奇角色收在一张卡片里，尽量矮 */}
      <div style={{ ...card, display: 'flex', flexDirection: 'column', flexShrink: 0, overflow: 'hidden' }}>
        <div data-tour="info" style={{ display: 'flex', flexDirection: 'column', gap: 1, padding: '9px 12px 7px' }}>
          <TableInfo />
        </div>
        <div style={{ display: 'flex', borderTop: '1px solid var(--line)' }}>
          <div style={{ flex: '1.5 1 0', minWidth: 0, padding: '5px 4px 2px' }}>
            <div style={{ ...small, fontSize: 11, padding: '0 8px' }}>{t('恶魔伪装')}</div>
            <Bluffs size={30} plain />
          </div>
          <div style={{ width: 1, background: 'var(--line)' }} />
          <div style={{ flex: '1 1 0', minWidth: 0, padding: '5px 4px 2px' }}>
            <div style={{ ...small, fontSize: 11, padding: '0 8px' }}>{t('传奇角色')}</div>
            <Fabled size={30} plain />
          </div>
        </div>
      </div>
      <ExtraCareView />
      {/* 夜晚顺序、投票最常看，剩下的高度都给它 */}
      <div data-tour="rightPanel" style={{ ...card, flex: '1 1 0', minHeight: 360, overflow: 'hidden', padding: '4px 6px 0' }}>
        <div key={panelKind} style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', animation: 'st-fade .3s ease-in-out' }}>
          {panelKind === 'setup' ? <ExtraSetup /> : panelKind === 'order' ? <OrderView /> : panelKind === 'voting' ? <VotingView /> : null}
        </div>
      </div>
    </div>
  )
}

export function BigTown({ onExit, safeTop, safeBottom }: { onExit: () => void; safeTop: number; safeBottom: number }) {
  const gameState = useGame((s) => s.gameState)
  const cardsPerRow = useSettings((s) => s.cardsPerRow)
  const demo = useNav((s) => s.demo)
  const seats = useRef<HTMLDivElement>(null)
  useFollowAwake(seats, demo)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%', padding: `${safeTop}px 12px ${safeBottom}px` }}>
      <TopBar onExit={onExit} />
      <OfflineBar />
      <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', gap: 12 }}>
        <div ref={seats} className="scroll-hidden" style={{ flex: '1 1 0', minWidth: 0, overflowY: 'auto', overflowX: 'hidden', paddingBottom: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* 新手教程的演示小镇固定用每行 3 张的卡片，方便圈出卡片 */}
            <PlayersView numCols={demo ? 3 : cardsPerRow} forceGrid={demo} />
            {gameState === 0 ? <SetupButtons wide /> : null}
          </div>
        </div>
        <SideColumn />
      </div>
    </div>
  )
}
