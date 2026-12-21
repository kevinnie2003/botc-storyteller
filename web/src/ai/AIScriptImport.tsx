// 根据剧本图片生成 JSON：选图、看进度、逐个核对角色、进小镇或上传到剧本库。过程在 imageImport.ts
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Sheet } from '../ui/Sheet'
import { rounded, STChoice } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { CachedImage } from '../ui/CachedImage'
import { PlainTextArea } from '../ui/PlainTextArea'
import { SFIcon } from '../ui/SFIcon'
import { showAlert } from '../ui/Alert'
import { AIBusy, AIActions, AIButton, AIButtons, aiCard, AIErrorText, AIPanel, AIPillButton, AITextField, downloadBlob, faint as dim, str, strings } from './common'
import { keyboardMargins, useKeyboardInset } from '../ui/keyboard'
import { cancelAIJob, useAIJob } from './jobs'
import { editItem, fillAgain, generateScript, IMPORT_JOB, noIcon, pickImage, refineScript, removeItem, resetImport, looked, useImageImport } from './imageImport'
import { plain } from './imageScript'
import type { ScriptItem } from './scriptTools'
import { t } from '../i18n'

interface Props {
  onEnter: (items: ScriptItem[]) => void
  /** 剧本库里有现成的：打开那一份 */
  onLibrary: (id: string) => void
  onUpload: (items: ScriptItem[]) => void
}

export function AIScriptImport({ open, onClose, ...props }: Props & { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose}>
      {open ? <ImportBody onClose={onClose} {...props} /> : null}
    </Sheet>
  )
}

const TEAMS: [string, string, string][] = [
  ['townsfolk', t('镇民'), 'var(--townsfolk)'], ['outsider', t('外来者'), 'var(--outsider)'], ['minion', t('爪牙'), 'var(--minionInk)'],
  ['demon', t('恶魔'), 'var(--demonInk)'], ['fabled', t('传奇角色'), 'var(--fabled)'], ['traveler', t('旅行者'), 'var(--traveler)'],
]
const faint = 'var(--ai-secondary)'

function ImportBody({ onClose, onEnter, onLibrary, onUpload }: Props & { onClose: () => void }) {
  const { imageURL, image, script, notes, differ, check, unfilled, lastChange, match } = useImageImport()
  const job = useAIJob(IMPORT_JOB, IMPORT_JOB)
  const busy = !!job?.busy
  const [reply, setReply] = useState('')
  const [showDetails, setShowDetails] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [zoom, setZoom] = useState(false)
  const photoInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const compact = useCompact()

  const meta = script.find((it) => it.id === '_meta')
  const scriptName = str(meta?.name) || t('剧本')
  const has = script.length > 0
  const groups = TEAMS.map(([team, label, color]) => ({ team, label, color, items: script.filter((it) => it.team === team) })).filter((g) => g.items.length)
  /** 和库里写法不一样、还没看过的：库里写的能力 */
  const doubt = (it: ScriptItem) => { const lib = differ[str(it.id)]; return lib && plain(lib) !== plain(str(it.ability)) ? lib : '' }
  const unsure = script.filter((it) => doubt(it) || check.includes(str(it.id))).length

  const nightOrder = (key: string) => {
    const acting = script.filter((it) => typeof it[key] === 'number' && (it[key] as number) > 0).sort((a, b) => (a[key] as number) - (b[key] as number))
    return acting.map((it) => str(it.name)).join(' → ') || t('无')
  }
  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f && (f.type.startsWith('image/') || f.type === '')) pickImage(f)
  }
  const refine = () => {
    const text = reply.trim()
    if (text && !busy && has) refineScript(text, () => setReply(''))
  }
  const enter = () => {
    const items = script
    onClose()
    resetImport()
    onEnter(items)
  }
  const exportJSON = () => downloadBlob(new Blob([JSON.stringify(script, null, 2)], { type: 'application/json' }), `${scriptName}.json`)

  const fromPhotos = () => photoInput.current?.click()
  const picture = (style: React.CSSProperties) => (
    <button aria-label={imageURL ? t('放大图片') : t('从相册选')} onClick={() => (imageURL ? setZoom(true) : fromPhotos())} style={{
      position: 'relative', background: 'var(--paper)', borderRadius: 14, border: imageURL ? '1px solid var(--line)' : '1.5px dashed var(--muted)', color: 'var(--ink)', width: '100%',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, overflow: 'hidden', flexShrink: 0, ...style,
    }}>
      {imageURL ? (
        <img src={imageURL} alt="" draggable={false} style={{ position: 'absolute', inset: 6, width: 'calc(100% - 12px)', height: 'calc(100% - 12px)', objectFit: 'contain' }} />
      ) : <>
        <SFIcon name="photo" size={40} />
        <span style={rounded(17, 800)}>{t('选一张剧本图片')}</span>
        <span style={{ ...rounded(14), color: faint, padding: '0 24px', lineHeight: 1.45 }}>{t('每个角色的名字和能力要拍清楚')}</span>
      </>}
    </button>
  )
  const libraryHas = match ? (
    <div style={{ ...aiCard, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={rounded(16, 900)}>{t('剧本库里有“{name}”', { name: match.entry.name })}</div>
        <div style={{ ...rounded(14), color: faint }}>
          {match.missing.length + match.extra.length === 0 ? t('角色全都一样，可以直接用。') : t('差几个角色：{names}', { names: [...match.missing, ...match.extra].join(t('、')) })}
        </div>
      </div>
      <AIPillButton text={t('看看')} onClick={() => onLibrary(match.entry.id)} />
    </div>
  ) : null

  const row = (it: ScriptItem, color: string) => {
    const id = str(it.id), lib = doubt(it)
    return (
      <div key={id} data-unsure={lib || check.includes(id) ? '' : undefined} style={{ borderTop: `1.5px solid ${dim(15)}`, padding: '9px 0' }}>
        <button onClick={() => setEditing(id)} style={{ display: 'flex', gap: 10, width: '100%', textAlign: 'left', color: 'var(--ink)', alignItems: 'flex-start' }}>
          <CachedImage url={str([it.image].flat()[0])} size={34} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ ...rounded(16, 800), color, display: 'block' }}>
              {str(it.name)}
              {check.includes(id) ? <span style={{ ...rounded(12, 800), color: 'var(--paper)', background: 'var(--ink)', borderRadius: 6, padding: '2px 6px', marginLeft: 8, verticalAlign: 2 }}>{t('对一下图')}</span> : null}
            </span>
            <span style={{ ...rounded(14), lineHeight: 1.45, display: 'block' }}>{str(it.ability) || t('没有写能力')}</span>
          </span>
          <span style={{ color: faint, paddingTop: 3 }}><SFIcon name="pencil" size={15} /></span>
        </button>
        {lib ? (
          <div style={{ margin: '7px 0 0 44px', padding: '8px 10px', borderRadius: 10, border: '1.5px dashed var(--muted)' }}>
            <div style={rounded(13, 800)}>{t('库里写的不一样，看看是不是读错了：')}</div>
            <div style={{ ...rounded(14), lineHeight: 1.45, margin: '3px 0 8px' }}><Compare from={str(it.ability)} to={lib} /></div>
            <div style={{ display: 'flex', gap: 8 }}>
              <STChoice selected={false} onClick={() => { editItem(id, { ability: lib }); looked(id) }}><span style={rounded(14, 700)}>{t('用库里的')}</span></STChoice>
              <STChoice selected={false} onClick={() => looked(id)}><span style={rounded(14, 700)}>{t('图上没错')}</span></STChoice>
            </div>
          </div>
        ) : null}
      </div>
    )
  }

  const bare = noIcon(script)
  const quiet = (text: string, onClick: () => void) => <button onClick={onClick} disabled={busy} style={{ ...rounded(15, 700), color: faint, minHeight: 40, textAlign: 'left', opacity: busy ? 0.45 : 1 }}>{text}</button>
  const result = (
    <div ref={list} style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'stretch' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        {compact && imageURL ? picture({ width: 62, height: 78, borderWidth: 2.5 }) : null}
        <button onClick={() => setEditing('_meta')} style={{ flex: 1, minWidth: 0, textAlign: 'left', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ ...rounded(21, 900), lineHeight: 1.25, wordBreak: 'break-word' }}>{scriptName} <span style={{ color: faint, display: 'inline-block' }}><SFIcon name="pencil" size={15} /></span></span>
          <span style={{ ...rounded(14), color: faint }}>{str(meta?.author) || t('没写作者')}</span>
          <span style={{ ...rounded(14, 800), display: 'flex', flexWrap: 'wrap', columnGap: 9 }}>{groups.map((g) => <span key={g.team} style={{ color: g.color, whiteSpace: 'nowrap' }}>{g.label} {g.items.length}</span>)}</span>
        </button>
      </div>
      <AIErrorText text={job?.error} />
      {libraryHas}
      {lastChange !== '' ? <div style={{ ...rounded(15, 700), lineHeight: 1.45, color: 'var(--ai-green)' }}>{t('已修改：{change}', { change: lastChange })}</div> : null}
      {notes.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={rounded(16, 900)}>{t('AI 想问你，点一下回复')}</div>
          {notes.map((note, i) => (
            <button key={i} onClick={() => setReply(t('关于“{note}”：', { note }))} style={{
              ...rounded(15), lineHeight: 1.4, color: 'var(--ink)', textAlign: 'left', width: '100%', padding: '8px 11px', minHeight: 42, background: 'var(--paper)', borderRadius: 12, border: '1px solid var(--line)',
            }}>{note}</button>
          ))}
        </div>
      ) : null}
      {unfilled.length && !busy ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ ...rounded(15), lineHeight: 1.4, flex: 1 }}>{t('{n} 个新角色还没有夜晚提示，不影响开局。', { n: unfilled.length })}</span>
          <AIPillButton text={t('补全')} onClick={fillAgain} />
        </div>
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 2 }}>
        <span style={{ ...rounded(15, 700), lineHeight: 1.45, flex: 1 }}>
          {unsure ? t('重点看标出来的 {n} 个角色，其他的和剧本库里一字不差。点角色能改。', { n: unsure }) : t('都看过了。点角色能改。')}
        </span>
        {unsure ? <AIPillButton text={t('去看')} onClick={() => list.current?.querySelector('[data-unsure]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })} /> : null}
      </div>
      {groups.map((g) => (
        <div key={g.team}>
          <div style={{ ...rounded(16, 900), color: g.color, padding: '4px 0 6px' }}>{g.label}</div>
          {g.items.map((it) => row(it, g.color))}
        </div>
      ))}
      <div style={{ borderTop: '1px solid var(--line)', paddingTop: 6, display: 'flex', flexDirection: 'column' }}>
        <button onClick={() => setShowDetails((v) => !v)} style={{ ...rounded(15, 700), color: faint, display: 'flex', alignItems: 'center', gap: 4, minHeight: 40 }}>
          <span>{t('夜晚顺序和图标')}</span>
          <SFIcon name={showDetails ? 'chevron.down' : 'chevron.right'} size={14} weight="semibold" />
        </button>
        {showDetails ? (
          <div style={{ ...rounded(14), lineHeight: 1.5, display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 8 }}>
            <div>{t('首夜：{order}', { order: nightOrder('firstNight') })}</div>
            <div>{t('其他夜晚：{order}', { order: nightOrder('otherNight') })}</div>
            <div>{bare.length === 0 ? t('所有角色都有图标。') : t('没有图标：{names}', { names: bare.join(t('、')) })}</div>
          </div>
        ) : null}
        {quiet(t('存成剧本 JSON'), exportJSON)}
        {image ? quiet(t('整份重新生成'), () => { void generateScript() }) : null}
        {quiet(t('换一张图'), fromPhotos)}
      </div>
    </div>
  )
  const footer = has ? (
    busy && job ? <AIBusy since={job.startedAt} text={job.progress} onStop={() => cancelAIJob(IMPORT_JOB)} /> : (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
          <AITextField value={reply} onChange={setReply} placeholder={compact ? t('让 AI 改，或者回复它') : t('回复 AI 或者提修改，比如：作者是某某；把第二个爪牙的能力改成…')} maxLines={4} fontSize={16} onSubmit={refine} />
          <AIButton text={t('修改')} onClick={refine} disabled={reply.trim() === ''} style={{ flex: 'none', minHeight: 48 }} />
        </div>
        <AIButtons>
          <AIButton text={t('上传到剧本库')} onClick={() => onUpload(script)} />
          <AIButton filled text={t('进入小镇')} onClick={enter} />
        </AIButtons>
      </div>
    )
  ) : (
    <AIActions name={IMPORT_JOB} job={job}>
      {image ? <>
        <AIButton text={t('换一张图')} onClick={fromPhotos} />
        <AIButton filled text={t('生成剧本')} onClick={() => { void generateScript() }} style={{ flexGrow: 2 }} />
      </> : <>
        <AIButton text={t('从文件选')} onClick={() => fileInput.current?.click()} />
        <AIButton filled text={t('从相册选')} onClick={fromPhotos} />
      </>}
    </AIActions>
  )

  const target = script.find((it) => it.id === editing)
  return (
    <>
      {target ? <ItemEditor key={editing} item={target} onClose={() => { looked(str(target.id)); setEditing(null) }} /> : null}
      {zoom && imageURL ? <ZoomImage url={imageURL} onClose={() => setZoom(false)} /> : null}
      {/* 改角色时这一页还在（只是藏起来），回来停在原来的位置 */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', ...(target ? { position: 'absolute', inset: 0, visibility: 'hidden' } : null) }}>
        <AIPanel title={t('图片生成剧本')} onClose={onClose} footer={footer}>
          {!has ? <>
            {picture({ height: busy ? 'min(40vh, 320px)' : 'min(54vh, 460px)' })}
            <AIErrorText text={job?.error} />
            {libraryHas}
          </> : compact || !imageURL ? result : (
            // 宽屏：图在左边不动，右边往下对
            <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start' }}>
              <div style={{ flex: 1, minWidth: 0, position: 'sticky', top: 6 }}>{picture({ height: 'min(58vh, 620px)' })}</div>
              <div style={{ flex: 1, minWidth: 0 }}>{result}</div>
            </div>
          )}
        </AIPanel>
        <input ref={photoInput} type="file" accept="image/*" hidden onChange={onPick} />
        <input ref={fileInput} type="file" accept="image/*,.heic,.heif" hidden onChange={onPick} />
      </div>
    </>
  )
}

/** 库里的写法，和图上不一样的那几个字加底色（去掉一样的开头和结尾，剩下中间那一段） */
function Compare({ from, to }: { from: string; to: string }) {
  let a = 0, b = 0
  while (a < to.length && a < from.length && to[a] === from[a]) a++
  while (b < to.length - a && b < from.length - a && to[to.length - 1 - b] === from[from.length - 1 - b]) b++
  // 图上多了字、库里没有：标出相邻的两个字，看得出在哪
  const gap = a + b >= to.length
  const start = gap ? Math.max(0, a - 1) : a, end = gap ? Math.min(to.length, a + 1) : to.length - b
  return <>{to.slice(0, start)}<mark style={{ background: '#ffd84d', color: '#000', borderRadius: 3 }}>{to.slice(start, end)}</mark>{to.slice(end)}</>
}

/** 放大看图：铺满屏幕，能上下左右滑 */
function ZoomImage({ url, onClose }: { url: string; onClose: () => void }) {
  const [big, setBig] = useState(true)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: '#111', overflow: 'auto' }}>
      <img src={url} alt={t('剧本图片')} draggable={false} onClick={() => setBig((v) => !v)} style={{ display: 'block', width: big ? 'max(100%, 900px)' : '100%', maxWidth: 'none' }} />
      <button aria-label={t('关闭')} onClick={onClose} style={{
        position: 'fixed', top: 'calc(12px + env(safe-area-inset-top))', right: 14, width: 44, height: 44, borderRadius: '50%', background: 'var(--paper)', color: 'var(--ink)', border: '1px solid var(--line)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}><SFIcon name="xmark" size={20} weight="bold" /></button>
    </div>,
    document.body,
  )
}

/** 改一个角色，或者改剧本名、作者（_meta）。边改边存 */
function ItemEditor({ item, onClose }: { item: ScriptItem; onClose: () => void }) {
  const isMeta = item.id === '_meta'
  const set = (fields: ScriptItem) => editItem(item.id, fields)
  const compact = useCompact()
  const keyboard = useKeyboardInset(compact)
  const field = (label: string, key: string, lines = 1) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div style={rounded(15, 800)}>{label}</div>
      <PlainTextArea singleLine={lines === 1} value={str(item[key])} onChange={(v) => set({ [key]: v })} maxLength={lines === 1 ? 60 : 1000}
        style={{ ...rounded(16, lines === 1 ? 700 : 500), lineHeight: 1.5, minHeight: lines === 1 ? undefined : lines * 24, padding: '9px 12px', background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 12 }} />
    </div>
  )
  const remove = () => showAlert({
    title: t('移除“{name}”？', { name: str(item.name) }),
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('移除'), role: 'destructive', action: () => { removeItem(item.id); onClose() } }],
  })
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: 10, padding: compact ? '10px 16px 12px' : 20, background: 'var(--mainbg)', color: 'var(--ink)', ...keyboardMargins(keyboard) }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        <div style={{ ...rounded(22, 900), flex: 1, minWidth: 0 }}>{isMeta ? t('剧本名和作者') : t('改角色')}</div>
        <AIPillButton text={t('完成')} filled onClick={onClose} />
      </div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 560, margin: '0 auto', padding: '4px 0 24px' }}>
          {field(isMeta ? t('剧本名') : t('角色名'), 'name')}
          {isMeta ? field(t('作者'), 'author') : (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {TEAMS.map(([team, label]) => <STChoice key={team} selected={item.team === team} onClick={() => set({ team })}><span style={rounded(14, 700)}>{label}</span></STChoice>)}
              </div>
              {field(t('能力'), 'ability', 4)}
              {field(t('首夜提示'), 'firstNightReminder', 2)}
              {field(t('其他夜晚提示'), 'otherNightReminder', 2)}
              {strings(item.reminders).length ? <div style={{ ...rounded(14), color: faint }}>{t('提醒标记：{names}', { names: strings(item.reminders).join(t('、')) })}</div> : null}
              <button onClick={remove} style={{ ...rounded(16, 700), color: 'var(--ai-red)', alignSelf: 'flex-start', padding: '8px 0' }}>{t('移除这个角色')}</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
