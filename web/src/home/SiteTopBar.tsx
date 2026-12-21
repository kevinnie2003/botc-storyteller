// 主网站电脑上的顶栏：图标和名字、首页／剧本库／剧本工坊／社区，右边是账号。剧本工坊那一页（单独的页面）也用它
import { HOME, MAKER } from '../site'
import { rounded } from '../ui/kit'
import { APP_ICON } from '../site'
import { t } from '../i18n'
import { SiteName } from './NightBanner'

export type Tab = 'home' | 'library' | 'community' | 'me'
/** 加了新的网址，vite.config.ts 的 HOME_PAGES 和 public/sw.js 的 PAGES 也要加 */
export const PATHS: Record<Tab, string> = { home: HOME, library: `${HOME}library/`, community: `${HOME}community/`, me: `${HOME}me/` }

/** 顶栏中间那一排：有 tab 的在主网站里切换，有 href 的是别的页面 */
const NAV: { id: Tab | 'maker'; href: string; title: string }[] = [
  { id: 'home', href: PATHS.home, title: t('首页') }, { id: 'library', href: PATHS.library, title: t('剧本库') },
  { id: 'maker', href: MAKER, title: t('剧本工坊') }, { id: 'community', href: PATHS.community, title: t('社区') },
]

/** 导航是真的链接：能在新标签页打开；有 onGo 的（主网站里）直接点就在这一页切换 */
export function NavLink({ id, href = id === 'maker' ? MAKER : PATHS[id], on, onGo, style, children }: { id: Tab | 'maker'; href?: string; on?: boolean; onGo?: (t: Tab) => void; style: React.CSSProperties; children: React.ReactNode }) {
  return (
    <a
      href={href} draggable={false} aria-current={on ? 'page' : undefined}
      onClick={(e) => { if (!onGo || id === 'maker' || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onGo(id) }}
      style={{ textDecoration: 'none', color: on === false ? 'var(--muted)' : 'var(--ink)', ...style }}
    >{children}</a>
  )
}

/** current：现在在哪一栏，空着就都不亮（比如新手规则） */
export function SiteTopBar({ current, onGo, right }: { current: Tab | 'maker' | null; onGo?: (t: Tab) => void; right?: React.ReactNode }) {
  return (
    <div style={{ flexShrink: 0, borderBottom: '1px solid var(--line)' }}>
      <div style={{ maxWidth: 1256, margin: '0 auto', height: 64, padding: '0 28px', display: 'flex', alignItems: 'center', gap: 28 }}>
        <NavLink id="home" href={PATHS.home} onGo={onGo} style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <img src={APP_ICON} alt="" width={34} height={34} draggable={false} style={{ display: 'block', borderRadius: 9 }} />
          <SiteName size={20} />
        </NavLink>
        <nav style={{ display: 'flex', gap: 4, flex: 1, minWidth: 0 }}>
          {NAV.map((x) => {
            const on = current === x.id
            return (
              <NavLink key={x.id} id={x.id} href={x.href} on={on} onGo={onGo} style={{ ...rounded(15, on ? 900 : 700), padding: '9px 13px', borderRadius: 11, background: on ? 'var(--paper)' : 'transparent', whiteSpace: 'nowrap', color: 'var(--ink)' }}>
                {x.title}
              </NavLink>
            )
          })}
        </nav>
        {right}
      </div>
    </div>
  )
}
