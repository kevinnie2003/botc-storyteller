// 屏幕顶上的通知条：玩家私信、回复发动能力时用。不挡操作（不压暗屏幕、不用先点掉），
// 过一会儿自己收起；说书人可以晚点再到房间面板里看、回复
import { create } from 'zustand'
import { createPortal } from 'react-dom'
import { rounded } from './kit'

export interface Toast {
  id: string
  title: string
  message?: string
  /** 点“回复” */
  onReply?: () => void
  /** 点 × 关掉（自己收起时不调用） */
  onDismiss?: () => void
}

const SHOW_MS = 12_000
/** 最多同时显示几条，多的只保留最新的 */
const MAX = 3

const useToasts = create<{ list: Toast[] }>(() => ({ list: [] }))

const remove = (id: string) => useToasts.setState((s) => ({ list: s.list.filter((t) => t.id !== id) }))

export function showToast(t: Toast) {
  useToasts.setState((s) => ({ list: [t, ...s.list.filter((x) => x.id !== t.id)].slice(0, MAX) }))
  window.setTimeout(() => remove(t.id), SHOW_MS)
}

export function ToastHost() {
  const list = useToasts((s) => s.list)
  if (!list.length) return null
  return createPortal(
    <div style={{
      position: 'fixed', top: 'max(8px, env(safe-area-inset-top))', left: 0, right: 0, zIndex: 2900, pointerEvents: 'none',
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '0 8px',
    }}>
      {list.map((t) => (
        <div key={t.id} style={{
          pointerEvents: 'auto', width: 'min(100%, 440px)', display: 'flex', alignItems: 'center', gap: 10,
          padding: '8px 10px 8px 14px', borderRadius: 16, background: 'var(--paper)', color: 'var(--ink)',
          border: '2.5px solid var(--ink)', boxShadow: '0 6px 18px rgba(0,0,0,0.22)', animation: 'st-fade .15s ease-out',
        }}>
          <div style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
            <div style={{ ...rounded(15, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</div>
            {t.message ? (
              <div style={{
                ...rounded(14, 600), opacity: 0.8, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                wordBreak: 'break-word',
              }}>{t.message}</div>
            ) : null}
          </div>
          {t.onReply ? (
            <button
              onClick={() => { remove(t.id); t.onReply?.() }}
              style={{ ...rounded(14, 900), padding: '6px 12px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)', flexShrink: 0 }}
            >回复</button>
          ) : null}
          <button
            aria-label="关掉"
            onClick={() => { remove(t.id); t.onDismiss?.() }}
            style={{ ...rounded(18, 900), width: 30, height: 30, borderRadius: '50%', border: '2px solid var(--ink)', flexShrink: 0, lineHeight: 1 }}
          >×</button>
        </div>
      ))}
    </div>,
    document.body,
  )
}
