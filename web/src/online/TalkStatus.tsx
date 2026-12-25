// 录音条：录了多久、几段转成了文字、几段没转成，点了看说明，每一项写是什么意思（说书人和玩家共用，2026-12-23 用户要的）
import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { showAlert } from '../ui/Alert'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { t } from '../i18n'
import type { TalkCount } from './talkCount'

export const RED = '#d23a3a'
const dim = 'color-mix(in srgb, var(--ink) 62%, transparent)'

/** 没转成的另外用红字写。stuck：说书人的 Key 不对、没余额，停着等 */
export function talkText(c: TalkCount, stuck = false): string[] {
  if (!c.total) return [t('每半分钟自动转写一次')]
  if (c.done === c.total) return [t('录了 {n} 段，已全部转写', { n: c.total })]
  if (c.waiting === c.total && !stuck) return [t('录了 {n} 段，正在转写', { n: c.total })]
  return [
    t('录了 {n} 段', { n: c.total }),
    c.done ? t('{n} 段已转写', { n: c.done }) : '',
    c.waiting ? (stuck ? t('{n} 段等待转写', { n: c.waiting }) : t('{n} 段正在转写', { n: c.waiting })) : '',
    c.empty ? t('{n} 段无有效语音', { n: c.empty }) : '',
  ].filter(Boolean)
}

/** 录音条上只写最要紧的几个字，占一行（2026-12-23 用户嫌录音条太占地方）：没转成的、转了几段。放不下时后面的不显示，全的在“说明”里 */
function shortText(c: TalkCount, stuck = false): { text: string; red?: boolean }[] {
  if (!c.total) return [{ text: t('每半分钟转写一次') }]
  return [
    ...(c.failed ? [{ text: t('{n} 段转写失败', { n: c.failed }), red: true }] : []),
    ...(stuck && c.waiting ? [{ text: t('{n} 段等待转写', { n: c.waiting }), red: true }] : []),
    { text: t('已转写 {a}/{n} 段', { a: c.done + c.empty, n: c.total }) },
  ]
}

function Short({ items, size }: { items: { text: string; red?: boolean }[]; size: number }) {
  return (
    <span style={{ display: 'flex', flexWrap: 'wrap', columnGap: 6, height: size * 1.35, lineHeight: 1.35, overflow: 'hidden', ...rounded(size, 700) }}>
      {items.map((x) => <span key={x.text} style={{ maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: x.red ? RED : undefined }}>{x.text}</span>)}
    </span>
  )
}

/** 点开说明；转出过文字、又看得到的，下面有“看文字” */
const showHelp = (help: ReactNode, onRead?: () => void) =>
  showAlert({ title: t('录音情况'), content: help, buttons: onRead ? [{ label: t('好'), role: 'cancel' }, { label: t('看文字'), action: onRead }] : undefined })

/** “记录”的“录音”最上面那一行：地方够，写全 */
export function TalkStatus({ count, stuck, urgent, help }: { count: TalkCount; stuck?: boolean; urgent?: string; help: ReactNode }) {
  const parts = talkText(count, stuck)
  return (
    <button onClick={() => showHelp(help)} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 36, textAlign: 'left', color: 'var(--ink)' }}>
      <span style={{ flex: 1, minWidth: 0, lineHeight: 1.35, ...rounded(13, 700) }}>
        {[...parts, ...(count.failed ? [t('{n} 段转写失败', { n: count.failed })] : [])].map((x, i, all) => (
          <Fragment key={i}><span style={{ whiteSpace: 'nowrap', color: i === parts.length ? RED : undefined }}>{x}</span>{i < all.length - 1 ? t('，') : ''}</Fragment>
        ))}
        {urgent ? <span style={{ display: 'block', color: RED }}>{urgent}</span> : null}
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0, padding: '0 4px', ...rounded(13, 700), color: dim }}><SFIcon name="info.circle" size={14} />{t('说明')}</span>
    </button>
  )
}

/** 录音条上的按钮：条是淡红、灰底，按钮用纸色才分得出来 */
export const talkPill: CSSProperties = { ...rounded(14, 800), height: 34, padding: '0 12px', borderRadius: 17, background: 'var(--paper)', color: 'var(--ink)', whiteSpace: 'nowrap', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 5 }

/** 录着时的一条，只占一行：左边红点、录了多久、转了几段（点了看说明），children 是中间的（说书人切换公聊私聊，玩家选和谁聊），右边停止 */
export function TalkRunning({ name, since, count, stuck, urgent, help, onRead, onStop, children }: { name?: string; since: number; count: TalkCount; stuck?: boolean; urgent?: string; help: ReactNode; onRead?: () => void; onStop: () => void; children: ReactNode }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])
  const s = Math.max(0, Math.floor((now - since) / 1000))
  return (
    <div style={{ padding: '5px 6px 5px 12px', borderRadius: 14, background: `color-mix(in srgb, ${RED} 12%, var(--paper))`, flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button onClick={() => showHelp(help, count.done ? onRead : undefined)} style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 0', minWidth: 0, textAlign: 'left', color: 'var(--ink)' }}>
          <span className="rec-dot" role="img" aria-label={t('正在录音')} style={{ width: 9, height: 9, borderRadius: '50%', background: RED, flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap', lineHeight: 1.2, ...rounded(15, 800), color: RED, fontVariantNumeric: 'tabular-nums' }}>
              {name ? `${name} ` : ''}{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
              <span role="img" aria-label={t('说明')} style={{ display: 'flex', color: dim }}><SFIcon name="info.circle" size={13} /></span>
            </span>
            <Short items={shortText(count, stuck)} size={12} />
          </span>
        </button>
        {children}
        <button aria-label={t('停止')} onClick={onStop} style={{ ...talkPill, width: 38, padding: 0, justifyContent: 'center' }}>
          <span style={{ width: 13, height: 13, borderRadius: 3, background: RED }} />
        </button>
      </div>
      {urgent ? <div style={{ ...rounded(12, 700), lineHeight: 1.35, color: RED, paddingTop: 2 }}>{urgent}</div> : null}
    </div>
  )
}

/** 停了以后的一条，也只占一行：结果一直留着，点 ✕ 或者再开始录才没 */
export function TalkStopped({ count, stuck, help, onRead, onClose }: { count: TalkCount; stuck?: boolean; help: ReactNode; onRead?: () => void; onClose: () => void }) {
  const items = count.done === count.total ? [{ text: talkText(count)[0] }] : [
    ...(count.sending ? [{ text: t('请勿关闭页面'), red: true }] : []),
    ...shortText(count, stuck),
    ...(count.waiting && !stuck ? [{ text: t('正在转写') }] : []),
  ]
  return (
    <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '2px 2px 2px 12px', borderRadius: 12, background: 'var(--panel2)', color: 'var(--ink)', flexShrink: 0 }}>
      <button onClick={() => showHelp(help)} style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0, height: 32, textAlign: 'left', color: 'var(--ink)' }}>
        <span style={{ minWidth: 0 }}><Short items={items} size={13} /></span>
        <span role="img" aria-label={t('说明')} style={{ display: 'flex', flexShrink: 0, color: dim }}><SFIcon name="info.circle" size={14} /></span>
      </button>
      {onRead && count.done ? <button onClick={onRead} style={{ ...talkPill, height: 28, borderRadius: 14, ...rounded(13, 800) }}>{t('看文字')}</button> : null}
      <button aria-label={t('关闭')} onClick={onClose} style={{ width: 34, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', color: dim, flexShrink: 0 }}><SFIcon name="xmark" size={13} weight="bold" /></button>
    </div>
  )
}

/** 说明：一项一行，写有几段、是什么意思。where 是转好的文字在哪里看；没有的情况（还在转、没听到人声）不列 */
export function TalkHelp({ count, stuck, where, note }: { count: TalkCount; stuck?: boolean; where: string; note?: string }) {
  const rows: [string, string, number, boolean?][] = [
    [t('一共录了'), t('每半分钟算一段'), count.total],
    [t('已转写'), where, count.done],
    ...(count.waiting ? [[stuck ? t('等待转写') : t('正在转写'), stuck ? t('OpenAI Key 无效或余额不足，修正后自动恢复转写') : t('停止录音后仍会继续转写'), count.waiting] as [string, string, number]] : []),
    ...(count.empty ? [[t('无有效语音'), t('未检测到有效语音或距麦克风过远'), count.empty] as [string, string, number]] : []),
    [t('转写失败'), t('网络异常或多次重试失败，未能生成转写文本'), count.failed, count.failed > 0],
  ]
  return (
    <div style={{ textAlign: 'left' }}>
      {rows.map(([name, what, n, red], i) => (
        <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0', borderTop: i ? '1px solid var(--line)' : undefined }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={rounded(16, 800)}>{name}</div>
            <div style={{ ...rounded(13, 600), lineHeight: 1.4, color: dim }}>{what}</div>
          </div>
          <span style={{ ...rounded(17, 800), flexShrink: 0, color: red ? RED : undefined }}>{t('{n} 段', { n })}</span>
        </div>
      ))}
      {note ? <div style={{ ...rounded(13, 600), lineHeight: 1.4, color: dim, paddingTop: 9, borderTop: '1px solid var(--line)' }}>{note}</div> : null}
    </div>
  )
}
