// 一份剧本：上面一排分页（角色、夜晚顺序、规则和相克、剧本图），右上角“更多”里是开局、存成 JSON、上传到剧本库、复制、删除
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AI_ON } from '../ai/enabled'
import { createPortal } from 'react-dom'
import { t } from '../i18n'
import { Page } from '../ui/Page'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { showAlert } from '../ui/Alert'
import { teamInk } from '../game/teams'
import { SetGroup, SetRow, SetSegments } from '../settings/SettingsKit'
import { updateDraft, useCatalog, loadCatalog } from './store'
import { blankRole, draftProblems, MAKER_TEAMS, moveInNight, nightSteps, endOfNight, type Draft, type DraftRole, type NightStep } from './draft'
import { draftToScript } from './convert'
import { Field, pickImage, RoleIcon, SmallButton } from './parts'
import { AIDrawButton, AIFillButton } from './AIParts'
import { fillable, logoPrompt } from './ai'
import { PlainTextArea } from '../ui/PlainTextArea'
import { askRemoveDraft, copyDraft, draftLine, teamTitle } from './MakerView'
import { RoleEditor } from './RoleEditor'
import { RolePicker } from './RolePicker'

// 剧本图要用的字体和画图的代码，点到那一页才下载
const SheetTab = lazy(() => import('./SheetTab').then((m) => ({ default: m.SheetTab })))
const SheetSide = lazy(() => import('./SheetTab').then((m) => ({ default: m.SheetSide })))

/** 电脑这类宽屏：左边编辑、右边一直开着剧本图 */
const WIDE = '(min-width: 1100px) and (min-height: 600px)'
const wideQuery = typeof window !== 'undefined' ? window.matchMedia(WIDE) : null
const subscribeWide = (cb: () => void) => { wideQuery?.addEventListener('change', cb); return () => wideQuery?.removeEventListener('change', cb) }
const useWide = () => useSyncExternalStore(subscribeWide, () => wideQuery?.matches ?? false, () => false)

type Item = Record<string, unknown>
type Tab = 'roles' | 'night' | 'rules' | 'sheet'

export function DraftEditor({ draft, zIndex, onBack, onPlay, onPublish }: {
  draft: Draft
  zIndex: number
  onBack: () => void
  onPlay: (items: Item[]) => void
  onPublish: (items: Item[]) => void
}) {
  const [tab, setTab] = useState<Tab>('roles')
  const [editing, setEditing] = useState<string | null>(null)
  const [picking, setPicking] = useState<string | null>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  const set = (fields: Partial<Draft>) => updateDraft(draft.id, (d) => ({ ...d, ...fields }))

  const checked = (then: () => void) => {
    const problems = draftProblems(draft)
    if (!problems.length) { then(); return }
    const text: Record<string, string> = {
      name: t('还没写剧本名'), demon: t('还没有恶魔'), few: t('角色太少（镇民、外来者、爪牙、恶魔加起来不到 5 个）'),
      blank: t('有角色没写名字或能力'), dup: t('有两个角色同名'),
    }
    showAlert({ title: t('剧本还没做完'), message: problems.map((p) => `· ${text[p]}`).join('\n'), buttons: [{ label: t('回去改'), role: 'cancel' }, { label: t('照样继续'), action: then }] })
  }
  const download = () => {
    const blob = new Blob([JSON.stringify(draftToScript(draft), null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${draft.name.trim() || t('未命名剧本')}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  const more = () => showAlert({
    title: draft.name.trim() || t('未命名剧本'), sheet: true, anchor: moreButton.current,
    buttons: [
      { label: t('用这个剧本开一局'), action: () => checked(() => onPlay(draftToScript(draft))) },
      { label: t('存成剧本 JSON'), action: () => checked(download) },
      { label: t('上传到剧本库'), action: () => checked(() => onPublish(draftToScript(draft))) },
      { label: t('复制一份'), action: () => { copyDraft(draft); onBack() } },
      { label: t('删除这个剧本'), role: 'destructive', action: () => askRemoveDraft(draft, onBack) },
      { label: t('取消'), role: 'cancel' },
    ],
  })

  const wide = useWide()
  const overlays = (
    <>
      {picking !== null ? <RolePicker draft={draft} team={picking} zIndex={zIndex + 10} onClose={() => setPicking(null)} /> : null}
      {editing ? <RoleEditor draft={draft} roleKey={editing} zIndex={zIndex + 20} onClose={() => setEditing(null)} /> : null}
    </>
  )
  if (wide) {
    const leftTab = tab === 'sheet' ? 'roles' : tab
    return (
      <>
        {createPortal(
          <div style={{ position: 'fixed', inset: 0, zIndex, display: 'flex', flexDirection: 'column', background: 'var(--mainbg)', color: 'var(--ink)', animation: 'st-fade .2s ease-out' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 20px', borderBottom: '1px solid var(--line)', flexShrink: 0 }}>
              <HeadButton onClick={onBack}><SFIcon name="chevron.left" size={15} />{t('我的剧本')}</HeadButton>
              <div style={{ ...rounded(20, 900), flex: 1, minWidth: 0, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{draft.name.trim() || t('未命名剧本')}</div>
              <HeadButton onClick={() => checked(() => onPlay(draftToScript(draft)))} filled><SFIcon name="play.fill" size={14} />{t('开一局')}</HeadButton>
              <HeadButton onClick={() => checked(download)}><SFIcon name="square.and.arrow.down" size={15} />{t('存成剧本 JSON')}</HeadButton>
              <HeadButton onClick={() => checked(() => onPublish(draftToScript(draft)))}><SFIcon name="square.and.arrow.up" size={15} />{t('上传到剧本库')}</HeadButton>
              <button ref={moreButton} onClick={more} aria-label={t('更多')} style={{ ...rounded(15, 800), padding: '8px 12px', borderRadius: 10, background: 'var(--panel2)', color: 'var(--ink)' }}>{t('更多')}</button>
            </div>
            <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
              <div className="scroll-hidden" style={{ width: 560, flexShrink: 0, overflowY: 'auto', borderRight: '1px solid var(--line)' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '16px 20px 40px' }}>
                  <SetSegments full value={leftTab} onChange={setTab} options={[['roles', t('角色')], ['night', t('夜晚顺序')], ['rules', t('规则')]]} />
                  {leftTab === 'roles' ? <RolesTab draft={draft} set={set} onEdit={setEditing} onPick={setPicking} /> : null}
                  {leftTab === 'night' ? <NightTab draft={draft} /> : null}
                  {leftTab === 'rules' ? <RulesTab draft={draft} set={set} /> : null}
                </div>
              </div>
              <Suspense fallback={null}><SheetSide draft={draft} /></Suspense>
            </div>
          </div>,
          document.body,
        )}
        {overlays}
      </>
    )
  }

  return (
    <>
      <Page title={draft.name.trim() || t('未命名剧本')} onClose={onBack} zIndex={zIndex} width={760}
        right={<button ref={moreButton} onClick={more} style={{ ...rounded(15, 800), padding: '7px 12px', borderRadius: 10, background: 'var(--panel2)', color: 'var(--ink)' }}>{t('更多')}</button>}
        bodyStyle={{ padding: '4px 16px 28px', gap: 16 }}>
        <SetSegments full value={tab} onChange={setTab} options={[['roles', t('角色')], ['night', t('夜晚顺序')], ['rules', t('规则')], ['sheet', t('剧本图')]]} />
        {tab === 'roles' ? <RolesTab draft={draft} set={set} onEdit={setEditing} onPick={setPicking} /> : null}
        {tab === 'night' ? <NightTab draft={draft} /> : null}
        {tab === 'rules' ? <RulesTab draft={draft} set={set} /> : null}
        {tab === 'sheet' ? <Suspense fallback={null}><SheetTab draft={draft} /></Suspense> : null}
      </Page>
      {overlays}
    </>
  )
}

function RolesTab({ draft, set, onEdit, onPick }: { draft: Draft; set: (f: Partial<Draft>) => void; onEdit: (key: string) => void; onPick: (team: string) => void }) {
  const addCustom = (team: DraftRole['team']) => {
    const role = blankRole(team, draft.roles.map((r) => r.id))
    updateDraft(draft.id, (d) => ({ ...d, roles: [...d.roles, role] }))
    onEdit(role.key)
  }
  const pickLogo = async () => { const url = await pickImage(false); if (url) set({ logo: url }) }
  // 镇民、外来者、爪牙、恶魔一直列着；旅行者、传奇角色、奇遇角色有了才列，没有的收在最下面一行
  const main = MAKER_TEAMS.slice(0, 4)
  const extra = MAKER_TEAMS.slice(4)
  const shown = [...main, ...extra.filter((team) => draft.roles.some((r) => r.team === team))]
  const hidden = extra.filter((team) => !shown.includes(team))
  // 写了能力、还没写夜晚提示和标记的原创角色
  const unfilled = draft.roles.filter((r) => r.custom && fillable(r) && !r.reminders.length && !r.firstNightReminder.trim() && !r.otherNightReminder.trim()).map((r) => r.key)
  return (
    <>
      <SetGroup title={t('剧本信息')}>
        <InlineField title={t('剧本名')} value={draft.name} onChange={(name) => set({ name })} max={40} placeholder={t('比如：月落鸦啼')} />
        <InlineField title={t('作者')} value={draft.author} onChange={(author) => set({ author })} max={60} placeholder={t('你的名字')} />
        <SetRow title={t('Logo')} hint={t('剧本名做成的图，剧本图和剧本库里用。没有就显示文字')}>
          {draft.logo ? <img src={draft.logo} alt="" style={{ maxWidth: '100%', maxHeight: 90, objectFit: 'contain', alignSelf: 'flex-start' }} /> : null}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <SmallButton onClick={() => { void pickLogo() }}><SFIcon name="photo" size={14} />{draft.logo ? t('换一张') : t('上传')}</SmallButton>
            {AI_ON ? <AIDrawButton draftId={draft.id} target="logo" prompt={logoPrompt(draft)} logo done={(logo) => updateDraft(draft.id, (d) => ({ ...d, logo }))} /> : null}
            {draft.logo ? <SmallButton onClick={() => set({ logo: '' })}>{t('不用')}</SmallButton> : null}
          </div>
        </SetRow>
      </SetGroup>
      <div style={{ ...rounded(13.5, 700), color: 'var(--muted)', padding: '0 4px' }}>{draftLine({ ...draft, author: '' })}</div>
      {AI_ON && unfilled.length ? <AIFillButton draft={draft} keys={unfilled} label={t('AI 补全 {n} 个原创角色的提示和标记', { n: unfilled.length })} /> : null}
      {shown.map((team) => {
        const roles = draft.roles.filter((r) => r.team === team)
        return (
          <SetGroup key={team} title={`${teamTitle(team)} ${roles.length}`}>
            {roles.map((r) => (
              <SetRow key={r.key} onClick={() => onEdit(r.key)} chevron
                title={<span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <RoleIcon image={r.image} name={r.name} team={r.team} size={38} />
                  <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ color: teamInk(r.team) }}>{r.name.trim() || t('（没写名字）')}{r.custom ? <span style={{ ...rounded(11.5, 700), color: 'var(--muted)', marginLeft: 6 }}>{t('原创')}</span> : null}</span>
                    <span style={{ ...rounded(13, 500), color: 'var(--muted)', lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{r.ability.trim() || t('（没写能力）')}</span>
                  </span>
                </span>} />
            ))}
            <div className="set-sep" style={{ height: 1, background: 'var(--line)', marginLeft: 14 }} />
            <div style={{ display: 'flex', gap: 8, padding: '10px 14px' }}>
              <SmallButton onClick={() => onPick(team)}><SFIcon name="magnifyingglass" size={14} />{t('挑角色')}</SmallButton>
              <SmallButton onClick={() => addCustom(team)}><SFIcon name="pencil" size={14} />{t('写原创角色')}</SmallButton>
            </div>
          </SetGroup>
        )
      })}
      {hidden.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ ...rounded(13.5, 700), color: 'var(--muted)' }}>{t('还能加：')}</span>
          {hidden.map((team) => <SmallButton key={team} onClick={() => onPick(team)}><SFIcon name="plus" size={13} />{teamTitle(team)}</SmallButton>)}
        </div>
      ) : null}
    </>
  )
}

/** 分组里的一行：左边标题，右边直接写 */
function InlineField({ title, value, onChange, max, placeholder }: { title: string; value: string; onChange: (v: string) => void; max: number; placeholder?: string }) {
  return (
    <>
      <div className="set-sep" style={{ height: 1, background: 'var(--line)', marginLeft: 14 }} />
      <label style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '4px 14px' }}>
        <span style={{ ...rounded(15.5, 700), width: 64, flexShrink: 0 }}>{title}</span>
        <PlainTextArea singleLine value={value} onChange={onChange} maxLength={max} placeholder={placeholder} style={{ ...rounded(16, 700), flex: 1, minWidth: 0, padding: '11px 0', outline: 'none' }} />
      </label>
    </>
  )
}

/** 夜晚顺序：按住右边的把手上下拖。首夜里“所有爪牙”“恶魔”两步固定，角色可以拖到它们前后 */
function NightTab({ draft }: { draft: Draft }) {
  const [first, setFirst] = useState(true)
  const steps = nightSteps(draft.roles, first)
  const asleep = draft.roles.filter((r) => (first ? r.firstAt : r.otherAt) === null && r.team !== 'fabled' && r.team !== 'loric')
  const [drag, setDrag] = useState<{ key: string; from: number; to: number; y0: number; dy: number } | null>(null)
  const rows = useRef<(HTMLDivElement | null)[]>([])
  const list = useRef<HTMLDivElement>(null)
  const wake = (r: DraftRole) => updateDraft(draft.id, (d) => ({ ...d, roles: d.roles.map((x) => (x.key === r.key ? { ...x, [first ? 'firstAt' : 'otherAt']: endOfNight(d.roles, first) } : x)) }))
  const sleep = (r: DraftRole) => updateDraft(draft.id, (d) => ({ ...d, roles: d.roles.map((x) => (x.key === r.key ? { ...x, [first ? 'firstAt' : 'otherAt']: null } : x)) }))

  const onDown = (e: React.PointerEvent, key: string, from: number) => {
    e.preventDefault()
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    setDrag({ key, from, to: from, y0: e.clientY, dy: 0 })
  }
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return
    const dy = e.clientY - drag.y0
    // 拖到哪一行的中线以下就排到它后面。用 offsetTop（不算让开时的位移），不然一边拖一边跳
    const box = list.current?.getBoundingClientRect()
    const y = e.clientY - (box?.top ?? 0)
    let to = 0
    rows.current.forEach((el, i) => { if (el && i !== drag.from && y > el.offsetTop + el.offsetHeight / 2) to = i < drag.from ? i + 1 : i })
    setDrag({ ...drag, dy, to: Math.max(0, Math.min(steps.length - 1, to)) })
  }
  const onUp = () => {
    if (!drag) return
    if (drag.to !== drag.from) updateDraft(draft.id, (d) => ({ ...d, roles: moveInNight(d.roles, drag.key, drag.to, first) }))
    setDrag(null)
  }
  // 拖的时候别的行让开
  const shift = (i: number) => {
    if (!drag || i === drag.from) return 0
    const h = rows.current[drag.from]?.offsetHeight ?? 56
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -h
    if (drag.from > drag.to && i >= drag.to && i < drag.from) return h
    return 0
  }

  return (
    <>
      <SetSegments full value={first} onChange={setFirst} options={[[true, t('首夜')], [false, t('其他夜晚')]]} />
      <div ref={list} style={{ position: 'relative', display: 'flex', flexDirection: 'column', borderRadius: 16, background: 'var(--paper)', overflow: 'hidden', touchAction: drag ? 'none' : undefined }}>
        {steps.map((s, i) => (
          <div key={s.kind === 'role' ? s.role.key : s.kind} ref={(el) => { rows.current[i] = el }}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: '9px 8px 9px 14px', borderTop: i ? '1px solid var(--line)' : 'none',
              position: 'relative', zIndex: drag?.from === i ? 2 : 1, background: 'var(--paper)',
              transform: drag?.from === i ? `translateY(${drag.dy}px)` : `translateY(${shift(i)}px)`,
              transition: drag?.from === i ? 'none' : 'transform .15s', boxShadow: drag?.from === i ? '0 6px 20px rgba(0,0,0,.18)' : 'none',
            }}>
            <span style={{ ...rounded(13, 800), color: 'var(--muted)', width: 20, textAlign: 'right', flexShrink: 0 }}>{i + 1}</span>
            <StepBody step={s} />
            {s.kind === 'role' ? (
              <>
                <button onClick={() => sleep(s.role)} aria-label={t('不唤醒')} style={{ color: 'var(--muted)', padding: 6, display: 'flex' }}><SFIcon name="minus.circle.fill" size={19} /></button>
                <span onPointerDown={(e) => onDown(e, s.role.key, i)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
                  style={{ padding: '8px 8px', color: 'var(--muted)', cursor: 'grab', touchAction: 'none', display: 'flex' }}><SFIcon name="chevron.up.chevron.down" size={18} /></span>
              </>
            ) : <span style={{ width: 70 }} />}
          </div>
        ))}
        {!steps.length ? <div style={{ ...rounded(14, 600), color: 'var(--muted)', padding: 16 }}>{t('这一晚没有要唤醒的角色。')}</div> : null}
      </div>
      {asleep.length ? (
        <SetGroup title={t('这一晚不唤醒的角色')} footer={t('点“唤醒”加到最后，再拖到合适的位置。')}>
          {asleep.map((r) => (
            <SetRow key={r.key} title={<span style={{ display: 'flex', alignItems: 'center', gap: 10 }}><RoleIcon image={r.image} name={r.name} team={r.team} size={30} /><span style={{ color: teamInk(r.team) }}>{r.name.trim() || t('（没写名字）')}</span></span>}
              right={<SmallButton onClick={() => wake(r)}>{t('唤醒')}</SmallButton>} />
          ))}
        </SetGroup>
      ) : null}
    </>
  )
}

function StepBody({ step }: { step: NightStep }) {
  if (step.kind !== 'role') {
    return (
      <span style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ ...rounded(14, 800), width: 34, height: 34, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--panel2)', color: teamInk(step.kind) }}>{step.kind === 'minion' ? t('爪') : t('魔')}</span>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ ...rounded(15.5, 800) }}>{step.kind === 'minion' ? t('所有爪牙') : t('恶魔')}</span>
          <span style={{ ...rounded(12.5, 600), color: 'var(--muted)' }}>{step.kind === 'minion' ? t('七人以上：爪牙互认、得知恶魔') : t('七人以上：恶魔得知爪牙和三个不在场的角色')}</span>
        </span>
      </span>
    )
  }
  const r = step.role
  return (
    <span style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
      <RoleIcon image={r.image} name={r.name} team={r.team} size={34} />
      <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ ...rounded(15.5, 800), color: teamInk(r.team) }}>{r.name.trim() || t('（没写名字）')}</span>
        {r.firstNightReminder || r.otherNightReminder ? <span style={{ ...rounded(12.5, 500), color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.firstAt !== null && r.firstNightReminder ? r.firstNightReminder : r.otherNightReminder}</span> : null}
      </span>
    </span>
  )
}

/** 特殊规则和相克。相克可以从角色总表里挑：剧本里两个角色都有、总表里有人写过的 */
function RulesTab({ draft, set }: { draft: Draft; set: (f: Partial<Draft>) => void }) {
  const { catalog } = useCatalog()
  useEffect(() => { void loadCatalog() }, [])
  const names = draft.roles.map((r) => r.name.trim()).filter(Boolean)
  const same = (a: string, b: string, j: { a: string; b: string }) => (j.a === a && j.b === b) || (j.a === b && j.b === a)
  const suggested = (catalog?.jinxes ?? []).filter((j) => names.includes(j.a) && names.includes(j.b) && !draft.jinxes.some((x) => same(j.a, j.b, x)))
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const editRule = (i: number, fields: Partial<Draft['rules'][number]>) => set({ rules: draft.rules.map((r, k) => (k === i ? { ...r, ...fields } : r)) })
  const editJinx = (i: number, text: string) => set({ jinxes: draft.jinxes.map((j, k) => (k === i ? { ...j, text } : j)) })
  const select: React.CSSProperties = { ...rounded(15, 700), flex: 1, minWidth: 0, padding: '9px 10px', borderRadius: 10, background: 'var(--mainbg)', color: 'var(--ink)', border: 'none' }
  return (
    <>
      <SetGroup title={t('特殊规则')} footer={t('这个剧本自己的规则，比如“负伤”“宝藏”。魔典的“相克”栏和玩家手机上都看得到。')}>
        {draft.rules.map((r, i) => (
          <SetRow key={i} title={<Field label="" value={r.name} onChange={(name) => editRule(i, { name })} max={60} placeholder={t('规则名')} />}
            right={<button onClick={() => set({ rules: draft.rules.filter((_, k) => k !== i) })} aria-label={t('删除')} style={{ color: 'var(--muted)', display: 'flex' }}><SFIcon name="minus.circle.fill" size={20} /></button>}>
            <Field label="" value={r.text} onChange={(text) => editRule(i, { text })} lines={3} max={1500} placeholder={t('规则内容')} />
          </SetRow>
        ))}
        <div className="set-sep" style={{ height: 1, background: 'var(--line)', marginLeft: 14 }} />
        <div style={{ padding: '10px 14px' }}><SmallButton onClick={() => set({ rules: [...draft.rules, { name: '', text: '' }] })}><SFIcon name="plus" size={13} />{t('加一条规则')}</SmallButton></div>
      </SetGroup>

      <SetGroup title={t('相克')} footer={t('两个角色同时在场时的特别规则。')}>
        {draft.jinxes.map((j, i) => (
          <SetRow key={`${j.a}&${j.b}`} title={`${j.a} & ${j.b}`}
            right={<button onClick={() => set({ jinxes: draft.jinxes.filter((_, k) => k !== i) })} aria-label={t('删除')} style={{ color: 'var(--muted)', display: 'flex' }}><SFIcon name="minus.circle.fill" size={20} /></button>}>
            <Field label="" value={j.text} onChange={(text) => editJinx(i, text)} lines={2} max={1000} />
          </SetRow>
        ))}
        {suggested.map((j) => (
          <SetRow key={`s:${j.a}&${j.b}`} title={`${j.a} & ${j.b}`} hint={j.text}
            right={<SmallButton onClick={() => set({ jinxes: [...draft.jinxes, { a: j.a, b: j.b, text: j.text }] })}>{t('加上')}</SmallButton>} />
        ))}
        <div className="set-sep" style={{ height: 1, background: 'var(--line)', marginLeft: 14 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px' }}>
          <select value={a} onChange={(e) => setA(e.target.value)} style={select}><option value="">{t('角色一')}</option>{names.map((n) => <option key={n} value={n}>{n}</option>)}</select>
          <span style={rounded(15, 800)}>&amp;</span>
          <select value={b} onChange={(e) => setB(e.target.value)} style={select}><option value="">{t('角色二')}</option>{names.filter((n) => n !== a).map((n) => <option key={n} value={n}>{n}</option>)}</select>
          <SmallButton disabled={!a || !b || a === b || draft.jinxes.some((x) => same(a, b, x))} onClick={() => { set({ jinxes: [...draft.jinxes, { a, b, text: '' }] }); setA(''); setB('') }}>{t('添加')}</SmallButton>
        </div>
      </SetGroup>
    </>
  )
}

/** 电脑上顶栏的按钮 */
function HeadButton({ children, onClick, filled = false }: { children: React.ReactNode; onClick: () => void; filled?: boolean }) {
  return (
    <button onClick={onClick} style={{
      ...rounded(15, 800), display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, flexShrink: 0,
      background: filled ? 'var(--ink)' : 'var(--panel2)', color: filled ? 'var(--paper)' : 'var(--ink)',
    }}>{children}</button>
  )
}
