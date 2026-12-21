// 主网站：首页、剧本（剧本库）、社区、我的。手机上是底部的标签栏；电脑上是顶栏，多了去剧本工坊的链接，“我的”在最右边的账号（没登录是“登录”）里。
// 每块一个网址（打包时各放一份 index.html，vite.config.ts 的 HOME_PAGES），切换不刷新页面；首页以外的用到时才下载。
// 全站只有这一个首页：说书人从这里选剧本开局、看说书记录，玩家从这里输房间号；魔典、联机不在局里、房间里就回到这里（launch.ts）
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AccountChip } from '../account/AccountCard'
import { takeFriendLink } from '../account/friendLink'
import { takeReviewLink, YearReviewHost } from '../account/yearReviewOpen'
import { OPEN_PICK } from '../ai/openPick'
import { playInGrimoire } from '../game/handoff'
import { accountAvailable, useAccount } from '../net/account'
import { linkedScript } from '../net/library'
import { isDarkNow, useSettings } from '../settings/store'
import { RULES } from '../site'
import { AlertHost } from '../ui/Alert'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { ToastHost } from '../ui/Toasts'
import { UpdateBanner } from '../ui/UpdateBanner'
import { t } from '../i18n'
import { NavLink, SiteTopBar } from './SiteTopBar'
import { communityPath } from '../net/community'
import { HomeTab } from './HomeTab'
import { InstallTip } from './InstallTip'
import { ImageScript, OwnScripts } from './OwnScripts'
import { OPEN_IMPORT } from '../ai/openPick'
import { OPEN_RULES } from '../tutorial/ask'
import { TutorialPicker } from '../tutorial/TutorialPicker'

const LibraryContent = lazy(() => import('../screens/LibraryView').then((m) => ({ default: m.LibraryContent })))
const CommunityTab = lazy(() => import('./CommunityTab').then((m) => ({ default: m.CommunityTab })))
const MeTab = lazy(() => import('./MeTab').then((m) => ({ default: m.MeTab })))
const RulesPage = lazy(() => import('../learn/RulesPage').then((m) => ({ default: m.RulesPage })))

export type { Tab } from './SiteTopBar'
import type { Tab } from './SiteTopBar'
/** 加了新的网址，vite.config.ts 的 HOME_PAGES 和 public/sw.js 的 PAGES 也要加 */
import { PATHS } from './SiteTopBar'
const TABS: { id: Tab; icon: string; title: string }[] = [
  { id: 'home', icon: 'house', title: t('首页') },
  { id: 'library', icon: 'books.vertical', title: t('剧本##导航') },
  { id: 'community', icon: 'bubble.left.and.bubble.right', title: t('社区') },
  { id: 'me', icon: 'person.crop.circle', title: t('我的') },
]
/** 竖着的 iPad 也用手机的排法：顶栏和两栏的夜空放不下 */
const mq = window.matchMedia('(max-width: 939px), (max-height: 499px)')
const useNarrow = () => useSyncExternalStore((cb) => { mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb) }, () => mq.matches)

/** 新手规则（/rules/）不是一栏，盖在上面；关掉回到打开它的那一栏 */
const rulesNow = () => location.pathname.replace(/\/$/, '') === RULES.replace(/\/$/, '')
const tabNow = (): Tab => TABS.find((x) => PATHS[x.id].replace(/\/$/, '') === location.pathname.replace(/\/$/, ''))?.id ?? 'home'

export function HomeApp() {
  const narrow = useNarrow()
  const dark = useSettings(isDarkNow)
  const user = useAccount((s) => s.user)
  const [tab, setTab] = useState(tabNow)
  // 打开过的留着（剧本库停在原来的位置）；再点一下当前这一栏回到它的第一页（换 key 重新来）
  const [seen, setSeen] = useState<Tab[]>(() => [tabNow()])
  const [round, setRound] = useState(0)
  const [library, setLibrary] = useState(() => ({ openId: linkedScript(), picking: false, search: false, starting: false, key: 0 }))
  const [image, setImage] = useState(false)
  const [records, setRecords] = useState(0)

  const [community, setCommunity] = useState({ openId: '', key: 0 })
  const [rules, setRules] = useState(rulesNow)
  // 在这一页里点开的才能按返回键回去；直接打开 /rules/ 的关掉时换成首页
  const rulesPushed = useRef(false)
  const openRules = () => { if (rulesNow()) return; history.pushState(null, '', RULES); rulesPushed.current = true; setRules(true) }
  const closeRules = () => {
    if (rulesPushed.current) { rulesPushed.current = false; history.back(); return }
    history.replaceState(null, '', PATHS[tab]); setRules(false)
  }

  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light' }, [dark])
  const show = (next: Tab) => { setTab(next); setSeen((l) => (l.includes(next) ? l : [...l, next])) }
  const go = (next: Tab) => {
    if (next === tab) { setRound((n) => n + 1); if (next === 'library') setLibrary((l) => ({ openId: '', picking: false, search: false, starting: false, key: l.key + 1 })); if (location.search) history.pushState(null, '', PATHS[next]) }
    else history.pushState(null, '', PATHS[next])
    if (next === 'community') setCommunity((c) => ({ openId: '', key: next === tab || c.openId ? c.key + 1 : c.key }))
    show(next)
  }
  /** 从首页直接看一个帖子 */
  const openPost = (openId: string) => {
    setCommunity((c) => ({ openId, key: c.key + 1 }))
    history.pushState(null, '', communityPath(openId))
    show('community')
  }
  /** 打开剧本库，直接看某一份、停在搜索框里，或者到“AI 选剧本” */
  const openLibrary = (openId = '', search = false, picking = false, starting = false) => {
    if (openId || search || picking || starting) setLibrary((l) => ({ openId, picking, search, starting, key: l.key + 1 }))
    if (tab !== 'library') history.pushState(null, '', PATHS.library)
    show('library')
  }
  useEffect(() => {
    const back = () => { setRules(rulesNow()); if (!rulesNow()) { rulesPushed.current = false; show(tabNow()) } }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useEffect(() => {
    window.addEventListener(OPEN_RULES, openRules)
    return () => window.removeEventListener(OPEN_RULES, openRules)
  })
  // 打开的是别人的好友链接、年度总结的推送通知（都在“我的”）
  useEffect(() => { takeFriendLink(); takeReviewLink() }, [])
  // 图片生成好了剧本，点通知上的“查看”
  useEffect(() => {
    const on = () => setImage(true)
    window.addEventListener(OPEN_IMPORT, on)
    return () => window.removeEventListener(OPEN_IMPORT, on)
  }, [])
  // AI 选好了剧本，点通知上的“查看”。剧本库开着的话它自己会打开
  useEffect(() => {
    const on = () => { if (seen.includes('library')) { if (tab !== 'library') openLibrary() } else openLibrary('', false, true) }
    window.addEventListener(OPEN_PICK, on)
    return () => window.removeEventListener(OPEN_PICK, on)
  })

  const login = accountAvailable() && !user ? (
    <button onClick={() => go('me')} style={{ ...rounded(14.5, 800), height: 38, padding: '0 17px', borderRadius: 12, background: 'var(--panel2)', color: 'var(--ink)', flexShrink: 0 }}>{t('登录')}</button>
  ) : <AccountChip onOpen={() => go('me')} />

  const page = (id: Tab, body: React.ReactNode) => (seen.includes(id) ? (
    <div key={id} style={{ flex: 1, minHeight: 0, display: tab === id && !(rules && !narrow) ? 'flex' : 'none', flexDirection: 'column' }}>
      <Suspense fallback={<div style={{ ...rounded(15, 700), color: 'var(--muted)', margin: 'auto' }}>{t('正在读取…')}</div>}>{body}</Suspense>
    </div>
  ) : null)

  return (
    <div style={{
      position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: 'var(--mainbg)', color: 'var(--ink)',
      paddingTop: 'env(safe-area-inset-top)', paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)',
    }}>
      {narrow ? null : <SiteTopBar current={rules ? null : tab} onGo={go} right={login} />}
      {page('home', <HomeTab key={tab === 'home' ? round : 'home'} narrow={narrow} right={login} onStart={() => openLibrary('', false, false, true)} onImage={() => setImage(true)} onRecords={() => { setRecords((n) => n + 1); go('me') }} onLibrary={openLibrary} onCommunity={(id) => (id ? openPost(id) : go('community'))} onMe={() => go('me')} />)}
      {page('library', (
        <div style={{ flex: 1, minHeight: 0, width: '100%', maxWidth: 1256, margin: '0 auto', display: 'flex', flexDirection: 'column', position: 'relative' }}>
          <LibraryContent
            key={library.key} embedded openId={library.openId} startPicking={library.picking} focusSearch={library.search}
            title={library.starting ? t('选剧本开局') : undefined} head={<OwnScripts onImage={() => setImage(true)} />}
            onClose={() => go('home')} onUse={(items) => { void playInGrimoire(items) }} onLogin={() => go('me')}
          />
        </div>
      ))}
      {page('community', <CommunityTab key={community.key} openId={community.openId} onScript={openLibrary} onLogin={() => go('me')} />)}
      {page('me', <MeTab key={tab === 'me' ? `${round}-${records}` : 'me'} records={records > 0} onRecords={() => setRecords(0)} />)}
      {narrow ? <TabBar tab={tab} onGo={go} /> : null}
      {rules ? (
        <div style={narrow ? { position: 'fixed', inset: 0, zIndex: 50 } : { flex: 1, minHeight: 0, position: 'relative' }}>
          <Suspense fallback={null}><RulesPage onClose={closeRules} overlay={narrow} /></Suspense>
        </div>
      ) : null}
      <ImageScript open={image} onOpen={() => setImage(true)} onClose={() => setImage(false)} onLogin={() => go('me')} />
      <InstallTip auto={tab === 'home'} />
      <TutorialPicker />
      <YearReviewHost />
      <AlertHost />
      <ToastHost />
      <UpdateBanner />
    </div>
  )
}

function TabBar({ tab, onGo }: { tab: Tab; onGo: (t: Tab) => void }) {
  return (
    <nav className="hide-on-keyboard" style={{ flexShrink: 0, display: 'flex', background: 'var(--paper)', borderTop: '1px solid var(--line)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      {TABS.map((x) => (
        <NavLink key={x.id} id={x.id} on={tab === x.id} onGo={onGo} style={{ flex: '1 1 0', minWidth: 0, height: 54, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3 }}>
          <SFIcon name={x.icon} size={23} weight={tab === x.id ? 'bold' : 'regular'} />
          <span style={rounded(11, tab === x.id ? 900 : 700)}>{x.title}</span>
        </NavLink>
      ))}
    </nav>
  )
}
