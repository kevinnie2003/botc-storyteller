// 手机版小镇：顶栏、状态条、两列卡片、底部的流程面板和导航栏。
// 大屏的小镇见 screens/TownScreen.tsx，两边共用卡片、夜晚顺序、投票这些组件
import { useEffect, useRef, useState } from 'react'
import { setGame, useGame } from '../game/store'
import { askGoDay, askGoNight } from '../town/phaseSwitch'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { SetupButtons } from '../town/SetupButtons'
import { PlayersView } from '../town/PlayersView'
import { useFollowAwake } from '../town/followAwake'
import { TimerView } from '../town/TimerView'
import { UndoToast } from '../town/UndoToast'
import { useUndo } from '../game/undo'
import { OfflineBar } from '../online/OfflineBar'
import { OrderView } from '../panels/OrderView'
import { useBlockText, VotingView } from '../panels/VotingView'
import { ExtraSetup } from '../panels/ExtraSetup'
import { InfoPage } from './InfoPage'
import { setMobileUI, useMobileUI } from './uiStore'
import { townPhase } from '../game/phase'
import { awakeSeat, tonight } from '../game/nightOrder'
import { openWhisperList, useHost } from '../net/host'
import { t } from '../i18n'

function IconButton({ icon, onClick, label, tour }: {
  icon: string
  onClick: () => void
  label: string
  tour?: string
}) {
  return (
    <button
      aria-label={label}
      data-tour={tour}
      onClick={onClick}
      style={{
        width: 40, height: 40, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'var(--ink)',
      }}
    >
      <SFIcon name={icon} size={26} />
    </button>
  )
}

// 流程面板展开时占小镇区域多少：默认一半多一点，能拖到 3 成到 9 成
const SHEET_MIN = 0.3
const SHEET_MAX = 0.9
function savedSheetShare(): number {
  const v = Number(localStorage.getItem('MobileSheetHeight'))
  return v >= SHEET_MIN && v <= SHEET_MAX ? v : 0.52
}

/** 底部可以拉起的流程面板：配版时是设置调整，夜里是唤醒顺序，白天是提名投票 */
function PhaseSheet({ expanded, setExpanded }: { expanded: boolean; setExpanded: (v: boolean) => void }) {
  const gameState = useGame((s) => s.gameState)
  const awake = useGame((s) => (s.currentlyAwakePlayerIndex >= 0 ? awakeSeat(s.currentlyAwakePlayerIndex, s.playersAssignedCharacters[s.currentlyAwakePlayerIndex], tonight(s.allLogs).woken) : -666))
  const awakeName = useGame((s) => (awake >= 0 ? s.playersAssignedCharacters[awake]?.name ?? '' : ''))
  const kind = gameState === 0 ? 'setup' : gameState === 1 || gameState === 3 ? 'order' : 'voting'
  const title = kind === 'setup' ? t('设置调整') : kind === 'order' ? t('夜晚顺序') : t('提名投票')
  // 收起来也看得到现在处决台上是谁
  const block = useBlockText()
  const hint = kind === 'order'
    ? (awake >= 0 && awakeName ? t('当前：{n}号 {name}', { n: awake + 1, name: awakeName }) : '')
    : kind === 'voting' ? block : t('会改配版的角色')
  // 按住标题栏拖到多高就停在多高，记在本机（2026-12-19 用户要的：只能弹回固定高度的拖动没有用），
  // 下次展开还是这么高；拖到很矮就收起。点一下照旧是展开、收起
  const sheet = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null)
  const [dragHeight, setDragHeight] = useState<number | null>(null)
  const [share, setShare] = useState(savedSheetShare)
  // 投票时人多放不下，自动拉高到所有人都看得到（panels/VotingView.tsx 量的），记完票回到原来的高度；
  // 这次投票里自己拖过就照拖的，不再拉
  const need = useMobileUI((s) => s.sheetNeed)
  const [dragged, setDragged] = useState(false)
  if (dragged && !need) setDragged(false)
  const height = need && !dragged ? `min(${SHEET_MAX * 100}%, max(${share * 100}%, ${need}px))` : `${share * 100}%`
  const room = () => sheet.current?.parentElement?.getBoundingClientRect().height ?? 600
  const onPointerDown = (e: React.PointerEvent) => {
    if (!sheet.current || (e.pointerType === 'mouse' && e.button !== 0)) return
    drag.current = { y: e.clientY, h: sheet.current.getBoundingClientRect().height, moved: false }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dy = d.y - e.clientY
    if (!d.moved && Math.abs(dy) < 6) return
    d.moved = true
    setDragHeight(Math.min(Math.max(d.h + dy, 54), room() * SHEET_MAX))
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.moved) { setExpanded(!expanded); return }
    const h = Math.min(d.h + d.y - e.clientY, room() * SHEET_MAX)
    if (h < 120) setExpanded(false)
    else {
      const v = Math.max(h / room(), SHEET_MIN)
      setShare(v)
      setDragged(!!need)
      try { localStorage.setItem('MobileSheetHeight', String(Math.round(v * 1000) / 1000)) } catch { /* 存不了就只管这一次 */ }
      setExpanded(true)
    }
    setDragHeight(null)
  }
  const onPointerCancel = () => { drag.current = null; setDragHeight(null) }
  return (
    <div
      ref={sheet}
      data-tour="rightPanel"
      style={{
        flexShrink: 0, display: 'flex', flexDirection: 'column', background: 'var(--paper)',
        borderRadius: '22px 22px 0 0', marginTop: -6,
        height: dragHeight ?? (expanded ? height : 54), transition: dragHeight === null ? 'height .28s cubic-bezier(.2,.8,.2,1)' : 'none', overflow: 'hidden',
        boxShadow: '0 -8px 24px rgba(0,0,0,0.14)', position: 'relative', zIndex: 2,
      }}
    >
      <button
        // 点一下在 onPointerUp 里处理；键盘（Enter、空格）没有指针事件，detail 是 0
        onClick={(e) => { if (e.detail === 0) setExpanded(!expanded) }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}
        style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8, padding: '4px 18px 0', height: 52, flexShrink: 0, color: 'var(--ink)', width: '100%', textAlign: 'left', touchAction: 'none' }}
      >
        {/* 顶上一小条：提示可以拉起、收起 */}
        <span style={{ position: 'absolute', top: 6, left: '50%', width: 36, height: 4, marginLeft: -18, borderRadius: 2, background: 'var(--line)' }} />
        <span style={{ ...rounded(17, 800), lineHeight: 1.2 }}>{title}</span>
        <span style={{ ...rounded(13, 600), color: 'var(--muted)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.2 }}>{hint}</span>
        <span style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform .28s', display: 'flex', color: 'var(--muted)' }}>
          <SFIcon name="chevron.up" size={20} weight="bold" />
        </span>
      </button>
      {/* 内容一直挂着，收起来也不丢投票进度 */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '0 6px' }}>
        <div key={kind} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', animation: 'st-fade .3s ease-in-out' }}>
          {kind === 'setup' ? <ExtraSetup /> : kind === 'order' ? <OrderView /> : <VotingView />}
        </div>
      </div>
    </div>
  )
}

function TabBar({ onInfo }: { onInfo: () => void }) {
  const online = useHost((s) => !!s.code)
  const unread = useHost((s) => s.whispers.filter((w) => !w.readAt).length + s.groupAsks.length)
  const items: { icon: string; label: string; tour: string; onClick: () => void; badge?: number }[] = [
    { icon: 'info.circle', label: t('信息'), tour: 'mobile.info', onClick: onInfo },
    // 开着联机房间时“记事本”换成“私信”（带未读数）：私信里也能拼字、能全屏展示，不用记事本了
    online
      ? { icon: 'bubble.left.and.bubble.right', label: t('私信'), tour: 'mobile.whispers', onClick: openWhisperList, badge: unread }
      : { icon: 'rectangle.and.pencil.and.ellipsis', label: t('记事本'), tour: 'menu.notepad', onClick: () => setGame({ showNotepad: true }) },
    { icon: 'list.bullet.clipboard', label: t('记录'), tour: 'menu.log', onClick: () => setGame({ showConversation: true }) },
    { icon: 'sparkles', label: 'AI', tour: 'menu.ai', onClick: () => setGame({ showAIAdvisor: true }) },
  ]
  return (
    <div style={{
      display: 'flex', flexShrink: 0, background: 'var(--paper)', borderTop: '1px solid var(--line)',
      paddingBottom: 'env(safe-area-inset-bottom)', position: 'relative', zIndex: 3,
    }}>
      {items.map((it) => (
        <button
          key={it.label}
          data-tour={it.tour}
          onClick={it.onClick}
          style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '7px 0 6px', color: 'var(--ink)', position: 'relative' }}
        >
          <SFIcon name={it.icon} size={23} />
          {it.badge ? (
            <span style={{
              position: 'absolute', top: 3, left: '50%', marginLeft: 6, minWidth: 18, height: 18, padding: '0 5px', borderRadius: 9,
              background: '#d6452c', color: '#fff', ...rounded(11.5, 900), display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>{it.badge}</span>
          ) : null}
          <span style={{ ...rounded(11, 700), lineHeight: 1.2 }}>{it.label}</span>
        </button>
      ))}
    </div>
  )
}

export function MobileTown({ onExit }: { onExit: () => void }) {
  const gameState = useGame((s) => s.gameState)
  const overMenu = useUndo((s) => s.overMenu)
  const playName = useGame((s) => s.playName)
  const aliveCount = useGame((s) => s.aliveCount)
  const playerCount = useGame((s) => s.playerCount)
  const demo = useGame((s) => s.gameID === 'demo')
  const phase = useGame(townPhase)
  const night = gameState === 1 || gameState === 3
  const expanded = useMobileUI((s) => s.sheetExpanded)
  const info = useMobileUI((s) => s.info)
  const setExpanded = (v: boolean) => setMobileUI({ sheetExpanded: v })
  const setInfo = (v: boolean) => setMobileUI({ info: v })
  const seats = useRef<HTMLDivElement>(null)
  useFollowAwake(seats, demo)
  // 进小镇时：开局后流程面板拉起来，信息页关着
  useEffect(() => { setMobileUI({ sheetExpanded: useGame.getState().gameState !== 0, info: false }) }, [])

  // 入夜、天亮时把流程面板拉起来
  const prevState = useRef(gameState)
  useEffect(() => {
    if (prevState.current !== gameState) setMobileUI({ sheetExpanded: gameState !== 0 })
    prevState.current = gameState
  }, [gameState])

  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', width: '100%', height: '100%', paddingTop: 'env(safe-area-inset-top)' }}>
      {/* 顶栏：退出、剧本名和第几天、齿轮 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 6px 4px', flexShrink: 0, background: 'var(--mainbg)' }}>
        <IconButton icon="chevron.left" label={t('离开小镇')} onClick={onExit} tour="menu.exit" />
        <div style={{ flex: 1, minWidth: 0, textAlign: 'center', lineHeight: 1.2 }}>
          <div style={{ ...rounded(17, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{playName || t('说书人')}</div>
          <div style={{ ...rounded(13, 700), opacity: 0.6 }}>{phase}</div>
        </div>
        <IconButton icon="gearshape" label={t('更多')} onClick={() => setGame((s) => ({ showMenu: !s.showMenu }))} tour="menu.gear" />
      </div>

      {/* 状态条：昼夜切换、存活、计时 */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 6, margin: '0 12px 8px', padding: '6px 8px 6px 6px', flexShrink: 0,
        background: 'var(--paper)', borderRadius: 16,
      }}>
        <div style={{ display: 'flex', background: 'var(--panel2)', borderRadius: 12, padding: 3, flexShrink: 0 }}>
          <button
            data-tour="menu.moon" aria-label={t('入夜')} onClick={askGoNight}
            style={{ width: 40, height: 32, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', background: night ? 'var(--accent)' : 'transparent', color: night ? 'var(--accentInk)' : 'var(--muted)' }}
          ><SFIcon name={night ? 'moon.fill' : 'moon'} size={19} /></button>
          <button
            data-tour="menu.sun" aria-label={t('天亮')} onClick={askGoDay}
            style={{ width: 40, height: 32, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', background: gameState === 2 ? 'var(--accent)' : 'transparent', color: gameState === 2 ? 'var(--accentInk)' : 'var(--muted)' }}
          ><SFIcon name={gameState === 2 ? 'sun.min.fill' : 'sun.min'} size={19} /></button>
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.2 }}>
          <span style={{ ...rounded(10.5, 600), color: 'var(--muted)' }}>{t('存活')}</span>
          <span style={{ ...rounded(15, 800), fontVariantNumeric: 'tabular-nums' }}>{aliveCount}/{playerCount}</span>
        </div>
        <div data-tour="timer" style={{ flex: 3, minWidth: 0, display: 'flex', justifyContent: 'flex-end' }}><TimerView /></div>
      </div>

      <OfflineBar style={{ margin: '0 12px 8px' }} />

      {/* 卡片 */}
      <div
        ref={seats}
        className="scroll-hidden"
        style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '4px 10px 16px' }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <PlayersView numCols={2} forceGrid={demo} />
          {gameState === 0 ? <SetupButtons /> : null}
        </div>
      </div>

      <div style={{ position: 'relative', flexShrink: 0, height: 0, zIndex: overMenu ? 11 : 9 /* 齿轮面板是 10：在面板里加减人后盖在它上面，能直接点撤销；别的撤销条不挡面板 */ }}>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 14, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
          <div style={{ pointerEvents: 'auto' }}>{info ? null /* “信息”页盖着，撤销条在那一页自己的底下 */ : <UndoToast />}</div>
        </div>
      </div>

      <PhaseSheet expanded={expanded} setExpanded={setExpanded} />
      <TabBar onInfo={() => setInfo(true)} />
      {info ? <InfoPage onClose={() => setInfo(false)} /> : null}
    </div>
  )
}
