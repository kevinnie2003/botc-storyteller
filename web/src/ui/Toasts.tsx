// 屏幕顶上的通知条：玩家私信、回复发动能力时用。不挡操作（不压暗屏幕、不用先点掉），
// 过一会儿自己收起；说书人可以晚点再到房间面板里看、回复。
// 同一个人连发的合并成一条（显示最新一句和条数），屏幕上最多两条，多的只写“还有几条”
import { create } from 'zustand'
import { createPortal } from 'react-dom'
import { rounded } from './kit'
import { t } from '../i18n'

export interface Toast {
  id: string
  /** 同一组（比如同一个座位的私信）合并成一条：显示最新的内容，标题按条数写 */
  group?: string
  title: string
  /** 合并了好几条时的标题 */
  titleFor?: (count: number) => string
  message?: string
  /** 点“回复” */
  onReply?: () => void
  /** 按钮上的字，默认“回复” */
  replyLabel?: string
  /** 点“回复”或 × 时调用（比如把私信标成已读）；合并时每一条的都会调用。自己收起时不调用 */
  markRead?: () => void
}

interface Shown extends Toast {
  key: string
  count: number
}

const SHOW_MS = 12_000
/** 屏幕上最多同时显示几条，多的只写“还有几条” */
const MAX_SHOWN = 2
/** 最多记几条（自己收起的就不记了） */
const MAX_KEPT = 30

const useToasts = create<{ list: Shown[] }>(() => ({ list: [] }))
const timers = new Map<string, number>()

const remove = (key: string) => {
  window.clearTimeout(timers.get(key))
  timers.delete(key)
  useToasts.setState((s) => ({ list: s.list.filter((x) => x.key !== key) }))
}

export function showToast(item: Toast) {
  const key = item.group ?? item.id
  useToasts.setState((s) => {
    const prev = s.list.find((x) => x.key === key)
    const merged: Shown = prev
      ? {
        ...item, key, count: prev.count + 1,
        markRead: () => { prev.markRead?.(); item.markRead?.() },
      }
      : { ...item, key, count: 1 }
    // 新的（或者刚合并的）放最上面
    return { list: [merged, ...s.list.filter((x) => x.key !== key)].slice(0, MAX_KEPT) }
  })
  // 合并后从最新这条重新算时间
  window.clearTimeout(timers.get(key))
  timers.set(key, window.setTimeout(() => remove(key), SHOW_MS))
}

/** 全部收起（新手教程换步骤、退出时用，免得演示玩家的私信一直挡着） */
export function clearToasts() {
  for (const key of [...timers.keys()]) window.clearTimeout(timers.get(key))
  timers.clear()
  useToasts.setState({ list: [] })
}

export function ToastHost() {
  const list = useToasts((s) => s.list)
  if (!list.length) return null
  const shown = list.slice(0, MAX_SHOWN)
  const hidden = list.length - shown.length
  return createPortal(
    <div data-tour="toasts" style={{
      position: 'fixed', top: 'max(8px, env(safe-area-inset-top))', left: 0, right: 0, zIndex: 2900, pointerEvents: 'none',
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '0 8px',
    }}>
      {shown.map((item) => (
        <div key={item.key} style={{
          pointerEvents: 'auto', width: 'min(100%, 440px)', display: 'flex', alignItems: 'center', gap: 10,
          padding: '8px 10px 8px 14px', borderRadius: 16, background: 'var(--paper)', color: 'var(--ink)',
          border: '2.5px solid var(--ink)', boxShadow: '0 6px 18px rgba(0,0,0,0.22)', animation: 'st-fade .15s ease-out',
        }}>
          <div style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
            <div style={{ ...rounded(15, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {item.count > 1 && item.titleFor ? item.titleFor(item.count) : item.title}
            </div>
            {item.message ? (
              <div style={{
                ...rounded(14, 600), opacity: 0.8, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                wordBreak: 'break-word',
              }}>{item.message}</div>
            ) : null}
          </div>
          {item.onReply ? (
            <button
              onClick={() => { remove(item.key); item.markRead?.(); item.onReply?.() }}
              style={{ ...rounded(14, 900), padding: '6px 12px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)', flexShrink: 0 }}
            >{item.replyLabel ?? t('回复')}</button>
          ) : null}
          <button
            aria-label={t('关掉')}
            onClick={() => { remove(item.key); item.markRead?.() }}
            style={{ ...rounded(18, 900), width: 30, height: 30, borderRadius: '50%', border: '2px solid var(--ink)', flexShrink: 0, lineHeight: 1 }}
          >×</button>
        </div>
      ))}
      {hidden > 0 ? (
        <div style={{
          ...rounded(13, 800), padding: '4px 12px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)', opacity: 0.9,
        }}>{t('还有 {n} 条，在联机面板里', { n: hidden })}</div>
      ) : null}
    </div>,
    document.body,
  )
}
