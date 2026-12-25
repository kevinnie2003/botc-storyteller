// AI 写好的夜晚信息在界面上的样子：夜晚顺序每一行下面的那句话、面板顶上的一条、“发信息”输入框上面的说明。
// 什么时候写、写什么在 ai/nightAuto.ts。这里只显示，发送一定要说书人自己点
import type { OrderInfo } from '../game/types'
import { nightRowKey } from '../game/nightOrder'
import { useGame } from '../game/store'
import { useHost } from '../net/host'
import { useNightAI, writeNow, type NightView } from '../ai/nightAuto'
import { settings } from '../settings/store'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

const soft = (n: number) => `color-mix(in srgb, currentColor ${n}%, transparent)`

/** 正在看的是不是今晚那一张顺序 */
const useTonight = () => useGame((s) => s.firstNightOrder === (s.gameState === 1))

/** 从夜晚顺序的这一行打开“发信息”时，AI 给他写好的话（别处点开的私信不放，免得回话时发错） */
export function useNightText(seat: number): NightView | undefined {
  const row = useHost((s) => s.chatRow)
  const view = useNightAI((s) => (row && row.playerID === seat ? s.rows[nightRowKey(row)] : undefined))
  return useTonight() ? view : undefined
}

/** 真信息还是假信息、因为什么 */
const reason = ({ fake, why }: NightView) => (fake ? (why ? t('假信息：{why}', { why }) : t('假信息')) : why ? t('真信息：{why}', { why }) : t('真信息'))
const waiting = (v: NightView) => (v.state === 'wait' ? t('等他选完后显示') : v.state === 'busy' ? t('情况有变，正在更新…') : t('情况有变，轮到他时更新'))

export function NightLine({ info, onOpen }: { info: OrderInfo; onOpen?: () => void }) {
  const view = useNightAI((s) => s.rows[nightRowKey(info)])
  if (!useTonight() || !view) return null
  const note: React.CSSProperties = { ...rounded(13, 700), color: soft(60), lineHeight: 1.3 }
  if (view.state !== 'ready') return <div style={{ ...note, flexBasis: '100%' }}>{waiting(view)}</div>
  return (
    <button disabled={!onOpen} onClick={onOpen} style={{ flexBasis: '100%', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, padding: '2px 0', textAlign: 'left', color: 'var(--ink)' }}>
      <span style={{ ...rounded(18, 900), lineHeight: 1.25, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{view.text}</span>
      <span style={note}>{reason(view)}</span>
    </button>
  )
}

/** 输入框上面的一行 */
export function NightNote({ view, style }: { view: NightView; style?: React.CSSProperties }) {
  return <span style={{ ...rounded(13, 800), lineHeight: 1.3, color: soft(65), ...style }}>{view.state === 'ready' ? `${t('AI 已写好')} · ${reason(view)}` : waiting(view)}</span>
}

/** 夜晚顺序顶上：第一次问开不开（会花他的额度），正在写，写失败了能重试 */
export function NightAIBar() {
  const { bar, error } = useNightAI()
  if (!bar) return null
  const box: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, margin: '8px 4px 0', color: 'var(--ink)' }
  const chip = (text: string, onClick: () => void, filled = false) => (
    <button onClick={onClick} style={{ ...rounded(14, 800), padding: '6px 12px', borderRadius: 999, flexShrink: 0, background: filled ? 'var(--ink)' : 'var(--panel2)', color: filled ? 'var(--paper)' : 'var(--ink)' }}>{text}</button>
  )
  if (bar === 'busy') return <div role="status" style={box}><span style={{ ...rounded(14, 700), color: soft(65) }}>{t('AI 正在写今晚的信息…')}</span></div>
  if (bar === 'error') return (
    <div role="status" style={box}>
      <span style={{ ...rounded(14, 700), lineHeight: 1.35, flex: 1, minWidth: 0, wordBreak: 'break-word', color: 'var(--warningRed)' }}>{t('今晚的信息生成失败：{error}', { error })}</span>
      {chip(t('重试'), () => { void writeNow() })}
    </div>
  )
  return (
    <div style={{ ...box, flexWrap: 'wrap', background: 'var(--panel2)', borderRadius: 14, padding: '10px 12px' }}>
      <span style={{ ...rounded(14, 700), lineHeight: 1.35, flex: '1 1 180px' }}>{t('每晚让 AI 自动写好要发的信息？会使用你的 AI 额度，发送仍由你确认。')}</span>
      <span style={{ display: 'flex', gap: 8 }}>
        <button onClick={() => settings().set('nightAI', 'off')} style={{ ...rounded(14, 800), padding: '6px 8px', color: soft(65) }}>{t('不开启')}</button>
        {chip(t('开启'), () => settings().set('nightAI', 'on'), true)}
      </span>
    </div>
  )
}
