// 说书人联机（玩家端）：输入房间号、选座位，夜里看手机收说书人的信息、选人回传
import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { chatStamps, chatTimeText } from '../online/gameTime'
import { PhaseDivider } from '../online/PhaseDivider'
import { ThumbsDown, ThumbsUp } from 'lucide-react'
import { CODE_LENGTH, normalizeCode, type FriendInfo, type GrimoireInfo, type GroupInfo, type GrimoireReminder, type RoomMessage, type ScriptCharacter, type WatchMessage } from '../net/protocol'
import { ackMessage, askGroup, changeSeat, clearGroupAsk, seenMessage, claimSeat, joinRoom, leaveRoom, moveToRoom, rateHost, replyMessage, respondMessage, savedPlayerRoom, savedWatching, sayInGroup, sayToWatchers, sendAchievements, sendWhisper, stopWatching, syncAccountPush, syncPush, usePlayer, voteMvp, watchRoom } from '../net/player'
import { ConfirmButton, MvpCard } from '../online/MvpCard'
import { CHOOSE_TEAMS, chooseResult, chooseTeamLabel, chooseWhat, isTextChoose } from '../net/choose'
import { relayURL } from '../net/relay'
import { accountAvailable, fetchFriends, useAccount } from '../net/account'
import { AccentButton, HomeCard, HomeCardTitle, HomeHeader, HomePage, HomeRow, HomeRows } from '../ui/HomeKit'
import { AccountChip, useLoginHint } from '../account/AccountCard'
import { takeFriendLink } from '../account/friendLink'
import { takeReviewLink, YearReviewHost } from '../account/yearReviewOpen'
import { askPermission, pushState, type PushState } from '../net/push'
import { CachedImage } from '../ui/CachedImage'
import { CompactSeatCard, ReminderChipView, secondaryColor } from '../town/SeatCardView'
import { teamIdColor, inkOf } from '../game/teams'
import { preloadIcon } from '../ui/iconThumb'
import { autoClearNotes, autoLock, noteEdited, setRoleLocked, useNotesEpoch, useRoleLock } from './roleLock'
import { SFIcon } from '../ui/SFIcon'
import { mono, rounded, STChoice, STSection } from '../ui/kit'
import { Confetti } from '../ui/Confetti'
import { PlainTextArea } from '../ui/PlainTextArea'
import { AlertHost, showAlert } from '../ui/Alert'
import { UpdateBanner } from '../ui/UpdateBanner'
import { LazyAvatar } from '../account/LazyAvatar'
import { makeCharacter, type Team } from '../game/types'
import type { LayoutData } from '../overlays/AllCharacterInfos'
import { phaseText } from '../game/phase'
import { deathCauseText, PhaseBanner } from './PhaseBanner'
import { defaultSetup } from '../game/defaultSetup'
import { isEnglish, t } from '../i18n'

const teamColor: Record<string, string> = {
  townsfolk: 'var(--townsfolk)', outsider: 'var(--outsider)', minion: 'var(--minion)', demon: 'var(--demon)',
  traveler: 'var(--traveler)', fabled: 'var(--fabled)',
}
const teamName: Record<string, string> = {
  townsfolk: t('镇民'), outsider: t('外来者'), minion: t('爪牙'), demon: t('恶魔'), traveler: t('旅行者'), fabled: t('传奇角色'),
}

const page: React.CSSProperties = {
  position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: 'var(--mainbg)', color: 'var(--ink)',
  paddingTop: 'max(14px, env(safe-area-inset-top))', paddingBottom: 'max(14px, env(safe-area-inset-bottom))',
  paddingLeft: 16, paddingRight: 16,
}
const bigButton = (filled = true, disabled = false): React.CSSProperties => ({
  ...rounded(19, 900), width: '100%', padding: '15px 0', borderRadius: 16, textAlign: 'center',
  background: filled ? 'var(--ink)' : 'var(--panel2)', color: filled ? 'var(--paper)' : 'var(--ink)',
  border: '1px solid var(--line)', opacity: disabled ? 0.35 : 1, flexShrink: 0,
})
/** 说书人现在会发的几种（以前的“全员同步”“手机投票”不再显示） */
const KINDS: string[] = ['text', 'choose', 'role', 'ask', 'grimoire']
const shownKind = (m: RoomMessage) => KINDS.includes(m.kind)
/** 说书人发来的阶段名是中文数据（game/phase.ts 的 phaseLabel），显示时用 phaseText */
const SETUP_PHASE = '配版' // i18n-ignore 阶段名是数据

/** 座位页顶上那排按钮：图标加字 */
const tabButton: React.CSSProperties = {
  flex: 1, minWidth: 0, height: 38, borderRadius: 12, border: '1px solid var(--line)', color: 'var(--ink)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, ...rounded(14, 800), whiteSpace: 'nowrap', overflow: 'hidden',
}
const headerButton: React.CSSProperties = {
  width: 36, height: 36, borderRadius: '50%', border: '1px solid var(--line)', color: 'var(--ink)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
}

const field: React.CSSProperties = {
  ...rounded(17, 700), width: '100%', padding: '12px 14px', borderRadius: 14, border: '1px solid var(--line)',
  background: 'var(--paper)', color: 'var(--ink)', outline: 'none',
}

/** 屏幕保持常亮：入座以后一直开着，切回来时再要一次 */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let alive = true
    const request = async () => {
      if (document.visibilityState !== 'visible') return
      try { lock = await navigator.wakeLock.request('screen') } catch { /* 不支持或者没允许 */ }
      if (!alive) lock?.release().catch(() => {})
    }
    void request()
    document.addEventListener('visibilitychange', request)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', request)
      lock?.release().catch(() => {})
    }
  }, [on])
}

/** 夜里变深色，和魔典一样 */
function useNightTheme(night: boolean) {
  useEffect(() => {
    document.documentElement.dataset.theme = night ? 'dark' : 'light'
  }, [night])
}

// 用到时才下载的部分（玩家页打开时只下载入座、收信息要用的）：账号页和战绩、结算页的复盘、全部角色能力。
// 入座后趁手机闲着先把结算要用的下载好（prefetchEnd），游戏结束时不用等
const loadAccount = () => import('../account/AccountView')
const loadStats = () => import('../account/StatsView')
const loadFinal = () => import('../ai/FinalReview')
const loadCharacterInfos = () => import('../overlays/AllCharacterInfos')
const loadPerf = () => import('../online/PerfCard')
const loadSpectator = () => import('./SpectatorStory')
const AccountViewLazy = lazy(() => loadAccount().then((m) => ({ default: m.AccountView })))
const EndAchievements = lazy(() => loadStats().then((m) => ({ default: m.EndAchievements })))
const FinalReview = lazy(() => loadFinal().then((m) => ({ default: m.FinalReview })))
/** 说书人没生成 AI 复盘时玩家用自己的 AI 生成：点开“AI 复盘”那一页才下载 */
const PlayerRecapMaker = lazy(() => import('../ai/PlayerRecap').then((m) => ({ default: m.PlayerRecapMaker })))
const PerfFromFinal = lazy(() => loadPerf().then((m) => ({ default: m.PerfFromFinal })))
const PerfCard = lazy(() => loadPerf().then((m) => ({ default: m.PerfCard })))
const SpectatorOrder = lazy(() => loadSpectator().then((m) => ({ default: m.SpectatorOrder })))
const SpectatorLog = lazy(() => loadSpectator().then((m) => ({ default: m.SpectatorLog })))
const CharacterInfosPage = lazy(() => loadCharacterInfos().then((m) => ({ default: m.CharacterInfosPage })))
const SeatNotes = lazy(() => import('./SeatNotes').then((m) => ({ default: m.SeatNotes })))

let prefetched = false
function prefetchEnd() {
  if (prefetched) return
  prefetched = true
  const run = () => { void loadFinal().catch(() => {}); void loadStats().catch(() => {}); void loadPerf().catch(() => {}) }
  // 等几秒，别和刚入座时的连接、收件箱抢网速
  setTimeout(() => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 8000 })
    else run()
  }, 5000)
}

/** 账号页：第一次打开时才下载，下载好以后一直挂着（关上时有动画） */
function AccountView(props: React.ComponentProps<typeof AccountViewLazy>) {
  const [used, setUsed] = useState(props.open)
  useEffect(() => { if (props.open) setUsed(true) }, [props.open])
  // 坐在房间里（或在旁观）：好友列表里能邀请不在房间的好友进来
  const inviteCode = usePlayer((s) => (s.code && (s.seat >= 0 || s.watching) ? s.code : undefined))
  if (!used && !props.open) return null
  return <Suspense fallback={null}><AccountViewLazy {...props} settings={<PushSettings />} inviteCode={inviteCode} onJoin={(code) => { props.onClose(); joinFriendRoom(code) }} /></Suspense>
}

/** 好友列表里点“进房间”：坐在别的房间里的先问一下 */
function joinFriendRoom(code: string) {
  const s = usePlayer.getState()
  if (s.code === code) return
  if (s.code && (s.seat >= 0 || s.watching)) {
    showAlert({
      title: t('进房间 {code}？', { code }),
      message: t('会离开现在的房间。'),
      buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('进房间'), action: () => joinRoom(code) }],
    })
    return
  }
  joinRoom(code)
}

/**
 * 账号页里的“通知”：现在开没开（在系统设置里改了，切回来就更新），没开可以在这里开。
 * 玩家页没有设置页，和语言放在一起
 */
function PushSettings() {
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
    if (next === 'granted' && usePlayer.getState().seat >= 0 && !(await syncPush())) setError(t('没开成，等一下再试'))
    if (next === 'denied') setError(t('浏览器不让网页再问，请在系统设置里为这个网页打开通知'))
    setBusy(false)
    setState(next)
    window.dispatchEvent(new Event('push-state'))
  }
  const hint = state === 'granted' ? t('已开启。切到别的 app 时，说书人找你、好友邀请你进房间都会弹通知。')
    : state === 'denied' ? t('已关闭。要在系统设置里为这个网页打开通知，回来后这里会更新。')
    : state === 'ios-install' ? t('iPhone 要先点 Safari 的分享按钮，选“添加到主屏幕”，从主屏幕打开才能收通知。')
    : state === 'unsupported' ? t('这个浏览器收不了通知。')
    : t('还没开启。开启后切到别的 app 时，说书人找你、好友邀请你进房间都会提醒。')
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

export function PlayerApp() {
  const code = usePlayer((s) => s.code)
  const seat = usePlayer((s) => s.seat)
  const watching = usePlayer((s) => s.watching)
  const night = usePlayer((s) => !!s.room?.night && (s.seat >= 0 || s.watching))
  useNightTheme(night)
  useWakeLock(seat >= 0 || watching)
  useEffect(() => { if (seat >= 0 || watching) prefetchEnd() }, [seat, watching])

  // 打开时：网址里带了房间号（带房间号的链接、好友邀请的通知）就进那个房间，否则回到上次的房间。
  // 还坐在别的房间里的先回那个房间、问一下，免得误点通知就丢了座位
  useEffect(() => {
    const url = new URL(location.href)
    const fromURL = normalizeCode(url.searchParams.get('room') ?? '')
    // 用过就从网址里去掉，免得离开那个房间后一刷新又进去了
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room')
      history.replaceState(history.state, '', url.href)
    }
    const saved = savedPlayerRoom()
    if (fromURL.length === CODE_LENGTH && saved && saved !== fromURL) {
      joinRoom(saved)
      showAlert({
        title: t('进房间 {code}？', { code: fromURL }),
        message: savedWatching() ? t('会离开现在的房间。') : t('你还坐在房间 {code} 里，进新房间会离开那个座位。', { code: saved }),
        buttons: [{ label: t('留在 {code}', { code: saved }), role: 'cancel' }, { label: t('进房间'), action: () => joinRoom(fromURL) }],
      })
    } else {
      const target = fromURL.length === CODE_LENGTH ? fromURL : saved
      if (target) joinRoom(target)
    }
    // 打开的是别人的好友链接：问要不要加
    takeFriendLink()
    // 年度总结的推送通知点开的：打开年度总结
    takeReviewLink()
    // 开着通知、登录着：把这台手机存到账号上，好友邀请时能推过来
    void syncAccountPush()
  }, [])

  return (
    <>
      {!code ? <JoinScreen /> : seat >= 0 ? <SeatedScreen /> : watching ? <WatchScreen /> : <SeatScreen />}
      {code && (seat >= 0 || watching) ? <PhaseBanner /> : null}
      <YearReviewHost />
      <AlertHost />
      <UpdateBanner />
    </>
  )
}

// ——— 输入房间号 ———
function JoinScreen() {
  const error = usePlayer((s) => s.error)
  const [text, setText] = useState('')
  // 中文输入法拼字时先不整理（整理了会把拼音来回写，好几个字母一下子填满），选完字再整理
  const [composing, setComposing] = useState(false)
  const value = normalizeCode(text)
  const ready = !composing && value.length === CODE_LENGTH
  const noRelay = !relayURL()
  const [account, setAccount] = useState(false)
  const loginHint = useLoginHint(false)
  return (
    <HomePage>
      <HomeHeader player title={t('说书人联机')} right={<AccountChip onOpen={() => setAccount(true)} />} />
      <HomeCard style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={rounded(17, 900)}>{t('加入房间')}</span>
          <span style={{ ...rounded(13, 600), color: 'var(--muted)' }}>{t('房间号问说书人要，夜里用手机收说书人的信息')}</span>
        </div>
        <input
          value={composing ? text : value}
          onChange={(e) => setText(e.target.value)}
          onCompositionStart={() => { setText(value); setComposing(true) }}
          onCompositionEnd={(e) => { setComposing(false); setText(e.currentTarget.value) }}
          onKeyDown={(e) => { if (e.key === 'Enter' && ready && !e.nativeEvent.isComposing) joinRoom(value) }}
          placeholder={t('4位房间号')}
          autoCapitalize="characters"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          inputMode="text"
          className="room-code-input"
          style={{
            ...mono(30, 900), width: '100%', height: 62, borderRadius: 13, border: 'none', outline: 'none',
            background: 'var(--panel2)', color: 'var(--ink)', textAlign: 'center', letterSpacing: 10, padding: 0,
          }}
        />
        {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
        {noRelay ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{t('联机服务未配置，暂时无法使用')}</div> : null}
        <AccentButton disabled={!ready} onClick={() => joinRoom(value)} style={{ ...rounded(17, 900), height: 50, borderRadius: 14 }}>{t('进入房间')}</AccentButton>
      </HomeCard>
      <FriendRooms />
      {pushState() === 'ios-install' ? (
        <div style={{ ...rounded(13, 600), color: 'var(--muted)', lineHeight: 1.45, padding: '0 4px', flexShrink: 0 }}>
          {t('iPhone 想在别的 app 里也收到说书人的提醒：先点 Safari 的分享按钮，选“添加到主屏幕”，再从主屏幕打开说书人联机加入房间')}
        </div>
      ) : null}
      {loginHint ? (
        <HomeRows><HomeRow first icon="person.crop.circle" title={t('登录')} sub={loginHint} onClick={() => setAccount(true)} /></HomeRows>
      ) : null}
      {/* 说书人走错了地方：带他去魔典 */}
      <button onClick={() => { location.href = import.meta.env.BASE_URL }} style={{
        ...rounded(14, 700), marginTop: 'auto', padding: '10px 0 6px', color: 'var(--muted)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, flexShrink: 0,
      }}>
        <SFIcon name="rectangle.and.pencil.and.ellipsis" size={17} />{t('我是说书人，打开魔典')}
      </button>
      <AccountView open={account} onClose={() => setAccount(false)} />
    </HomePage>
  )
}

/**
 * 进房间页：登录了的话列出好友现在在的房间（按房间合在一起，说书人写在前面），点一下就进，不用问房间号。
 * 回到前台时重新取
 */
function FriendRooms() {
  const token = useAccount((s) => s.token)
  const [list, setList] = useState<FriendInfo[]>([])
  useEffect(() => {
    if (!token) { setList([]); return }
    let alive = true
    const load = () => { fetchFriends().then((l) => { if (alive) setList(l) }).catch(() => {}) }
    load()
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    // 停在这页等朋友开房间：前台时每 20 秒再看一次
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load() }, 20_000)
    return () => { alive = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [token])
  const rooms = new Map<string, { host: FriendInfo[]; players: FriendInfo[]; at: number }>()
  for (const f of list) {
    if (!f.room) continue
    const r = rooms.get(f.room.code) ?? { host: [], players: [], at: 0 }
    ;(f.room.role === 'host' ? r.host : r.players).push(f)
    r.at = Math.max(r.at, f.room.at)
    rooms.set(f.room.code, r)
  }
  if (!rooms.size) return null
  // 最近有人进出的房间放前面
  const sorted = [...rooms.entries()].sort((a, b) => b[1].at - a[1].at).slice(0, 5)
  return (
    <HomeCard style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <HomeCardTitle title={t('好友在的房间')} />
      {sorted.map(([code, r]) => {
        const people = [...r.host, ...r.players]
        const names = people.map((f) => f.name).join(t('、'))
        return (
          <button key={code} onClick={() => joinRoom(code)} style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 10px 10px 12px', borderRadius: 14, textAlign: 'left',
            background: 'var(--panel2)', color: 'var(--ink)',
          }}>
            <span style={{ display: 'flex', flexShrink: 0 }}>
              {people.slice(0, 3).map((f, i) => (
                <span key={f.id} style={{ marginLeft: i ? -10 : 0, borderRadius: '50%', boxShadow: '0 0 0 2px var(--panel2)', display: 'flex' }}>
                  <LazyAvatar avatar={f.avatar} name={f.name} size={30} />
                </span>
              ))}
            </span>
            <span style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
              <span style={{ ...mono(17, 900), display: 'block', letterSpacing: 2 }}>{code}</span>
              <span style={{ ...rounded(13, 600), display: 'block', color: 'color-mix(in srgb, currentColor 65%, transparent)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {r.host.length && !r.players.length ? t('{names} 当说书人', { names }) : r.host.length ? t('{host} 当说书人，{names} 在里面', { host: r.host.map((f) => f.name).join(t('、')), names: r.players.map((f) => f.name).join(t('、')) }) : t('{names} 在里面', { names })}
              </span>
            </span>
            <span style={{ ...rounded(14, 900), padding: '7px 13px', borderRadius: 10, background: 'var(--ink)', color: 'var(--paper)', flexShrink: 0 }}>{t('进房间')}</span>
          </button>
        )
      })}
    </HomeCard>
  )
}

/** 账号那一行：登录了就说战绩记到哪，没登录就给个登录按钮；点开是账号页（战绩在里面） */
function AccountLine({ when }: { when: 'seat' | 'end' }) {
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

function StatusDot() {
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

// ——— 选座位 ———
function SeatScreen() {
  const code = usePlayer((s) => s.code)
  const room = usePlayer((s) => s.room)
  const error = usePlayer((s) => s.error)
  const lastSeat = usePlayer((s) => s.lastSeat)
  const [name, setName] = useState(() => { try { return localStorage.getItem('RoomPlayerName') ?? '' } catch { return '' } })
  const named = name.trim() !== ''
  const pick = (i: number, share = false) => {
    if (!named) return
    try { localStorage.setItem('RoomPlayerName', name) } catch { /* 存不了就算了 */ }
    claimSeat(i, name.trim(), share)
  }
  // 说书人允许两个人坐同一个座位：坐着一个人的座位也能点，先问一句
  const askShare = (i: number, who: string) => showAlert({
    title: t('和 {who} 一起坐 {n} 号？', { who, n: i + 1 }),
    message: t('你们两个人玩同一个角色，两个人的手机都收到这个座位的信息，谁回都算。'),
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('一起坐'), action: () => pick(i, true) }],
  })
  return (
    <div className="dot-bg" style={{ ...page, gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1 }}>
          <div style={rounded(22, 900)}>{t('房间 {code}', { code })}</div>
          <StatusDot />
        </div>
        <button onClick={() => leaveRoom()} style={{ ...rounded(15, 800), padding: '8px 14px', borderRadius: 999, border: '1px solid var(--line)' }}>{t('退出房间')}</button>
      </div>
      {!room ? (
        <div style={{ ...rounded(16, 600), opacity: 0.7, textAlign: 'center', marginTop: 40 }}>{t('正在进入房间…')}</div>
      ) : (
        <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={rounded(17, 800)}>{t('你的昵称（必填）')}</div>
            <PlainTextArea singleLine value={name} onChange={setName} maxLength={12} enterKeyHint="done" onEnter={() => (document.activeElement as HTMLElement | null)?.blur?.()} placeholder={t('大家都认得的名字')} style={field} />
            <div style={{ ...rounded(14, 600), opacity: 0.6 }}>{t('其他玩家选人时会看到“几号 · 昵称”')}</div>
          </div>
          {/* 新的一局重新选座位：上一局的座位还空着，一键坐回去 */}
          {lastSeat >= 0 && lastSeat < room.seats.length && !room.seats[lastSeat].taken ? (
            <button style={bigButton(true, !named)} disabled={!named} onClick={() => pick(lastSeat)}>{t('坐回 {n} 号', { n: lastSeat + 1 })}</button>
          ) : null}
          <AccountLine when="seat" />
          <div style={rounded(17, 800)}>{named ? t('点你坐的座位号') : t('先填昵称，再点座位号')}</div>
          {room.shareSeats ? <div style={{ ...rounded(14, 600), opacity: 0.6, marginTop: -8 }}>{t('说书人允许两个人坐同一个座位：虚线框的座位坐着一个人，点了可以和他一起坐。')}</div> : null}
          {room.seats.length === 0 ? (
            <div style={{ ...rounded(15, 600), opacity: 0.7 }}>{t('说书人还没定人数，请稍等')}</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 10 }}>
              {room.seats.map((s, i) => {
                // 昵称和你一样、那台手机又不在线：是你自己的座位，可以坐回去（比如从 Safari 换到主屏幕）。
                // 两个人坐一起时看不出谁在线，昵称对上就让点，中转再认
                const mine = s.taken && named && (s.names ? s.names.some((n) => n.trim() === name.trim()) : !s.online && s.name.trim() === name.trim())
                // 还能一起坐：说书人允许了，这里只坐着一个人
                const canShare = !!room.shareSeats && s.taken && !mine && !s.names
                const open = !s.taken || mine || canShare
                return (
                  <button
                    key={i}
                    disabled={!open || !named}
                    onClick={() => (canShare ? askShare(i, s.name || t('有人')) : pick(i))}
                    style={{
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
                      height: 72, borderRadius: 16, border: canShare ? '1.5px dashed var(--muted)' : '1px solid var(--line)', color: 'var(--ink)',
                      background: !open || canShare ? 'transparent' : 'var(--paper)', opacity: !open ? 0.4 : named ? 1 : 0.6,
                    }}
                  >
                    <span style={rounded(24, 900)}>{i + 1}</span>
                    <span style={{ ...rounded(12, 700), maxWidth: '90%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {mine ? t('是我，坐回去') : s.taken ? (s.name || t('有人')) : t('空')}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
          {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
          {/* 不玩、只看：不占座位，不能发言、投票；说书人允许了能看魔典 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
            {/* 旁观能看到魔典，先让他确认自己不在这局里（2026-12-16 用户要的） */}
            <button style={bigButton(false)} onClick={() => showAlert({
              title: t('确认你不在这局游戏里？'),
              message: t('说书人允许后，旁观能看到魔典。这局里的玩家不能用旁观偷看魔典，一经发现，严肃处理。'),
              buttons: [{ label: t('取消'), role: 'cancel' }, {
                label: t('我不在游戏中'),
                action: () => {
                  try { if (named) localStorage.setItem('RoomPlayerName', name) } catch { /* 存不了就算了 */ }
                  watchRoom(name.trim())
                },
              }],
            })}>{t('旁观')}</button>
            <div style={{ ...rounded(13, 600), opacity: 0.6, textAlign: 'center' }}>{t('不入座，不能投票；能和说书人、其他旁观的人聊天，说书人允许后能看魔典、夜晚顺序和记录')}</div>
          </div>
        </div>
      )}
    </div>
  )
}

// ——— 旁观 ———
function WatchScreen() {
  const code = usePlayer((s) => s.code)
  const name = usePlayer((s) => s.name)
  const room = usePlayer((s) => s.room)
  const live = usePlayer((s) => s.live)
  const story = usePlayer((s) => s.story)
  const [showPlayers, setShowPlayers] = useState(false)
  const [showScript, setShowScript] = useState(false)
  const [showChat, setShowChat] = useState(false)
  // 说书人允许后：魔典、夜晚顺序、记录（和说书人看到的一样）
  const [tab, setTab] = useState<'grimoire' | 'order' | 'log'>('grimoire')
  const scroller = useRef<HTMLDivElement>(null)
  const ended = !!room?.ended
  return (
    <div style={{ ...page, gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        <div style={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
          <div style={{ ...rounded(18, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name ? t('旁观中 · {name}', { name }) : t('旁观中')}</div>
          <div style={{ display: 'flex', gap: '0 8px', alignItems: 'center', flexWrap: 'wrap' }}>
            {room?.phase ? <span style={{ ...rounded(13, 800), color: 'color-mix(in srgb, currentColor 80%, transparent)', whiteSpace: 'nowrap' }}>{phaseText(room.phase)}</span> : null}
            <span style={{ ...rounded(13, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)', whiteSpace: 'nowrap' }}>{t('房间 {code}', { code })}</span>
            <StatusDot />
          </div>
        </div>
        <WatchChatButton onClick={() => setShowChat(true)} />
        {/* 没被允许看魔典时玩家列表就在页面上，不再放按钮 */}
        {live || ended ? <button aria-label={t('玩家列表')} onClick={() => setShowPlayers(true)} style={headerButton}><SFIcon name="person.2" size={20} /></button> : null}
        <button aria-label={t('全部角色')} onClick={() => setShowScript(true)} style={headerButton}><SFIcon name="doc.on.doc" size={20} /></button>
        {ended ? <ExitRoomButton /> : <button onClick={leaveWatch} style={{ ...rounded(14, 800), padding: '7px 12px', borderRadius: 999, border: '1px solid var(--line)', flexShrink: 0 }}>{t('退出')}</button>}
      </div>
      {!ended ? <TimerBar /> : null}
      {!ended ? <Watchers onClick={() => setShowChat(true)} /> : null}
      <NextRoomBar />
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {ended ? <EndView /> : live ? (
          <>
            {story ? (
              <div style={{ display: 'flex', gap: 8, flexShrink: 0, marginBottom: 10 }}>
                {([['grimoire', t('魔典')], ['order', t('夜晚顺序')], ['log', t('记录')]] as const).map(([k, label]) => (
                  <STChoice key={k} selected={tab === k} onClick={() => setTab(k)}><span style={rounded(15, 800)}>{label}</span></STChoice>
                ))}
              </div>
            ) : null}
            <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {!story || tab === 'grimoire' ? <GrimoireGrid grimoire={live} /> : (
                <Suspense fallback={null}>
                  {tab === 'order' ? <SpectatorOrder story={story} /> : <SpectatorLog story={story} scroller={scroller} />}
                </Suspense>
              )}
            </div>
          </>
        ) : (
          // 说书人还没允许看魔典：先看玩家列表（谁坐哪、谁死了、有没有死人票），和玩家看到的一样（2026-12-16 用户要的）
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 14, border: '2px dashed color-mix(in srgb, var(--ink) 40%, transparent)', flexShrink: 0 }}>
              <SFIcon name="eye" size={24} />
              <span style={{ ...rounded(14, 700), color: 'color-mix(in srgb, currentColor 70%, transparent)', lineHeight: 1.35 }}>{t('说书人允许后，这里会显示魔典、夜晚顺序和记录')}</span>
            </div>
            <PlayersList />
          </div>
        )}
      </div>
      {showPlayers ? <PlayersPage onClose={() => setShowPlayers(false)} /> : null}
      {showScript ? <ScriptPage onClose={() => setShowScript(false)} /> : null}
      {showChat ? <WatchChatPage onClose={() => setShowChat(false)} /> : null}
    </div>
  )
}

// ——— 旁观聊天室：旁观的人和说书人聊，玩家看不到（2026-12-13） ———
/** 看到了旁观聊天室的哪一条（时间），按房间号存，算有没有新消息 */
const WATCH_READ_KEY = 'RoomWatchRead'
const WATCH_SEEN_EVENT = 'watch-seen'
function readWatchSeen(code: string): number {
  try {
    const v = JSON.parse(localStorage.getItem(WATCH_READ_KEY) ?? 'null') as { code: string; at: number } | null
    return v && v.code === code ? v.at : 0
  } catch { return 0 }
}
function markWatchSeen(code: string, at: number) {
  if (readWatchSeen(code) >= at) return
  try { localStorage.setItem(WATCH_READ_KEY, JSON.stringify({ code, at })) } catch { /* 存不了就算了 */ }
  window.dispatchEvent(new Event(WATCH_SEEN_EVENT))
}

/** 旁观页顶上的聊天按钮：别人发了新消息，右上角一个红点 */
function WatchChatButton({ onClick }: { onClick: () => void }) {
  const code = usePlayer((s) => s.code)
  const me = usePlayer((s) => s.watchId)
  const chat = usePlayer((s) => s.watchChat)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const bump = () => setTick((n) => n + 1)
    window.addEventListener(WATCH_SEEN_EVENT, bump)
    return () => window.removeEventListener(WATCH_SEEN_EVENT, bump)
  }, [])
  // tick：看过以后重新算
  const fresh = useMemo(() => {
    const seen = readWatchSeen(code)
    return chat.some((m) => m.from !== me && m.at > seen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat, code, me, tick])
  return (
    <button aria-label={fresh ? t('旁观聊天，有新消息') : t('旁观聊天')} onClick={onClick} style={{ ...headerButton, position: 'relative' }}>
      <SFIcon name="bubble.left.and.bubble.right" size={20} />
      {fresh ? <span style={{ position: 'absolute', top: 4, right: 4, width: 9, height: 9, borderRadius: '50%', background: 'var(--warningRed)' }} /> : null}
    </button>
  )
}

/**
 * 观众名单：谁在旁观、在不在线（2026-12-18 用户要的）。在线的排前面，不在线的变淡。
 * 旁观页顶上是能左右滑的一行，点开聊天，只有自己一个人时不显示；聊天页里换行列出全部
 */
function Watchers({ onClick }: { onClick?: () => void }) {
  const me = usePlayer((s) => s.watchId)
  const all = usePlayer((s) => s.room?.spectators)
  if (!all || (onClick && all.length < 2)) return null
  // sort 是稳定的：同样在线的照进来的先后
  const list = [...all].sort((a, b) => Number(!!b.online) - Number(!!a.online))
  const chips = (
    <>
      <span style={{ ...rounded(13, 800), color: 'color-mix(in srgb, currentColor 60%, transparent)', flexShrink: 0 }}>{t('观众 {n}/{all} 在线', { n: list.filter((x) => x.online).length, all: list.length })}</span>
      {list.map((x) => {
        const name = x.name || t('旁观的人')
        return (
          <span key={x.id} title={x.online ? t('在线') : t('不在线')} style={{
            ...rounded(13, 800), display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 999, background: 'var(--paper)', flexShrink: 0, maxWidth: 180,
            color: x.online ? 'var(--ink)' : 'color-mix(in srgb, var(--ink) 50%, transparent)',
          }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box', ...(x.online ? { background: '#34c759' } : { border: '1.5px solid currentColor' }) }} />
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.id === me ? t('{name}（我）', { name }) : name}</span>
          </span>
        )
      })}
    </>
  )
  const row = { display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 } as const
  return onClick
    ? <button aria-label={t('观众名单')} onClick={onClick} className="scroll-hidden" style={{ ...row, overflowX: 'auto', width: '100%', color: 'var(--ink)' }}>{chips}</button>
    : <div style={{ ...row, flexWrap: 'wrap' }}>{chips}</div>
}

/** 旁观聊天室：上面是还有谁在旁观，下面和说书人、其他旁观的人聊 */
function WatchChatPage({ onClose }: { onClose: () => void }) {
  const code = usePlayer((s) => s.code)
  const me = usePlayer((s) => s.watchId)
  const chat = usePlayer((s) => s.watchChat)
  const [text, setText] = useState('')
  const [flash, setFlash] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const last = chat.at(-1)?.at ?? 0
  // 打开着就算看过了；新消息来了滑到最下面
  useEffect(() => {
    markWatchSeen(code, last)
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [code, last])
  const who = (m: WatchMessage) => (m.from === 'host' ? t('说书人') : m.name || t('旁观的人'))
  const stamps = chatStamps(chat.map((m) => m.at))
  const send = () => {
    const body = text.trim()
    if (!body) return
    setText('')
    setFlash(sayToWatchers(body) ? '' : t('网不好，连上后会自动发出'))
  }
  return (
    <div style={{ ...page, zIndex: 40, gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ ...rounded(22, 900), flex: 1 }}>{t('旁观聊天')}</div>
        <CloseButton onClick={onClose} />
      </div>
      <div style={{ ...rounded(13, 700), opacity: 0.6, lineHeight: 1.45 }}>
        {t('说书人也在，玩家看不到这里。')}
      </div>
      <Watchers />
      <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {chat.length === 0 ? <div style={{ ...rounded(15, 600), opacity: 0.6 }}>{t('还没有人说话')}</div> : null}
        {chat.map((m, i) => {
          const mine = m.from === me
          const stamp = stamps[i]
          const named = !mine && (stamp || chat[i - 1]?.from !== m.from)
          return (
            <Fragment key={m.id}>
              {stamp ? <div style={{ ...rounded(12, 700), alignSelf: 'center', color: 'color-mix(in srgb, currentColor 55%, transparent)', paddingTop: 4 }}>{chatTimeText(m.at)}</div> : null}
              <div style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', display: 'flex', flexDirection: 'column', gap: 2, alignItems: mine ? 'flex-end' : 'flex-start' }}>
                {named ? <span style={{ ...rounded(12, 800), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{who(m)}</span> : null}
                <span className="selectable-text" style={{
                  ...rounded(16, 700), padding: '8px 12px', borderRadius: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.35,
                  background: mine ? 'var(--ink)' : m.from === 'host' ? 'var(--paper)' : 'transparent', color: mine ? 'var(--paper)' : 'var(--ink)', border: '1px solid var(--line)',
                }}>{m.text}</span>
              </div>
            </Fragment>
          )
        })}
      </div>
      {flash ? <div style={{ ...rounded(14, 800), color: 'var(--warningRed)' }}>{flash}</div> : null}
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexShrink: 0 }}>
        <PlainTextArea value={text} onChange={setText} maxLength={500} placeholder={t('说点什么')} style={{ ...field, flex: 1, minHeight: 48, maxHeight: 140, lineHeight: 1.4 }} />
        <button disabled={!text.trim()} onClick={send} style={{ ...rounded(17, 900), padding: '0 16px', height: 48, borderRadius: 14, background: 'var(--ink)', color: 'var(--paper)', opacity: text.trim() ? 1 : 0.35, flexShrink: 0 }}>{t('发送')}</button>
      </div>
    </div>
  )
}

/**
 * 游戏结束后给说书人点赞、点踩：先点一个，再点“确认”，评了就不能改（2026-12-12 用户定的）。
 * 匿名，只有几个赞、几个踩：说书人公布以后大家都看得到数量，在按钮下面写一行小字，不放大（2026-12-12 用户要的）
 */
function RateHost() {
  const pick = usePlayer((s) => s.ratePick)
  const closed = usePlayer((s) => !!s.room?.ended?.ratingClosed)
  const rating = usePlayer((s) => (s.room?.ended?.ratingClosed ? s.room.ended.rating : undefined))
  const [draft, setDraft] = useState<boolean | null>(null)
  const done = pick !== null
  const button = (up: boolean) => {
    const on = (done ? pick : draft) === up
    const Icon = up ? ThumbsUp : ThumbsDown
    return (
      <button
        aria-label={up ? t('点赞') : t('点踩')}
        disabled={closed || done}
        onClick={() => { setDraft(on ? null : up) }}
        style={{
          opacity: (closed || done) && !on ? 0.4 : 1,
          flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 14,
          background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
        }}
      >
        <Icon size={20} strokeWidth={2.4} /><span style={rounded(16, 800)}>{up ? t('赞') : t('踩')}</span>
      </button>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 18, border: '1px solid var(--line)', background: 'var(--paper)', flexShrink: 0 }}>
      <div style={rounded(18, 900)}>{t('给说书人打个分')}</div>
      {closed ? (done ? <div style={{ ...rounded(14, 700), opacity: 0.7, marginTop: -4 }}>{pick ? t('你给说书人点了赞，匿名的') : t('你给说书人点了踩，匿名的')}</div> : null)
        : done ? <div style={{ ...rounded(14, 700), opacity: 0.7, marginTop: -4 }}>{pick ? t('你给说书人点了赞，匿名的') : t('你给说书人点了踩，匿名的')}</div>
        : <div style={{ ...rounded(14, 700), opacity: 0.65, marginTop: -4 }}>{t('匿名的，确认后不能再改')}</div>}
      <div style={{ display: 'flex', gap: 10 }}>{button(true)}{button(false)}</div>
      {!closed && !done ? (
        <ConfirmButton disabled={draft === null} onClick={() => { if (draft !== null) rateHost(draft) }}>
          {draft === null ? t('先选赞或踩') : draft ? t('确认点赞') : t('确认点踩')}
        </ConfirmButton>
      ) : null}
      {rating ? <div style={{ ...rounded(13, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{rating.up + rating.down ? t('说书人这局得到 {up} 个赞、{down} 个踩', { up: rating.up, down: rating.down }) : t('没有人评价')}</div> : null}
    </div>
  )
}

// ——— 入座以后 ———
/**
 * 说书人发来剧本后，空闲时把角色图标先下载好（service worker 存起来），
 * 打开“全部角色”、笔记圆盘时不用一张张等
 */
function usePrefetchIcons() {
  const script = usePlayer((s) => s.script)
  useEffect(() => {
    if (!script) return
    const urls = [...script.characters, ...(script.travelers ?? []), ...(script.fabled ?? [])].map((c) => c.imageURL).filter((u) => /^https?:/.test(u))
    const timer = window.setTimeout(() => {
      for (const url of new Set(urls)) preloadIcon(url)
    }, 3000)
    return () => window.clearTimeout(timer)
  }, [script])
}

function SeatedScreen() {
  const code = usePlayer((s) => s.code)
  const seat = usePlayer((s) => s.seat)
  const name = usePlayer((s) => s.name)
  const room = usePlayer((s) => s.room)
  const inbox = usePlayer((s) => s.inbox)
  const [showWhisper, setShowWhisper] = useState(false)
  const [showPlayers, setShowPlayers] = useState(false)
  const [showScript, setShowScript] = useState(false)
  const [showNotes, setShowNotes] = useState(false)
  const [showAccount, setShowAccount] = useState(false)
  const [showIntro, setShowIntro] = useState(false)
  const accountName = usePlayer((s) => s.accountName)
  const unreadSent = usePlayer((s) => s.sent.filter((w) => !w.readAt).length)
  const [showGroup, setShowGroup] = useState(false)
  const ended = !!room?.ended
  usePrefetchIcons()
  // 每局开始游戏时自动锁一次身份，清空上一局的笔记
  useEffect(() => { if (room) { autoLock(room, SETUP_PHASE); autoClearNotes(room, SETUP_PHASE) } }, [room])
  const notesEpoch = useNotesEpoch((s) => s.epoch)

  // 还没回复的，最早的那条先处理；点了“退出”的先放一边（parked），顶上留一条能点回去
  const [parked, setParked] = useState<string[]>([])
  const waiting = useMemo(() => inbox.filter((m) => !m.readAt && !m.cancelled && shownKind(m)), [inbox])
  const pending = waiting.find((m) => !parked.includes(m.id))
  const parkedMessages = waiting.filter((m) => parked.includes(m.id))
  const role = useMemo(() => [...inbox].reverse().find((m) => m.kind === 'role' && !m.cancelled)?.role, [inbox])
  // 说书人发来新东西、游戏结束：关掉私信页、玩家列表这些，免得挡住
  const pendingId = pending?.id ?? (ended ? 'ended' : '')
  const pendingIsText = pending?.kind === 'text'
  useEffect(() => {
    if (!pendingId) return
    // 开着私信页时说书人发来文字：直接显示在聊天里，不用关掉
    if (!pendingIsText) setShowWhisper(false)
    setShowPlayers(false)
    setShowScript(false)
    setShowNotes(false)
    setShowAccount(false)
    setShowGroup(false)
  }, [pendingId, pendingIsText])

  return (
    <div style={{ ...page, gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        <div style={{
          width: 44, height: 44, borderRadius: '50%', background: 'var(--ink)', color: 'var(--paper)', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center', ...rounded(24, 900),
        }}>{seat + 1}</div>
        <div style={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
          <div style={{ ...rounded(18, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {/* 座位号已经在左边圆圈里，这里只写昵称；没填昵称才写几号 */}
            {name || t('{n}号', { n: seat + 1 })}
          </div>
          {/* 阶段、房间号、连接状态放第二行；放不下就换行，不截成“…” */}
          <div style={{ display: 'flex', gap: '0 8px', alignItems: 'center', flexWrap: 'wrap' }}>
            {room?.phase ? <span style={{ ...rounded(13, 800), color: 'color-mix(in srgb, currentColor 80%, transparent)', whiteSpace: 'nowrap' }}>{phaseText(room.phase)}</span> : null}
            <span style={{ ...rounded(13, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)', whiteSpace: 'nowrap' }}>{t('房间 {code}', { code })}</span>
            <StatusDot />
          </div>
        </div>
        {ended ? <ExitRoomButton /> : null}
      </div>
      {/* 玩家、角色、账号：图标加字，一眼看得出是什么。收到过的信息在“私信说书人”里看 */}
      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
        <button aria-label={t('玩家列表')} onClick={() => setShowPlayers(true)} className="player-tab" style={tabButton}>
          <SFIcon name="person.2" size={18} /><span>{t('玩家')}</span>
        </button>
        <button aria-label={t('全部角色')} onClick={() => setShowScript(true)} className="player-tab" style={tabButton}>
          <SFIcon name="doc.on.doc" size={18} /><span>{t('角色')}</span>
        </button>
        {/* 正在选人、回答时底下没有“私信说书人”，放到这里：翻之前的信息不用先退出，盖在上面，关掉接着选 */}
        {pending && !ended ? (
          <button aria-label={t('私信说书人')} onClick={() => setShowWhisper(true)} className="player-tab" style={tabButton}>
            <SFIcon name="bubble.left.and.bubble.right" size={18} /><span>{t('私信')}</span>
          </button>
        ) : null}
        {/* 账号：游戏中途也能登录，这局结束时就会记进战绩；换座位、离开座位也在这里 */}
        <button aria-label={accountName ? t('账号：{name}', { name: accountName }) : t('账号')} onClick={() => setShowAccount(true)} className="player-tab" style={tabButton}>
          <SFIcon name="person.crop.circle" size={18} /><span>{t('账号')}</span>
        </button>
      </div>

      {!ended ? <TimerBar /> : null}
      {!pending && !ended ? parkedMessages.map((m) => <ParkedBar key={m.id} m={m} onOpen={() => setParked((v) => v.filter((x) => x !== m.id))} />) : null}
      {!pending && !ended ? <FirstHint /> : null}
      {!pending && !ended ? <PushPrompt /> : null}
      {!pending ? <NextRoomBar /> : null}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {ended ? <EndView /> : pending ? <PendingMessage key={pending.id} message={pending} onLeave={() => setParked((v) => [...v, pending.id])} /> : <Waiting night={!!room?.night} setup={!room?.phase || room.phase === SETUP_PHASE} />}
      </div>

      {!pending && !ended && role ? <RoleHold role={role} lockable={!!room?.phase && room.phase !== SETUP_PHASE} /> : null}
      {/* 群聊按钮人人都有，没被拉群的点进去是空的：免得有群聊按钮的人（比如邪恶阵营）被人看出来 */}
      {!pending && !ended ? (
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <button style={{ ...bigButton(false), flex: 1.5, position: 'relative', padding: '15px 4px' }} onClick={() => setShowWhisper(true)}>
            {t('私信说书人')}<CountDot n={unreadSent} />
          </button>
          <GroupButton onClick={() => setShowGroup(true)} />
          <button style={{ ...bigButton(false), flex: 1, padding: '15px 4px' }} onClick={() => setShowNotes(true)}>{t('笔记')}</button>
        </div>
      ) : null}
      {showNotes ? <NotesPage key={notesEpoch} onClose={() => setShowNotes(false)} /> : null}
      {showIntro ? <IntroSheet onClose={() => setShowIntro(false)} /> : null}
      {showGroup ? <GroupPage onClose={() => setShowGroup(false)} /> : null}
      {showWhisper ? <WhisperPage onClose={() => setShowWhisper(false)} /> : null}
      {showPlayers ? <PlayersPage onClose={() => setShowPlayers(false)} /> : null}
      {showScript ? <ScriptPage onClose={() => setShowScript(false)} /> : null}
      <AccountView open={showAccount} onClose={() => setShowAccount(false)} top={(
        <STSection title={t('你的座位')}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <STChoice selected={false} onClick={() => showAlert({
              title: t('换座位？'), message: t('现在的座位会空出来，然后按你现在坐的位置选一个。说书人发给这个座位的信息不会跟过去。'),
              buttons: [{ label: t('取消'), role: 'cancel' }, {
                label: t('换座位'), action: () => {
                  if (changeSeat()) setShowAccount(false)
                  else showAlert({ title: t('没连上'), message: t('连上房间后再换座位。'), buttons: [{ label: t('好') }] })
                },
              }],
            })}>
              <span style={rounded(16, 800)}>{t('换座位')}</span>
            </STChoice>
            <STChoice selected={false} onClick={() => { setShowAccount(false); setShowIntro(true) }}>
              <span style={rounded(16, 800)}>{t('使用说明')}</span>
            </STChoice>
            <STChoice selected={false} onClick={() => showAlert({
              title: t('离开座位？'), message: [
                t('离开后座位会空出来，回来要重新选座位。'),
                // 中转记着中途退出的人（noteLeaver），没有别人来坐就照样记战绩
                accountName && !ended && room?.phase && room.phase !== SETUP_PHASE ? t('只要没有别人来坐，这局结束时照样记进你的战绩。') : '',
              ].filter(Boolean).join(isEnglish ? ' ' : ''),
              buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('离开'), role: 'destructive', action: () => { setShowAccount(false); leaveRoom(true) } }],
            })} style={{ borderColor: 'var(--warningRed)', color: 'var(--warningRed)' }}>
              <span style={rounded(16, 800)}>{t('离开座位')}</span>
            </STChoice>
          </div>
        </STSection>
      )} />
    </div>
  )
}

function Waiting({ night, setup }: { night: boolean; setup: boolean }) {
  const countdown = useCountdown()
  if (countdown) return <BigCountdown {...countdown} />
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, textAlign: 'center' }}>
      <SFIcon name={night ? 'moon' : setup ? 'checkmark.circle.fill' : 'sun.min'} size={56} />
      <div style={rounded(24, 900)}>{night ? t('请看着手机') : setup ? t('已入座') : t('白天')}</div>
      <div style={{ ...rounded(16, 600), opacity: 0.6, lineHeight: 1.4 }}>
        {night ? t('等待说书人发信息')
          : setup ? t('游戏开始后，这里会显示你的角色和信息。请保持页面开着')
          : t('天亮了，可以放下手机')}
      </div>
    </div>
  )
}

/** 选座位、选角色时点的顺序：选满了再点别的，挤掉最早点的 */
function togglePick<T>(list: T[], x: T, max: number): T[] {
  return list.includes(x) ? list.filter((y) => y !== x) : list.length >= max ? [...list.slice(1), x] : [...list, x]
}

/** 说书人让你选：几个座位、几个角色（从剧本里选），可能不能选自己、死人，可能能不发动、附带一句话 */
function ChooseMessage({ m, seats, seatNames, alive, mySeat, onLeave }: { m: RoomMessage; seats: number; seatNames: string[]; alive: boolean[]; mySeat: number | null; onLeave: () => void }) {
  const script = usePlayer((s) => s.script)
  const count = m.count ?? 1
  const roleCount = m.roles ?? 0
  const [picks, setPicks] = useState<number[]>([])
  const [rolePicks, setRolePicks] = useState<string[]>([])
  const [note, setNote] = useState('')
  const blocked = (i: number) => (!!m.notSelf && i === mySeat) || (!!m.aliveOnly && alive[i] === false)
    || (!!m.deadOnly && alive.length > 0 && alive[i] !== false) || !!m.notSeats?.includes(i)
  // 只列镇民、外来者、爪牙、恶魔（剧本里混着的旅行者不算），按种类分组
  const teams: readonly string[] = CHOOSE_TEAMS.filter((x) => !m.roleTeams || m.roleTeams.includes(x))
  const roleList = roleCount ? (script?.characters ?? []).filter((c) => teams.includes(c.team)) : []
  // 没收到剧本：只能打字写角色
  const typeRole = roleCount > 0 && roleList.length === 0
  const showNote = !!m.withNote || typeRole
  // 还差哪一样：要选玩家和角色时只选了一样，按钮上写清楚差什么，点了滑到那里（以前写着“确认 圣杯”却是灰的，像卡住了）
  // 没写“最多”的要选满；能选的不够多（比如只剩两个死人）就选完能选的
  const open = Array.from({ length: seats }, (_, i) => i).filter((i) => !blocked(i)).length
  const needPicks = Math.min(m.fewer ? 1 : count, count, Math.max(1, open))
  const needRoles = Math.min(m.fewer ? 1 : roleCount, roleCount, Math.max(1, m.oneEach ? new Set(roleList.map((c) => c.team)).size : roleList.length))
  const missing = picks.length < needPicks ? 'players' : rolePicks.length < needRoles && !(typeRole && note.trim()) ? 'roles' : null
  const ready = !missing
  const [nudged, setNudged] = useState<'players' | 'roles' | null>(null)
  const playersRef = useRef<HTMLDivElement>(null)
  const rolesRef = useRef<HTMLDivElement>(null)
  const nudge = () => {
    if (!missing) return
    setNudged(missing)
    ;(missing === 'players' ? playersRef : rolesRef).current?.scrollIntoView({ block: 'start' })
  }
  const chosen = [...picks.map((p) => `${t('{n}号', { n: p + 1 })}${seatNames[p] ? ` ${seatNames[p]}` : ''}`), ...rolePicks]
  // 点座位：人选满了、角色还没选，就滑到选角色那一段（人多时那一段在屏幕外面，不滑过去以为没有）
  const pickSeat = (i: number) => {
    const next = togglePick(picks, i, count)
    setPicks(next)
    if (next.length >= count && roleCount && rolePicks.length < needRoles) window.setTimeout(() => rolesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
  }
  // 每种类型只能选一个（萨满）：再点同类型的，换掉前一个
  const pickRole = (name: string) => {
    const teamOf = (x: string) => roleList.find((c) => c.name === x)?.team
    setRolePicks((p) => togglePick(m.oneEach && !p.includes(name) ? p.filter((x) => teamOf(x) !== teamOf(name)) : p, name, roleCount))
  }
  // 一个能选的座位都没有（比如只能选死了的、还没人死）：说清楚，免得以为坏了
  const noSeat = count > 0 && Array.from({ length: seats }, (_, i) => i).every(blocked)
  const badge: React.CSSProperties = {
    position: 'absolute', top: 4, left: 6, ...rounded(13, 900), lineHeight: 1, padding: '2px 5px', borderRadius: 999,
    background: 'var(--mainbg)', color: 'var(--ink)',
  }
  const label = (part: 'players' | 'roles', text: string) => (
    <div ref={part === 'players' ? playersRef : rolesRef} style={{ ...rounded(16, 900), marginTop: 4, color: nudged === part && missing === part ? 'var(--minion)' : undefined }}>{text}</div>
  )
  // 人和角色都不选：只打字回答（以前的“要他发动”）
  if (isTextChoose(m)) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ ...rounded(26, 900), textAlign: 'center', marginTop: 8 }}>{t('说书人请你发动能力')}</div>
        {m.text ? <div style={{ ...rounded(17, 700), textAlign: 'center', lineHeight: 1.4 }}>{m.text}</div> : null}
        <div style={{ ...rounded(14, 600), opacity: 0.6, textAlign: 'center' }}>{t('只有说书人能看到，打字时注意遮挡屏幕')}</div>
        <PlainTextArea
          value={note}
          onChange={setNote}
          maxLength={500}
          placeholder={t('写下你的选择，比如：我猜 3号 是小恶魔')}
          style={{ ...field, lineHeight: 1.4, flexShrink: 0, minHeight: 120, maxHeight: 220 }}
        />
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <LeaveButton onClick={onLeave} />
          <button style={{ ...bigButton(true, !note.trim()), width: 'auto', flex: 1 }} disabled={!note.trim()} onClick={() => respondMessage(m.id, [], { note: note.trim() })}>{t('发给说书人')}</button>
        </div>
        {m.canSkip ? <button style={bigButton(false)} onClick={() => respondMessage(m.id, [], { skip: true })}>{t('这次不发动')}</button> : null}
      </div>
    )
  }
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ ...rounded(26, 900), textAlign: 'center', marginTop: 8 }}>{t('请选 {what}', { what: chooseWhat(m) })}</div>
      {m.text ? <div style={{ ...rounded(16, 600), opacity: 0.75, textAlign: 'center', lineHeight: 1.4 }}>{m.text}</div> : null}
      {m.oneEach ? <div style={{ ...rounded(16, 600), color: 'color-mix(in srgb, currentColor 75%, transparent)', textAlign: 'center', lineHeight: 1.4 }}>{t('每种类型只能选一个')}</div> : null}
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {count && roleCount ? label('players', t('选玩家')) : null}
        {noSeat ? <div style={{ ...rounded(15, 700), textAlign: 'center', lineHeight: 1.4 }}>{t('现在没有能选的座位，可以先退出，和说书人说一声')}</div> : null}
        {count ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(76px, 1fr))', gap: 10 }}>
            {Array.from({ length: seats }, (_, i) => {
              const on = picks.includes(i)
              const off = blocked(i)
              return (
                <button
                  key={i}
                  disabled={off}
                  onClick={() => pickSeat(i)}
                  style={{
                    position: 'relative',
                    height: 70, borderRadius: 16, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1,
                    background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
                    outline: i === mySeat ? '1.5px dashed var(--muted)' : 'none', outlineOffset: 3,
                    opacity: off ? 0.2 : alive[i] === false && !on ? 0.55 : 1,
                  }}
                >
                  <span style={rounded(22, 900)}>{i + 1}</span>
                  <span style={{ ...rounded(12, 700), maxWidth: '92%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {seatNames[i] || ' '}{alive[i] === false ? t('（死）') : ''}
                  </span>
                  {/* 选多人时标出第几个点的：顺序会原样发给说书人 */}
                  {on && count > 1 ? <span style={badge}>{picks.indexOf(i) + 1}</span> : null}
                </button>
              )
            })}
          </div>
        ) : null}
        {count && roleCount ? label('roles', t('选角色')) : null}
        {/* 和“全部角色”页一样按镇民、外来者、爪牙、恶魔分组，标题用阵营颜色 */}
        {teams.map((team) => {
          const list = roleList.filter((c) => c.team === team)
          if (!list.length) return null
          return (
            <div key={team} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ ...rounded(15, 900), color: `var(--${team})` }}>{chooseTeamLabel(team)}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8 }}>
                {list.map((c) => {
                  const on = rolePicks.includes(c.name)
                  return (
                    <button
                      key={c.id || c.name}
                      onClick={() => pickRole(c.name)}
                      style={{
                        position: 'relative', minHeight: 86, padding: '6px 4px', borderRadius: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
                        background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
                      }}
                    >
                      {c.imageURL ? <CachedImage url={c.imageURL} size={44} /> : null}
                      <span style={{ ...rounded(13, 800), lineHeight: 1.15, textAlign: 'center', overflowWrap: 'anywhere' }}>{c.name}</span>
                      {on && roleCount > 1 ? <span style={badge}>{rolePicks.indexOf(c.name) + 1}</span> : null}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
        {showNote ? (
          <PlainTextArea
            value={note}
            onChange={setNote}
            maxLength={500}
            placeholder={typeRole ? t('写下你选的角色') : t('想对说书人说的话（可以不写）')}
            style={{ ...field, lineHeight: 1.4, flexShrink: 0, minHeight: 70, maxHeight: 160, marginTop: 4 }}
          />
        ) : null}
      </div>
      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
      <LeaveButton onClick={onLeave} />
      <button
        style={{ ...bigButton(true, !ready), flex: 1, minWidth: 0, ...(missing && chosen.length ? { opacity: 0.75 } : {}) }}
        aria-disabled={!ready}
        // 按玩家点的顺序发（很多能力里顺序有用），不排序
        onClick={() => (ready ? respondMessage(m.id, picks, { roles: rolePicks, note: note.trim() }) : nudge())}
      >
        {ready ? (chosen.length ? t('确认 {picks}', { picks: chosen.join(t('、')) }) : t('确认'))
          : chosen.length ? (missing === 'players' ? (picks.length ? t('还要选 {n} 名玩家', { n: needPicks - picks.length }) : t('还要选玩家'))
            : typeRole ? t('还要写下角色') : rolePicks.length ? t('还要选 {n} 个角色', { n: needRoles - rolePicks.length }) : t('还要选角色'))
          : count ? t('先点座位号') : t('先点角色')}
      </button>
      </div>
      {m.canSkip ? <button style={bigButton(false)} onClick={() => respondMessage(m.id, [], { skip: true })}>{t('这次不发动')}</button> : null}
    </div>
  )
}

/** 先退出：不回答，回到平时的页面（能私信、记笔记），顶上留一条，点了接着选 */
function LeaveButton({ onClick }: { onClick: () => void }) {
  return <button style={{ ...bigButton(false), width: 'auto', padding: '15px 18px' }} onClick={onClick}>{t('退出')}</button>
}

/** 退出来还没选的：写着要选什么，点了回去接着选 */
function ParkedBar({ m, onOpen }: { m: RoomMessage; onOpen: () => void }) {
  const what = m.kind === 'choose' && !isTextChoose(m) ? t('说书人在等你选 {what}', { what: chooseWhat(m) }) : t('说书人在等你回答')
  return (
    <button onClick={onOpen} style={{
      display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '12px 14px', borderRadius: 14, flexShrink: 0, textAlign: 'left',
      background: 'var(--ink)', color: 'var(--paper)',
    }}>
      <span style={{ ...rounded(16, 800), flex: 1, minWidth: 0, lineHeight: 1.3 }}>{what}</span>
      <span style={{ ...rounded(15, 900), flexShrink: 0 }}>{t('接着选')}</span>
    </button>
  )
}

/** 一条要处理的：信息、选人、角色、发动能力 */
function PendingMessage({ message: m, onLeave }: { message: RoomMessage; onLeave: () => void }) {
  const room = usePlayer((s) => s.room)
  // 之前已经发过角色：这是换了的新角色（比如舞蛇人换了恶魔）
  const renewed = usePlayer((s) => s.inbox.some((x) => x.kind === 'role' && x.id !== m.id && !x.cancelled && x.sentAt <= m.sentAt))
  const seats = room?.seats.length ?? 0
  const seatNames = (room?.seats ?? []).map((x) => x.name)
  const alive = room?.alive ?? []
  const mySeat = usePlayer((s) => s.seat)
  const [reply, setReply] = useState('')
  // 显示在手机上了：告诉说书人他收到了、在看（页面在前台才算，免得手机揣在兜里也显示“在看”）
  useEffect(() => {
    if (m.seenAt || m.readAt) return
    const mark = () => { if (document.visibilityState === 'visible') seenMessage(m.id) }
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => document.removeEventListener('visibilitychange', mark)
  }, [m.id, m.seenAt, m.readAt])

  if (m.kind === 'choose') return <ChooseMessage m={m} seats={seats} seatNames={seatNames} alive={alive} mySeat={mySeat} onLeave={onLeave} />

  if (m.kind === 'role' && m.role) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16, justifyContent: 'center' }}>
        <div style={{ ...rounded(24, 900), textAlign: 'center' }}>{renewed ? t('你的角色变了') : t('说书人发来了你的角色')}</div>
        {renewed ? <div style={{ ...rounded(16, 800), textAlign: 'center' }}>{t('说书人发来了你现在的角色，以这个为准')}</div> : null}
        <div style={{ ...rounded(15, 600), textAlign: 'center', opacity: 0.65, lineHeight: 1.4 }}>{t('长按按钮，进度条满后显示，松手隐藏。别让旁边的人看到')}</div>
        <RoleHold role={m.role} />
        <OffTableNote />
        <button style={bigButton()} onClick={() => ackMessage(m.id)}>{t('记住了')}</button>
      </div>
    )
  }

  if (m.kind === 'grimoire' && m.grimoire) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16, justifyContent: 'center' }}>
        <div style={{ ...rounded(24, 900), textAlign: 'center' }}>{t('说书人给你看魔典')}</div>
        <div style={{ ...rounded(15, 600), textAlign: 'center', opacity: 0.65, lineHeight: 1.4 }}>
          {t('别让旁边的人看到屏幕。只能看一次，点“看完了”就收回')}
        </div>
        <GrimoireOnce id={m.id} grimoire={m.grimoire} />
        <OffTableNote />
      </div>
    )
  }

  if (m.kind === 'ask') {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ ...rounded(26, 900), textAlign: 'center', marginTop: 8 }}>{t('说书人请你发动能力')}</div>
        {m.text ? <div style={{ ...rounded(17, 700), textAlign: 'center', lineHeight: 1.4 }}>{m.text}</div> : null}
        <div style={{ ...rounded(14, 600), opacity: 0.6, textAlign: 'center' }}>{t('只有说书人能看到，打字时注意遮挡屏幕')}</div>
        <PlainTextArea
          value={reply}
          onChange={setReply}
          maxLength={500}
          placeholder={t('写下你的选择，比如：我猜 3号 是小恶魔')}
          style={{ ...field, lineHeight: 1.4, flexShrink: 0, minHeight: 120, maxHeight: 220 }}
        />
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <LeaveButton onClick={onLeave} />
          <button style={{ ...bigButton(true, !reply.trim()), width: 'auto', flex: 1 }} disabled={!reply.trim()} onClick={() => replyMessage(m.id, reply.trim())}>{t('发给说书人')}</button>
        </div>
        <button style={bigButton(false)} onClick={() => replyMessage(m.id, '')}>{t('这次不发动')}</button>
      </div>
    )
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ ...rounded(16, 800), textAlign: 'center', opacity: 0.6, marginTop: 6 }}>{t('说书人给你的信息')}</div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ ...rounded(m.text.length > 40 ? 26 : m.text.length > 16 ? 34 : 46, 900), textAlign: 'center', lineHeight: 1.3, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {m.text}
        </div>
      </div>
      <OffTableNote />
      <button style={bigButton()} onClick={() => ackMessage(m.id)}>{t('知道了')}</button>
    </div>
  )
}

/**
 * 别截图、别给别人看（2026-12-13 用户要的）：手机上的角色和信息拿给别人看，线下对局做不到，算场外；
 * 提线木偶、疯子、双生花这类板子，恶魔、爪牙的信息截图一给就是铁证。所有人看到的都一样，免得旁边的人从提醒的样子猜出谁是邪恶
 */
function OffTableNote() {
  return (
    <div style={{
      ...rounded(13, 800), lineHeight: 1.4, textAlign: 'center', padding: '7px 12px', borderRadius: 12, flexShrink: 0,
      border: '2px dashed var(--minionInk)', color: 'var(--minionInk)',
    }}>
      {t('请勿截图，也不要把屏幕或聊天记录展示给其他玩家，这属于场外信息。')}
    </div>
  )
}

function RoleCard({ role }: { role: NonNullable<RoomMessage['role']> }) {
  // 2026-12-19 改版：浅浅的阵营色底，一圈阵营色细框，角色名用阵营色
  const ink = inkOf(teamColor[role.team] ?? 'var(--neutralTeam)')
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '20px 16px', borderRadius: 22,
      background: `color-mix(in srgb, ${ink} 12%, var(--paper))`, boxShadow: `inset 0 0 0 2px ${ink}`, color: 'var(--ink)',
    }}>
      <div style={{ width: 100, height: 100, borderRadius: '50%', background: 'var(--disc)', boxShadow: `inset 0 0 0 2px ${ink}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CachedImage url={role.imageURL} size={90} />
      </div>
      <div style={{ ...rounded(30, 900), color: ink }}>{role.name}</div>
      <div style={{ ...rounded(14, 800), color: ink }}>{teamName[role.team] ?? ''}</div>
      <div style={{ ...rounded(16, 600), lineHeight: 1.4, textAlign: 'center' }}>{role.ability}</div>
    </div>
  )
}

const HOLD_MS = 800

/** 长按满进度条才显示自己的角色，松手就藏起来；碰一下不会显示 */
function RoleHold({ role, label = t('长按查看我的角色'), lockable = false }: { role: NonNullable<RoomMessage['role']>; label?: string; lockable?: boolean }) {
  const [holding, setHolding] = useState(false)
  const [show, setShow] = useState(false)
  const locked = useRoleLock((s) => s.locked)
  const isLocked = lockable && locked
  const timer = useRef(0)
  const start = (e: React.PointerEvent) => {
    if (isLocked) return
    // 手指稍微挪一下也不算松手
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* 有的浏览器不支持 */ }
    setHolding(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setShow(true), HOLD_MS)
  }
  const stop = () => {
    window.clearTimeout(timer.current)
    setHolding(false)
    setShow(false)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  // 先把角色图标下载好，长按显示时不会空着
  useEffect(() => { preloadIcon(role.imageURL, 96) }, [role.imageURL])
  return (
    <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
      <button
        disabled={isLocked}
        onPointerDown={start}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          ...bigButton(false, isLocked), flex: 1, position: 'relative', overflow: 'hidden', touchAction: 'none',
          userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none',
        }}
      >
        {/* 进度条：按住时从左往右涨满，松手立刻清零 */}
        <span style={{
          position: 'absolute', left: 0, top: 0, bottom: 0, width: holding ? '100%' : '0%', background: 'var(--ink)', opacity: 0.2,
          transition: holding ? `width ${HOLD_MS}ms linear` : 'none',
        }} />
        <span style={{ position: 'relative' }}>{isLocked ? t('身份已锁住') : holding ? t('继续按住…') : label}</span>
      </button>
      {lockable ? (
        <button
          aria-label={locked ? t('解锁身份') : t('锁住身份')}
          onClick={() => setRoleLocked(!locked)}
          style={{
            width: 58, flexShrink: 0, borderRadius: 16, border: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: locked ? 'var(--ink)' : 'var(--panel2)', color: locked ? 'var(--paper)' : 'var(--ink)',
          }}
        >
          <SFIcon name={locked ? 'lock' : 'lock.open'} size={24} weight="bold" />
        </button>
      ) : null}
      {show ? (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'var(--mainbg)', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 14, padding: 20, pointerEvents: 'none' }}>
          <RoleCard role={role} />
          <div style={{ ...rounded(15, 700), opacity: 0.6, textAlign: 'center' }}>{t('松手就会藏起来')}</div>
        </div>
      ) : null}
    </div>
  )
}

/** 打开过的魔典（刷新页面后也记得，不能靠刷新再看一遍） */
const GRIMOIRE_OPENED_KEY = 'RoomGrimoireOpened'

/**
 * 魔典只能看一次：点“查看魔典”全屏打开（能上下滑），点“看完了”就告诉中转看完了，中转会删掉内容。
 * 打开后刷新页面也算看完了。说书人允不允许截图是线下自己说的，这里不管
 */
function GrimoireOnce({ id, grimoire }: { id: string; grimoire: GrimoireInfo }) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    try { if (localStorage.getItem(GRIMOIRE_OPENED_KEY) === id) ackMessage(id) } catch { /* 存不了就算了 */ }
  }, [id])
  // 先把图标下载好，打开时不会空着
  useEffect(() => {
    for (const r of [...grimoire.seats.map((s) => s.role), ...grimoire.bluffs]) preloadIcon(r.imageURL)
  }, [grimoire])
  const open = () => {
    try { localStorage.setItem(GRIMOIRE_OPENED_KEY, id) } catch { /* 存不了就算了 */ }
    setShow(true)
  }
  const done = () => {
    setShow(false)
    ackMessage(id)
  }
  return (
    <>
      <button style={bigButton()} onClick={open}>{t('查看魔典')}</button>
      {show ? <GrimoireView grimoire={grimoire} onClose={done} /> : null}
    </>
  )
}

/** 魔典：每个座位的号码、昵称、角色、死活和标记，下面是恶魔伪装和全局标记。格子按内容高矮排，放不下就上下滑 */
function GrimoireView({ grimoire, onClose }: { grimoire: GrimoireInfo; onClose: () => void }) {
  return (
    <div style={{ ...page, zIndex: 50, gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
        <div style={{ flex: 1, lineHeight: 1.2 }}>
          <div style={rounded(22, 900)}>{t('魔典')}</div>
          <div style={{ ...rounded(12, 700), opacity: 0.6 }}>{t('只能看一次，关闭后收回')}</div>
        </div>
        <button onClick={onClose} style={{ ...rounded(16, 900), padding: '8px 16px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)' }}>{t('看完了')}</button>
      </div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <GrimoireGrid grimoire={grimoire} />
      </div>
    </div>
  )
}

/** 魔典的内容（间谍、寡妇看一次的，和旁观的人一直看的）：卡片和说书人手机上的一样（town/SeatCardView.tsx），点角色名看能力 */
function GrimoireGrid({ grimoire }: { grimoire: GrimoireInfo }) {
  // 只取座位列表本身（在 store 里取新数组会让页面不停重画）
  const roomSeats = usePlayer((s) => s.room?.seats)
  const script = usePlayer((s) => s.script)
  const roles = useMemo(() => new Map([...(script?.characters ?? []), ...(script?.travelers ?? []), ...(script?.fabled ?? [])].map((c) => [c.name, c])), [script])
  const names = (roomSeats ?? []).map((x) => x.name)
  /** 标签：底色按来源角色的类型（旧版说书人没发，就按剧本里那个角色的），图标是来源角色的 */
  const chip = (r: GrimoireReminder, key: string) => {
    const src = roles.get(r.from)
    const team = r.team ?? (src ? ['townsfolk', 'outsider', 'minion', 'demon', 'traveler'].indexOf(src.team) : -1)
    return (
      <ReminderChipView key={key} effect={r.effect} imageURL={src?.imageURL ?? ''} color={teamIdColor(team)} number={r.seat ?? -1} reversed={!!r.reversed} fontScale={1} compact />
    )
  }
  const showAbility = (i: number, name: string) => {
    if (!name) return
    showAlert({ title: `${t('{n}号', { n: i + 1 })}${names[i] ? ` ${names[i]}` : ''} ${name}`, message: roles.get(name)?.ability || t('这个角色没有能力描述'), buttons: [{ label: t('知道了') }] })
  }
  return (
    <>
      {grimoire.globals.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, justifyContent: 'center' }}>{grimoire.globals.map((r, i) => chip(r, `g${i}`))}</div>
      ) : null}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', alignItems: 'start', gap: 8 }}>
        {grimoire.seats.map((s, i) => (
          <div key={i} style={{ display: 'flex', minWidth: 0 }}>
            <CompactSeatCard
              index={i} name={s.role.name} nickname={names[i] ?? ''} team={s.role.team} imageURL={s.role.imageURL} alive={s.alive} fontScale={1}
              onName={() => showAbility(i, s.role.name)}
              below={!s.alive && !s.deadVote ? <div style={{ ...rounded(10, 800), color: secondaryColor(s.role.team), opacity: 0.75, padding: '0 1px' }}>{t('没有死人票')}</div> : null}
              chips={s.reminders.map((r, k) => chip(r, `${k}-${r.from}-${r.effect}`))}
            />
          </div>
        ))}
      </div>
      {grimoire.bluffs.length ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={rounded(15, 900)}>{t('恶魔伪装')}</span>
          {grimoire.bluffs.map((b, i) => (
            <button key={i} onClick={() => showAlert({ title: b.name, message: roles.get(b.name)?.ability || t('这个角色没有能力描述'), buttons: [{ label: t('知道了') }] })}
              style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '3px 10px 3px 3px', borderRadius: 999, background: teamColor[b.team] ?? 'var(--neutralTeam)', color: secondaryColor(b.team) }}>
              <span style={{ width: 28, height: 28, borderRadius: '50%', background: secondaryColor(b.team), overflow: 'hidden', flexShrink: 0 }}><CachedImage url={b.imageURL} size={28} /></span>
              <span style={rounded(15, 800)}>{b.name}</span>
            </button>
          ))}
        </div>
      ) : null}
    </>
  )
}

const whisperLabel = { ability: t('申请发动能力'), talk: t('申请私聊'), text: '' }

/** 私信说书人：和说书人的全部往来（以前单独的“记录”页也并进来了），下面写 */
function WhisperPage({ onClose }: { onClose: () => void }) {
  const sent = usePlayer((s) => s.sent)
  const sending = usePlayer((s) => s.sending)
  const myName = usePlayer((s) => s.name)
  const [text, setText] = useState('')
  const inbox = usePlayer((s) => s.inbox)
  const scroller = useRef<HTMLDivElement>(null)
  // 和说书人的往来排在一起：我发的、他发来的文字、他让我选人、打字回答的问题和我的回答。发角色、看魔典只在中间写一行，不写是什么角色
  const lines = useMemo(() => {
    /** 同座位时，和我一起坐的人发的：写上是他发的 */
    const byMate = (by: string | undefined, state?: string) => (by && by !== myName ? [t('{name} 发的', { name: by }), state].filter(Boolean).join(' · ') : state)
    const out: { id: string; at: number; phase: string; mine: boolean; body: string; state?: string; note?: boolean }[] = sent.map((w) => ({
      id: w.id, at: w.sentAt, phase: w.phase, mine: true, state: byMate(w.by, w.readAt ? t('说书人已读') : t('未读')),
      body: w.kind !== 'text' && w.text ? t('{label}：{text}', { label: whisperLabel[w.kind], text: w.text }) : whisperLabel[w.kind] || w.text,
    }))
    for (const m of inbox) {
      if (m.cancelled) continue
      const said = { id: m.id, at: m.sentAt, phase: m.phase, mine: false }
      if (m.kind === 'text') out.push({ ...said, body: m.text })
      else if (m.kind === 'role') out.push({ ...said, note: true, body: t('说书人发来了你的角色') })
      else if (m.kind === 'grimoire') out.push({ ...said, note: true, body: t('说书人给你看了魔典') })
      else if (m.kind === 'choose' || m.kind === 'ask') {
        const what = m.kind === 'ask' || isTextChoose(m) ? t('说书人请你发动能力') : t('请选 {what}', { what: chooseWhat(m) })
        out.push({ ...said, body: m.kind === 'choose' && !isTextChoose(m) && m.text ? `${what}\n${m.text}` : m.text || what })
        const answer = m.kind === 'ask' ? (m.reply === undefined ? undefined : m.reply || t('这次不发动')) : m.picks && chooseResult(m)
        if (answer !== undefined) out.push({ id: `${m.id}-reply`, at: m.readAt ?? m.sentAt, phase: m.phase, mine: true, body: answer, state: byMate(m.by) })
      }
    }
    return out.sort((a, b) => a.at - b.at)
  }, [sent, inbox, myName])
  // 开着这一页时发来的文字，显示出来就算看过了（页面在前台才算）
  useEffect(() => {
    const fresh = inbox.filter((m) => m.kind === 'text' && !m.readAt && !m.cancelled)
    if (!fresh.length) return
    const mark = () => { if (document.visibilityState === 'visible') fresh.forEach((m) => ackMessage(m.id)) }
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => document.removeEventListener('visibilitychange', mark)
  }, [inbox])
  const count = lines.length + sending.length
  const stamps = useMemo(() => chatStamps(lines.map((l) => l.at)), [lines])
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [count])
  const send = () => {
    const body = text.trim()
    if (!body) return
    // 没连上也先记着，连上后自动发出（气泡下面写“发送中”）
    sendWhisper('text', body)
    setText('')
  }
  const note: React.CSSProperties = { ...rounded(12, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)' }
  const bubble = (id: string, body: string, mine: boolean, state?: string, pending = false) => (
    <div key={id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', display: 'flex', flexDirection: 'column', gap: 2, alignItems: mine ? 'flex-end' : 'flex-start' }}>
      <span className="selectable-text" style={{
        ...rounded(16, 700), padding: '8px 12px', borderRadius: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.35,
        ...(pending ? { border: '1.5px dashed var(--muted)', color: 'var(--ink)' } : !mine ? { border: '1px solid var(--line)', color: 'var(--ink)' } : { border: '1px solid var(--line)', background: 'var(--ink)', color: 'var(--paper)' }),
      }}>{body}</span>
      {state ? <span style={note}>{state}</span> : null}
    </div>
  )
  return (
    <div style={{ ...page, zIndex: 40, gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ ...rounded(22, 900), flex: 1 }}>{t('私信说书人')}</div>
        <CloseButton onClick={onClose} />
      </div>
      <OffTableNote />
      <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {count === 0 ? <div style={{ ...rounded(15, 600), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{t('还没有往来')}</div> : null}
        {lines.map((w, i) => {
          // 换了阶段（第一夜、第1天……）写一行，后面带时间；同一阶段里隔了 5 分钟以上也写时间，和群聊一样（2026-12-12 用户要的）
          const newPhase = !!w.phase && w.phase !== lines[i - 1]?.phase
          const time = newPhase ? <PhaseDivider key={`${w.id}-phase`} phase={w.phase} at={w.at} />
            : stamps[i] ? <span key={`${w.id}-time`} style={{ ...note, alignSelf: 'center', paddingTop: 4 }}>{chatTimeText(w.at)}</span> : null
          return [time, w.note ? <span key={w.id} style={{ ...note, alignSelf: 'center' }}>{w.body}</span> : bubble(w.id, w.body, w.mine, w.state)]
        })}
        {sending.map((w) => bubble(w.id, w.text, true, t('发送中…'), true))}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexShrink: 0 }}>
        <PlainTextArea value={text} onChange={setText} maxLength={500} placeholder={t('想和说书人说的话')} style={{ ...field, flex: 1, minHeight: 48, maxHeight: 140, lineHeight: 1.4 }} />
        <button disabled={!text.trim()} onClick={send} style={{ ...rounded(17, 900), padding: '0 16px', height: 48, borderRadius: 14, background: 'var(--ink)', color: 'var(--paper)', opacity: text.trim() ? 1 : 0.35, flexShrink: 0 }}>{t('发送')}</button>
      </div>
    </div>
  )
}

/** 玩家列表：几号、昵称、在线、死活、死人票。随时能看，选人时不用抬头对座位 */
const statBox: React.CSSProperties = {
  flex: 1, display: 'flex', flexDirection: 'column', gap: 2, padding: '8px 12px', borderRadius: 14, minWidth: 0,
  background: 'color-mix(in srgb, var(--ink) 8%, transparent)',
}

function PlayersPage({ onClose }: { onClose: () => void }) {
  return (
    <div style={{ ...page, zIndex: 40, gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <div style={{ ...rounded(22, 900), flex: 1 }}>{t('玩家列表')}</div>
        <button aria-label={t('关闭')} onClick={onClose} style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--ink)', color: 'var(--paper)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <SFIcon name="xmark" size={22} weight="bold" />
        </button>
      </div>
      <PlayersList />
    </div>
  )
}

/** 玩家列表的内容：活着几个、默认配置，下面每个座位一行（谁坐着、死了没、死人票）。玩家列表页和没被允许看魔典的旁观页共用 */
function PlayersList() {
  const room = usePlayer((s) => s.room)
  const mySeat = usePlayer((s) => s.seat)
  const travelers = usePlayer((s) => s.script?.travelerSeats ?? 0)
  const seats = room?.seats ?? []
  // 场上活着几个（说书人还没同步死活时 alive 是空的，算全活）
  const alive = seats.filter((_, i) => room?.alive?.[i] !== false).length
  const setup = defaultSetup(seats.length - travelers)
  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
        <div style={statBox}>
          <span style={rounded(13, 700)}>{t('场上活着')}</span>
          <span style={rounded(22, 900)}>{t('{a} / {n} 人', { a: alive, n: seats.length })}</span>
        </div>
        {setup ? (
          // 英文的类型名长（Townsfolk、Outsider），这一格放宽一点，左边“场上活着”只写“6 / 8”用不了那么宽
          <div style={{ ...statBox, flex: isEnglish ? 2.4 : 1.6 }}>
            <span style={{ ...rounded(13, 700), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{travelers ? t('默认配置（+{n} 旅行者）', { n: travelers }) : t('默认配置')}</span>
            <span style={{ display: 'flex', justifyContent: 'space-between', gap: isEnglish ? 8 : 4 }}>
              {[t('镇民'), t('外来者'), t('爪牙'), t('恶魔')].map((label, k) => (
                <span key={k} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0 }}>
                  <span style={rounded(22, 900)}>{setup[k]}</span>
                  <span style={{ ...rounded(11.5, 700), color: 'color-mix(in srgb, currentColor 70%, transparent)', whiteSpace: 'nowrap' }}>{label}</span>
                </span>
              ))}
            </span>
          </div>
        ) : null}
      </div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {seats.map((s, i) => {
          const dead = room?.alive?.[i] === false
          const vote = room?.deadVote?.[i] !== false
          const cause = deathCauseText(room?.deaths?.find((d) => d.seat === i))
          return (
            <div key={i} style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', borderRadius: 14,
              border: i === mySeat ? '3px solid var(--ink)' : '2px solid color-mix(in srgb, var(--ink) 35%, transparent)', opacity: dead ? 0.6 : 1,
            }}>
              {/* 没人坐的座位（没人用手机）：号码空心虚线圈，名字处淡淡写“空座位”，和真的昵称分开 */}
              <span style={{
                width: 40, height: 40, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box',
                ...(s.taken ? { background: 'var(--ink)', color: 'var(--paper)' } : { border: '2.5px dashed color-mix(in srgb, var(--ink) 45%, transparent)', color: 'color-mix(in srgb, var(--ink) 60%, transparent)' }),
                ...rounded(19, 900),
              }}>{i + 1}</span>
              {/* 登录了、挑了头像的人，名字前面放他的头像 */}
              {s.taken && s.avatar ? <LazyAvatar avatar={s.avatar} name={s.name} size={30} /> : null}
              {s.taken ? (
                <span style={{ ...rounded(18, 800), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {s.name || t('（没填昵称）')}{i === mySeat ? t('（我）') : ''}
                </span>
              ) : (
                <span style={{ ...rounded(15, 600), flex: 1, minWidth: 0, color: 'color-mix(in srgb, var(--ink) 50%, transparent)', whiteSpace: 'nowrap' }}>{t('空座位')}</span>
              )}
              {dead ? <span style={{ ...rounded(14, 800), flexShrink: 0 }}>{vote ? t('{cause} · 有死人票', { cause }) : t('{cause} · 票已用', { cause })}</span> : null}
            </div>
          )
        })}
      </div>
    </>
  )
}

/** 开通知：说书人找你时，就算切到别的 app 也会弹提醒 */
function PushPrompt() {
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
    if (next === 'granted' && !(await syncPush())) setError(t('没开成，等一下再试'))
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
        <span style={{ ...rounded(15, 800), flex: 1, minWidth: 0 }}>{t('通知没开')}</span>
        <span style={rounded(15, 900)}>{t('去开启')}</span>
      </button>
    )
  }
  const text = state === 'ios-install'
    ? t('iPhone 要先添加到主屏幕才能收提醒：先在顶上的“账号”里离开座位，再点 Safari 的分享按钮，选“添加到主屏幕”，从主屏幕打开重新进房间')
    : state === 'unsupported'
      ? t('夜里请一直开着这个页面，不然会错过说书人找你。')
      : t('锁屏、切到别的 app 时，说书人找你不会提醒，容易错过。')
  return (
    <div role="alert" style={{ ...red, display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <SFIcon name="bell.slash" size={24} weight="bold" />
        <div style={{ ...rounded(19, 900), flex: 1, minWidth: 0 }}>{state === 'unsupported' ? t('这个浏览器收不了通知') : t('通知没开')}</div>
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

/** 这一局剧本的全部角色能力和夜晚顺序：和说书人手机上的“全部角色能力”是同一页 */
function ScriptPage({ onClose }: { onClose: () => void }) {
  const script = usePlayer((s) => s.script)
  const [saving, setSaving] = useState(false)
  const data = useMemo<LayoutData>(() => {
    const toChars = (list: ScriptCharacter[] | undefined) => (list ?? []).map((c) => makeCharacter({
      id: c.id || c.name, name: c.name, ability: c.ability, imageURL: c.imageURL, team: c.team as Team,
      firstNightOrder: c.firstNightOrder ?? 0, otherNightOrder: c.otherNightOrder ?? 0,
    }))
    return { playableCharacters: toChars(script?.characters), travelersInPlay: toChars(script?.travelers), fabledInPlay: toChars(script?.fabled), jinxes: script?.jinxes ?? [], infoOrder: script?.infoOrder }
  }, [script])
  const save = async () => {
    setSaving(true)
    const { saveCharacterInfosImage } = await loadCharacterInfos()
    await saveCharacterInfosImage(data, script?.name ?? '')
    setSaving(false)
  }
  return <Suspense fallback={null}><CharacterInfosPage data={data} isSavingImage={saving} onSave={() => { void save() }} onClose={onClose} /></Suspense>
}

const winnerText = (w: string) => (w === 'evil' ? t('邪恶阵营胜利') : t('善良阵营胜利'))

/** 游戏结束：赢了放礼炮、显示胜利，输了显示失败；下面是复盘（时间线和 AI 复盘） */
function EndView() {
  const ended = usePlayer((s) => s.room?.ended)
  const seat = usePlayer((s) => s.seat)
  const final = usePlayer((s) => s.final)
  const code = usePlayer((s) => s.code)
  const linked = usePlayer((s) => s.accountName)
  const seats = usePlayer((s) => s.room?.seats)
  const mine = usePlayer((s) => s.mvpPick)
  const [replay, setReplay] = useState(0)

  if (!ended) return null
  // 和中转记战绩用的编号一样（relay 的 recordPlays）
  const gameID = (final?.game as { gameID?: unknown } | null | undefined)?.gameID
  // 手里的复盘是不是这一局的：断线时说书人开了新的一局又结束了，没收到中间那次“没结束”，旧复盘还在，新的还在路上。
  // 这时不按旧复盘算成就发给说书人（会把上一局的成就当成这局的）
  const fresh = !ended.gameId || ended.gameId === (typeof gameID === 'string' ? gameID.slice(0, 64) : '')
  const gameId = ended.playId || (typeof gameID === 'string' && gameID ? gameID.slice(0, 64) : `${code}-${ended.version}`)
  const won = seat >= 0 && seat < ended.results.length ? ended.results[seat] : null
  const color = ended.winner === 'evil' ? 'var(--demon)' : 'var(--townsfolk)'

  return (
    // 整页一起往下滑：输赢、MVP、我的表现、成就，下面是时间线和 AI 复盘
    <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 8 }}>
      {won ? <Confetti replay={replay} /> : null}
      <button
        onClick={() => { if (won) setReplay((r) => r + 1) }}
        style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '18px 12px', borderRadius: 20, flexShrink: 0,
          // 2026-12-19 改版：赢了是浅浅的阵营色底、阵营色粗框和字，不再是整块饱和色
          background: won ? `color-mix(in srgb, ${inkOf(color)} 14%, var(--paper))` : 'transparent', color: won ? inkOf(color) : 'var(--ink)',
          border: won ? 'none' : '1px solid var(--line)', boxShadow: won ? `inset 0 0 0 2.5px ${inkOf(color)}` : undefined, animation: 'st-rise .4s cubic-bezier(.2,.8,.2,1)',
        }}
      >
        <span style={rounded(won === null ? 30 : 44, 900)}>{won === null ? winnerText(ended.winner) : won ? <HangingMark text={t('胜利！')} /> : t('失败')}</span>
        <span style={{ ...rounded(16, 800), color: 'color-mix(in srgb, currentColor 85%, transparent)' }}>{won === null ? t('游戏结束') : winnerText(ended.winner)}</span>
      </button>
      {/* 玩家评选 MVP：入座的人投票，公布后显示结果；和给说书人打分一起放在最上面，结束后第一眼就看到 */}
      {ended.mvp && (ended.mvp.total > 0 || ended.mvp.winners) ? (
        <MvpCard
          mvp={ended.mvp}
          seats={(seats ?? []).map((s, i) => ({ nick: s.name, role: final?.roles?.[i] }))}
          mine={mine}
          me={seat}
          onPick={seat >= 0 && !ended.mvp.winners ? (i) => { voteMvp(i) } : undefined}
        />
      ) : null}
      {/* 给说书人点赞、点踩（匿名）：入座的人才有 */}
      {seat >= 0 ? <RateHost /> : null}
      {seat >= 0 ? <AccountLine when="end" /> : null}
      {/* 我的表现 / 全场表现：提名、投票、怎么死的（从复盘里算，和记战绩的算法一样）；旁观的人只有全场 */}
      {seat >= 0 && final?.game ? <Suspense fallback={null}><PerfFromFinal final={final} seat={seat} names={seats?.map((x) => x.name)} /></Suspense> : null}
      {seat < 0 && final?.game ? <Suspense fallback={null}><PerfCard final={final} seat={-1} names={seats?.map((x) => x.name)} /></Suspense> : null}
      {/* 这局达成的成就：游戏结束了、这个座位登录了账号、复盘到了才算；MVP 公布了再算一遍。算好了告诉说书人（他那边做成就统计） */}
      {seat >= 0 && linked && final?.game && fresh ? <Suspense fallback={null}><EndAchievements gameId={gameId} version={ended.version * 2 + (ended.mvp?.winners ? 1 : 0)} onList={sendAchievements} /></Suspense> : null}
      {!final?.game ? (
        <div style={{ ...rounded(15, 600), opacity: 0.6, textAlign: 'center' }}>{t('正在取复盘…')}</div>
      ) : <Suspense fallback={<div style={{ ...rounded(15, 600), opacity: 0.6, textAlign: 'center' }}>{t('正在取复盘…')}</div>}><FinalReview final={final} maker={seat >= 0 ? <Suspense fallback={null}><PlayerRecapMaker final={final} /></Suspense> : undefined} /></Suspense>}
    </div>
  )
}

/**
 * 说书人为下一局开了新房间（2026-12-12 删掉沿用房间后加的）：顶上一条，点“进入”离开这里的座位、进新房间。
 * 没登录、看不到好友房间的人也能直接过去
 */
function NextRoomBar() {
  const next = usePlayer((s) => s.room?.nextRoom)
  if (!next) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 16, background: 'var(--ink)', color: 'var(--paper)', flexShrink: 0 }}>
      <span style={{ ...rounded(16, 800), flex: 1, minWidth: 0 }}>{t('说书人开了新房间 {code}', { code: next })}</span>
      <button onClick={() => moveToRoom(next)} style={{ ...rounded(15, 900), padding: '8px 16px', borderRadius: 999, background: 'var(--paper)', color: 'var(--ink)', flexShrink: 0 }}>{t('进入')}</button>
    </div>
  )
}

/** 旁观页右上角的“退出”：直接退出房间，或者改成入座（以前只有“入座”，想走要先入座再退出房间，2026-12-19 用户要的） */
function leaveWatch() {
  showAlert({
    title: t('不旁观了？'),
    message: t('退出房间回到输入房间号的页面；入座就去选座位，参加这一局。'),
    sheet: true,
    buttons: [
      { label: t('退出房间'), role: 'destructive', action: () => leaveRoom(true) },
      { label: t('入座'), action: stopWatching },
      { label: t('取消'), role: 'cancel' },
    ],
  })
}

/** 游戏结束后右上角一个“退出房间”：以前要到账号页里点“离开座位”，不好找（2026-12-12 用户要的） */
function ExitRoomButton() {
  const seated = usePlayer((s) => s.seat >= 0)
  return (
    <button style={{ ...rounded(15, 900), padding: '9px 14px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)', border: '1px solid var(--line)', flexShrink: 0, whiteSpace: 'nowrap' }} onClick={() => showAlert({
      title: t('退出房间？'), message: seated ? t('座位会空出来，回到输入房间号的页面。') : t('回到输入房间号的页面。'),
      buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('退出'), role: 'destructive', action: () => leaveRoom(true) }],
    })}>{t('退出房间')}</button>
  )
}

/** 结尾的感叹号挂在外面，不占居中的宽度：“胜利！”的“胜利”和下面一行对齐（全角“！”右边还空着半个字） */
function HangingMark({ text }: { text: string }) {
  const m = /^(.*?)([！!]+)$/.exec(text)
  if (!m) return <>{text}</>
  return <span style={{ position: 'relative' }}>{m[1]}<span style={{ position: 'absolute', left: '100%' }}>{m[2]}</span></span>
}

const clock = (seconds: number) => {
  const secs = Math.max(0, Math.floor(seconds))
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(Math.floor(secs / 3600))}:${two(Math.floor((secs % 3600) / 60))}:${two(secs % 60)}`
}

/** 说书人开着倒计时（走着，或者停在中途、到点了）时剩几秒；没开倒计时、还没开始走的是 null */
function useCountdown(): { left: number; total: number; running: boolean } | null {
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
function BigCountdown({ left, total, running }: { left: number; total: number; running: boolean }) {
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
function TimerBar() {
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
    <div style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 14, border: '2px solid color-mix(in srgb, var(--ink) 35%, transparent)', flexShrink: 0 }}>
      {cell(t('本局'), clock((server - timer.gameStart) / 1000))}
      {cell(timer.night ? t('夜晚') : t('白天'), clock((server - timer.phaseStart) / 1000))}
      {cell(countdown ? t('倒计时') : t('计时器'), clock(shown), timeUp && now % 2000 < 1000)}
    </div>
  )
}

/** 第一次入座弹出的使用说明（看过存在 RoomIntroSeen，以前的 RoomFirstHint 是一行小字版）；账号页“使用说明”能再打开 */
const INTRO_KEY = 'RoomIntroSeen'
function FirstHint() {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(INTRO_KEY) === '1' } catch { return false } })
  if (hidden) return null
  const close = () => {
    try { localStorage.setItem(INTRO_KEY, '1') } catch { /* 存不了就算了 */ }
    setHidden(true)
  }
  return <IntroSheet onClose={close} />
}

function IntroSheet({ onClose }: { onClose: () => void }) {
  const rows: [string, string, string][] = [
    ['moon', t('夜里看手机'), t('说书人发来的信息、要你选人，会出现在屏幕中间，看完点确认。夜里请保持页面开着，屏幕会一直亮着。')],
    ['lock', t('我的角色'), t('长按底部的按钮查看角色，松手就盖上。开始游戏后会自动锁住，免得被旁边的人看到，想看时先点锁解开。')],
    ['person.2', t('玩家'), t('谁还活着、谁有死人票、怎么死的，还有这个人数的默认配置。')],
    ['doc.on.doc', t('角色'), t('这个剧本的全部角色和能力，可以存成图片。')],
    ['person.crop.circle', t('账号'), t('登录后记战绩和成就；换座位、离开座位、改语言也在这里。')],
    ['pencil', t('笔记'), t('圆盘上点座位，标他是什么角色、像善良还是邪恶；也能随手写文字。只存在这台手机上。')],
    ['paperplane.fill', t('私信说书人'), t('想发动能力、想私聊，写好发给说书人。他发给你的信息、你每晚选了谁，也都在里面。')],
    ['eye.slash', t('别截图，别给别人看'), t('角色、信息、私信都只给你一个人看。拿屏幕或截图给别人看，线下对局里做不到，算场外；有提线木偶、疯子、双生花这类角色时，恶魔、爪牙的信息一给别人看就是铁证。')],
  ]
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'var(--sheetdim)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, animation: 'st-fade .2s ease-out' }}>
      <div role="dialog" aria-label={t('使用说明')} className="scroll-hidden" style={{
        width: 380, maxWidth: '100%', maxHeight: '100%', overflowY: 'auto', background: 'var(--paper)', color: 'var(--ink)', borderRadius: 22,
        border: '1px solid var(--line)', padding: '18px 16px 16px', display: 'flex', flexDirection: 'column', gap: 12, animation: 'st-pop .25s ease-out',
      }}>
        <div style={rounded(22, 900)}>{t('怎么用')}</div>
        {rows.map(([icon, title, text]) => (
          <div key={title} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <span style={{ width: 32, height: 32, borderRadius: '50%', border: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <SFIcon name={icon} size={16} />
            </span>
            <div style={{ flex: 1, minWidth: 0, lineHeight: 1.4 }}>
              <div style={rounded(15.5, 900)}>{title}</div>
              <div style={{ ...rounded(13.5, 600), opacity: 0.75 }}>{text}</div>
            </div>
          </div>
        ))}
        <button onClick={onClose} style={{ ...bigButton(true), padding: '12px 0', marginTop: 4 }}>{t('知道了')}</button>
      </div>
    </div>
  )
}

/**
 * 笔记：两页。圆盘：座位围成一圈，点座位标角色、阵营、备注（SeatNotes）；文字：像备忘录一样随手记。
 * 都自动存在这台手机上，每局开始游戏时清空（roleLock.ts 的 autoClearNotes），也可以自己清空。上次看的哪页存在 RoomNotesTab
 */
const NOTES_KEY = 'RoomPlayerNotes'
const NOTES_TAB_KEY = 'RoomNotesTab'
function NotesPage({ onClose }: { onClose: () => void }) {
  const [tab, setTabState] = useState<'circle' | 'text'>(() => { try { return localStorage.getItem(NOTES_TAB_KEY) === 'text' ? 'text' : 'circle' } catch { return 'circle' } })
  const setTab = (v: 'circle' | 'text') => {
    setTabState(v)
    try { localStorage.setItem(NOTES_TAB_KEY, v) } catch { /* 存不了就算了 */ }
  }
  const [text, setText] = useState(() => { try { return localStorage.getItem(NOTES_KEY) ?? '' } catch { return '' } })
  const [saved, setSaved] = useState(true)
  const change = (v: string) => {
    setText(v)
    try { localStorage.setItem(NOTES_KEY, v); setSaved(true) } catch { setSaved(false) }
    noteEdited(usePlayer.getState().clockOffset, usePlayer.getState().room?.code)
  }
  return (
    <div style={{ ...page, zIndex: 40, gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ ...rounded(22, 900), flex: 1 }}>{t('笔记')}</div>
        {tab === 'text' ? <span style={{ ...rounded(13, 700), color: 'color-mix(in srgb, currentColor 55%, transparent)' }}>{saved ? t('已自动保存') : t('存不下了')}</span> : null}
        <button aria-label={t('关闭')} onClick={onClose} style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--ink)', color: 'var(--paper)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <SFIcon name="xmark" size={22} weight="bold" />
        </button>
      </div>
      {tab === 'circle' ? <Suspense fallback={<div style={{ flex: 1 }} />}><SeatNotes /></Suspense> : (<>
      <PlainTextArea
        value={text}
        onChange={change}
        placeholder={t('谁报了什么身份、你的推理……只存在这台手机上')}
        style={{ ...field, flex: 1, minHeight: 0, lineHeight: 1.5 }}
      />
      <button
        style={{ ...rounded(15, 800), alignSelf: 'center', padding: '6px 16px', borderRadius: 999, border: '1px solid var(--line)', opacity: text ? 1 : 0.35, flexShrink: 0 }}
        disabled={!text}
        onClick={() => {
          // 先收起键盘再弹确认框：iPhone 上键盘开着时弹窗，关掉后页面可能卡在半截
          ;(document.activeElement as HTMLElement | null)?.blur?.()
          showAlert({
            title: t('清空笔记？'), message: t('清空后找不回来。'),
            buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('清空'), role: 'destructive', action: () => change('') }],
          })
        }}
      >{t('清空')}</button>
      </>)}
      {/* 圆盘和文字的切换放在最下面，拇指够得着 */}
      <div style={{ display: 'flex', gap: 8, flexShrink: 0, justifyContent: 'center' }}>
        <STChoice selected={tab === 'circle'} onClick={() => setTab('circle')}><span style={rounded(15, 800)}>{t('圆盘')}</span></STChoice>
        <STChoice selected={tab === 'text'} onClick={() => setTab('text')}><span style={rounded(15, 800)}>{t('文字')}</span></STChoice>
      </div>
    </div>
  )
}

// ——— 群（说书人拉的） ———
/** 每个群看到了哪条（时间），算未读用；存在这台手机上 */
const GROUP_READ_KEY = 'RoomGroupRead'
/** 看过群消息后发的事件（主页面的群聊按钮跟着更新红色数字） */
const GROUP_SEEN_EVENT = 'group-seen'
function readGroupSeen(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(GROUP_READ_KEY) ?? '{}') as Record<string, number> } catch { return {} }
}
function markGroupSeen(id: string, at: number) {
  const seen = readGroupSeen()
  if ((seen[id] ?? 0) >= at) return
  try { localStorage.setItem(GROUP_READ_KEY, JSON.stringify({ ...seen, [id]: at })) } catch { /* 存不了就算了 */ }
  // 主页面的群聊按钮也要跟着去掉红色数字
  window.dispatchEvent(new Event(GROUP_SEEN_EVENT))
}
const groupTitle = (g: GroupInfo) => g.name || t('群聊')

/** 别人发的、还没看的条数（看过了会发 group-seen，重新算） */
function useGroupUnread(version: number) {
  const groups = usePlayer((s) => s.groups)
  const seat = usePlayer((s) => s.seat)
  const [seenTick, setSeenTick] = useState(0)
  useEffect(() => {
    const bump = () => setSeenTick((n) => n + 1)
    window.addEventListener(GROUP_SEEN_EVENT, bump)
    return () => window.removeEventListener(GROUP_SEEN_EVENT, bump)
  }, [])
  return useMemo(() => {
    const seen = readGroupSeen()
    const out: Record<string, number> = {}
    for (const g of groups) out[g.id] = g.messages.filter((m) => m.from !== seat && m.at > (seen[g.id] ?? 0)).length
    return out
    // version、seenTick：看过以后重新算
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, seat, version, seenTick])
}

/** 按钮右上角的红色数字（未读条数），0 不显示 */
function CountDot({ n }: { n: number }) {
  if (!n) return null
  return (
    <span style={{
      position: 'absolute', top: -9, right: -7, minWidth: 24, height: 24, padding: '0 6px', borderRadius: 12, background: 'var(--warningRed)', color: '#fff',
      border: '2px solid var(--mainbg)', ...rounded(13, 900), display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>{n}</span>
  )
}

/**
 * 主页面上的群入口：人人都有（不写群名，免得被旁边的人看到）。
 * 有新消息只在右上角放一个和字同色的小点，不用红色数字，旁边的人瞄一眼看不出来
 */
function GroupButton({ onClick }: { onClick: () => void }) {
  const unread = useGroupUnread(0)
  const total = Object.values(unread).reduce((a, b) => a + b, 0)
  return (
    <button onClick={onClick} aria-label={total ? t('群聊，有新消息') : t('群聊')} style={{ ...bigButton(false), flex: 1, position: 'relative', padding: '15px 4px' }}>
      {t('群聊')}
      {total ? <span style={{ position: 'absolute', top: 8, right: 9, width: 7, height: 7, borderRadius: '50%', background: 'var(--ink)', opacity: 0.75 }} /> : null}
    </button>
  )
}

/** 拉群申请：选要拉进群的人（群名可以不写），发给说书人，同意了才建群，被拉的人才看得到 */
function GroupAskPage({ onClose }: { onClose: () => void }) {
  const seat = usePlayer((s) => s.seat)
  const seats = usePlayer((s) => s.room?.seats) ?? []
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const [flash, setFlash] = useState('')
  const toggle = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))
  const send = () => { if (askGroup(name.trim(), picked)) onClose(); else setFlash(t('网不好，连上后再发')) }
  return (
    <div style={{ ...page, zIndex: 41, gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ ...rounded(22, 900), flex: 1 }}>{t('拉群##申请')}</div>
        <CloseButton onClick={onClose} />
      </div>
      <div style={{ ...rounded(14, 700), lineHeight: 1.45, opacity: 0.65 }}>{t('选要拉进群的人。说书人同意后群才会建好，被拉的人才看得到。')}</div>
      <PlainTextArea singleLine value={name} onChange={setName} maxLength={20} placeholder={t('群名（可以不写）')} style={field} />
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8, alignContent: 'start' }}>
        {seats.map((x, i) => {
          if (i === seat) return null
          const on = picked.includes(i)
          return (
            <button key={i} onClick={() => toggle(i)} style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '10px 6px', borderRadius: 14, border: '1px solid var(--line)',
              background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)', minWidth: 0,
            }}>
              <span style={rounded(18, 900)}>{t('{n}号', { n: i + 1 })}</span>
              <span style={{ ...rounded(13, 700), opacity: x.name ? 0.85 : 0.5, maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.name || t('还没人坐')}</span>
            </button>
          )
        })}
      </div>
      {flash ? <div style={{ ...rounded(14, 800), color: 'var(--warningRed)' }}>{flash}</div> : null}
      <button disabled={!picked.length} onClick={send} style={bigButton(true, !picked.length)}>
        {picked.length ? t('发给说书人（{n} 人）', { n: picked.length }) : t('发给说书人')}
      </button>
    </div>
  )
}

/** 我的拉群申请：等说书人同意时能撤回；说书人没同意时告诉我，点“知道了”收起 */
function GroupAskStatus() {
  const ask = usePlayer((s) => s.groupAsk)
  const seats = usePlayer((s) => s.room?.seats)
  if (!ask) return null
  const names = ask.seats.map((x) => (seats?.[x]?.name ? t('{n}号 {name}', { n: x + 1, name: seats[x].name }) : t('{n}号', { n: x + 1 }))).join(t('、'))
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--paper)', flexShrink: 0 }}>
      <div style={{ ...rounded(14, 800), flex: 1, minWidth: 0, lineHeight: 1.4 }}>
        {ask.declined ? t('说书人没有同意拉群：{names}', { names }) : t('已申请拉群：{names}。等说书人同意', { names })}
      </div>
      <button onClick={() => { clearGroupAsk() }} style={{ ...rounded(14, 900), padding: '6px 12px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink)', flexShrink: 0 }}>
        {ask.declined ? t('知道了') : t('撤回')}
      </button>
    </div>
  )
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button aria-label={t('关闭')} onClick={onClick} style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--ink)', color: 'var(--paper)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <SFIcon name="xmark" size={22} weight="bold" />
    </button>
  )
}

/** 群聊页右上角“拉群”：选人发给说书人，同意了才建 */
function AskGroupButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ ...rounded(15, 900), height: 40, padding: '0 14px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
      <SFIcon name="plus" size={15} weight="bold" />{t('拉群##申请')}
    </button>
  )
}

/** 群聊页：说书人拉进来的人和说书人都能发；几个群就上面切换。右上角可以申请拉群 */
function GroupPage({ onClose }: { onClose: () => void }) {
  const groups = usePlayer((s) => s.groups)
  const seat = usePlayer((s) => s.seat)
  const seats = usePlayer((s) => s.room?.seats)
  const myName = usePlayer((s) => s.name)
  const [asking, setAsking] = useState(false)
  const [current, setCurrent] = useState(groups[0]?.id ?? '')
  const [version, setVersion] = useState(0)
  const unread = useGroupUnread(version)
  const g = groups.find((x) => x.id === current) ?? groups[0]
  const [text, setText] = useState('')
  const [flash, setFlash] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const last = g?.messages.at(-1)?.at ?? 0
  // 打开着就算看过了；新消息来了滑到最下面
  useEffect(() => {
    if (!g) return
    markGroupSeen(g.id, last)
    setVersion((v) => v + 1)
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [g?.id, last]) // eslint-disable-line react-hooks/exhaustive-deps
  // 没被拉进群：和有群的人一样能打开，只是空的
  if (!g) {
    return (
      <div style={{ ...page, zIndex: 40, gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ ...rounded(22, 900), flex: 1 }}>{t('群聊')}</div>
          <AskGroupButton onClick={() => setAsking(true)} />
          <CloseButton onClick={onClose} />
        </div>
        <GroupAskStatus />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, textAlign: 'center', opacity: 0.6 }}>
          <SFIcon name="bubble.left.and.bubble.right" size={44} />
          <div style={rounded(17, 800)}>{t('你不在任何群里')}</div>
          <div style={{ ...rounded(14, 600), lineHeight: 1.45 }}>{t('说书人拉你进群后，群里的消息会在这里。也可以点“拉群”选人，说书人同意后就建好。')}</div>
        </div>
        {asking ? <GroupAskPage onClose={() => setAsking(false)} /> : null}
      </div>
    )
  }
  // 同座位时写发消息的那个人（by），不写合起来的“小明、小红”
  const who = (from: number, by?: string) => {
    const name = by || seats?.[from]?.name
    return from < 0 ? t('说书人') : name ? t('{n}号 {name}', { n: from + 1, name }) : t('{n}号', { n: from + 1 })
  }
  const stamps = chatStamps(g.messages.map((m) => m.at))
  const send = () => {
    const body = text.trim()
    if (!body) return
    // 没连上也先记着，连上后自动发出
    setText('')
    setFlash(sayInGroup(g.id, body) ? '' : t('网不好，连上后会自动发出'))
  }
  return (
    <div style={{ ...page, zIndex: 40, gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ ...rounded(22, 900), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{groupTitle(g)}</div>
        <AskGroupButton onClick={() => setAsking(true)} />
        <CloseButton onClick={onClose} />
      </div>
      {groups.length > 1 ? (
        <div className="scroll-hidden" style={{ display: 'flex', gap: 8, overflowX: 'auto', flexShrink: 0 }}>
          {groups.map((x) => (
            <button key={x.id} onClick={() => setCurrent(x.id)} style={{
              ...rounded(15, 900), padding: '5px 12px', borderRadius: 999, border: '1px solid var(--line)', flexShrink: 0, whiteSpace: 'nowrap',
              background: x.id === g.id ? 'var(--ink)' : 'var(--panel2)', color: x.id === g.id ? 'var(--paper)' : 'var(--ink)',
            }}>{groupTitle(x)}{unread[x.id] && x.id !== g.id ? ` · ${unread[x.id]}` : ''}</button>
          ))}
        </div>
      ) : null}
      <GroupAskStatus />
      <div style={{ ...rounded(13, 700), opacity: 0.6 }}>
        {t('成员：{names}', { names: g.seats.map((s) => who(s)).join(t('、')) || t('（没有人）') })}
      </div>
      <OffTableNote />
      <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {g.messages.length === 0 ? <div style={{ ...rounded(15, 600), opacity: 0.6 }}>{t('还没有人说话')}</div> : null}
        {g.messages.map((m, i) => {
          const me = m.from === seat
          // 像微信：隔了 5 分钟以上中间写时间；同一个人连着说，名字只写一次；和我同座位的人发的也写名字
          const stamp = stamps[i]
          const prev = g.messages[i - 1]
          const mate = me && !!m.by && m.by !== myName
          const named = (!me || mate) && (stamp || prev?.from !== m.from || prev?.by !== m.by)
          return (
            <Fragment key={m.id}>
              {stamp ? <div style={{ ...rounded(12, 700), alignSelf: 'center', color: 'color-mix(in srgb, currentColor 55%, transparent)', paddingTop: 4 }}>{chatTimeText(m.at)}</div> : null}
            <div style={{ alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '85%', display: 'flex', flexDirection: 'column', gap: 2, alignItems: me ? 'flex-end' : 'flex-start' }}>
              {named ? <span style={{ ...rounded(12, 800), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{mate ? m.by : who(m.from, m.by)}</span> : null}
              <span className="selectable-text" style={{
                ...rounded(16, 700), padding: '8px 12px', borderRadius: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.35,
                background: me ? 'var(--ink)' : m.from < 0 ? 'var(--paper)' : 'transparent', color: me ? 'var(--paper)' : 'var(--ink)', border: '1px solid var(--line)',
              }}>{m.text}</span>
            </div>
            </Fragment>
          )
        })}
      </div>
      {flash ? <div style={{ ...rounded(14, 800), color: 'var(--warningRed)' }}>{flash}</div> : null}
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexShrink: 0 }}>
        <PlainTextArea value={text} onChange={setText} maxLength={500} placeholder={t('发到群里')} style={{ ...field, flex: 1, minHeight: 48, maxHeight: 140, lineHeight: 1.4 }} />
        <button disabled={!text.trim()} onClick={send} style={{ ...rounded(17, 900), padding: '0 16px', height: 48, borderRadius: 14, background: 'var(--ink)', color: 'var(--paper)', opacity: text.trim() ? 1 : 0.35, flexShrink: 0 }}>{t('发送')}</button>
      </div>
      {asking ? <GroupAskPage onClose={() => setAsking(false)} /> : null}
    </div>
  )
}
