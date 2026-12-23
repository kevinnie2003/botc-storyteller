// 玩家页上的几条提示和计时：开通知、录音中、说书人开了新房间、账号那一行、倒计时（2026-12-21 从 PlayerApp.tsx 拆出来）
import { useState, useEffect } from 'react'
import { t } from '../i18n'
import { moveToRoom, syncPush, usePlayer } from '../net/player'
import { type PushState, pushState, askPermission } from '../net/push'
import { rounded, STSection, STChoice, mono } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { clockText } from '../ui/clockText'
import { useAccount, accountAvailable } from '../net/account'
import { AccountView } from './lazyParts'
import { talkWhoAll } from '../game/talkWho'
import { SeatPick } from './SeatPick'
import { setTalkWith, startTalk, stopTalk, talkAllowed, useTalk } from './talkRecorder'
import { showAlert } from '../ui/Alert'

/** 开通知：说书人找你时，就算切到别的 app 也会弹提醒 */
export function PushPrompt() {
  const [state, setState] = useState<PushState>(() => pushState())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem('RoomPushHint') === state } catch { return false } })
  // 在账号页里开了、或者在系统设置里改了：跟着更新
  useEffect(() => {
    const check = () => setState(pushState())
    window.addEventListener('push-state', check)
    document.addEventListener('visibilitychange', check)
    return () => { window.removeEventListener('push-state', check); document.removeEventListener('visibilitychange', check) }
  }, [])
  if (state === 'granted' || (hidden && state === 'unsupported')) return null
  const dismiss = () => {
    try { localStorage.setItem('RoomPushHint', state) } catch { /* 存不了就算了 */ }
    setHidden(true)
  }
  const enable = async () => {
    setBusy(true)
    setError('')
    const next = await askPermission()
    if (next === 'granted' && !(await syncPush())) setError(t('开启通知失败，请稍后再试'))
    // 关过的，浏览器多半不让网页再问，只能去系统设置里开
    if (next === 'denied') setError(t('浏览器不让网页再问，请在系统设置里为这个网页打开通知'))
    setBusy(false)
    setState(next)
  }
  const red: React.CSSProperties = { borderRadius: 14, background: 'var(--warningRed)', color: '#fff', flexShrink: 0 }
  // 关掉以后收成一行，一直留着：没开通知的人容易错过说书人找他。点了再展开
  if (hidden) {
    return (
      <button onClick={() => setHidden(false)} style={{ ...red, display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '9px 12px', textAlign: 'left' }}>
        <SFIcon name="bell.slash" size={18} weight="bold" />
        <span style={{ ...rounded(15, 800), flex: 1, minWidth: 0 }}>{t('通知未开启')}</span>
        <span style={rounded(15, 900)}>{t('去开启')}</span>
      </button>
    )
  }
  const text = state === 'ios-install'
    ? t('iPhone 要先添加到主屏幕才能收通知。在顶上的“账号”里离开座位，点 Safari 的分享按钮，选“添加到主屏幕”，再从主屏幕打开“三叉戟”重新进房间')
    : state === 'unsupported'
      ? t('夜里请一直开着这个页面，不然会错过说书人找你。')
      : t('锁屏、切到别的 app 时，说书人找你不会提醒，容易错过。')
  return (
    <div role="alert" style={{ ...red, display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <SFIcon name="bell.slash" size={24} weight="bold" />
        <div style={{ ...rounded(19, 900), flex: 1, minWidth: 0 }}>{state === 'unsupported' ? t('这个浏览器收不了通知') : t('通知未开启')}</div>
        <button aria-label={t('收起')} onClick={dismiss} style={{ width: 32, height: 32, margin: '-4px -6px -4px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'inherit' }}>
          <SFIcon name="xmark" size={18} weight="bold" />
        </button>
      </div>
      <div style={{ ...rounded(14.5, 700), lineHeight: 1.4 }}>{error || text}</div>
      {state === 'default' || state === 'denied' ? (
        <button disabled={busy} onClick={() => { void enable() }} style={{ ...rounded(17, 900), padding: '11px 0', borderRadius: 12, background: '#fff', color: 'var(--warningRed)', opacity: busy ? 0.6 : 1 }}>{t('开启通知')}</button>
      ) : null}
    </div>
  )
}
/**
 * 账号页里的“通知”：现在开没开（在系统设置里改了，切回来就更新），没开可以在这里开。
 * 玩家页没有设置页，和语言放在一起
 */
export function PushSettings() {
  const [state, setState] = useState<PushState>(() => pushState())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const check = () => setState(pushState())
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    // 浏览器支持的话，权限一变马上知道
    let status: PermissionStatus | null = null
    navigator.permissions?.query({ name: 'notifications' as PermissionName }).then((s) => { status = s; s.onchange = check }).catch(() => {})
    return () => {
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
      if (status) status.onchange = null
    }
  }, [])
  const enable = async () => {
    setBusy(true)
    setError('')
    const next = await askPermission()
    // 入座了就把订阅交给中转；还没入座的话，入座时会交
    if (next === 'granted' && usePlayer.getState().seat >= 0 && !(await syncPush())) setError(t('开启通知失败，请稍后再试'))
    if (next === 'denied') setError(t('浏览器不让网页再问，请在系统设置里为这个网页打开通知'))
    setBusy(false)
    setState(next)
    window.dispatchEvent(new Event('push-state'))
  }
  const hint = state === 'granted' ? t('已开启。切到别的 app 时，说书人找你、好友邀请你进房间都会弹通知。')
    : state === 'denied' ? t('已关闭。请在系统设置里为这个网页打开通知。')
    : state === 'ios-install' ? t('iPhone 要先点 Safari 的分享按钮，选“添加到主屏幕”，从主屏幕打开“三叉戟”才能收通知。')
    : state === 'unsupported' ? t('这个浏览器收不了通知。')
    : t('还没开启。开启后切到别的 app 时，说书人找你、好友邀请你进房间都会弹通知。')
  return (
    <STSection title={t('通知')}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ width: 10, height: 10, borderRadius: '50%', flexShrink: 0, background: state === 'granted' ? '#34c759' : state === 'default' ? '#ff9f0a' : '#ff3b30' }} />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={rounded(17, 800)}>{state === 'granted' ? t('通知已开启') : t('通知未开启')}</span>
          <span style={{ ...rounded(14, 600), color: 'color-mix(in srgb, currentColor 65%, transparent)', lineHeight: 1.4 }}>{hint}</span>
          {error ? <span style={{ ...rounded(14, 700), color: 'var(--warningRed)' }}>{error}</span> : null}
        </div>
        {state === 'default' || state === 'denied' ? (
          <STChoice selected disabled={busy} onClick={() => { void enable() }}><span style={rounded(16, 800)}>{t('开启')}</span></STChoice>
        ) : null}
      </div>
    </STSection>
  )
}
/**
 * 说书人为下一局开了新房间（2026-12-12 删掉沿用房间后加的）：顶上一条，点“进入”离开这里的座位、进新房间。
 * 没登录、看不到好友房间的人也能直接过去
 */
/** 说书人正在录音转文字：一直写着（加州录音要所有人知道，2026-12-20） */
export function RecordingNotice() {
  const on = usePlayer((s) => !!s.room?.recording)
  if (!on) return null
  return (
    <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px', borderRadius: 12, background: 'color-mix(in srgb, #d23a3a 12%, var(--paper))', color: '#d23a3a', flexShrink: 0, ...rounded(14, 800) }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#d23a3a', flexShrink: 0 }} />
      {t('说书人正在录音，会转成文字，结束后大家能看')}
    </div>
  )
}
/** 选和几号私聊：开始录之前、录着时点红条都能选。note 是录之前要看的说明 */
function TalkWith({ note }: { note?: string }) {
  const picked = useTalk((s) => s.with)
  return (
    <>
      <div style={{ ...rounded(16, 700), marginTop: 2 }}>{note ? t('和谁私聊？可以多选，不选也能录') : t('可以多选，中途有人来了、走了随时改')}</div>
      <SeatPick picked={picked} onChange={setTalkWith} min={68} storyteller />
      {note ? <div style={{ ...rounded(14), lineHeight: 1.45, color: 'color-mix(in srgb, currentColor 70%, transparent)', whiteSpace: 'pre-wrap', marginTop: 4 }}>{note}</div> : null}
    </>
  )
}
/** 录私聊：说书人开了“允许玩家录私聊”才有。没在录是一行灰的按钮，录着时是红条，写录了多久，带“停止” */
export function TalkBar() {
  const allowed = usePlayer((s) => talkAllowed(s.room) && s.seat >= 0)
  const { on, since, sent, busy, lost, with: withSeats } = useTalk()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [on])
  if (!on && !allowed) return null
  const RED = '#d23a3a'
  if (!on) {
    const ask = () => {
      setTalkWith([])
      showAlert({
        title: t('录私聊'),
        content: <TalkWith note={t('说书人和他允许看魔典的旁观马上能看，游戏结束后大家都能看。先跟一起聊的人说一声，录的时候别锁屏。')} />,
        buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('开始录音'), action: () => { void startTalk() } }],
      })
    }
    return (
      <button onClick={ask} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px 12px', borderRadius: 12, background: 'var(--panel2)', color: 'var(--ink)', flexShrink: 0, ...rounded(14, 800) }}>
        <SFIcon name="mic" size={15} />{t('录私聊')}
      </button>
    )
  }
  const s = Math.max(0, Math.floor((now - since) / 1000))
  return (
    <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 6px 6px 12px', borderRadius: 12, background: `color-mix(in srgb, ${RED} 12%, var(--paper))`, flexShrink: 0 }}>
      <span className="rec-dot" style={{ width: 9, height: 9, borderRadius: '50%', background: RED, flexShrink: 0 }} />
      <button onClick={() => showAlert({ title: t('和谁私聊'), content: <TalkWith /> })} style={{ flex: 1, minWidth: 0, lineHeight: 1.25, textAlign: 'left', color: 'var(--ink)' }}>
        <div style={{ ...rounded(14, 800), color: RED }}>{t('正在录私聊')} {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</div>
        <div style={{ ...rounded(13, 700), display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{withSeats.length ? t('和 {who}', { who: talkWhoAll(withSeats) }) : t('选和谁私聊')}</span>
          <SFIcon name="pencil" size={12} />
          <span style={{ ...rounded(12, 600), color: 'color-mix(in srgb, var(--ink) 60%, transparent)', marginLeft: 4, whiteSpace: 'nowrap', flexShrink: 0 }}>{busy ? t('正在上传') : t('已传 {n} 段', { n: sent })}</span>
        </div>
        {lost ? <div style={{ ...rounded(12, 700), color: RED }}>{t('{n} 段没发出去', { n: lost })}</div> : null}
      </button>
      <button onClick={stopTalk} style={{ ...rounded(14, 800), height: 32, padding: '0 14px', borderRadius: 16, background: 'var(--panel2)', color: RED }}>{t('停止')}</button>
    </div>
  )
}

export function NextRoomBar() {
  const next = usePlayer((s) => s.room?.nextRoom)
  if (!next) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 16, background: 'var(--ink)', color: 'var(--paper)', flexShrink: 0 }}>
      <span style={{ ...rounded(16, 800), flex: 1, minWidth: 0 }}>{t('说书人开了新房间 {code}', { code: next })}</span>
      <button onClick={() => moveToRoom(next)} style={{ ...rounded(15, 900), padding: '8px 16px', borderRadius: 999, background: 'var(--paper)', color: 'var(--ink)', flexShrink: 0 }}>{t('进入')}</button>
    </div>
  )
}
export function StatusDot() {
  const status = usePlayer((s) => s.status)
  const hostOnline = usePlayer((s) => s.room?.hostOnline ?? false)
  const ok = status === 'online'
  const label = !ok ? (status === 'connecting' ? t('连接中') : t('断线重连中')) : hostOnline ? t('已连接') : t('说书人不在线')
  return (
    <span role="status" aria-label={label} title={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, ...rounded(13, 700), opacity: 0.8, whiteSpace: 'nowrap' }}>
      <span style={{ width: 9, height: 9, borderRadius: '50%', flexShrink: 0, background: ok && hostOnline ? '#34c759' : ok ? '#ff9f0a' : '#ff3b30' }} />
      {/* 连上了只留绿点，省地方；有问题才写字 */}
      {ok && hostOnline ? null : <span>{label}</span>}
    </span>
  )
}
/** 账号那一行：登录了就说战绩记到哪，没登录就给个登录按钮；点开是账号页（战绩在里面） */
export function AccountLine({ when }: { when: 'seat' | 'end' }) {
  const user = useAccount((s) => s.user)
  const linked = usePlayer((s) => s.accountName)
  const [open, setOpen] = useState(false)
  if (!accountAvailable()) return null
  // 结算页没登录：做成一张显眼的卡片，不然玩家常常没注意到，这局就没记上（结束后才登录也能补记）
  if (!user && when === 'end') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0, padding: '12px 14px', borderRadius: 18, border: '1px solid var(--line)', background: 'var(--paper)' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={rounded(17, 900)}>{t('这局还没记进战绩')}</span>
          <span style={{ ...rounded(14, 600), color: 'color-mix(in srgb, currentColor 70%, transparent)' }}>{t('现在登录，就能记下这局的角色、输赢和成就')}</span>
        </div>
        <button onClick={() => setOpen(true)} style={{ ...rounded(16, 900), padding: '10px 18px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)', flexShrink: 0 }}>
          {t('登录')}
        </button>
        <AccountView open={open} onClose={() => setOpen(false)} />
      </div>
    )
  }
  const text = !user
    ? t('登录账号，可以记下每局的角色和输赢')
    : when === 'end' ? (linked ? t('这局已记进 {name} 的战绩', { name: linked }) : t('已登录 {name}', { name: user.username }))
    : when === 'seat' ? t('已登录 {name}，入座后会记战绩', { name: user.username }) : t('已登录 {name}', { name: user.username })
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
      <span style={{ ...rounded(14, 600), color: 'color-mix(in srgb, currentColor 70%, transparent)', flex: 1, minWidth: 0 }}>{text}</span>
      <button onClick={() => setOpen(true)} style={{ ...rounded(14, 800), padding: '6px 12px', borderRadius: 999, border: '1px solid var(--line)', flexShrink: 0 }}>
        {user ? t('我的战绩') : t('登录')}
      </button>
      <AccountView open={open} onClose={() => setOpen(false)} />
    </div>
  )
}
/** 说书人开着倒计时（走着，或者停在中途、到点了）时剩几秒；没开倒计时、还没开始走的是 null */
export function useCountdown(): { left: number; total: number; running: boolean } | null {
  const timer = usePlayer((s) => s.room?.timer)
  const offset = usePlayer((s) => s.clockOffset)
  const [now, setNow] = useState(() => Date.now())
  const on = !!timer && timer.countdown > 0
  useEffect(() => {
    if (!on) return
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [on])
  if (!timer || !on) return null
  const value = timer.timerElapsed + (timer.running ? Math.floor((now + offset - timer.timerAt) / 1000) : 0)
  if (!timer.running && value <= 0) return null
  return { left: Math.max(0, timer.countdown - value), total: timer.countdown, running: timer.running }
}
/** 白天限时讨论这类：倒计时在页面中间大字显示，最后 30 秒变红，到点了写“时间到” */
export function BigCountdown({ left, total, running }: { left: number; total: number; running: boolean }) {
  const up = left <= 0
  const urgent = !up && left <= Math.min(30, total / 4)
  const color = up || urgent ? 'var(--warningRed)' : 'var(--ink)'
  const mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, '0')
  return (
    <div role="timer" aria-live="off" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, textAlign: 'center', color }}>
      <div style={{ ...rounded(18, 800), color: 'color-mix(in srgb, currentColor 65%, transparent)' }}>
        {running || up ? t('倒计时') : t('倒计时已暂停')}
      </div>
      <div style={{ ...mono(up ? 64 : 88, 800), lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
        {up ? t('时间到') : `${mm}:${ss}`}
      </div>
      <div style={{ width: 'min(260px, 70%)', height: 8, borderRadius: 4, background: 'color-mix(in srgb, currentColor 15%, transparent)', overflow: 'hidden' }}>
        <div style={{ width: `${(left / total) * 100}%`, height: '100%', background: 'currentColor', transition: 'width 0.25s linear' }} />
      </div>
    </div>
  )
}
/** 说书人那边的计时：本局时长、白天/夜晚时长、计时器（正计时或倒计时），每秒自己走 */
export function TimerBar() {
  const timer = usePlayer((s) => s.room?.timer)
  const offset = usePlayer((s) => s.clockOffset)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])
  if (!timer) return null
  const server = now + offset
  const value = timer.timerElapsed + (timer.running ? Math.floor((server - timer.timerAt) / 1000) : 0)
  const countdown = timer.countdown > 0
  const shown = countdown ? Math.max(0, timer.countdown - value) : value
  const timeUp = countdown && value >= timer.countdown
  const cell = (label: string, text: string, alert = false) => (
    <div style={{
      flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '4px 0', borderRadius: 10,
      background: alert ? 'var(--demon)' : 'transparent', color: alert ? '#fff' : 'var(--ink)',
    }}>
      <span style={{ ...rounded(12, 700), color: 'color-mix(in srgb, currentColor 65%, transparent)' }}>{label}</span>
      <span style={{ ...mono(16, 700), lineHeight: 1.2 }}>{text}</span>
    </div>
  )
  return (
    <div style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 14, background: 'var(--panel2)', flexShrink: 0 }}>
      {cell(t('本局'), clockText((server - timer.gameStart) / 1000))}
      {cell(timer.night ? t('夜晚') : t('白天'), clockText((server - timer.phaseStart) / 1000))}
      {cell(countdown ? t('倒计时') : t('计时器'), clockText(shown), timeUp && now % 2000 < 1000)}
    </div>
  )
}
