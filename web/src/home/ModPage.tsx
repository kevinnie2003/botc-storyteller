// 社区管理员的“待处理”：被举报的帖子和回复（3 个人举报的已经先藏起来）、封了的人、最近的管理记录。
// 不带账号编号：处理帖子按帖子编号，解封按封禁的 key（relay/src/community.ts 的 adminView）
import { useEffect, useState } from 'react'
import { fetchModView, moderate } from '../net/community'
import type { ModAction, ModView } from '../game/community'
import { LazyAvatar } from '../account/LazyAvatar'
import { listTimeText } from '../online/gameTime'
import { showAlert } from '../ui/Alert'
import { useCompact } from '../ui/compact'
import { rounded } from '../ui/kit'
import { LoadState } from '../ui/LoadState'
import { SFIcon } from '../ui/SFIcon'
import { showToast } from '../ui/Toasts'
import { t } from '../i18n'
import { modSheet } from './communityActions'
import { GreyTag, oneLine, RoleBadge } from './PostParts'

const column: React.CSSProperties = { width: '100%', maxWidth: 680, margin: '0 auto', boxSizing: 'border-box' }
const muted: React.CSSProperties = { ...rounded(14, 600), color: 'var(--muted)', lineHeight: 1.5 }
const block: React.CSSProperties = { background: 'var(--paper)', borderRadius: 20, padding: '4px 18px' }
const pill: React.CSSProperties = { ...rounded(14, 800), height: 34, padding: '0 13px', borderRadius: 999, background: 'var(--panel2)', color: 'var(--ink)', flexShrink: 0 }

const REASONS: Record<string, string> = { spam: t('广告、刷屏'), abuse: t('骂人、骚扰'), privacy: t('泄露别人的隐私'), other: t('其他问题') }
const DID: Record<ModAction, string> = { ok: t('审核通过了'), remove: t('删除了'), ban: t('删除并封禁了'), unban: t('解封了'), pin: t('置顶了'), unpin: t('取消置顶了'), promote: '', demote: '' }

/** 同一个原因的合在一起数 */
const tally = (reports: { kind: string }[]) => [...reports.reduce((m, x) => m.set(x.kind, (m.get(x.kind) ?? 0) + 1), new Map<string, number>())]

function Heading({ children }: { children: React.ReactNode }) {
  return <div style={{ ...rounded(16, 900), padding: '10px 4px 0' }}>{children}</div>
}

export function ModPage({ onBack, onOpen }: { onBack: () => void; onOpen: (post: string) => void }) {
  const compact = useCompact()
  const [view, setView] = useState<ModView | null>(null)
  const [error, setError] = useState('')
  const load = () => fetchModView().then((v) => { setView(v); setError('') }, (e: Error) => setError(e.message))
  useEffect(() => { void load() }, [])
  const done = (title: string) => () => { showToast({ id: 'mod', group: 'mod', title }); void load() }
  const unban = (key: string, name: string) => showAlert({
    title: t('解封 {name}？', { name }), message: t('解封后他又能在社区发帖、回复了。'),
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('解封'), action: () => { moderate('unban', key).then(done(t('已解封'))).catch((e: Error) => showAlert({ title: t('没有处理成'), message: e.message, buttons: [{ label: t('好') }] })) } }],
  })
  const demote = (key: string, name: string) => showAlert({
    title: t('撤销 {name} 的管理员？', { name }), message: t('撤销后他就是普通用户了，会在管理记录里留一笔。'),
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('撤销'), role: 'destructive', action: () => { moderate('demote', key).then(done(t('已撤销管理员'))).catch((e: Error) => showAlert({ title: t('没有处理成'), message: e.message, buttons: [{ label: t('好') }] })) } }],
  })
  const pad = compact ? 12 : 28
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flexShrink: 0, padding: `${compact ? 8 : 20}px ${pad}px 8px` }}>
        <div style={{ ...column, display: 'flex', alignItems: 'center', gap: 4 }}>
          <button aria-label={t('返回')} onClick={onBack} style={{ width: 40, height: 40, marginLeft: -8, color: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><SFIcon name="chevron.left" size={21} weight="bold" /></button>
          <span style={{ ...rounded(19, 900), flex: 1 }}>{t('社区管理')}</span>
        </div>
      </div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: `0 ${pad}px 28px` }}>
        <div style={{ ...column, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!view ? <LoadState error={error} onRetry={() => { void load() }} /> : (<>
            <div style={{ ...muted, padding: '0 4px' }}>{t('帖子页里每个帖子、每条回复下面也有“管理”，可以删除、封禁、置顶。删除和封禁时写的原因会推送给写的人。')}</div>
            <Heading>{view.reported.length ? t('被举报的 {n} 条', { n: view.reported.length }) : t('被举报的')}</Heading>
            {view.reported.length ? view.reported.map((r) => {
              const comment = r.target.includes('#')
              return (
                <div key={r.target} style={{ ...block, padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <LazyAvatar avatar={r.author.avatar} name={r.author.name} size={24} />
                    <span style={{ ...rounded(14, 800), ...oneLine, flex: 1 }}>{r.author.name}</span>
                    {r.hidden ? <GreyTag red text={t('已隐藏')} /> : null}
                    <GreyTag text={comment ? t('回复') : t('帖子')} />
                  </div>
                  {comment ? <div style={{ ...rounded(13, 700), color: 'var(--muted)', ...oneLine }}>{t('在“{title}”下面', { title: r.title })}</div> : <div style={{ ...rounded(16, 900), overflowWrap: 'anywhere' }}>{r.title}</div>}
                  {r.text ? <div className="selectable-text" style={{ ...rounded(15, 500), lineHeight: 1.55, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 6, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{r.text}</div> : null}
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                    <span style={{ ...rounded(13, 800), color: 'var(--warningRed)' }}>{t('{n} 人举报', { n: r.reports.length })}</span>
                    {tally(r.reports).map(([kind, n]) => (
                      <span key={kind} style={{ ...rounded(12, 800), padding: '3px 8px', borderRadius: 8, color: 'var(--warningRed)', background: 'color-mix(in srgb, var(--warningRed) 12%, var(--paper))' }}>{REASONS[kind] ?? kind}{n > 1 ? ` ×${n}` : ''}</span>
                    ))}
                  </div>
                  {r.reports.some((x) => x.text) ? <div style={{ ...rounded(13, 600), color: 'var(--muted)', overflowWrap: 'anywhere' }}>{r.reports.flatMap((x) => (x.text ? [`“${x.text}”`] : [])).join(' ')}</div> : null}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 2 }}>
                    <button onClick={() => onOpen(r.post)} style={pill}>{t('看帖子')}</button>
                    <button onClick={(e) => modSheet({ target: r.target, post: !comment, hidden: r.hidden, anchor: e.currentTarget, done: (a) => done(a === 'ok' ? t('已审核通过') : a === 'ban' ? t('已删除并封禁') : a === 'pin' ? t('已置顶') : a === 'unpin' ? t('已取消置顶') : t('已删除'))() })} style={{ ...pill, background: 'var(--ink)', color: 'var(--paper)' }}>{t('处理')}</button>
                  </div>
                </div>
              )
            }) : <div style={{ ...block, ...muted, padding: '22px 18px', textAlign: 'center' }}>{t('没有被举报的帖子和回复。')}</div>}

            <Heading>{t('站长和管理员')}</Heading>
            <div style={block}>
              {view.admins.map((a, i) => (
                <div key={a.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0', borderTop: i ? '1px solid var(--line)' : undefined }}>
                  <LazyAvatar avatar={a.author.avatar} name={a.author.name} size={30} />
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ ...rounded(15, 800), ...oneLine }}>{a.author.name}</span><RoleBadge role={a.author.role} /></span>
                  {view.owner && a.author.role !== 'owner' ? <button onClick={() => demote(a.key, a.author.name)} style={pill}>{t('撤销')}</button> : null}
                </div>
              ))}
            </div>
            {view.owner ? <div style={{ ...muted, padding: '0 4px' }}>{t('在帖子页点一个人的名字，可以把他设为管理员。')}</div> : null}

            <Heading>{t('封禁的人')}</Heading>
            <div style={block}>
              {view.bans.length ? view.bans.map((b, i) => (
                <div key={b.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0', borderTop: i ? '1px solid var(--line)' : undefined }}>
                  <LazyAvatar avatar={b.author.avatar} name={b.author.name} size={30} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ ...rounded(15, 800), ...oneLine, display: 'block' }}>{b.author.name}</span>
                    <span style={{ ...rounded(12.5, 600), color: 'var(--muted)', ...oneLine, display: 'block' }}>{listTimeText(b.at)}{b.reason ? ` · ${b.reason}` : ''}</span>
                  </span>
                  <button onClick={() => unban(b.key, b.author.name)} style={pill}>{t('解封')}</button>
                </div>
              )) : <div style={{ ...muted, padding: '18px 0', textAlign: 'center' }}>{t('没有封禁的人。')}</div>}
            </div>

            <Heading>{t('管理记录')}</Heading>
            <div style={block}>
              {view.log.length ? view.log.map((l, i) => (
                <div key={i} style={{ padding: '11px 0', borderTop: i ? '1px solid var(--line)' : undefined, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span style={{ ...rounded(14, 700), lineHeight: 1.45, overflowWrap: 'anywhere' }}>
                    {l.action === 'promote' ? t('{admin} 把 {author} 设为了管理员', { admin: l.admin || t('后台'), author: l.author })
                      : l.action === 'demote' ? t('{admin} 撤销了 {author} 的管理员', { admin: l.admin || t('后台'), author: l.author })
                      : l.title ? t('{admin} {did} {author} 的“{title}”', { admin: l.admin || t('后台'), did: DID[l.action] ?? l.action, author: l.author, title: l.title })
                      : t('{admin} {did} {author}', { admin: l.admin || t('后台'), did: DID[l.action] ?? l.action, author: l.author })}
                  </span>
                  {l.text && (l.action === 'remove' || l.action === 'ban') ? <span style={{ ...rounded(13, 500), color: 'var(--muted)', ...oneLine }}>{l.text}</span> : null}
                  <span style={{ ...rounded(12, 600), color: 'var(--muted)' }}>{listTimeText(l.at)}{l.reason ? ` · ${t('原因：{reason}', { reason: l.reason })}` : ''}</span>
                </div>
              )) : <div style={{ ...muted, padding: '18px 0', textAlign: 'center' }}>{t('还没有管理记录。')}</div>}
            </div>
          </>)}
        </div>
      </div>
    </div>
  )
}
