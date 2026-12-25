// 屏幕顶上的通知条：玩家私信、回复发动能力时用。不挡操作（不压暗屏幕、不用先点掉），
// 过一会儿自己收起；说书人可以晚点再到房间面板里看、回复。
// 同一个人连发的合并成一条（显示最新一句和条数），屏幕上最多两条，多的只写“还有几条”
import { useEffect } from 'react'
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
  /**
   * 页面开着、这一条在屏幕上显示满 3 秒（内容看得到了）时调用：私信算已读（2026-12-12，玩家那边一直显示“未读”）。
   * 只管屏幕上显示的这一句，合并进来的前几句看不到，不算
   */
  onSeen?: () => void
}

interface Shown extends Toast {
  key: string
  count: number
}

const SHOW_MS = 12_000
/** 显示满多久算看过了 */
const SEEN_MS = 3_000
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
        <div key={item.key} className="st-raised" style={{
          pointerEvents: 'auto', width: 'min(100%, 440px)', display: 'flex', alignItems: 'center', gap: 10,
          padding: '8px 10px 8px 14px', borderRadius: 16, background: 'var(--paper)', color: 'var(--ink)',
          border: '1px solid var(--line)', boxShadow: '0 6px 18px rgba(0,0,0,0.22)', animation: 'st-fade .15s ease-out',
        }}>
          {item.onSeen ? <SeenTimer key={item.id} onSeen={item.onSeen} /> : null}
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
            aria-label={t('关闭')}
            onClick={() => { remove(item.key); item.markRead?.() }}
            style={{ ...rounded(18, 900), width: 30, height: 30, borderRadius: '50%', border: '1px solid var(--line)', flexShrink: 0, lineHeight: 1 }}
          >×</button>
        </div>
      ))}
      {hidden > 0 ? (
        <div style={{
          ...rounded(13, 800), padding: '4px 12px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)', opacity: 0.9,
        }}>{t('还有 {n} 条', { n: hidden })}</div>
      ) : null}
    </div>,
    document.body,
  )
}

/** 页面在前台时显示满 SEEN_MS 就调用一次 onSeen；切到后台重新计时 */
function SeenTimer({ onSeen }: { onSeen: () => void }) {
  useEffect(() => {
    let timer = 0
    let done = false
    const start = () => {
      window.clearTimeout(timer)
      if (done || document.visibilityState !== 'visible') return
      timer = window.setTimeout(() => { done = true; onSeen() }, SEEN_MS)
    }
    start()
    document.addEventListener('visibilitychange', start)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', start) }
  }, [onSeen])
  return null
}
