// 顶栏（手机是状态条）上的一行时间：本局多久、这个白天或夜晚多久、计时器（可以倒计时）。
// 点计时器弹出按钮（TimerPanel）；倒计时到了会闪，点一下归零。计时的状态在 timer.ts
import { useEffect, useRef, useState } from 'react'
import { game, useGame } from '../game/store'
import { adoptGame, bumpTimer, phaseChanged, resetTimer, timerClock, timerElapsedNow, timerState, toggleTimer, useTimerVersion } from './timer'
import { settings, useSettings } from '../settings/store'
import { TimerPanel } from './TimerPanel'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

/** 不到一小时写分秒（23:05），超过一小时写 1:02:05 */
function clockText(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(total / 3600)
  const ms = `${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`
  return h > 0 ? `${h}:${ms}` : ms
}

/** 每秒刷新一次的“现在” */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

export function TimerView() {
  const gameState = useGame((s) => s.gameState)
  const countdown = useSettings((s) => s.countdownSeconds)
  useTimerVersion((s) => s.v)
  const now = useNow()
  const [open, setOpen] = useState(false)

  // 打开这一局：接着本机存下的计时，或者按存档里的时间算
  useEffect(() => { adoptGame(game(), settings().countdownSeconds) }, [])
  // 入夜、天亮：这个阶段重新计时（打开时的那个阶段不算换）
  const shownPhase = useRef(gameState)
  useEffect(() => {
    if (shownPhase.current === gameState) return
    shownPhase.current = gameState
    phaseChanged(gameState)
  }, [gameState])

  const elapsed = timerElapsedNow(now)
  // 倒计时走完：停在 0
  const timeUp = countdown > 0 && elapsed >= countdown
  useEffect(() => {
    if (timeUp && !timerState.timerStopped) {
      timerState.previousTimerElapsed = countdown
      timerState.timerStopped = true
      bumpTimer()
    }
  }, [timeUp, countdown])
  const shown = countdown > 0 ? Math.max(0, countdown - elapsed) : elapsed
  // 时间到了闪一闪（结束游戏后不闪）
  const flash = timeUp && !timerState.endedAt && Math.floor(now / 1000) % 2 === 0

  const clock = timerClock(now)
  const night = gameState === 1 || gameState === 3
  const phaseStart = night ? timerState.nightTimeStart : timerState.dayTimeStart
  const ended = !!timerState.endedAt

  const tap = () => {
    if (ended || gameState === 0) return
    if (timeUp) resetTimer()
    else setOpen(true)
  }

  const label: React.CSSProperties = { ...rounded(10.5, 600), color: 'var(--muted)', lineHeight: 1.2 }
  const numBase: React.CSSProperties = { ...rounded(15, 800), fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }
  // 超过一小时多了一段（1:02:05），手机上三格挤不下，字小一号
  const num = (text: string): React.CSSProperties => (text.length > 5 ? { ...numBase, fontSize: 13 } : numBase)
  const gameText = clockText((clock - timerState.gameStartTime) / 1000)
  const phaseText = gameState === 0 ? '00:00' : clockText((clock - phaseStart) / 1000)
  const timerText = gameState === 0 ? '00:00' : clockText(shown)
  // 按内容分宽度（不平均分）：超过一小时的时间比计时器宽
  const cell: React.CSSProperties = { flex: '1 0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center' }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, width: '100%' }}>
      {gameState !== 0 ? (
        <div style={cell}>
          <span style={label}>{t('本局')}</span>
          <span style={num(gameText)}>{gameText}</span>
        </div>
      ) : null}
      <div style={cell}>
        <span style={label}>{night ? t('夜晚') : gameState === 2 ? t('白天') : t('游戏')}</span>
        <span style={num(phaseText)}>{phaseText}</span>
      </div>
      {open ? (
        <TimerPanel
          value={clockText(shown)} running={!timerState.timerStopped} started={elapsed > 0} countdown={countdown}
          onRun={() => toggleTimer()}
          onClear={() => resetTimer()}
          onCountdown={(seconds) => { settings().set('countdownSeconds', seconds); resetTimer(useGame.getState().gameState !== 0) }}
          onCountUp={() => { settings().set('countdownSeconds', 0); resetTimer() }}
          onClose={() => setOpen(false)}
        />
      ) : null}
      <button
        aria-label={t('计时器')}
        onClick={tap}
        style={{ ...cell, flex: '1.2 1 auto', minWidth: 0, color: 'var(--ink)', cursor: ended ? 'default' : 'pointer', padding: '2px 4px', borderRadius: 9, background: 'var(--panel2)' }}
      >
        <span style={label}>{countdown > 0 ? t('倒计时') : t('计时器')}</span>
        <span style={{
          ...num(timerText), borderRadius: 4, padding: '0 2px',
          color: flash ? '#fff' : 'var(--ink)', background: flash ? 'var(--demon)' : 'transparent',
        }}>{timerText}</span>
      </button>
    </div>
  )
}
