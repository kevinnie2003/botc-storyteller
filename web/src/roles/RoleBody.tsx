// 一个角色的全部资料：能力、夜晚提示、标记、相克。角色大全里看一个角色、对局和剧本里点开一个角色都用它
import { useEffect } from 'react'
import type { CatalogRole } from '../game/roleCatalog'
import { roleSet } from '../game/librarySets'
import { teamInk } from '../game/teams'
import { RoleIcon } from '../maker/parts'
import { setTitle, teamTitle } from '../maker/roleNames'
import { catalogImage } from '../net/library'
import { rounded } from '../ui/kit'
import { t } from '../i18n'
import { findRole, jinxesOf, loadRoles, useRoles } from './roleData'

export function RoleSection({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section style={{ background: 'var(--paper)', borderRadius: 18, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 9, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><h3 style={{ ...rounded(16, 900), margin: 0, flex: 1 }}>{title}</h3>{right}</div>
      {children}
    </section>
  )
}

const text: React.CSSProperties = { ...rounded(15.5, 500), lineHeight: 1.6, wordBreak: 'break-word', whiteSpace: 'pre-line' }

/** 不到这么多份剧本写过的相克，多半是作者给自己那份剧本定的：排在后面，写明几份（2026-12-22 用户定的） */
const FEW = 5

/** onRole：点了相克里的另一个角色 */
export function RoleBody({ role, onRole }: { role: CatalogRole; onRole?: (r: CatalogRole) => void }) {
  const { roles, jinxes } = useRoles()
  useEffect(() => { void loadRoles() }, [])
  const ink = teamInk(role.team === 'loric' ? 'fabled' : role.team)
  const nights = [
    role.first !== undefined ? { title: t('首夜'), text: role.firstNightReminder } : null,
    role.other !== undefined ? { title: t('其他夜晚'), text: role.otherNightReminder } : null,
  ].filter((n) => n !== null)
  const set = roleSet(role.name)
  // 从剧本里点开的没带标记，不是原创的用总表里的
  const known = role.reminders || role.remindersGlobal || set === 'custom' ? role : findRole(roles, role.name, role.team) ?? role
  const marks = [...new Set([...(known.reminders ?? []), ...(known.remindersGlobal ?? [])])]
  const jinx = jinxesOf(jinxes, role.name)
  const few = jinx.filter((j) => j.uses < FEW)
  const row = (j: (typeof jinx)[number]) => {
    const other = findRole(roles, j.name)
    const body = <>
      <RoleIcon image={catalogImage(other?.image)} name={j.name} team={other?.team ?? ''} size={36} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={{ ...rounded(15, 800), color: other ? teamInk(other.team) : undefined }}>{j.name}</span>
          {j.uses < FEW ? <span style={{ ...rounded(12.5, 600), color: 'var(--muted)', whiteSpace: 'nowrap' }}>{t('{n} 份剧本', { n: j.uses })}</span> : null}
        </span>
        <span style={{ ...text, ...rounded(14.5, 500) }}>{j.text}</span>
      </span>
    </>
    const style: React.CSSProperties = { display: 'flex', alignItems: 'flex-start', gap: 11, padding: '3px 0', textAlign: 'left', color: 'var(--ink)' }
    return other && onRole ? <button key={j.name} onClick={() => onRole(other)} style={style}>{body}</button> : <div key={j.name} style={style}>{body}</div>
  }
  return (
    <>
      <section style={{ background: 'var(--paper)', borderRadius: 18, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <RoleIcon image={catalogImage(role.image)} name={role.name} team={role.team} size={76} />
          <div style={{ minWidth: 0 }}>
            <h2 style={{ ...rounded(25, 900), color: ink, margin: 0, lineHeight: 1.2, wordBreak: 'break-word' }}>{role.name}</h2>
            <div style={{ ...rounded(14, 700), color: 'var(--muted)', marginTop: 4 }}>{teamTitle(role.team)}{set === 'custom' ? '' : ` · ${setTitle(set)}`}</div>
          </div>
        </div>
        <p style={{ ...text, ...rounded(17, 600), margin: 0 }}>{role.ability}</p>
      </section>
      {nights.length ? (
        <RoleSection title={t('夜晚')}>
          {nights.map((n) => (
            <div key={n.title} style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              <span style={{ ...rounded(13.5, 800), color: 'var(--muted)' }}>{n.title}</span>
              <span style={text}>{n.text || t('需要唤醒')}</span>
            </div>
          ))}
        </RoleSection>
      ) : null}
      {marks.length ? (
        <RoleSection title={t('标记')}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {marks.map((m) => <span key={m} style={{ ...rounded(14, 700), padding: '5px 11px', borderRadius: 9, color: ink, background: `color-mix(in srgb, ${ink} 12%, var(--paper))` }}>{m}</span>)}
          </div>
        </RoleSection>
      ) : null}
      {jinx.length ? (
        <RoleSection title={t('相克')}>
          {jinx.filter((j) => j.uses >= FEW).map(row)}
          {few.length ? <h4 style={{ ...rounded(13.5, 800), color: 'var(--muted)', margin: jinx.length > few.length ? '6px 0 0' : 0 }}>{t('只有少数剧本写过')}</h4> : null}
          {few.map(row)}
        </RoleSection>
      ) : null}
    </>
  )
}
