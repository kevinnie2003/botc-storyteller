// 剧本图那一页：上面挑配色和标题字体，中间是缩小的预览，下面“存成图片”。
// 存图时角色图标先下载成 data URL（取不到的写名字第一个字），按 1024×1384 的两倍画
import { useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { t } from '../i18n'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { showAlert } from '../ui/Alert'
import { snapshotPng } from '../ui/snapshot'
import { cachedIcons, fetchIcons } from '../ai/RecapPoster'
import { saveImages } from '../overlays/exportImage'
import { SetGroup, SetRow, SetSegments } from '../settings/SettingsKit'
import { updateDraft } from './store'
import type { Draft } from './draft'
import { ClassicSheet, SHEET_H, SHEET_THEMES, SHEET_W } from './ClassicSheet'
import { Field } from './parts'

const THEME_NAMES: Record<string, string> = {
  olive: t('橄榄'), crimson: t('绯红'), navy: t('深蓝'), autumn: t('秋叶'), forest: t('森林'), plum: t('紫梅'), ink: t('墨色'),
}

/** 剧本图的设置：配色、标题字体、支持人数 */
export function SheetSettings({ draft }: { draft: Draft }) {
  const setSheet = (fields: Partial<Draft['sheet']>) => updateDraft(draft.id, (d) => ({ ...d, sheet: { ...d.sheet, ...fields } }))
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
      <SetRow title={t('标题字体')} hint={draft.logo ? t('上传了 logo 时标题用 logo') : undefined}
        right={<SetSegments value={draft.sheet.font} onChange={(font) => setSheet({ font })} options={[['serif', t('宋体')], ['kai', t('楷体')], ['sans', t('黑体')]]} />} />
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
        {t('角色多了字会自动变小。图标取不到的角色写名字的第一个字。')}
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
  const urls = [...new Set(draft.roles.map((r) => r.image).filter((u) => u && !u.startsWith('data:')))]
  await fetchIcons(urls, 8000)
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-${SHEET_W + 100}px;top:0;width:${SHEET_W}px;pointer-events:none;`
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    root.render(<ClassicSheet draft={draft} icons={cachedIcons(urls)} />)
    for (let i = 0; i < 100 && !host.firstElementChild; i++) await new Promise((r) => setTimeout(r, 20))
    const node = host.firstElementChild as HTMLElement | null
    if (!node) return ''
    await Promise.all([...node.querySelectorAll('img')].map((img) => img.decode().catch(() => {})))
    if (document.fonts?.ready) await document.fonts.ready
    return await snapshotPng(node, { pixelRatio: 2, width: SHEET_W, height: SHEET_H, cacheBust: false })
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
