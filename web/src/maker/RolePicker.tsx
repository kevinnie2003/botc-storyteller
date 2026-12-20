// 从角色总表挑角色：搜名字和能力，按类型、按哪一套角色筛，点一下加进剧本，再点一下移除。
// 中文界面用剧本库汇总的角色总表；英文界面先列英文官方角色，再列总表
import { useEffect, useMemo, useState } from 'react'
import { isEnglish, t } from '../i18n'
import { Page } from '../ui/Page'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { PlainTextArea } from '../ui/PlainTextArea'
import { teamInk } from '../game/teams'
import { roleSet } from '../game/librarySets'
import { normalizeRoleId, officialRoles, officialMinionInfo, officialDemonInfo } from '../game/officialRoles'
import { ROLES } from '../game/roleNames'
import { firstNightZones, otherNightSpots, type CatalogRole } from '../game/roleCatalog'
import { catalogImage } from '../net/library'
import { loadCatalog, updateDraft, useCatalog } from './store'
import { MAKER_TEAMS, type Draft } from './draft'
import { roleFromCatalog } from './convert'
import { RoleIcon } from './parts'
import { teamTitle } from './MakerView'

/** 一次先列这么多，往下点“再列一些” */
const PAGE = 60
const SETS = ['official', 'lanterns', 'storm', 'stars', 'odyssey', 'cluster', 'custom'] as const
const setTitle = (s: string) => ({ official: t('官方角色'), lanterns: t('华灯初上'), storm: t('山雨欲来'), stars: t('万象星启'), odyssey: t('奥德赛'), cluster: t('群星'), custom: t('原创') } as Record<string, string>)[s] ?? s

/** 英文官方角色换成总表的格式（英文界面用） */
function englishOfficial(): CatalogRole[] {
  const firsts = officialRoles.filter((r) => r.firstNight > 0), others = officialRoles.filter((r) => r.otherNight > 0)
  const fz = firstNightZones(firsts.map((r) => r.firstNight), [officialMinionInfo, officialDemonInfo])
  const oz = otherNightSpots(others.map((r) => r.otherNight))
  return officialRoles.map((r) => ({
    name: r.name, team: r.team, ability: r.ability, image: r.image, id: r.id, uses: 0,
    ...(r.reminders.length ? { reminders: r.reminders } : {}), ...(r.remindersGlobal.length ? { remindersGlobal: r.remindersGlobal } : {}),
    ...(r.firstNight > 0 ? { first: fz[firsts.indexOf(r)], firstNightReminder: r.firstNightReminder } : {}),
    ...(r.otherNight > 0 ? { other: oz[others.indexOf(r)], otherNightReminder: r.otherNightReminder } : {}),
    ...(r.setup ? { setup: true as const } : {}),
  }))
}

const norm = (s: string) => s.normalize('NFKC').toLowerCase()

/** 官方角色在官方夜晚顺序里的位置（按官方 id）。剧本库里汇总的位置只是大概，官方角色照官方的排 */
let officialSpots: Map<string, CatalogRole> | null = null
function officialSpot(name: string, id?: string): CatalogRole | undefined {
  officialSpots ??= new Map(englishOfficial().map((r) => [normalizeRoleId(r.id ?? ''), r]))
  const key = ROLES[name]?.[0] ?? id
  return key ? officialSpots.get(normalizeRoleId(key)) : undefined
}

/** 加进剧本时用的位置：唤不唤醒照总表，官方角色排在官方的位置上、用官方编号（别的工具才认得） */
function withOfficialOrder(r: CatalogRole): CatalogRole {
  const o = officialSpot(r.name, isEnglish ? r.id : undefined)
  if (!o) return r
  return { ...r, id: o.id || r.id, first: r.first !== undefined && o.first !== undefined ? o.first : r.first, other: r.other !== undefined && o.other !== undefined ? o.other : r.other }
}

export function RolePicker({ draft, team: startTeam, zIndex, onClose }: { draft: Draft; team: string; zIndex: number; onClose: () => void }) {
  const { catalog, loading, error } = useCatalog()
  useEffect(() => { void loadCatalog() }, [])
  const [query, setQuery] = useState('')
  const [team, setTeam] = useState(startTeam)
  const [set, setSet] = useState('')
  const [shown, setShown] = useState(PAGE)
  const all = useMemo(() => [...(isEnglish ? englishOfficial() : []), ...(catalog?.roles ?? [])], [catalog])
  const list = useMemo(() => {
    const words = norm(query).split(/\s+/).filter(Boolean)
    const hits = all.filter((r) => (!team || r.team === team) && (!set || roleSet(r.name) === set)
      && words.every((w) => norm(r.name).includes(w) || norm(r.ability).includes(w)))
    // 名字对上的排在能力对上的前面
    return words.length ? hits.sort((a, b) => Number(!words.some((w) => norm(a.name).includes(w))) - Number(!words.some((w) => norm(b.name).includes(w)))) : hits
  }, [all, query, team, set])
  useEffect(() => setShown(PAGE), [query, team, set])
  const has = (r: CatalogRole) => draft.roles.find((x) => x.name.trim() === r.name && x.team === r.team)
  const toggle = (r: CatalogRole) => updateDraft(draft.id, (d) => {
    const there = d.roles.find((x) => x.name.trim() === r.name && x.team === r.team)
    if (there) return { ...d, roles: d.roles.filter((x) => x !== there), jinxes: d.jinxes.filter((j) => j.a !== r.name && j.b !== r.name) }
    return { ...d, roles: [...d.roles, roleFromCatalog(withOfficialOrder(r), d.roles.map((x) => x.id), catalogImage(r.image))] }
  })
  const count = draft.roles.filter((r) => !team || r.team === team).length

  return (
    <Page title={t('挑角色')} onClose={onClose} zIndex={zIndex} width={720}
      right={<span style={{ ...rounded(14, 700), color: 'var(--muted)', padding: '0 6px' }}>{team ? t('{team} {n} 个', { team: teamTitle(team), n: count }) : t('已选 {n} 个', { n: count })}</span>}
      bodyStyle={{ padding: '4px 16px 28px', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', borderRadius: 12, background: 'var(--paper)' }}>
        <SFIcon name="magnifyingglass" size={16} color="var(--muted)" />
        <PlainTextArea singleLine value={query} onChange={setQuery} placeholder={t('搜角色名或能力')} style={{ ...rounded(16, 600), flex: 1, minWidth: 0, padding: '11px 0', outline: 'none' }} />
        {query ? <button onClick={() => setQuery('')} aria-label={t('清除')} style={{ color: 'var(--muted)', display: 'flex' }}><SFIcon name="xmark.circle.fill" size={17} /></button> : null}
      </div>
      <Chips value={team} onChange={setTeam} options={[['', t('全部类型')], ...MAKER_TEAMS.map((x) => [x, teamTitle(x)] as [string, string])]} ink={(x) => (x ? teamInk(x) : '')} />
      <Chips value={set} onChange={setSet} options={[['', t('全部角色')], ...SETS.map((x) => [x, setTitle(x)] as [string, string])]} />
      {loading && !catalog ? <Note>{t('正在取角色总表……')}</Note> : null}
      {error && !catalog ? <Note>{t('角色总表没取到：{error}', { error })} <button onClick={() => { void loadCatalog() }} style={{ ...rounded(14, 800), textDecoration: 'underline' }}>{t('重试')}</button></Note> : null}
      {catalog || isEnglish ? (
        <div style={{ display: 'flex', flexDirection: 'column', borderRadius: 16, background: 'var(--paper)', overflow: 'hidden' }}>
          {list.slice(0, shown).map((r, i) => <PickRow key={`${r.team}:${r.name}`} role={r} on={!!has(r)} first={i === 0} onClick={() => toggle(r)} />)}
          {!list.length ? <Note>{t('没有找到。可以回到剧本里点“写原创角色”自己写一个。')}</Note> : null}
        </div>
      ) : null}
      {list.length > shown ? <button onClick={() => setShown((n) => n + PAGE)} style={{ ...rounded(15, 800), padding: 12, borderRadius: 12, background: 'var(--panel2)', color: 'var(--ink)' }}>{t('再列 {n} 个（共 {total} 个）', { n: Math.min(PAGE, list.length - shown), total: list.length })}</button> : null}
    </Page>
  )
}

function PickRow({ role, on, first, onClick }: { role: CatalogRole; on: boolean; first: boolean; onClick: () => void }) {
  const ink = teamInk(role.team)
  return (
    <button onClick={onClick} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '11px 14px', textAlign: 'left', color: 'var(--ink)', borderTop: first ? 'none' : '1px solid var(--line)', background: on ? `color-mix(in srgb, ${ink} 9%, var(--paper))` : 'transparent' }}>
      <RoleIcon image={catalogImage(role.image)} name={role.name} team={role.team} size={42} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={{ ...rounded(16, 800), color: ink }}>{role.name}</span>
          <span style={{ ...rounded(12, 600), color: 'var(--muted)' }}>{teamTitle(role.team)}{role.uses > 1 ? ` · ${t('{n} 个剧本用过', { n: role.uses })}` : ''}</span>
        </span>
        <span style={{ ...rounded(13.5, 500), lineHeight: 1.45, color: 'color-mix(in srgb, var(--ink) 80%, transparent)' }}>{role.ability}</span>
      </span>
      <span style={{
        width: 26, height: 26, borderRadius: '50%', flexShrink: 0, marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--muted)',
      }}><SFIcon name={on ? 'checkmark' : 'plus'} size={13} weight="bold" /></span>
    </button>
  )
}

function Chips({ value, onChange, options, ink }: { value: string; onChange: (v: string) => void; options: [string, string][]; ink?: (v: string) => string }) {
  return (
    <div className="scroll-hidden" style={{ display: 'flex', gap: 6, overflowX: 'auto', margin: '0 -16px', padding: '0 16px' }}>
      {options.map(([v, label]) => {
        const on = v === value
        const c = ink?.(v)
        return (
          <button key={v || 'all'} onClick={() => onChange(v)} style={{
            ...rounded(14, 800), padding: '7px 12px', borderRadius: 10, whiteSpace: 'nowrap', flexShrink: 0,
            background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : c || 'var(--ink)',
          }}>{label}</button>
        )
      })}
    </div>
  )
}

function Note({ children }: { children: React.ReactNode }) {
  return <div style={{ ...rounded(14, 600), color: 'var(--muted)', padding: '16px 14px', lineHeight: 1.5 }}>{children}</div>
}
