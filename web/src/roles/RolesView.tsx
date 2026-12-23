// 角色大全：主网站的“角色”一栏（/roles/）。搜角色名和能力，按类型、哪一套筛，点一个看能力、夜晚提示、相克、哪些剧本用了它。
// 数据在 roleData.ts；一个角色的资料是 RoleBody.tsx，对局里点角色弹出的 RoleSheet.tsx 也用它
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CatalogRole } from '../game/roleCatalog'
import { sortLibrary } from '../game/librarySets'
import { teamInk } from '../game/teams'
import { RoleIcon } from '../maker/parts'
import { ROLE_SETS, setTitle, teamTitle } from '../maker/roleNames'
import { catalogImage } from '../net/library'
import { LibraryCover } from '../screens/LibraryCover'
import { HOME } from '../site'
import { showAlert } from '../ui/Alert'
import { useBackLayer } from '../ui/backLayer'
import { useCompact } from '../ui/compact'
import { rounded } from '../ui/kit'
import { LoadState } from '../ui/LoadState'
import { PlainTextArea } from '../ui/PlainTextArea'
import { SFIcon } from '../ui/SFIcon'
import { t } from '../i18n'
import { RoleBody, RoleSection } from './RoleBody'
import { findRole, jinxesOf, listed, loadRoles, loadScripts, roleKey, sameName, searchRoles, useRoles } from './roleData'

/** 一次先列这么多，滑到底再接着列 */
const PAGE = 60
const TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveler', 'fabled'] as const
const ROLES_PATH = new URL(`${HOME}roles/`, location.href).pathname

const roleLink = (name: string) => new URL(`${HOME}roles/?role=${encodeURIComponent(name)}`, location.href).href
const linkedRole = () => new URLSearchParams(location.search).get('role') ?? ''
function clearLinkedRole() {
  const url = new URL(location.href)
  if (!url.searchParams.has('role')) return
  url.searchParams.delete('role')
  history.replaceState(history.state, '', url.href)
}

function shareRole(role: CatalogRole) {
  const url = roleLink(role.name)
  if (navigator.share) { void navigator.share({ url }).catch(() => { /* 取消了 */ }); return }
  void navigator.clipboard?.writeText(url)
    .then(() => showAlert({ title: t('角色链接已复制'), message: t('发给别人，打开就能看这个角色，不用登录。'), buttons: [{ label: t('好') }] }))
    .catch(() => showAlert({ title: t('角色链接'), message: url, buttons: [{ label: t('好') }] }))
}

/** onScript：打开一份剧本；onScripts：去剧本库搜这个角色 */
export function RolesView({ onScript, onScripts }: { onScript: (id: string) => void; onScripts: (role: string) => void }) {
  const compact = useCompact()
  const { roles, have, error } = useRoles()
  const [query, setQuery] = useState('')
  const [team, setTeam] = useState('')
  const [set, setSet] = useState('')
  const [shown, setShown] = useState(PAGE)
  // 点相克里的角色接着看下一个，返回时一个个退回来
  const [path, setPath] = useState<CatalogRole[]>([])
  const open = path[path.length - 1]
  const setOpen = (r: CatalogRole) => setPath((list) => [...list, r])
  const [linked, setLinked] = useState(linkedRole)
  const scroller = useRef<HTMLDivElement>(null)
  const asked = query.trim() !== ''
  // 原创角色多半只出现过一次，搜的时候、选了“原创”才下载全部的
  const everything = asked || set === 'custom' || linked !== ''
  useEffect(() => { void loadRoles(everything) }, [everything])
  // 别人发来的链接：角色取回来了就打开
  useEffect(() => {
    if (!linked || !have) return
    const role = findRole(roles, linked)
    if (!role && have !== 'all') return
    setLinked('')
    if (role) setOpen(role)
    else { clearLinkedRole(); showAlert({ title: t('没有找到角色“{name}”', { name: linked }), buttons: [{ label: t('好') }] }) }
  }, [linked, have, roles])

  const close = () => { clearLinkedRole(); setPath((list) => list.slice(0, -1)) }
  useBackLayer(!!open, close, clearLinkedRole, ROLES_PATH)

  const found = useMemo(() => {
    const list = searchRoles(roles, query, team, set)
    return asked || set === 'custom' ? list : list.filter(listed)
  }, [roles, query, team, set, asked])
  const change = (fn: () => void) => { fn(); setShown(PAGE); if (scroller.current) scroller.current.scrollTop = 0 }
  const side = compact ? 16 : 28

  const chips = (value: string, onChange: (v: string) => void, options: [string, string][], ink?: (v: string) => string) => (
    <div className="scroll-hidden" style={{ display: 'flex', gap: 6, overflowX: 'auto', flexShrink: 0, padding: `0 ${side}px` }}>
      {options.map(([v, label]) => {
        const on = v === value
        return (
          <button key={v || 'all'} aria-pressed={on} onClick={() => change(() => onChange(on ? '' : v))} style={{
            ...rounded(compact ? 14.5 : 15, on ? 900 : 700), padding: '7px 13px', borderRadius: 999, whiteSpace: 'nowrap', flexShrink: 0,
            background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : (v && ink?.(v)) || 'var(--ink)',
          }}>{label}</button>
        )
      })}
    </div>
  )

  return (
    <>
      {/* 看一个角色时列表还在，返回时停在原来的位置 */}
      <div style={{ flex: 1, minHeight: 0, display: open ? 'none' : 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ ...rounded(compact ? 24 : 34, 900), padding: compact ? '15px 16px 2px' : '26px 28px 4px' }}>{t('角色大全')}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 48, boxSizing: 'border-box', margin: `0 ${side}px`, padding: '0 14px', background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 999, flexShrink: 0 }}>
          <SFIcon name="magnifyingglass" size={18} weight="bold" />
          <PlainTextArea
            singleLine value={query} onChange={(v) => change(() => setQuery(v))} maxLength={40} enterKeyHint="search"
            onEnter={() => (document.activeElement as HTMLElement | null)?.blur()} placeholder={t('搜角色名或能力')}
            style={{ ...rounded(17, 700), flex: 1, minWidth: 0 }}
          />
          {query ? <button aria-label={t('清空')} onClick={() => change(() => setQuery(''))} style={{ color: 'var(--muted)', padding: 8, marginRight: -8 }}><SFIcon name="xmark" size={16} weight="bold" /></button> : null}
        </div>
        {chips(team, setTeam, [['', t('全部')], ...TEAMS.map((x) => [x, teamTitle(x)] as [string, string])], teamInk)}
        {chips(set, setSet, ROLE_SETS.map((x) => [x, setTitle(x)] as [string, string]))}
        <div
          ref={scroller}
          onScroll={(e) => { const el = e.currentTarget; if (shown < found.length && el.scrollTop + el.clientHeight > el.scrollHeight - 900) setShown((n) => n + PAGE) }}
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: `2px ${side}px 24px` }}
        >
          {error && !have ? <LoadState error={error} onRetry={() => { void loadRoles(everything) }} /> : !have ? <LoadState /> : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 330px), 1fr))', gap: compact ? 8 : 12 }}>
                {found.slice(0, shown).map((r) => <RoleRow key={roleKey(r)} role={r} onClick={() => setOpen(r)} />)}
              </div>
              {everything && have !== 'all' ? <LoadState compact={!!error} error={error} onRetry={() => { void loadRoles(true) }} />
                : !found.length ? <div style={{ ...rounded(16, 700), color: 'var(--muted)', textAlign: 'center', padding: 40 }}>{t('没有找到')}</div> : null}
            </>
          )}
        </div>
      </div>
      {open ? <RolePage key={`${path.length}${roleKey(open)}`} role={open} onBack={close} onRole={setOpen} onScript={onScript} onScripts={onScripts} /> : null}
    </>
  )
}

function RoleRow({ role, onClick }: { role: CatalogRole; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '12px 14px', borderRadius: 16, background: 'var(--paper)', color: 'var(--ink)', textAlign: 'left', minWidth: 0 }}>
      <RoleIcon image={catalogImage(role.image)} name={role.name} team={role.team} size={46} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={{ ...rounded(16.5, 800), color: teamInk(role.team === 'loric' ? 'fabled' : role.team) }}>{role.name}</span>
          <span style={{ ...rounded(12.5, 600), color: 'var(--muted)', whiteSpace: 'nowrap' }}>{teamTitle(role.team)}</span>
        </span>
        <span style={{ ...rounded(14, 500), lineHeight: 1.45, color: 'color-mix(in srgb, var(--ink) 80%, transparent)', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{role.ability}</span>
      </span>
    </button>
  )
}

function RolePage({ role, onBack, onRole, onScript, onScripts }: { role: CatalogRole; onBack: () => void; onRole: (r: CatalogRole) => void; onScript: (id: string) => void; onScripts: (role: string) => void }) {
  const compact = useCompact()
  const { roles, jinxes, have, scripts, scriptsError } = useRoles()
  useEffect(() => { void loadScripts() }, [])
  // 相克里有生僻的角色：常见的那份里没有他的图标，取全部的
  const rare = have === 'common' && jinxesOf(jinxes, role.name).some((j) => !findRole(roles, j.name))
  useEffect(() => { if (rare) void loadRoles(true) }, [rare])
  const using = useMemo(() => sortLibrary((scripts ?? []).filter((e) => e.roles.some((x) => sameName(x, role.name))), 'default'), [scripts, role.name])
  const round: React.CSSProperties = { width: 40, height: 40, borderRadius: '50%', background: 'var(--panel2)', color: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: compact ? '10px 14px 8px' : '18px 28px 10px', flexShrink: 0 }}>
        <button aria-label={t('返回')} onClick={onBack} style={round}><SFIcon name="chevron.left" size={18} weight="bold" /></button>
        <button aria-label={t('分享')} onClick={() => shareRole(role)} style={round}><SFIcon name="square.and.arrow.up" size={18} weight="bold" /></button>
      </div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: compact ? '2px 14px 26px' : '2px 28px 30px' }}>
        <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <RoleBody role={role} onRole={onRole} />
          {/* 传奇角色、旅行者不写在剧本的角色名单里 */}
          {!scripts ? <LoadState compact={!!scriptsError} error={scriptsError} onRetry={() => { void loadScripts() }} /> : using.length ? (
            <RoleSection title={t('用到它的剧本')} right={(
              <button onClick={() => onScripts(role.name)} style={{ ...rounded(14, 700), color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 3 }}>
                {t('全部 {n} 份', { n: using.length })}<SFIcon name="chevron.right" size={12} weight="bold" />
              </button>
            )}>
              <div className="scroll-hidden" style={{ display: 'flex', gap: 11, overflowX: 'auto', margin: '0 -16px', padding: '0 16px' }}>
                {using.slice(0, 12).map((e) => (
                  <button key={e.id} onClick={() => onScript(e.id)} style={{ width: 92, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 7, textAlign: 'left', color: 'var(--ink)' }}>
                    <LibraryCover compact entry={e} style={{ width: 92, height: 92, borderRadius: 16, overflow: 'hidden' }} />
                    <span style={{ ...rounded(13.5, 800), width: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.name}</span>
                  </button>
                ))}
              </div>
            </RoleSection>
          ) : null}
        </div>
      </div>
    </div>
  )
}
