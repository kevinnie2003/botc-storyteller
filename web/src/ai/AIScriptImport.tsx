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
import {
  AIPanelHeader, AIPillButton, AIPillLabel, AIProgressLine, AITextField, aiCompactPadding, aiPanelStyle, downloadBlob, keyboardMargins, str, strings,
  useKeyboardInset,
} from './common'
import { useAIJob } from './jobs'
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
  const compact = useCompact()
  const keyboard = useKeyboardInset(compact)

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

  const picture = (style: React.CSSProperties) => (
    <button disabled={!imageURL} aria-label={t('放大图片')} onClick={() => setZoom(true)} style={{
      position: 'relative', background: 'var(--paper)', borderRadius: 14, border: '3px solid var(--ink)', color: 'var(--ink)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', ...style,
    }}>
      {imageURL ? (
        <img src={imageURL} alt="" draggable={false} style={{ position: 'absolute', inset: 6, width: 'calc(100% - 12px)', height: 'calc(100% - 12px)', objectFit: 'contain' }} />
      ) : (
        <span style={{ ...rounded(compact ? 16 : 18), color: faint }}>{t('选择一张剧本图片')}</span>
      )}
    </button>
  )
  const pickers = (
    <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', flexShrink: 0 }}>
      <button onClick={() => photoInput.current?.click()}><AIPillLabel text={t('从相册选')} /></button>
      <button onClick={() => fileInput.current?.click()}><AIPillLabel text={t('从文件选')} /></button>
      <input ref={photoInput} type="file" accept="image/*" hidden onChange={onPick} />
      <input ref={fileInput} type="file" accept="image/*,.heic,.heif" hidden onChange={onPick} />
    </div>
  )
  const status = (
    <>
      {image || !has || busy ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flexShrink: 0 }}>
          {image || !has ? <AIPillButton text={has ? t('整份重新生成') : t('生成剧本')} filled={!has} onClick={() => { void generateScript() }} disabled={busy || !image} /> : null}
          {busy && job ? <AIProgressLine since={job.startedAt} text={job.progress} /> : null}
        </div>
      ) : null}
      {busy && !has ? <div style={{ ...rounded(14), color: faint }}>{t('可以关掉这一页做别的，好了会提醒你。')}</div> : null}
      {job?.error ? <div className="ai-select-text" style={{ ...rounded(15), color: 'var(--ai-red)' }}>{job.error}</div> : null}
      {match ? (
        <div style={{ background: 'var(--paper)', border: '2.5px solid var(--ink)', borderRadius: 14, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={rounded(16, 900)}>{t('剧本库里有“{name}”', { name: match.entry.name })}</div>
            <div style={{ ...rounded(14), color: faint }}>
              {match.missing.length + match.extra.length === 0 ? t('角色全都一样，可以直接用。') : t('差几个角色：{names}', { names: [...match.missing, ...match.extra].join(t('、')) })}
            </div>
          </div>
          <AIPillButton text={t('看看')} onClick={() => onLibrary(match.entry.id)} />
        </div>
      ) : null}
    </>
  )

  const row = (it: ScriptItem, color: string) => {
    const id = str(it.id), lib = doubt(it)
    return (
      <div key={id} style={{ borderTop: '1.5px solid color-mix(in srgb, var(--ink) 15%, transparent)', padding: '9px 0' }}>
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
          <div style={{ margin: '7px 0 0 44px', padding: '8px 10px', borderRadius: 10, border: '2px dashed var(--ink)' }}>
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
  const result = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'stretch' }}>
      <button onClick={() => setEditing('_meta')} style={{ display: 'flex', alignItems: 'baseline', gap: 8, textAlign: 'left', color: 'var(--ink)', flexWrap: 'wrap' }}>
        <span style={{ ...rounded(20, 900), wordBreak: 'break-word' }}>{scriptName}</span>
        <span style={{ ...rounded(14), color: faint }}>{str(meta?.author) || t('没写作者')}</span>
        <span style={{ color: faint }}><SFIcon name="pencil" size={15} /></span>
      </button>
      <div style={{ ...rounded(14, 600), color: faint }}>{groups.map((g) => `${g.label} ${g.items.length}`).join(' · ')}</div>
      {lastChange !== '' ? <div style={{ ...rounded(14, 600), color: 'var(--ai-green)' }}>{t('已修改：{change}', { change: lastChange })}</div> : null}
      {notes.length ? (
        <>
          <div style={{ ...rounded(15, 700), paddingTop: 4 }}>{t('需要你确认（点一下回复）')}</div>
          {notes.map((note, i) => (
            <button key={i} onClick={() => setReply(t('关于“{note}”：', { note }))} style={{
              ...rounded(15), color: 'var(--ink)', textAlign: 'left', width: '100%', padding: 8, minHeight: 36, background: 'var(--paper)', borderRadius: 10, border: '2px solid var(--ink)',
            }}>{`${i + 1}. ${note}`}</button>
          ))}
        </>
      ) : null}
      {unfilled.length && !busy ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ ...rounded(14), flex: 1 }}>{t('{n} 个新角色还没有夜晚提示，不影响开局。', { n: unfilled.length })}</span>
          <AIPillButton text={t('补上')} onClick={fillAgain} />
        </div>
      ) : null}
      <div style={{ ...rounded(15, 700), paddingTop: 4 }}>
        {unsure ? t('重点看标出来的 {n} 个角色，其他的和剧本库里一字不差。点角色能改。', { n: unsure }) : t('都看过了。点角色能改。')}
      </div>
      {groups.map((g) => (
        <div key={g.team}>
          <div style={{ ...rounded(16, 900), color: g.color, padding: '8px 0 6px' }}>{g.label}</div>
          {g.items.map((it) => row(it, g.color))}
        </div>
      ))}
      <button onClick={() => setShowDetails((v) => !v)} style={{ ...rounded(15, 600), color: faint, display: 'flex', alignItems: 'center', gap: 4, minHeight: 36 }}>
        <SFIcon name={showDetails ? 'chevron.down' : 'chevron.right'} size={14} weight="semibold" />
        <span>{t('夜晚顺序和图标')}</span>
      </button>
      {showDetails ? (
        <>
          <div style={rounded(14)}>{t('首夜：{order}', { order: nightOrder('firstNight') })}</div>
          <div style={rounded(14)}>{t('其他夜晚：{order}', { order: nightOrder('otherNight') })}</div>
          <div style={rounded(14)}>{bare.length === 0 ? t('所有角色都有图标。') : t('没有图标：{names}', { names: bare.join(t('、')) })}</div>
        </>
      ) : null}
      {/* 手机底下放不下三个按钮 */}
      {compact ? <button onClick={exportJSON} disabled={busy} style={{ ...rounded(15, 600), color: faint, minHeight: 36, textAlign: 'left' }}>{t('保存 JSON')}</button> : null}
    </div>
  )
  const actions = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
        <AITextField value={reply} onChange={setReply} placeholder={compact ? t('回复 AI 或者提修改') : t('回复 AI 或者提修改，比如：作者是某某；把第二个爪牙的能力改成…')} maxLines={4} fontSize={16} onSubmit={refine} />
        <AIPillButton text={t('修改')} onClick={refine} disabled={busy || reply.trim() === ''} />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <AIPillButton text={t('进入小镇')} filled disabled={busy} onClick={enter} />
        <AIPillButton text={t('上传到剧本库')} disabled={busy} onClick={() => onUpload(script)} />
        {compact ? null : <AIPillButton text={t('保存 JSON')} onClick={exportJSON} disabled={busy} />}
      </div>
    </div>
  )

  const target = script.find((it) => it.id === editing)
  return (
    <>
      {target ? <ItemEditor key={editing} item={target} onClose={() => { looked(str(target.id)); setEditing(null) }} /> : null}
      {zoom && imageURL ? <ZoomImage url={imageURL} onClose={() => setZoom(false)} /> : null}
      {/* 改角色时这一页还在（只是藏起来），回来停在原来的位置 */}
      <div style={{ ...aiPanelStyle(compact ? 10 : 14, compact ? aiCompactPadding : 20), ...(compact ? keyboardMargins(keyboard) : null), ...(target ? { position: 'absolute', inset: 0, visibility: 'hidden' } : null) }}>
        <AIPanelHeader title={t('图片生成剧本')} onClose={onClose} />
        {compact ? (
          // 手机上图片在上、结果在下，整页一起滚，按钮固定在底下
          <>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 8 }}>
              {imageURL || !has ? picture({ height: has ? 160 : 'min(46vh, 340px)', flexShrink: 0 }) : null}
              {pickers}
              {status}
              {has ? result : null}
            </div>
            {has ? actions : null}
          </>
        ) : (
          <div style={{ display: 'flex', gap: 20, flex: 1, minHeight: 0, alignItems: 'stretch' }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>{picture({ flex: 1, minHeight: 0 })}{pickers}</div>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {status}
              <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>{has ? result : null}</div>
              {has ? actions : null}
            </div>
          </div>
        )}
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
        position: 'fixed', top: 'calc(12px + env(safe-area-inset-top))', right: 14, width: 44, height: 44, borderRadius: '50%', background: 'var(--paper)', color: 'var(--ink)', border: '3px solid var(--ink)',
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
        style={{ ...rounded(16, lines === 1 ? 700 : 500), lineHeight: 1.5, minHeight: lines === 1 ? undefined : lines * 24, padding: '9px 12px', background: 'var(--paper)', border: '3px solid var(--ink)', borderRadius: 12 }} />
    </div>
  )
  const remove = () => showAlert({
    title: t('去掉“{name}”？', { name: str(item.name) }),
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('去掉'), role: 'destructive', action: () => { removeItem(item.id); onClose() } }],
  })
  return (
    <div style={{ ...aiPanelStyle(10, compact ? aiCompactPadding : 20), ...(compact ? keyboardMargins(keyboard) : null) }}>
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
              <button onClick={remove} style={{ ...rounded(16, 700), color: 'var(--ai-red)', alignSelf: 'flex-start', padding: '8px 0' }}>{t('去掉这个角色')}</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
