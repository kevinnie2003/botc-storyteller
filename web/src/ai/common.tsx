// AI 面板共用的外框、小组件和请求。新的 AI 面板用 AIPanel 包起来，底下放 AIActions（没填 Key、正在生成、平时的按钮都管好了），
// 诉求用 AIWish，出错用 AIErrorText，手机和电脑同一份写法
import { useEffect, useRef, useState } from 'react'
import './ai.css'
import type { Character } from '../game/types'
import { rounded, STChoice } from '../ui/kit'
import { CachedImage } from '../ui/CachedImage'
import { PlainTextArea } from '../ui/PlainTextArea'
import { SFIcon } from '../ui/SFIcon'
import { useCompact } from '../ui/compact'
import { keyboardMargins, useKeyboardInset } from '../ui/keyboard'
import { CloseButton } from '../mobile/MobilePage'
import { AISettings, aiSaveFailedReply, useAISettings } from './providers'
import { AIError, aiExtractJSON, aiSendStreaming, chatMessage, type AIChatMessage } from './client'
import { AISettingsView } from './AISettingsView'
import { cancelAIJob, type AIJob, type AIJobIO } from './jobs'
import { t } from '../i18n'

/** AI 思考阶段的进度文字。模型的思考摘要多是英文夹着角色名，截出来是半句半句的，对说书人没用，只显示在思考 */
export function aiThinkingTail(_thinking: string): string {
  return t('正在思考…')
}

/** 请求一个 JSON 对象；回复解析失败时自动再要一次，并把出错的原文存下来方便排查 */
export async function aiRequestJSON(system: string, user: string, writingLabel: string, { progress, signal }: Pick<AIJobIO, 'progress' | 'signal'>, effort = 'high', maxTokens = 16000, cacheSystem = false): Promise<Record<string, unknown>> {
  let messages: AIChatMessage[] = [chatMessage('user', user)]
  for (let attempt = 0; attempt < 2; attempt++) {
    const reply = await aiSendStreaming({
      system,
      messages,
      maxTokens,
      effort,
      cacheSystem,
      signal,
      onThinking: (thought) => progress(aiThinkingTail(thought)),
      onProgress: (partial) => {
        if (partial !== '') progress(attempt === 0 ? writingLabel : t('格式有误，正在重写…'))
      },
    })
    const object = aiExtractJSON(reply)
    if (isObject(object)) return object
    aiSaveFailedReply(reply)
    // 第二次：把上一次的回复交回去，让它只重写成合法 JSON
    messages = [
      chatMessage('user', user),
      chatMessage('assistant', reply),
      chatMessage('user', '你上面的回复不是合法的 JSON，程序无法读取。请把同样的内容重新输出成一个合法的 JSON 对象：只输出 JSON 本身，不要任何说明文字和代码块标记，字符串里不要出现英文双引号。'), // i18n-ignore 发给 AI 的话
    ]
    progress(t('格式有误，正在重写…'))
  }
  throw new AIError('badFormat', t('AI 连续两次未按格式回复'))
}

export const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)

/** 取字符串数组里的字符串，别的类型跳过 */
export const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
export const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** 宽屏上 AI 面板多宽（手机上 Sheet 总是整屏） */
export const aiSheetWidth = 'min(calc(100vw - 48px), 800px)'

/** 字调淡 */
export const faint = (n: number) => `color-mix(in srgb, var(--ink) ${n}%, transparent)`

/** 设置改了（换了提供商、填了 Key）就重画，返回能不能用 */
export function useAIReady(): boolean {
  useAISettings((s) => s.version + s.providerID)
  return AISettings.isConfigured
}

/**
 * 各个 AI 面板共用的一页：顶栏（标题、现在用的模型、设置、关闭），中间能滑，底下一栏放这一步要点的按钮。
 * 宽屏上外面的 Sheet 用 aiSheetWidth，字不会拉得太长
 */
export function AIPanel({ title, onClose, footer, children, scroll }: {
  title: string
  onClose: () => void
  footer?: React.ReactNode
  children: React.ReactNode
  /** 中间那块自己要管滚动的（对话滚到底、回到原来的位置） */
  scroll?: { ref: React.RefObject<HTMLDivElement | null>; onScroll?: () => void }
}) {
  const compact = useCompact()
  const keyboard = useKeyboardInset(compact)
  const side = compact ? 16 : 28
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, background: 'var(--mainbg)', color: 'var(--ink)', ...keyboardMargins(keyboard) }}>
      <AIPanelHeader title={title} onClose={onClose} />
      <div ref={scroll?.ref} onScroll={scroll?.onScroll} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: `6px ${side}px 20px`, display: 'flex', flexDirection: 'column', gap: 14, flex: '1 0 auto' }}>{children}</div>
      </div>
      {footer ? (
        <div style={{ flexShrink: 0, borderTop: '1px solid var(--line)', padding: `${compact ? 10 : 14}px ${side}px ${compact ? 12 : 18}px` }}>{footer}</div>
      ) : null}
    </div>
  )
}

/** 顶栏。齿轮打开 AI 设置 */
export function AIPanelHeader({ title, onClose }: { title: string; onClose: () => void }) {
  const ready = useAIReady()
  const [showSettings, setShowSettings] = useState(false)
  const compact = useCompact()
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexShrink: 0, padding: compact ? '10px 16px 8px' : '20px 28px 12px' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <div style={{ ...rounded(compact ? 22 : 28, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.2 }}>{title}</div>
        {ready ? (
          <div style={{ ...rounded(13), color: 'var(--ai-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{AISettings.model(AISettings.provider)}</div>
        ) : null}
      </div>
      <button
        onClick={() => setShowSettings(true)}
        aria-label={t('AI 设置')}
        style={{
          width: 38, height: 38, borderRadius: '50%', border: '1px solid var(--line)', color: 'var(--ink)', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <SFIcon name="gearshape" size={20} weight="bold" />
      </button>
      <CloseButton onClick={onClose} />
      <AISettingsView open={showSettings} onClose={() => setShowSettings(false)} />
    </div>
  )
}

/** 底下那栏的大按钮：并排时平分宽度 */
export function AIButton({ text, filled, onClick, disabled, style }: { text: string; filled?: boolean; onClick: () => void; disabled?: boolean; style?: React.CSSProperties }) {
  return (
    <button className="ai-btn" onClick={onClick} disabled={disabled} style={{
      ...rounded(17, 900), flex: '1 1 0', minWidth: 'fit-content', minHeight: 52, padding: '8px 14px', borderRadius: 16, border: '1px solid var(--line)', textAlign: 'center', lineHeight: 1.2,
      color: filled ? 'var(--paper)' : 'var(--ink)', background: filled ? 'var(--ink)' : 'var(--paper)', ...style,
    }}>{text}</button>
  )
}

/** 一排按钮 */
export const AIButtons = ({ children }: { children: React.ReactNode }) => <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{children}</div>

/**
 * 要生成的地方都用它：没填 Key 时是“填好 AI Key 就能用”，正在生成时是进度和“停止”，平时是 children 里的按钮。
 * has：已经有结果了，没填 Key 也照样能用结果
 */
export function AIActions({ name, job, has = false, children }: { name: string; job: AIJob | undefined; has?: boolean; children: React.ReactNode }) {
  const ready = useAIReady()
  const [settings, setSettings] = useState(false)
  return (
    <>
      {job?.busy ? <AIBusy since={job.startedAt} text={job.progress} onStop={() => cancelAIJob(name)} />
        : ready || has ? <AIButtons>{children}</AIButtons>
          : <AIButtons><AIButton filled text={t('请先配置 AI Key')} onClick={() => setSettings(true)} /></AIButtons>}
      <AISettingsView open={settings} onClose={() => setSettings(false)} />
    </>
  )
}

/** 出错的文字 */
export const AIErrorText = ({ text, children }: { text: string | undefined; children?: React.ReactNode }) => text ? (
  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
    <div className="ai-select-text" style={{ ...rounded(15, 700), lineHeight: 1.45, color: 'var(--ai-red)', wordBreak: 'break-word' }}>{text}</div>
    {children}
  </div>
) : null

export function AIPillLabel({ text, filled = false }: { text: string; filled?: boolean }) {
  const compact = useCompact()
  return (
    <span style={{
      ...rounded(compact ? 16 : 18, 700), display: 'inline-block', whiteSpace: 'nowrap',
      color: filled ? 'var(--paper)' : 'var(--ink)', background: filled ? 'var(--ink)' : 'var(--paper)',
      padding: compact ? '7px 14px' : '8.5px 16.5px', borderRadius: 24, border: '1px solid var(--line)',
    }}>{text}</span>
  )
}

/** Button { AIPillLabel } */
export function AIPillButton({ text, filled, onClick, disabled }: { text: string; filled?: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button className="ai-btn" onClick={onClick} disabled={disabled} style={{ flexShrink: 0 }}>
      <AIPillLabel text={text} filled={filled} />
    </button>
  )
}

/** 诉求里加上、去掉一个预设的词，分隔号自己收拾好 */
export function toggleWish(wish: string, chip: string): string {
  const at = wish.indexOf(chip)
  const parts = at < 0 ? [wish, chip] : [wish.slice(0, at), wish.slice(at + chip.length)]
  return parts.map((s) => s.replace(/^[\s，；,;]+|[\s，；,;]+$/g, '')).filter(Boolean).join(t('；'))
}

/**
 * 写诉求的地方：输入框和几个预设的词，点一下加上、再点去掉。
 * 有结果以后收成一行，免得每次都要滑过它才看到结果；点开能改了再生成
 */
export function AIWish({ value, onChange, placeholder, chips = [], folded, maxLines = 4 }: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  chips?: string[]
  folded: boolean
  maxLines?: number
}) {
  const [open, setOpen] = useState(false)
  // 又生成了一次：收起来看新的
  useEffect(() => { if (!folded) setOpen(false) }, [folded])
  if (folded && !open) {
    return (
      <button onClick={() => setOpen(true)} style={{ ...rounded(15), display: 'flex', alignItems: 'center', gap: 8, color: 'var(--ai-secondary)', textAlign: 'left', minHeight: 32, width: '100%' }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{value.trim() ? t('要求：{wish}', { wish: value.trim() }) : t('无特殊要求')}</span>
        <SFIcon name="pencil" size={14} />
      </button>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <AITextField value={value} onChange={onChange} placeholder={placeholder} maxLines={maxLines} style={{ flex: 'none' }} />
      {chips.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {chips.map((chip) => {
            const on = value.includes(chip)
            return (
              <STChoice key={chip} selected={on} onClick={() => onChange(toggleWish(value, chip))} style={{ padding: '6px 12px', borderRadius: 12, borderWidth: 2, textAlign: 'left', ...(on ? null : { background: 'var(--paper)' }) }}>
                <span style={rounded(15, on ? 800 : 600)}>{chip}</span>
              </STChoice>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

/** 卡片：粗描边、浅底 */
export const aiCard: React.CSSProperties = { background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 16, padding: 13 }

/** 按阵营写字用的颜色 */
export const teamInk = (team: string): string =>
  ({ townsfolk: 'var(--townsfolk)', outsider: 'var(--outsider)', minion: 'var(--minionInk)', demon: 'var(--demonInk)', traveler: 'var(--traveler)' } as Record<string, string>)[team] ?? 'var(--ink)'

/** 一个角色：图标下面写名字，点一下看能力 */
export function AIRole({ character: c, selected, onClick }: { character: Character; selected: boolean; onClick: () => void }) {
  return (
    <button aria-pressed={selected} onClick={onClick} style={{
      width: 64, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '4px 0', borderRadius: 12, color: teamInk(c.team),
      background: selected ? faint(10) : 'transparent',
    }}>
      <CachedImage url={c.imageURL} size={46} />
      <span style={{ ...rounded(Array.from(c.name).length > 4 ? 12 : 14, 800), lineHeight: 1.2, textAlign: 'center', wordBreak: 'break-word' }}>{c.name}</span>
    </button>
  )
}

/** iOS 的 ProgressView（转圈） */
export function Spinner({ size = 20 }: { size?: number }) {
  return (
    <svg className="ai-spinner" width={size} height={size} viewBox="0 0 20 20" aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <line
          key={i} x1="10" y1="2.2" x2="10" y2="6.2"
          stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"
          opacity={0.25 + (0.75 * i) / 7}
          transform={`rotate(${i * 45} 10 10)`}
        />
      ))}
    </svg>
  )
}

/** 从开始到现在几秒，每秒走一下 */
export function useSeconds(since: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return Math.max(0, Math.floor((now - since) / 1000))
}

/** 进度行：转圈、当前在做什么、已经用了多少秒 */
export function AIProgressLine({ since, text }: { since: number; text: string }) {
  const seconds = useSeconds(since)
  return (
    <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      <Spinner />
      <span style={{ ...rounded(15, 600), color: 'var(--ai-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {t('{text}（{seconds} 秒）', { text, seconds })}
      </span>
    </div>
  )
}

/** 正在生成：占着按钮的位置，进度、能先去做别的、停止 */
export function AIBusy({ since, text, onStop, note = t('可先关闭此窗口，完成后将发送通知。') }: { since: number; text: string; onStop: () => void; note?: string }) {
  const seconds = useSeconds(since)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 52 }}>
      <Spinner size={24} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <div role="status" style={{ ...rounded(16, 800), lineHeight: 1.3 }}>{t('{text}（{seconds} 秒）', { text, seconds })}</div>
        <div style={{ ...rounded(13), color: 'var(--ai-secondary)' }}>{note}</div>
      </div>
      <AIPillButton text={t('停止')} onClick={onStop} />
    </div>
  )
}

/** 能长高的输入框，最多几行；电脑上回车发送，Shift 加回车换行 */
export function AITextField({ value, onChange, placeholder, maxLines, fontSize = 17, onSubmit, style }: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  maxLines: number
  fontSize?: number
  onSubmit?: () => void
  style?: React.CSSProperties
}) {
  const lineHeight = Math.round(fontSize * 1.35)
  const box = useRef<HTMLDivElement>(null)
  return (
    <div
      ref={box}
      onKeyDown={(e) => {
        if (onSubmit && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
          e.preventDefault()
          onSubmit()
        }
      }}
      onClick={(e) => { if (e.target === box.current) box.current?.querySelector<HTMLElement>('[role=textbox]')?.focus() }}
      style={{ padding: '10px 12px', background: 'var(--paper)', borderRadius: 14, border: '1px solid var(--line)', flex: 1, minWidth: 0, cursor: 'text', ...style }}
    >
      <PlainTextArea
        value={value} onChange={onChange} placeholder={placeholder} enterKeyHint={onSubmit ? 'send' : undefined}
        style={{ ...rounded(fontSize), lineHeight: `${lineHeight}px`, minHeight: lineHeight, maxHeight: lineHeight * maxLines }}
      />
    </div>
  )
}

/** 开关：左边是说明，右边是开关 */
export function AIToggle({ on, onChange, label, children }: { on: boolean; onChange: (v: boolean) => void; label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
      {/* 开关外面套一圈透明的点击区域 */}
      <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} style={{ width: 55, height: 44, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ width: 51, height: 31, borderRadius: 16, position: 'relative', display: 'block', background: on ? 'var(--ink)' : 'var(--ai-switch-off)', transition: 'background .2s' }}>
          <span style={{
            position: 'absolute', top: 2, left: on ? 22 : 2, width: 27, height: 27, borderRadius: '50%', background: on ? 'var(--paper)' : '#fff', transition: 'left .2s',
            boxShadow: '0 3px 8px rgba(0,0,0,0.15), 0 1px 1px rgba(0,0,0,0.16)',
          }} />
        </span>
      </button>
    </div>
  )
}

/** AI 的一段回答：空行分段，“- ”“1. ”开头的排成列表，“# ”开头的当小标题，其他照行内的写法 */
export function AIAnswer({ text, special }: { text: string; /** 有的行不当普通文字，自己画（AI 说书里给玩家看的话） */ special?: (line: string) => React.ReactNode }) {
  const blocks: React.ReactNode[] = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line.trim() || /^\s*([-*_]\s*){3,}$/.test(line)) continue
    const item = /^(\s*)(?:[-*•]|(\d+)[.、)])\s+(.*)$/.exec(line), title = /^\s*#{1,6}\s+(.*)$/.exec(line)
    const gap = blocks.length === 0 ? 0 : lines[i - 1].trim() === '' ? 12 : 5
    const own = special?.(line)
    if (own) { blocks.push(<div key={i} style={{ margin: `${blocks.length ? 8 : 0}px 0 3px` }}>{own}</div>); continue }
    if (item) {
      blocks.push(
        <div key={i} style={{ display: 'flex', gap: 8, marginTop: gap, paddingLeft: Math.min(item[1].length, 4) * 5 }}>
          <span style={{ flexShrink: 0, minWidth: 12, fontWeight: 800 }}>{item[2] ? `${item[2]}.` : '•'}</span>
          <span style={{ minWidth: 0 }}><AIMarkdown text={item[3]} /></span>
        </div>,
      )
    } else blocks.push(<div key={i} style={{ marginTop: title && blocks.length ? 14 : gap, ...(title ? { fontWeight: 900 } : null) }}><AIMarkdown text={title ? title[1] : line} /></div>)
  }
  return <div className="ai-select-text" style={{ ...rounded(17), lineHeight: 1.55, wordBreak: 'break-word' }}>{blocks}</div>
}

/** 模型偶尔会用 **加粗** 这类 Markdown，只认行内的写法（加粗、斜体、删除线、代码、链接），换行原样保留 */
export function AIMarkdown({ text }: { text: string }) {
  return <>{parseInline(text, 0)}</>
}

function parseInline(text: string, depth: number): React.ReactNode[] {
  const out: React.ReactNode[] = []
  if (depth > 4) return [text]
  // 依次匹配：代码、链接、加粗、删除线、斜体
  const re = /\x60([^\x60\n]+)\x60|\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*(?=\S)([\s\S]+?)(?<=\S)\*\*|__(?=\S)([\s\S]+?)(?<=\S)__(?![\p{L}\p{N}])|~~(?=\S)([\s\S]+?)(?<=\S)~~|\*(?=[^\s*])([^*\n]+?)(?<=[^\s*])\*/gu
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const key = `${depth}-${k++}`
    if (m[1] !== undefined) {
      out.push(<code key={key} style={{ fontFamily: 'var(--font-mono)', fontSize: '0.92em' }}>{m[1]}</code>)
    } else if (m[2] !== undefined) {
      out.push(<a key={key} href={m[3]} target="_blank" rel="noreferrer" style={{ color: 'var(--ai-blue)' }}>{parseInline(m[2], depth + 1)}</a>)
    } else if (m[4] !== undefined || m[5] !== undefined) {
      out.push(<strong key={key} style={{ fontWeight: 700 }}>{parseInline(m[4] ?? m[5], depth + 1)}</strong>)
    } else if (m[6] !== undefined) {
      out.push(<s key={key}>{parseInline(m[6], depth + 1)}</s>)
    } else if (m[7] !== undefined) {
      out.push(<em key={key}>{parseInline(m[7], depth + 1)}</em>)
    }
    last = re.lastIndex
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

/** 下载一个文件 */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
