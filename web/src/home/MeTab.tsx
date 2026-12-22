// 主网站的“我的”：账号、战绩和成就的摘要、好友、说书记录、新手教程、设置。点开的战绩、成就、好友、一局盖在上面，左上角返回
import { lazy, Suspense, useEffect, useState } from 'react'
import { DeleteAccount, Profile, StoredNote } from '../account/AccountView'
import { FriendPage, FriendsSection } from '../account/Friends'
import { LoginOptions } from '../account/EmailLogin'
import { PlayDetail } from '../account/PlayDetail'
import { AchievementsPage, StatsSummary, StatsView, type OpenPlay } from '../account/StatsView'
import { YearReviewEntry } from '../account/YearReviewEntry'
import type { Achievement } from '../account/achievements'
import { lang as uiLang, savedLang, setLang, t, type Lang } from '../i18n'
import { accountAPI, accountAvailable, accountToken, useAccount } from '../net/account'
import { askPermission, getSubscription, isIOS, pushState, type PushState } from '../net/push'
import { ONLINE } from '../site'
import { showAlert } from '../ui/Alert'
import type { FriendInfo } from '../net/protocol'
import { archiveLoad, saveLastGame } from '../game/persistence'
import { ArchiveView } from '../settings/ArchiveView'
import { SetGroup, SetRow, SetSegments } from '../settings/SettingsKit'
import { SettingsView } from '../settings/SettingsView'
import { useSettings } from '../settings/store'
import { startAnyTutorial } from '../tutorial/ask'
import { useBackLayer } from '../ui/backLayer'
import { useCompact } from '../ui/compact'
import { AccentButton, HomeCard, HomeRow, HomeRows } from '../ui/HomeKit'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { useCanInstall } from './InstallTip'
import { OPEN_INSTALL } from './install'
import { joinOnline, resumeGame } from './launch'
import { isOwner } from '../net/owner'

// 站长后台：只有站长用，用到时才下载
const OwnerPage = lazy(() => import('./OwnerPage').then((m) => ({ default: m.OwnerPage })))

/** 说书记录里打开一局：记成最近的一局，到魔典里接着带、看复盘 */
async function openGame(id: string) {
  const data = await archiveLoad(id)
  if (!data) return
  saveLastGame(data)
  resumeGame()
}

/** records：打开就看说书记录（首页的“更多工具”过来的） */
export function MeTab({ records: startRecords = false, onRecords }: { records?: boolean; onRecords?: () => void }) {
  const compact = useCompact()
  const user = useAccount((s) => s.user)
  // 一层盖一层：全部战绩 → 一局；好友 → 好友的成就。下面的藏起来不卸载，返回时停在原来的位置
  const [stats, setStats] = useState(false)
  const [play, setPlay] = useState<OpenPlay | null>(null)
  const [badges, setBadges] = useState<Achievement[] | null>(null)
  const [friend, setFriend] = useState<FriendInfo | null>(null)
  const canInstall = useCanInstall()
  const [archive, setArchive] = useState(startRecords)
  const [owner, setOwner] = useState(false)
  const [backstage, setBackstage] = useState(false)
  const closeArchive = () => { setArchive(false); onRecords?.() }
  // 滑动返回和左上角的返回一样，一次退一层
  useBackLayer(archive, closeArchive)
  useBackLayer(!!user && stats, () => setStats(false))
  useBackLayer(!!user && !!friend, () => setFriend(null))
  useBackLayer(!!user && !!badges, () => setBadges(null))
  useBackLayer(!!user && !!play, () => setPlay(null))
  useBackLayer(!!user && owner && backstage, () => setBackstage(false))
  const uid = user?.id
  useEffect(() => {
    setOwner(false)
    if (uid) void isOwner(uid).then(setOwner)
  }, [uid])
  const covered = !!user && (stats || !!play || !!badges || !!friend || backstage)
  const side = compact ? 18 : 28
  const layer = (hidden: boolean, body: React.ReactNode) => (
    <div style={{ flex: 1, minHeight: 0, width: '100%', maxWidth: 760, margin: '0 auto', boxSizing: 'border-box', padding: `${compact ? 12 : 24}px ${side}px 0`, display: hidden ? 'none' : 'flex', flexDirection: 'column', gap: compact ? 12 : 18 }}>{body}</div>
  )
  const column: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: compact ? 20 : 24, minWidth: 0 }

  const account = !accountAvailable() ? (
    <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{t('服务器还没准备好，暂时不能用账号')}</div>
  ) : user ? (
    <><Profile storyteller /><YearReviewEntry /></>
  ) : (
    <HomeCard style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: 18 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <span style={rounded(21, 900)}>{t('登录')}</span>
        <span style={{ ...rounded(14, 600), color: 'var(--muted)', lineHeight: 1.5 }}>{t('登录后，说书人的存档和 AI 复盘自动同步，当玩家时记战绩。不登录也能用。')}</span>
      </div>
      <LoginOptions />
    </HomeCard>
  )
  const summary = user ? <StatsSummary onOpen={() => setStats(true)} onAchievements={setBadges} /> : null
  const friends = user ? <FriendsSection onOpen={setFriend} onJoin={joinOnline} /> : null
  const records = (
    <HomeRows><HomeRow first icon="list.bullet.clipboard" title={t('说书记录')} sub={t('带过的局：继续、复盘、导出')} onClick={() => setArchive(true)} />
      <HomeRow icon="questionmark.circle" title={t('新手教程')} sub={t('规则、怎么用三叉戟联机、怎么带局')} onClick={startAnyTutorial} />
      {owner ? <HomeRow icon="checkmark.shield" title={t('站长后台')} sub={t('全站对局、替说书人结算、补 AI 复盘、数据和反馈')} onClick={() => setBackstage(true)} /> : null}
      {canInstall ? <HomeRow icon="plus.app" title={t('添加到主屏幕')} sub={t('像 app 一样打开，能收提醒')} onClick={() => window.dispatchEvent(new Event(OPEN_INSTALL))} /> : null}
    </HomeRows>
  )
  const foot = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, ...rounded(13), color: 'var(--muted)', lineHeight: 1.5 }}>
      <div><StoredNote /></div>
      <DeleteAccount />
    </div>
  )

  return (
    <>
      <ArchiveView open={archive} onClose={closeArchive} onLoad={(id) => { void openGame(id) }} />
      {user && stats ? layer(!!play || !!badges, (<>
        <BackBar title={t('我的战绩')} onBack={() => setStats(false)} />
        <div className="scroll-hidden" style={{ ...column, flex: 1, minHeight: 0, overflowY: 'auto', paddingBottom: 30 }}><StatsView onOpen={setPlay} onAchievements={setBadges} /></div>
      </>)) : null}
      {user && friend ? layer(!!badges, <FriendPage friend={friend} onBack={() => setFriend(null)} onJoin={joinOnline} onAchievements={setBadges} />) : null}
      {user && badges ? layer(!!play, <AchievementsPage list={badges} onBack={() => setBadges(null)} />) : null}
      {user && play ? layer(false, <PlayDetail open={play} onBack={() => setPlay(null)} />) : null}
      {user && owner && backstage ? layer(false, <Suspense fallback={null}><OwnerPage onBack={() => setBackstage(false)} /></Suspense>) : null}
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: covered ? 'none' : 'block', padding: `${compact ? 14 : 32}px ${side}px 30px` }}>
        {compact || !user ? (
          <div style={{ ...column, maxWidth: 560, margin: '0 auto' }}>{account}<NotifyCard />{summary}{friends}{records}<Settings />{foot}</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 24, alignItems: 'start', maxWidth: 1200, margin: '0 auto' }}>
            <div style={column}>{account}<NotifyCard />{friends}</div>
            <div style={column}>{summary}{records}<Settings />{foot}</div>
          </div>
        )}
      </div>
    </>
  )
}

function BackBar({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
      <button onClick={onBack} style={{ ...rounded(16, 900), display: 'flex', alignItems: 'center', gap: 4, height: 38, padding: '0 14px 0 10px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink)', flexShrink: 0 }}>
        <SFIcon name="chevron.left" size={16} weight="bold" />{t('返回')}
      </button>
      <div style={rounded(22, 900)}>{title}</div>
    </div>
  )
}

/** 深色模式、语言，说书用的那些点开再看：和魔典里的设置是同一份 */
function Settings() {
  const appearance = useSettings((s) => s.appearance)
  const set = useSettings((s) => s.set)
  const lang = savedLang() ?? 'zh'
  const [all, setAll] = useState(false)
  useBackLayer(all, () => setAll(false))
  return (
    <SetGroup title={t('设置')}>
      <SetRow title={t('深色模式')} hint={appearance === 'game' ? t('入夜自动变深色，天亮变回浅色') : undefined}>
        <SetSegments<'light' | 'dark' | 'game'>
          full options={[['light', t('浅色')], ['dark', t('深色')], ['game', t('跟随昼夜')]]} value={appearance} onChange={(v) => set('appearance', v)}
        />
      </SetRow>
      <NotifyRow />
      <SetRow title={t('说书设置')} hint={t('魔典座位、带局习惯、AI')} chevron onClick={() => setAll(true)} />
      <SettingsView inMe open={all} onClose={() => setAll(false)} />
      {/* 中英都写，看不懂当前语言的人也找得到 */}
      <SetRow title="语言 · Language" right={ /* i18n-ignore */
        <SetSegments<Lang> options={[['zh', '中文'], ['en', 'English']]} value={lang} onChange={(v) => { if (v !== lang) setLang(v) }} /> /* i18n-ignore */
      } />
    </SetGroup>
  )
}

/**
 * 通知：权限整个网站一份，以前只在房间里问（玩家页的红色提醒、说书人的联机面板）。
 * “我的”里也能开：没开时账号下面放一张卡片（开好就消失），设置里一直有一行。
 * 登录着的话顺便用玩家页的订阅存到账号上，好友邀请、年度总结推得到（和 net/player.ts 的 syncAccountPush 一样）
 */
function useNotify() {
  const [state, setState] = useState<PushState>(pushState)
  useEffect(() => {
    const check = () => setState(pushState())
    document.addEventListener('visibilitychange', check)
    window.addEventListener(NOTIFY_CHANGED, check)
    return () => { document.removeEventListener('visibilitychange', check); window.removeEventListener(NOTIFY_CHANGED, check) }
  }, [])
  const saveToAccount = async () => {
    if (!accountToken()) return
    try {
      const sub = await getSubscription(ONLINE)
      if (sub) await accountAPI('/me/push', { body: { sub: { ...sub, lang: uiLang } } })
    } catch { /* 进房间时还会再存 */ }
  }
  const act = async () => {
    if (state === 'default') {
      const next = await askPermission()
      setState(next)
      window.dispatchEvent(new Event(NOTIFY_CHANGED))
      if (next === 'granted') void saveToAccount()
      return
    }
    if (state === 'ios-install') { window.dispatchEvent(new Event(OPEN_INSTALL)); return }
    if (state === 'granted') {
      void saveToAccount()
      showAlert({ title: t('通知已开启'), message: t('说书人找你、有人私信、好友邀请你进房间时，手机会弹提醒。想关闭的话，在系统设置里关闭三叉戟的通知。'), buttons: [{ label: t('好') }] })
      return
    }
    showAlert({
      title: state === 'denied' ? t('通知已关闭') : t('这个浏览器收不到通知'),
      message: state === 'denied'
        ? isIOS() ? t('到 iPhone 的“设置 > 通知”里找到三叉戟，打开“允许通知”。') : t('点地址栏左边的图标（或者浏览器的网站设置），把通知改成“允许”，再刷新页面。')
        : t('换成 Chrome、Safari 这类浏览器打开，或者添加到主屏幕后从主屏幕打开。'),
      buttons: [{ label: t('好') }],
    })
  }
  return { state, act: () => void act() }
}
const NOTIFY_CHANGED = 'trident-notify-changed'

function NotifyRow() {
  const { state, act } = useNotify()
  const detail = {
    granted: t('已开启'), default: t('未开启'), denied: t('已关闭'), 'ios-install': t('先添加到主屏幕'), unsupported: t('不支持'),
  }[state]
  return <SetRow title={t('通知')} hint={t('说书人找你、私信、好友邀请')} detail={detail} chevron onClick={act} />
}

/** 通知没开时放在账号下面，开好就消失；浏览器根本不支持的不放 */
function NotifyCard() {
  const { state, act } = useNotify()
  if (state === 'granted' || state === 'unsupported') return null
  const button = state === 'ios-install' ? t('先添加到主屏幕') : state === 'denied' ? t('怎么打开') : t('开启通知')
  return (
    <HomeCard style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <span style={{ width: 42, height: 42, borderRadius: 12, background: 'var(--accent)', color: 'var(--accentInk)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <SFIcon name="bell" size={22} />
        </span>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={rounded(17, 900)}>{state === 'denied' ? t('通知已关闭') : t('通知还没开')}</span>
          <span style={{ ...rounded(13.5, 600), color: 'var(--muted)', lineHeight: 1.45 }}>
            {state === 'ios-install' ? t('iPhone 要先把三叉戟添加到主屏幕，从主屏幕打开才能收到提醒。') : t('开了以后，说书人找你、有人私信、好友邀请你进房间时，手机会弹提醒。')}
          </span>
        </div>
      </div>
      <AccentButton onClick={act}>{button}</AccentButton>
    </HomeCard>
  )
}
