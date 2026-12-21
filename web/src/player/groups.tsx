// 群聊：说书人拉的群、玩家申请拉群、未读数（2026-12-21 从 PlayerApp.tsx 拆出来）

// ——— 群（说书人拉的） ———

import { useState, useEffect, useMemo, useRef, Fragment } from 'react'
import { t } from '../i18n'
import { askGroup, clearGroupAsk, sayInGroup, usePlayer } from '../net/player'
import type { GroupInfo } from '../net/protocol'
import { rounded } from '../ui/kit'
import { bigButton, page, field } from './styles'
import { PlainTextArea } from '../ui/PlainTextArea'
import { SFIcon } from '../ui/SFIcon'
import { chatStamps, chatTimeText } from '../online/gameTime'
import { OffTableNote } from './messages'

/** 每个群看到了哪条（时间），算未读用；存在这台手机上 */
export const GROUP_READ_KEY = 'RoomGroupRead'
/** 看过群消息后发的事件（主页面的群聊按钮跟着更新红色数字） */
export const GROUP_SEEN_EVENT = 'group-seen'
export function readGroupSeen(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(GROUP_READ_KEY) ?? '{}') as Record<string, number> } catch { return {} }
}
export function markGroupSeen(id: string, at: number) {
  const seen = readGroupSeen()
  if ((seen[id] ?? 0) >= at) return
  try { localStorage.setItem(GROUP_READ_KEY, JSON.stringify({ ...seen, [id]: at })) } catch { /* 存不了就算了 */ }
  // 主页面的群聊按钮也要跟着去掉红色数字
  window.dispatchEvent(new Event(GROUP_SEEN_EVENT))
}
export const groupTitle = (g: GroupInfo) => g.name || t('群聊')
/** 别人发的、还没看的条数（看过了会发 group-seen，重新算） */
export function useGroupUnread(version: number) {
  const groups = usePlayer((s) => s.groups)
  const seat = usePlayer((s) => s.seat)
  const [seenTick, setSeenTick] = useState(0)
  useEffect(() => {
    const bump = () => setSeenTick((n) => n + 1)
    window.addEventListener(GROUP_SEEN_EVENT, bump)
    return () => window.removeEventListener(GROUP_SEEN_EVENT, bump)
  }, [])
  return useMemo(() => {
    const seen = readGroupSeen()
    const out: Record<string, number> = {}
    for (const g of groups) out[g.id] = g.messages.filter((m) => m.from !== seat && m.at > (seen[g.id] ?? 0)).length
    return out
    // version、seenTick：看过以后重新算
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, seat, version, seenTick])
}
/** 按钮右上角的红色数字（未读条数），0 不显示 */
export function CountDot({ n }: { n: number }) {
  if (!n) return null
  return (
    <span style={{
      position: 'absolute', top: -9, right: -7, minWidth: 24, height: 24, padding: '0 6px', borderRadius: 12, background: 'var(--warningRed)', color: '#fff',
      border: '2px solid var(--mainbg)', ...rounded(13, 900), display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>{n}</span>
  )
}
/**
 * 主页面上的群入口：人人都有（不写群名，免得被旁边的人看到）。
 * 有新消息只在右上角放一个和字同色的小点，不用红色数字，旁边的人瞄一眼看不出来
 */
export function GroupButton({ onClick }: { onClick: () => void }) {
  const unread = useGroupUnread(0)
  const total = Object.values(unread).reduce((a, b) => a + b, 0)
  return (
    <button onClick={onClick} aria-label={total ? t('群聊，有新消息') : t('群聊')} style={{ ...bigButton(false), flex: 1, position: 'relative', padding: '15px 4px' }}>
      {t('群聊')}
      {total ? <span style={{ position: 'absolute', top: 8, right: 9, width: 7, height: 7, borderRadius: '50%', background: 'var(--ink)', opacity: 0.75 }} /> : null}
    </button>
  )
}
/** 拉群申请：选要拉进群的人（群名可以不写），发给说书人，同意了才建群，被拉的人才看得到 */
export function GroupAskPage({ onClose }: { onClose: () => void }) {
  const seat = usePlayer((s) => s.seat)
  const seats = usePlayer((s) => s.room?.seats) ?? []
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const [flash, setFlash] = useState('')
  const toggle = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))
  const send = () => { if (askGroup(name.trim(), picked)) onClose(); else setFlash(t('网不好，连上后再发')) }
  return (
    <div style={{ ...page, zIndex: 41, gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ ...rounded(22, 900), flex: 1 }}>{t('拉群##申请')}</div>
        <CloseButton onClick={onClose} />
      </div>
      <div style={{ ...rounded(14, 700), lineHeight: 1.45, opacity: 0.65 }}>{t('选要拉进群的人。说书人同意后群才会建好，被拉的人才看得到。')}</div>
      <PlainTextArea singleLine value={name} onChange={setName} maxLength={20} placeholder={t('群名（可以不写）')} style={field} />
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8, alignContent: 'start' }}>
        {seats.map((x, i) => {
          if (i === seat) return null
          const on = picked.includes(i)
          return (
            <button key={i} onClick={() => toggle(i)} style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '10px 6px', borderRadius: 14, border: '1px solid var(--line)',
              background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)', minWidth: 0,
            }}>
              <span style={rounded(18, 900)}>{t('{n}号', { n: i + 1 })}</span>
              <span style={{ ...rounded(13, 700), opacity: x.name ? 0.85 : 0.5, maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.name || t('还没人坐')}</span>
            </button>
          )
        })}
      </div>
      {flash ? <div style={{ ...rounded(14, 800), color: 'var(--warningRed)' }}>{flash}</div> : null}
      <button disabled={!picked.length} onClick={send} style={bigButton(true, !picked.length)}>
        {picked.length ? t('发给说书人（{n} 人）', { n: picked.length }) : t('发给说书人')}
      </button>
    </div>
  )
}
/** 我的拉群申请：等说书人同意时能撤回；说书人没同意时告诉我，点“知道了”收起 */
export function GroupAskStatus() {
  const ask = usePlayer((s) => s.groupAsk)
  const seats = usePlayer((s) => s.room?.seats)
  if (!ask) return null
  const names = ask.seats.map((x) => (seats?.[x]?.name ? t('{n}号 {name}', { n: x + 1, name: seats[x].name }) : t('{n}号', { n: x + 1 }))).join(t('、'))
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--paper)', flexShrink: 0 }}>
      <div style={{ ...rounded(14, 800), flex: 1, minWidth: 0, lineHeight: 1.4 }}>
        {ask.declined ? t('说书人没有同意拉群：{names}', { names }) : t('已申请拉群：{names}。等说书人同意', { names })}
      </div>
      <button onClick={() => { clearGroupAsk() }} style={{ ...rounded(14, 900), padding: '6px 12px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink)', flexShrink: 0 }}>
        {ask.declined ? t('知道了') : t('撤回')}
      </button>
    </div>
  )
}
export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button aria-label={t('关闭')} onClick={onClick} style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--ink)', color: 'var(--paper)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <SFIcon name="xmark" size={22} weight="bold" />
    </button>
  )
}
/** 群聊页右上角“拉群”：选人发给说书人，同意了才建 */
export function AskGroupButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ ...rounded(15, 900), height: 40, padding: '0 14px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
      <SFIcon name="plus" size={15} weight="bold" />{t('拉群##申请')}
    </button>
  )
}
/** 群聊页：说书人拉进来的人和说书人都能发；几个群就上面切换。右上角可以申请拉群 */
export function GroupPage({ onClose }: { onClose: () => void }) {
  const groups = usePlayer((s) => s.groups)
  const seat = usePlayer((s) => s.seat)
  const seats = usePlayer((s) => s.room?.seats)
  const myName = usePlayer((s) => s.name)
  const [asking, setAsking] = useState(false)
  const [current, setCurrent] = useState(groups[0]?.id ?? '')
  const [version, setVersion] = useState(0)
  const unread = useGroupUnread(version)
  const g = groups.find((x) => x.id === current) ?? groups[0]
  const [text, setText] = useState('')
  const [flash, setFlash] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const last = g?.messages.at(-1)?.at ?? 0
  // 打开着就算看过了；新消息来了滑到最下面
  useEffect(() => {
    if (!g) return
    markGroupSeen(g.id, last)
    setVersion((v) => v + 1)
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [g?.id, last]) // eslint-disable-line react-hooks/exhaustive-deps
  // 没被拉进群：和有群的人一样能打开，只是空的
  if (!g) {
    return (
      <div style={{ ...page, zIndex: 40, gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ ...rounded(22, 900), flex: 1 }}>{t('群聊')}</div>
          <AskGroupButton onClick={() => setAsking(true)} />
          <CloseButton onClick={onClose} />
        </div>
        <GroupAskStatus />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, textAlign: 'center', opacity: 0.6 }}>
          <SFIcon name="bubble.left.and.bubble.right" size={44} />
          <div style={rounded(17, 800)}>{t('你不在任何群里')}</div>
          <div style={{ ...rounded(14, 600), lineHeight: 1.45 }}>{t('说书人拉你进群后，群里的消息会在这里。也可以点“拉群”选人，说书人同意后就建好。')}</div>
        </div>
        {asking ? <GroupAskPage onClose={() => setAsking(false)} /> : null}
      </div>
    )
  }
  // 同座位时写发消息的那个人（by），不写合起来的“小明、小红”
  const who = (from: number, by?: string) => {
    const name = by || seats?.[from]?.name
    return from < 0 ? t('说书人') : name ? t('{n}号 {name}', { n: from + 1, name }) : t('{n}号', { n: from + 1 })
  }
  const stamps = chatStamps(g.messages.map((m) => m.at))
  const send = () => {
    const body = text.trim()
    if (!body) return
    // 没连上也先记着，连上后自动发出
    setText('')
    setFlash(sayInGroup(g.id, body) ? '' : t('网不好，连上后会自动发出'))
  }
  return (
    <div style={{ ...page, zIndex: 40, gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ ...rounded(22, 900), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{groupTitle(g)}</div>
        <AskGroupButton onClick={() => setAsking(true)} />
        <CloseButton onClick={onClose} />
      </div>
      {groups.length > 1 ? (
        <div className="scroll-hidden" style={{ display: 'flex', gap: 8, overflowX: 'auto', flexShrink: 0 }}>
          {groups.map((x) => (
            <button key={x.id} onClick={() => setCurrent(x.id)} style={{
              ...rounded(15, 900), padding: '5px 12px', borderRadius: 999, border: '1px solid var(--line)', flexShrink: 0, whiteSpace: 'nowrap',
              background: x.id === g.id ? 'var(--ink)' : 'var(--panel2)', color: x.id === g.id ? 'var(--paper)' : 'var(--ink)',
            }}>{groupTitle(x)}{unread[x.id] && x.id !== g.id ? ` · ${unread[x.id]}` : ''}</button>
          ))}
        </div>
      ) : null}
      <GroupAskStatus />
      <div style={{ ...rounded(13, 700), opacity: 0.6 }}>
        {t('成员：{names}', { names: g.seats.map((s) => who(s)).join(t('、')) || t('（没有人）') })}
      </div>
      <OffTableNote />
      <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {g.messages.length === 0 ? <div style={{ ...rounded(15, 600), opacity: 0.6 }}>{t('还没有人说话')}</div> : null}
        {g.messages.map((m, i) => {
          const me = m.from === seat
          // 像微信：隔了 5 分钟以上中间写时间；同一个人连着说，名字只写一次；和我同座位的人发的也写名字
          const stamp = stamps[i]
          const prev = g.messages[i - 1]
          const mate = me && !!m.by && m.by !== myName
          const named = (!me || mate) && (stamp || prev?.from !== m.from || prev?.by !== m.by)
          return (
            <Fragment key={m.id}>
              {stamp ? <div style={{ ...rounded(12, 700), alignSelf: 'center', color: 'color-mix(in srgb, currentColor 55%, transparent)', paddingTop: 4 }}>{chatTimeText(m.at)}</div> : null}
            <div style={{ alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '85%', display: 'flex', flexDirection: 'column', gap: 2, alignItems: me ? 'flex-end' : 'flex-start' }}>
              {named ? <span style={{ ...rounded(12, 800), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{mate ? m.by : who(m.from, m.by)}</span> : null}
              <span className="selectable-text" style={{
                ...rounded(16, 700), padding: '8px 12px', borderRadius: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.35,
                background: me ? 'var(--ink)' : m.from < 0 ? 'var(--paper)' : 'transparent', color: me ? 'var(--paper)' : 'var(--ink)', border: '1px solid var(--line)',
              }}>{m.text}</span>
            </div>
            </Fragment>
          )
        })}
      </div>
      {flash ? <div style={{ ...rounded(14, 800), color: 'var(--warningRed)' }}>{flash}</div> : null}
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexShrink: 0 }}>
        <PlainTextArea value={text} onChange={setText} maxLength={500} placeholder={t('发到群里')} style={{ ...field, flex: 1, minHeight: 48, maxHeight: 140, lineHeight: 1.4 }} />
        <button disabled={!text.trim()} onClick={send} style={{ ...rounded(17, 900), padding: '0 16px', height: 48, borderRadius: 14, background: 'var(--ink)', color: 'var(--paper)', opacity: text.trim() ? 1 : 0.35, flexShrink: 0 }}>{t('发送')}</button>
      </div>
      {asking ? <GroupAskPage onClose={() => setAsking(false)} /> : null}
    </div>
  )
}
