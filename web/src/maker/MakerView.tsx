// 剧本工坊：自己做剧本。草稿列表 → 一份剧本（角色、夜晚顺序、规则和相克、剧本图）。单独一个页面（maker/index.html）
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { t, locale } from '../i18n'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { showAlert } from '../ui/Alert'
import { useCompact } from '../ui/compact'
import { HomeHeader, HomePage } from '../ui/HomeKit'
import { AccountChip } from '../account/AccountCard'
import { useAccount } from '../net/account'
import { parseScriptJSON } from '../game/parseScript'
import { playInGrimoire } from '../game/handoff'
import { SetGroup, SetRow } from '../settings/SettingsKit'
import { GRIMOIRE } from '../site'
import { SiteTopBar } from '../home/SiteTopBar'
import { addDraft, flushDrafts, loadDrafts, openDraft, removeDraft, useMaker } from './store'
import { scriptToDraft } from './convert'
import type { Draft } from './draft'
import { DraftEditor } from './DraftEditor'

// 上传到剧本库、账号页点开才下载
const LibraryView = lazy(() => import('../screens/LibraryView').then((m) => ({ default: m.LibraryView })))
const AccountView = lazy(() => import('../account/AccountView').then((m) => ({ default: m.AccountView })))

const Z = 120
type Item = Record<string, unknown>

export function MakerView() {
  const { drafts, loaded, openId } = useMaker()
  const setOpenId = openDraft
  useEffect(() => {
    void loadDrafts()
    const save = () => { void flushDrafts() }
    window.addEventListener('pagehide', save)
    return () => window.removeEventListener('pagehide', save)
  }, [])
  const open = drafts.find((d) => d.id === openId)
  const fileInput = useRef<HTMLInputElement>(null)
  const wide = !useCompact()
  const [showAccount, setShowAccount] = useState(false)
  // 点了“上传到剧本库”：盖一层剧本库，关掉回到正在改的这一份
  const [upload, setUpload] = useState<Item[] | null>(null)

  // 没登录时先登录，登录好了接着上传；关掉账号页没登录就算了
  const user = useAccount((s) => s.user)
  const waiting = useRef<Item[] | null>(null)
  const publish = (items: Item[]) => {
    if (user) { setUpload(items); return }
    showAlert({
      title: t('上传要先登录'),
      message: t('登录后接着上传这一份。'),
      buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('登录'), action: () => { waiting.current = items; setShowAccount(true) } }],
    })
  }
  useEffect(() => {
    if (!user || !waiting.current) return
    setShowAccount(false)
    setUpload(waiting.current)
    waiting.current = null
  }, [user])

  const importFile = async (file: File) => {
    const fail = (message: string) => showAlert({ title: t('读不了这个剧本'), message, buttons: [{ label: t('好') }] })
    let text: string
    try { text = await file.text() } catch { fail(t('文件没有读出来。如果存在网盘里，先把它下载到手机上再试。')); return }
    const parsed = parseScriptJSON(text)
    if ('error' in parsed) { fail(parsed.error); return }
    setOpenId(addDraft((d) => scriptToDraft(parsed.items, d)))
  }

  // 开局在魔典那一页：草稿先存好，再带着剧本过去
  const play = (items: Item[]) => {
    // 草稿没存上（已经弹了提醒）就先留在这一页，不然改动就丢了
    void flushDrafts().then((saved) => (saved ? playInGrimoire(items) : undefined)).catch(() => showAlert({
      title: t('打不开魔典'), message: t('这台设备存不下这份剧本。可以先存成剧本 JSON，再到三叉戟魔典里导入。'), buttons: [{ label: t('好') }],
    }))
  }

  return (
    <HomePage wide={wide} width={wide ? 720 : undefined} top={wide ? <SiteTopBar current="maker" right={<AccountChip storyteller onOpen={() => setShowAccount(true)} />} /> : undefined}>
      {wide ? <div style={{ ...rounded(26, 900), padding: '0 2px' }}>{t('剧本工坊')}</div>
        : <HomeHeader title={t('剧本工坊')} right={<AccountChip storyteller onOpen={() => setShowAccount(true)} />} />}
      <div style={{ ...rounded(14, 600), color: 'var(--muted)', lineHeight: 1.5, padding: '0 4px' }}>
        {t('从剧本库里的角色挑，也可以写原创角色。做好的剧本能直接开局、存成剧本 JSON、生成剧本图，或者上传到剧本库。')}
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

      <button onClick={() => { location.href = GRIMOIRE }} style={{
        ...rounded(14, 700), marginTop: 'auto', padding: '10px 0 6px', color: 'var(--muted)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, flexShrink: 0,
      }}>
        <SFIcon name="rectangle.and.pencil.and.ellipsis" size={17} />{t('打开三叉戟魔典')}
      </button>

      {open && !upload ? <DraftEditor draft={open} zIndex={Z} onBack={() => setOpenId(null)} onPlay={play} onPublish={publish} /> : null}
      {upload ? <Suspense fallback={null}><LibraryView open upload={upload} onClose={() => setUpload(null)} onUse={play} onLogin={() => setShowAccount(true)} /></Suspense> : null}
      {showAccount ? <Suspense fallback={null}><AccountView open onClose={() => { waiting.current = null; setShowAccount(false) }} storyteller /></Suspense> : null}
    </HomePage>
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

