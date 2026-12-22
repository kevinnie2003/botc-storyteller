// 剧本图那一页：上面挑配色和标题样式，中间是缩小的预览，下面“存成图片”。
// 存图时角色图标先下载成 data URL（取不到的写名字第一个字），按 1024×1384 的两倍画
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { t } from '../i18n'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { showAlert } from '../ui/Alert'
import { snapshotPng } from '../ui/snapshot'
import { cachedIcons, fetchIcons } from '../ai/RecapPoster'
import { saveImages } from '../overlays/exportImage'
import { SetGroup, SetRow } from '../settings/SettingsKit'
import { updateDraft } from './store'
import { newDraft, type Draft } from './draft'
import { scriptToDraft } from './convert'
import { expandOfficialRoles } from '../game/officialRoles'
import { Page } from '../ui/Page'
import { useCompact } from '../ui/compact'
import { ClassicSheet, SHEET_H, SHEET_THEMES, SHEET_W } from './ClassicSheet'
import { Field } from './parts'
import { loadSheetFonts, sheetFontCSS } from './sheetFonts'
import { fetchLibrary, libraryLogo } from '../net/library'
import { trimIcon, trimLogo } from './trimLogo'
import { TITLE_STYLES, titleFont, titleStyleOf } from './sheetTitle'

const THEME_NAMES: Record<string, string> = {
  olive: t('橄榄'), crimson: t('绯红'), navy: t('深蓝'), autumn: t('秋叶'), forest: t('森林'), plum: t('紫梅'), ink: t('墨色'),
}

/** 九种标题样式的名字（和 sheetTitle.tsx 的 TITLE_STYLES 一一对应） */
const titleNames = () => [t('毛笔'), t('粗宋错落'), t('小薇'), t('粗宋渐变'), t('行书'), t('黄油体'), t('龙藏体'), t('快乐体'), t('粗宋整齐')]

/** 剧本图的设置：配色、标题样式、支持人数 */
export function SheetSettings({ draft, onChange }: { draft: Draft; /** 不存进草稿（从剧本直接画图时） */ onChange?: (fields: Partial<Draft['sheet']>) => void }) {
  const setSheet = onChange ?? ((fields: Partial<Draft['sheet']>) => updateDraft(draft.id, (d) => ({ ...d, sheet: { ...d.sheet, ...fields } })))
  return (
    <SetGroup>
      <SetRow title={t('配色')}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
          {Object.entries(SHEET_THEMES).map(([id, c]) => {
            const on = (draft.sheet.theme in SHEET_THEMES ? draft.sheet.theme : 'olive') === id
            return (
              <button key={id} onClick={() => setSheet({ theme: id })} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, color: 'var(--ink)' }}>
                <span style={{ width: '100%', maxWidth: 36, aspectRatio: '1', borderRadius: 11, background: `linear-gradient(90deg, ${c.band} 0 34%, ${c.line} 34% 46%, #e8decd 46%)`, boxShadow: on ? '0 0 0 2.5px var(--ink)' : 'inset 0 0 0 1px var(--line)' }} />
                <span style={{ ...rounded(12, on ? 800 : 600), color: on ? 'var(--ink)' : 'var(--muted)' }}>{THEME_NAMES[id]}</span>
              </button>
            )
          })}
        </div>
      </SetRow>
      <SetRow title={t('标题样式')} hint={draft.logo ? t('有 logo 时标题用 logo') : t('“自动”按剧本名挑一种')}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
          {[0, ...TITLE_STYLES.map((_, i) => i + 1)].map((n) => {
            const on = (draft.sheet.title ?? 0) === n
            const font = titleFont(n ? n - 1 : titleStyleOf(draft.name.trim()))
            return (
              <button key={n} onClick={() => setSheet({ title: n || undefined })} style={{
                height: 40, borderRadius: 10, padding: '0 2px', whiteSpace: 'nowrap', overflow: 'hidden',
                background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
                fontFamily: n ? font.family : undefined, fontWeight: n ? font.weight : 800, fontSize: n ? ([...titleNames()[n - 1]].length > 3 ? 12.5 : 15) : 13.5,
              }}>{n ? titleNames()[n - 1] : t('自动')}</button>
            )
          })}
        </div>
      </SetRow>
      <SetRow title={t('支持人数')} hint={t('写在第一行右边，比如“7-15”。不写就不显示')}
        right={<div style={{ width: 96 }}><Field label="" value={draft.sheet.players ?? '7-15'} onChange={(players) => setSheet({ players })} max={12} inset /></div>} />
    </SetGroup>
  )
}

/** 缩小的预览。fill：铺满父元素、按宽高都放得下来缩（电脑上的右栏）；不然按宽度缩 */
export function SheetPreview({ draft, fill = false }: { draft: Draft; fill?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.35)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setScale(fill ? Math.min(el.clientWidth / SHEET_W, el.clientHeight / SHEET_H) : el.clientWidth / SHEET_W)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [fill])
  const sheet = (
    <div style={{ width: SHEET_W * scale, height: SHEET_H * scale, flexShrink: 0, borderRadius: 10, overflow: 'hidden', boxShadow: '0 4px 18px rgba(0,0,0,.16)' }}>
      <div style={{ width: SHEET_W, height: SHEET_H, transform: `scale(${scale})`, transformOrigin: '0 0' }}>
        <ClassicSheet draft={draft} />
      </div>
    </div>
  )
  if (fill) return <div ref={box} style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', alignItems: 'flex-start', justifyContent: 'center' }}>{sheet}</div>
  return <div ref={box} style={{ width: '100%' }}>{sheet}</div>
}

/** “存成图片” */
export function SaveSheetButton({ draft }: { draft: Draft }) {
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      const url = await renderSheet(draft)
      if (!url) throw new Error(t('图片没有画出来，请再试一次'))
      await saveImages([{ name: `${draft.name.trim() || t('未命名剧本')}.png`, dataUrl: url }])
    } catch (e) {
      showAlert({ title: t('存图失败'), message: (e as Error).message, buttons: [{ label: t('好') }] })
    } finally { setBusy(false) }
  }
  return (
    <>
      <button onClick={() => { void save() }} disabled={busy} style={{
        ...rounded(16, 800), display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: 14,
        background: 'var(--ink)', color: 'var(--paper)', opacity: busy ? 0.6 : 1,
      }}><SFIcon name="square.and.arrow.down" size={18} />{busy ? t('正在画……') : t('存成图片')}</button>
      <div style={{ ...rounded(12.5, 600), color: 'var(--muted)', padding: '0 4px', lineHeight: 1.45 }}>
        {t('图标取不到的角色写名字的第一个字。')}
      </div>
    </>
  )
}

/** 手机上“剧本图”那一页 */
export function SheetTab({ draft }: { draft: Draft }) {
  return (
    <>
      <SheetSettings draft={draft} />
      <SheetPreview draft={draft} />
      <SaveSheetButton draft={draft} />
    </>
  )
}

/** 画成 PNG（data URL）：屏幕外渲染一份，等图标下载好、排版缩放好再画 */
export async function renderSheet(draft: Draft): Promise<string> {
  const urls = [...new Set([...draft.roles.map((r) => r.image), draft.logo].filter((u) => u && !u.startsWith('data:')))]
  await fetchIcons(urls, 8000)
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-${SHEET_W + 100}px;top:0;width:${SHEET_W}px;pointer-events:none;`
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    const icons = cachedIcons(urls)
    // logo 先裁好透明边再画（屏幕外这份等不到界面里异步裁好）
    const logo = await trimLogo(draft.logo ? icons[draft.logo] ?? (draft.logo.startsWith('data:') ? draft.logo : '') : '')
    // 角色图标也裁好；直接嵌在剧本里的图不用下载，一样裁
    for (const u of new Set(draft.roles.map((r) => r.image).filter(Boolean))) {
      const data = u.startsWith('data:') ? u : icons[u]
      if (data) icons[u] = await trimIcon(data)
    }
    root.render(<ClassicSheet draft={{ ...draft, logo }} icons={{ ...icons, ...(logo ? { [logo]: logo } : {}) }} />)
    for (let i = 0; i < 100 && !host.firstElementChild; i++) await new Promise((r) => setTimeout(r, 20))
    const node = host.firstElementChild as HTMLElement | null
    if (!node) return ''
    await Promise.all([...node.querySelectorAll('img')].map((img) => img.decode().catch(() => {})))
    await loadSheetFonts(node)
    if (document.fonts?.ready) await document.fonts.ready
    return await snapshotPng(node, { pixelRatio: 2, width: SHEET_W, height: SHEET_H, cacheBust: false, fontEmbedCSS: await sheetFontCSS(node) })
  } finally {
    root.unmount()
    host.remove()
  }
}

/** 电脑上右边一直开着的剧本图：左边预览，右边一窄栏设置和存图 */
export function SheetSide({ draft }: { draft: Draft }) {
  return (
    <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', gap: 20, padding: '16px 20px 20px' }}>
      <SheetPreview draft={draft} fill />
      <div className="scroll-hidden" style={{ width: 300, flexShrink: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <SheetSettings draft={draft} />
        <SaveSheetButton draft={draft} />
      </div>
    </div>
  )
}

/** 上次选的配色、标题样式（从剧本直接画图时记着，下次还用） */
const LAST_LOOK = 'ScriptSheetLook'
const lastLook = (): Partial<Draft['sheet']> => { try { return JSON.parse(localStorage.getItem(LAST_LOOK) ?? '{}') as Partial<Draft['sheet']> } catch { return {} } }

/**
 * 拿一份剧本直接画剧本图（剧本库、一局里的“全部角色能力”）：不进剧本工坊，改配色、字体、人数只在这一页。
 * items 是剧本 JSON（官方角色只写 id 的也行）
 */
export function ScriptSheetPage({ items, logo, zIndex, onClose }: {
  items: unknown[]
  /** 剧本库单独存着的 logo（剧本原文里不带）；剧本自己写了的用剧本的。不传的话（一局里打开的）去剧本库找同一份剧本的 */
  logo?: string
  zIndex: number
  onClose: () => void
}) {
  const compact = useCompact()
  const [draft, setDraft] = useState<Draft>(() => {
    const d = scriptToDraft(expandOfficialRoles(items).items, newDraft())
    return { ...d, logo: d.logo || logo || '', sheet: { ...d.sheet, ...lastLook() } }
  })
  // 一局里的剧本是从剧本库开的话，存档里没有 logo：按剧本名找角色对得上的那一份
  useEffect(() => {
    if (logo !== undefined || draft.logo || !draft.name.trim()) return
    let alive = true
    const names = new Set(draft.roles.map((r) => r.name.trim()))
    fetchLibrary().then((list) => {
      const hit = list.find((e) => e.name === draft.name.trim() && e.logo && e.roles.length > 0 && e.roles.every((n) => names.has(n)))
      if (alive && hit) setDraft((d) => (d.logo ? d : { ...d, logo: libraryLogo(hit) }))
    }).catch(() => { /* 取不到就写文字 */ })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在打开时找一次
  }, [])
  const change = (fields: Partial<Draft['sheet']>) => setDraft((d) => {
    const sheet = { ...d.sheet, ...fields }
    try { localStorage.setItem(LAST_LOOK, JSON.stringify({ theme: sheet.theme, title: sheet.title })) } catch { /* 存不下就算了 */ }
    return { ...d, sheet }
  })
  return (
    <Page title={t('剧本图')} onClose={onClose} zIndex={zIndex} width={compact ? 760 : 1060} scroll={compact}
      bodyStyle={compact ? { padding: '6px 16px 28px', gap: 16 } : { padding: 0 }}>
      {compact ? (
        <>
          <SheetPreview draft={draft} />
          <SaveSheetButton draft={draft} />
          <SheetSettings draft={draft} onChange={change} />
        </>
      ) : (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 20, padding: '8px 20px 20px' }}>
          <SheetPreview draft={draft} fill />
          <div className="scroll-hidden" style={{ width: 300, flexShrink: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <SheetSettings draft={draft} onChange={change} />
            <SaveSheetButton draft={draft} />
          </div>
        </div>
      )}
    </Page>
  )
}
