// 主网站的“我的”：账号、战绩和成就的摘要、好友、说书记录、新手教程、设置。点开的战绩、成就、好友、一局盖在上面，左上角返回
import { useState } from 'react'
import { DeleteAccount, Profile, StoredNote } from '../account/AccountView'
import { FriendPage, FriendsSection } from '../account/Friends'
import { LoginOptions } from '../account/EmailLogin'
import { PlayDetail } from '../account/PlayDetail'
import { AchievementsPage, StatsSummary, StatsView, type OpenPlay } from '../account/StatsView'
import { YearReviewEntry } from '../account/YearReviewEntry'
import type { Achievement } from '../account/achievements'
import { savedLang, setLang, t, type Lang } from '../i18n'
import { accountAvailable, useAccount } from '../net/account'
import type { FriendInfo } from '../net/protocol'
import { archiveLoad, saveLastGame } from '../game/persistence'
import { ArchiveView } from '../settings/ArchiveView'
import { SetGroup, SetRow, SetSegments } from '../settings/SettingsKit'
import { SettingsView } from '../settings/SettingsView'
import { useSettings } from '../settings/store'
import { startTutorial } from '../tutorial/ask'
import { useCompact } from '../ui/compact'
import { HomeCard, HomeRow, HomeRows } from '../ui/HomeKit'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { useCanInstall } from './InstallTip'
import { OPEN_INSTALL } from './install'
import { joinOnline, resumeGame } from './launch'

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
  const covered = !!user && (stats || !!play || !!badges || !!friend)
  const side = compact ? 18 : 28
  const layer = (hidden: boolean, body: React.ReactNode) => (
    <div style={{ flex: 1, minHeight: 0, width: '100%', maxWidth: 760, margin: '0 auto', boxSizing: 'border-box', padding: `${compact ? 12 : 24}px ${side}px 0`, display: hidden ? 'none' : 'flex', flexDirection: 'column', gap: compact ? 12 : 18 }}>{body}</div>
  )
  const column: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: compact ? 20 : 24, minWidth: 0 }

  const account = !accountAvailable() ? (
    <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{t('联机服务未配置，暂时无法使用账号')}</div>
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
      <HomeRow icon="questionmark.circle" title={t('新手教程')} sub={t('学会带一局')} onClick={startTutorial} />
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
      <ArchiveView open={archive} onClose={() => { setArchive(false); onRecords?.() }} onLoad={(id) => { void openGame(id) }} />
      {user && stats ? layer(!!play || !!badges, (<>
        <BackBar title={t('我的战绩')} onBack={() => setStats(false)} />
        <div className="scroll-hidden" style={{ ...column, flex: 1, minHeight: 0, overflowY: 'auto', paddingBottom: 30 }}><StatsView onOpen={setPlay} onAchievements={setBadges} /></div>
      </>)) : null}
      {user && friend ? layer(!!badges, <FriendPage friend={friend} onBack={() => setFriend(null)} onJoin={joinOnline} onAchievements={setBadges} />) : null}
      {user && badges ? layer(!!play, <AchievementsPage list={badges} onBack={() => setBadges(null)} />) : null}
      {user && play ? layer(false, <PlayDetail open={play} onBack={() => setPlay(null)} />) : null}
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: covered ? 'none' : 'block', padding: `${compact ? 14 : 32}px ${side}px 30px` }}>
        {compact || !user ? (
          <div style={{ ...column, maxWidth: 560, margin: '0 auto' }}>{account}{summary}{friends}{records}<Settings />{foot}</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 24, alignItems: 'start', maxWidth: 1200, margin: '0 auto' }}>
            <div style={column}>{account}{friends}</div>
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
  return (
    <SetGroup title={t('设置')}>
      <SetRow title={t('深色模式')} hint={appearance === 'game' ? t('入夜自动变深色，天亮变回浅色') : undefined}>
        <SetSegments<'light' | 'dark' | 'game'>
          full options={[['light', t('浅色')], ['dark', t('深色')], ['game', t('跟随昼夜')]]} value={appearance} onChange={(v) => set('appearance', v)}
        />
      </SetRow>
      <SetRow title={t('说书设置')} hint={t('魔典座位、带局习惯、AI')} chevron onClick={() => setAll(true)} />
      <SettingsView inMe open={all} onClose={() => setAll(false)} />
      {/* 中英都写，看不懂当前语言的人也找得到 */}
      <SetRow title="语言 · Language" right={ /* i18n-ignore */
        <SetSegments<Lang> options={[['zh', '中文'], ['en', 'English']]} value={lang} onChange={(v) => { if (v !== lang) setLang(v) }} /> /* i18n-ignore */
      } />
    </SetGroup>
  )
}
