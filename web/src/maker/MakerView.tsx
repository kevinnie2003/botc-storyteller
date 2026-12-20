// 剧本工坊：自己做剧本。草稿列表 → 一份剧本（角色、夜晚顺序、规则和相克、剧本图）。
// 首页的“做剧本”和 ?maker 链接打开（StartScreen），点开才下载
import { useEffect, useRef } from 'react'
import { t, locale } from '../i18n'
import { Page } from '../ui/Page'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { showAlert } from '../ui/Alert'
import { parseScriptJSON } from '../game/parseScript'
import { SetGroup, SetRow } from '../settings/SettingsKit'
import { addDraft, loadDrafts, openDraft, removeDraft, useMaker } from './store'
import { scriptToDraft } from './convert'
import type { Draft } from './draft'
import { DraftEditor } from './DraftEditor'

const Z = 120
type Item = Record<string, unknown>

export function MakerView({ onClose, onPlay, onPublish }: {
  onClose: () => void
  /** 用这份剧本开一局 */
  onPlay: (items: Item[]) => void
  /** 上传到剧本库 */
  onPublish: (items: Item[]) => void
}) {
  const { drafts, loaded, openId } = useMaker()
  const setOpenId = openDraft
  useEffect(() => { void loadDrafts() }, [])
  const open = drafts.find((d) => d.id === openId)
  const fileInput = useRef<HTMLInputElement>(null)

  const importFile = async (file: File) => {
    const fail = (message: string) => showAlert({ title: t('读不了这个剧本'), message, buttons: [{ label: t('好') }] })
    let text: string
    try { text = await file.text() } catch { fail(t('文件没有读出来。如果存在网盘里，先把它下载到手机上再试。')); return }
    const parsed = parseScriptJSON(text)
    if ('error' in parsed) { fail(parsed.error); return }
    setOpenId(addDraft((d) => scriptToDraft(parsed.items, d)))
  }

  if (open) return <DraftEditor draft={open} zIndex={Z} onBack={() => setOpenId(null)} onPlay={onPlay} onPublish={onPublish} />

  return (
    <Page title={t('剧本工坊')} onClose={onClose} zIndex={Z} width={720} bodyStyle={{ padding: '6px 16px 24px', gap: 18 }}>
      <div style={{ ...rounded(14, 600), color: 'var(--muted)', lineHeight: 1.5, padding: '0 4px' }}>
        {t('从角色总表里挑角色，也可以自己写原创角色。做好以后能直接开局、存成剧本 JSON、生成剧本图，或者上传到剧本库给大家用。')}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <BigButton icon="plus" title={t('新建剧本')} onClick={() => setOpenId(addDraft())} />
        <BigButton icon="square.and.arrow.down" title={t('导入剧本 JSON')} onClick={() => fileInput.current?.click()} />
      </div>
      <input ref={fileInput} type="file" accept=".json,application/json,text/plain" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFile(f) }} />
      {loaded && drafts.length ? (
        <SetGroup title={t('我的剧本')} footer={t('草稿只存在这台设备上。')}>
          {drafts.map((d) => (
            <SetRow key={d.id} title={d.name.trim() || t('未命名剧本')} hint={draftLine(d)} chevron onClick={() => setOpenId(d.id)}
              detail={new Date(d.updatedAt).toLocaleDateString(locale, { month: 'numeric', day: 'numeric' })} />
          ))}
        </SetGroup>
      ) : null}
      {loaded && !drafts.length ? (
        <div style={{ ...rounded(14, 600), color: 'var(--muted)', textAlign: 'center', padding: '30px 0' }}>{t('还没有剧本。点“新建剧本”开始做第一份。')}</div>
      ) : null}
    </Page>
  )
}

/** 剧本里各类角色几个：“13 镇民 · 4 外来者 · 4 爪牙 · 4 恶魔” */
export function draftLine(d: Draft): string {
  const n = (team: string) => d.roles.filter((r) => r.team === team).length
  const parts = [
    [n('townsfolk'), t('镇民')], [n('outsider'), t('外来者')], [n('minion'), t('爪牙')], [n('demon'), t('恶魔')],
    [n('traveler'), t('旅行者')], [n('fabled') + n('loric'), t('传奇角色')],
  ] as const
  const text = parts.filter(([c], i) => c || i < 4).map(([c, name]) => `${c} ${name}`).join(' · ')
  return d.author.trim() ? `${d.author.trim()} · ${text}` : text
}

function BigButton({ icon, title, onClick }: { icon: string; title: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ ...rounded(15, 800), display: 'flex', alignItems: 'center', gap: 10, padding: '14px 14px', borderRadius: 16, background: 'var(--paper)', color: 'var(--ink)', textAlign: 'left' }}>
      <span style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--panel2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><SFIcon name={icon} size={17} weight="semibold" /></span>
      <span style={{ minWidth: 0 }}>{title}</span>
    </button>
  )
}

/** 删掉一份草稿（先问） */
export function askRemoveDraft(d: Draft, done: () => void) {
  showAlert({
    title: t('删除“{name}”？', { name: d.name.trim() || t('未命名剧本') }),
    message: t('删除后找不回来。'),
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('删除'), role: 'destructive', action: () => { removeDraft(d.id); done() } }],
  })
}

/** 复制一份草稿 */
export function copyDraft(d: Draft): string {
  return addDraft((fresh) => ({ ...structuredClone(d), id: fresh.id, name: t('{name} 副本', { name: d.name.trim() || t('未命名剧本') }), createdAt: fresh.createdAt, updatedAt: fresh.updatedAt }))
}

export const teamTitle = (team: string) => ({
  townsfolk: t('镇民'), outsider: t('外来者'), minion: t('爪牙'), demon: t('恶魔'), traveler: t('旅行者'), fabled: t('传奇角色'), loric: t('奇遇角色'),
} as Record<string, string>)[team] ?? team

